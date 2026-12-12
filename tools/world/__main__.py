"""CLI: python -m tools.world <comando> [--all] [filtros].

  discover  verifica fontes, versões e disponibilidade
  sync      baixa e verifica as fontes habilitadas (cache em data/raw, retomável)
  validate  normaliza e valida as relações (--strict falha em qualquer erro)
  build     gera a versão candidata dos pacotes locais e ativa de forma atômica
  report    grava reports/world (cobertura, resumo, conflitos, fontes, créditos, changelog)
  verify    confere hashes, reprodutibilidade e ausência de nomes reais no build público
  status    mostra a versão ativa e as anteriores
  rollback  reativa a versão anterior
  export-public  copia a versão ativa para public/world/base (servida pelo site)
"""
from __future__ import annotations

import argparse
import json
import os
import pickle
import re
import shutil
import sys
import time
from pathlib import Path

from . import catalog as catmod
from . import packs, reports, sources_ofb, sources_openfootball
from .common import CONFIG, DIST, PUBLIC, ROOT, STAGING, atomic_write, dump_json, load_json, log, sha256_bytes, sha256_file

STATE = STAGING / "state.json"


def registry():
    return load_json(CONFIG / "sources.json")


def state():
    return load_json(STATE, {"discover": {}, "sync": {}})


def save_state(s):
    dump_json(STATE, s)


def cfg_hash():
    h = b""
    for p in sorted((CONFIG).rglob("*")):
        if p.is_file():
            h += p.relative_to(CONFIG).as_posix().encode() + sha256_file(p).encode()
    return sha256_bytes(h)[:8]


def make_filter(a):
    def f(e):
        if a.league and e["competition"] not in a.league:
            return False
        if a.country and e["competition"].split("-")[0] not in a.country:
            return False
        if a.edition and e["label"] not in a.edition:
            return False
        if a.source and not set(e["sources"]) & set(a.source):
            return False
        return True

    return f if (a.league or a.country or a.edition or a.source) else None


# ---------------- comandos ----------------
def cmd_discover(a):
    st = state()
    out = {}
    for s in registry()["sources"]:
        try:
            if s["id"] == "ofb":
                out[s["id"]] = sources_ofb.discover(s)
            elif s["id"] == "openfootball":
                out[s["id"]] = sources_openfootball.discover(s)
            elif s["id"] == "api-football":
                key = os.environ.get("API_FOOTBALL_KEY")
                out[s["id"]] = {"available": False, "reason": "variável API_FOOTBALL_KEY ausente" if not key else "host fora da rede permitida; nenhuma chamada feita", "estimatedCalls": 0}
            elif s["url"].startswith("https://github.com/"):
                from .common import git_ls_remote

                refs = git_ls_remote(s["url"])
                out[s["id"]] = {"available": bool(refs), "latest": refs.get("HEAD"), "importable": False}
            else:
                out[s["id"]] = {"available": None, "reason": "site fora da rede permitida; avaliado por documentação pública"}
        except Exception as e:  # fonte indisponível: segue com as demais
            out[s["id"]] = {"available": False, "reason": f"{type(e).__name__}: {e}"[:200]}
        log(f"{s['id']}: {out[s['id']]}")
    st["discover"] = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sources": out}
    save_state(st)


def cmd_sync(a):
    st = state()
    for s in registry()["sources"]:
        if not s.get("enabled"):
            continue
        if a.source and s["id"] not in a.source:
            continue
        pin = s.get("pin")
        if a.latest:
            pin = (st.get("discover", {}).get("sources", {}).get(s["id"]) or {}).get("latest") or pin
        if s["id"] == "ofb":
            st["sync"]["ofb"] = sources_ofb.sync(s, pin, offline=a.offline)
        elif s["id"] == "openfootball":
            st["sync"]["openfootball"] = sources_openfootball.sync(s, pin, offline=a.offline)
        log("sincronizado", s["id"], st["sync"].get(s["id"], {}).get("tag") or st["sync"].get(s["id"], {}).get("commit"))
        save_state(st)


def build_catalog(a):
    st = state()
    if "ofb" not in st["sync"] or "openfootball" not in st["sync"]:
        sys.exit("rode antes: python -m tools.world sync --all")
    rules = load_json(CONFIG / "rules.json")
    tag = st["sync"]["ofb"]["tag"]
    con, manifest = sources_ofb.connect(tag)
    of = sources_openfootball.editions(rules["competitionAliases"]["openfootball"])
    cat = catmod.Catalog(con, manifest, of, rules, manifest["generated_at"]).build(make_filter(a))
    packs.finalize(cat)
    version = f"ofb-{tag.removeprefix('data-')}.of-{st['sync']['openfootball']['commit'][:7]}.cfg-{cfg_hash()}"
    return cat, version


def credits_list():
    return [{"source": s["id"], "name": s["name"], "url": s["url"], "license": s.get("dataLicense"), "attribution": s.get("attribution")} for s in registry()["sources"] if s.get("enabled")]


def validate(cat, strict):
    errors, warns = [], []
    for e in cat.editions.values():
        for cid in e["clubs"]:
            if cid not in cat.clubs:
                errors.append(f"{e['id']}: clube {cid} sem cadastro")
        if e["situation"] in ("real", "complementos") and e["situation"] == "real":
            ros = cat.rosters.get(e["id"], {})
            for cid in e["clubs"]:
                pl = ros.get(cid, [])
                if len(pl) < 11 or not any(p[2] == "G" for p in pl):
                    errors.append(f"{e['id']}: edição real com elenco não escalável")
    # Uma pessoa não atua por dois clubes na mesma edição.
    for eid, ros in cat.rosters.items():
        seen = {}
        for cid, pl in ros.items():
            for p in pl:
                if p[0] in seen and seen[p[0]] != cid:
                    errors.append(f"{eid}: atleta {p[0]} em dois clubes")
                seen[p[0]] = cid
    ids = list(cat.idmap.values())
    if len(ids) != len(set(ids)):
        errors.append("colisão de IDs internos")
    if cat.conflicts:
        warns.append(f"{len(cat.conflicts)} casos incertos registrados em conflicts.csv")
    for w in warns:
        log("aviso:", w)
    for x in errors[:20]:
        log("erro:", x)
    if errors and strict:
        sys.exit(f"validação falhou com {len(errors)} erros")
    return errors, warns


def cmd_validate(a):
    cat, version = build_catalog(a)
    errors, warns = validate(cat, a.strict)
    log(f"validação ok: {len(cat.editions)} edições, {len(errors)} erros, {len(warns)} avisos")


def current():
    return load_json(DIST / "current.json")


def cmd_build(a):
    cat, version = build_catalog(a)
    validate(cat, True)
    files, manifest, index = packs.export(cat, version, credits_list())
    target = DIST / version
    if a.dry_run:
        prev = current()
        log(f"simulação: versão {version}, {len(files)} arquivos, {sum(len(b) for b in files.values())} bytes; ativa hoje: {prev and prev['dataVersion']}")
        return
    cand = DIST / f".candidate-{version}"
    if cand.exists():
        shutil.rmtree(cand)
    for path, blob in files.items():
        atomic_write(cand / path, blob)
    # Confere a candidata antes de ativar.
    m = json.loads((cand / "manifest.json").read_text())
    for p in m["packs"]:
        assert sha256_file(cand / p["path"]) == p["sha256"], p["path"]
    if target.exists():
        shutil.rmtree(target)
    os.replace(cand, target)
    prev = current()
    history = ([prev["dataVersion"]] + prev.get("previous", [])) if prev and prev["dataVersion"] != version else (prev or {}).get("previous", [])
    dump_json(DIST / "current.json", {"dataVersion": version, "path": version, "previous": history[:5], "activatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    STAGING.mkdir(parents=True, exist_ok=True)
    with open(STAGING / "catalog.pkl", "wb") as f:
        pickle.dump({"cat": strip(cat), "manifest": manifest, "index": index, "version": version}, f)
    log(f"ativa: {version} · {len(manifest['packs'])} pacotes · {sum(p['bytes'] for p in manifest['packs'])/1e6:.1f} MB")
    log("contagens:", json.dumps(index["counts"], ensure_ascii=False))


def strip(cat):
    cat.con = None
    return cat


def cmd_report(a):
    blob = load_pickle()
    st = state()
    reg = registry()
    for s in reg["sources"]:
        s["discover"] = (st.get("discover", {}).get("sources", {}) or {}).get(s["id"])
        s["sync"] = st["sync"].get(s["id"])
        s["version"] = (s["sync"] or {}).get("tag") or (s["sync"] or {}).get("commit")
        s["collectedAt"] = st.get("discover", {}).get("at")
    reg["sportsReferenceDate"] = blob["manifest"]["asOf"]
    reg["dataVersion"] = blob["version"]
    prev = None
    cur = current()
    if cur and cur.get("previous"):
        prev = load_json(DIST / cur["previous"][0] / "index.json")
    summary = reports.write_all(blob["cat"], blob["manifest"], blob["index"], reg, prev)
    log("relatórios em reports/world:", json.dumps(summary["editions"], ensure_ascii=False))


def load_pickle():
    p = STAGING / "catalog.pkl"
    if not p.exists():
        sys.exit("rode antes: python -m tools.world build --all")
    with open(p, "rb") as f:
        return pickle.load(f)


def public_leak_check(names: set[str]) -> list[str]:
    allow = set((CONFIG / "public_allowlist.txt").read_text(encoding="utf-8").split("\n")) if (CONFIG / "public_allowlist.txt").exists() else set()
    # Tudo o que é versionado (menos base e escudos, publicados por decisão do responsável em 12/12/2026) e pode ir para o build público ou para o repositório.
    targets = [ROOT / "index.html", ROOT / "README.md", *sorted(p for p in PUBLIC.rglob("*") if (PUBLIC / "base") not in p.parents and (PUBLIC / "crests") not in p.parents), *sorted((ROOT / "src").rglob("*")), *sorted((ROOT / "reports" / "world").rglob("*")), *sorted((ROOT / "docs").rglob("*")), *sorted((ROOT / "tests").rglob("*.py")), *sorted((ROOT / "tests").rglob("*.mjs"))]
    text = "\n".join(p.read_text(encoding="utf-8", errors="ignore") for p in targets if p.is_file())
    # Busca por sequência exata de palavras (equivale a \bnome\b), em tempo linear.
    tokens = re.findall(r"\w+", text)
    grams = {" ".join(tokens[i : i + k]) for k in range(1, 9) for i in range(len(tokens) - k + 1)}
    found = []
    for n in names:
        if n in allow or len(n) < 6:
            continue
        key = " ".join(re.findall(r"\w+", n))
        if key and key.count(" ") < 8 and key in grams:
            found.append(n)
    return sorted(found)


def cmd_verify(a):
    cur = current()
    if not cur:
        sys.exit("nenhuma versão ativa")
    base = DIST / cur["path"]
    m = json.loads((base / "manifest.json").read_text())
    bad = [p["path"] for p in m["packs"] if sha256_file(base / p["path"]) != p["sha256"]]
    if sha256_file(base / "index.json") != m["index"]["sha256"]:
        bad.append("index.json")
    log("hashes:", "ok" if not bad else f"divergentes {bad}")
    ok = not bad
    if a.rebuild:
        cat, version = build_catalog(a)
        files, m2, _ = packs.export(cat, version, credits_list())
        same = version == m["dataVersion"] and [p["contentSha256"] for p in m2["packs"]] == [p["contentSha256"] for p in m["packs"]]
        log("reprodutibilidade:", "mesmos IDs, contagens e hashes" if same else "DIFERENTE")
        ok &= same
    blob = load_pickle()
    cat = blob["cat"]
    names = {c["name"] for c in cat.clubs.values() if c.get("name")}
    for ros in cat.rosters.values():
        for pl in ros.values():
            names.update(p[1] for p in pl)
    leaks = public_leak_check(names)
    log("build público:", "nenhum nome real encontrado" if not leaks else f"{len(leaks)} nomes reais encontrados: {leaks[:10]}")
    ok &= not leaks
    dump_json(STAGING / "verify.json", {"hashes": not bad, "rebuild": a.rebuild, "leaks": len(leaks), "ok": ok})
    if not ok:
        sys.exit(1)


def cmd_status(a):
    print(json.dumps(current(), ensure_ascii=False, indent=2))


def cmd_rollback(a):
    cur = current()
    if not cur or not cur.get("previous"):
        sys.exit("não há versão anterior")
    prev = cur["previous"][0]
    if not (DIST / prev / "manifest.json").exists():
        sys.exit(f"versão anterior {prev} não está mais em disco")
    dump_json(DIST / "current.json", {"dataVersion": prev, "path": prev, "previous": [cur["dataVersion"]] + cur["previous"][1:], "activatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    log("reativada", prev)


# Decisão do responsável em 2026-12-12: publicar a base completa no site, ciente dos
# riscos de marca e de direito de imagem apontados em config/world/sources.json.
# Os dados seguem a licença da fonte (CC BY-SA 4.0 + CC0), com atribuição no manifesto.
PUBLIC_NOTICE = (
    "Base completa publicada no site. Nomes de clubes e atletas vêm de fontes abertas "
    "(OpenFootballBase, Wikipedia, Wikidata, OpenFootball). Dados derivados da Wikipedia "
    "sob CC BY-SA 4.0, redistribuídos sob a mesma licença. Escudos e uniformes são gerados "
    "pelo jogo; não há marcas nem fotos de clubes ou atletas."
)


def cmd_export_public(a):
    cur = current()
    if not cur:
        sys.exit("nenhuma versão ativa: rode build antes")
    src = DIST / cur["path"]
    m = json.loads((src / "manifest.json").read_text())
    bad = [p["path"] for p in m["packs"] if sha256_file(src / p["path"]) != p["sha256"]]
    if bad or sha256_file(src / "index.json") != m["index"]["sha256"]:
        sys.exit(f"hashes divergentes, nada copiado: {bad or ['index.json']}")
    out = PUBLIC / "base"
    cand = PUBLIC / ".base-candidate"
    if cand.exists():
        shutil.rmtree(cand)
    for p in [m["index"]["path"], *[x["path"] for x in m["packs"]]]:
        (cand / p).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src / p, cand / p)
    m["distribution"] = "public"
    m["notice"] = PUBLIC_NOTICE
    dump_json(cand / "manifest.json", m)
    if out.exists():
        shutil.rmtree(out)
    os.replace(cand, out)
    size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    log(f"base pública: {m['dataVersion']} · {len(m['packs'])} pacotes · {size/1e6:.1f} MB em {out.relative_to(ROOT)}")


def cmd_demo(a):
    from . import demo

    out, size, clubs = demo.build()
    log("base de demonstração", out.relative_to(ROOT), f"{size} bytes", clubs)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m tools.world", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["discover", "sync", "validate", "build", "report", "verify", "status", "rollback", "demo", "export-public"])
    ap.add_argument("--all", action="store_true", help="todas as fontes habilitadas e todo o catálogo autorizado (padrão)")
    ap.add_argument("--resume", action="store_true", help="retoma downloads parciais (sempre ativo)")
    ap.add_argument("--offline", action="store_true", help="usa só o cache local")
    ap.add_argument("--latest", action="store_true", help="sync: usa a versão mais nova descoberta em vez da fixada")
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--dry-run", action="store_true", help="build: simula sem gravar nem ativar")
    ap.add_argument("--rebuild", action="store_true", help="verify: reconstrói e compara hashes de conteúdo")
    ap.add_argument("--country", nargs="*", help="filtro por código de país da fonte (ex.: BRA ENG)")
    ap.add_argument("--league", nargs="*", help="filtro por competição (ex.: BRA-SA)")
    ap.add_argument("--edition", nargs="*", help="filtro por edição (ex.: 2026 2025/26)")
    ap.add_argument("--source", nargs="*", help="filtro por fonte (ofb, openfootball)")
    a = ap.parse_args(argv)
    globals()["cmd_" + a.command.replace("-", "_")](a)


if __name__ == "__main__":
    main()
