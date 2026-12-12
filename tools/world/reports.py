"""Relatórios: cobertura, resumo, conflitos, fontes, créditos e changelog."""
from __future__ import annotations

import csv
import hashlib
import io
import json
from collections import Counter, defaultdict

from .common import LOCAL_REPORTS, REPORTS, atomic_write, dump_json, norm
from .packs import LABEL

PUBLIC_BLOCK = "bloqueada no build público: nomes e símbolos de clubes são marcas (Lei 9.615/98, art. 87; Lei 9.279/96) e nomes de atletas são direito de imagem (CC art. 20; Lei 9.615/98, art. 87-A); disponível só em pacote local"


def write_csv(path, header, rows):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(header)
    w.writerows(rows)
    atomic_write(path, buf.getvalue().encode("utf-8"))


def coverage_rows(cat):
    rows = []
    for e in sorted(cat.editions.values(), key=lambda e: ((cat.comps[e["competition"]]["confed"] or "~"), cat.comps[e["competition"]]["country"], cat.comps[e["competition"]]["level"], e["competition"], e["startYear"])):
        c = cat.comps[e["competition"]]
        a = cat.assoc.get(c["country"]) or {}
        st = e.get("squadStats", {})
        playable = e["situation"] in ("real", "complementos")
        n = len(e["clubs"])
        gen = st.get("missing", 0) if playable and e.get("needsGenerated") else 0
        rows.append([
            c["confed"] or "", a.get("name") or c["country"], c["category"], c["code"], c["name"], c["level"], e["label"],
            "+".join(e["sources"]), e.get("cut") or "", e.get("expected") or "", n, st.get("confirmed", 0), st.get("playable", 0),
            st.get("players", 0), gen, 0, n if playable else 0, 0, n if playable else 0, LABEL[e["situation"]],
            "local" if playable else "", " | ".join(e.get("reasons", []) + e.get("approximations", [])),
        ])
    return rows


COV_HEADER = ["confederacao", "pais", "categoria", "competicao", "nome_competicao", "divisao", "edicao", "fonte", "data_corte",
              "participantes_esperados", "clubes_importados", "elencos_confirmados", "elencos_escalaveis", "atletas_reais",
              "clubes_com_atletas_gerados", "escudos_autorizados", "escudos_gerados", "uniformes_autorizados", "uniformes_gerados",
              "situacao", "distribuicao", "motivo"]


def write_all(cat, manifest, index, sources_state, previous_index=None):
    REPORTS.mkdir(parents=True, exist_ok=True)
    LOCAL_REPORTS.mkdir(parents=True, exist_ok=True)
    write_csv(REPORTS / "coverage.csv", COV_HEADER, coverage_rows(cat))
    # Associações: todas as encontradas nas fontes, inclusive sem competição.
    per_country = Counter(cat.comps[e["competition"]]["country"] for e in cat.editions.values())
    arows = [[a["confed"] or "", a["code"], a["fifa"] or "", a["iso2"] or "", a["name"], per_country.get(a["code"], 0)] for a in sorted(cat.assoc.values(), key=lambda a: ((a["confed"] or "~"), a["name"]))]
    arows += [[conf, "", fifa, "", name.title(), 0] for fifa, conf, name in [(f, c, cat.national_team_names.get(f, f)) for f, c, n in cat.assoc_without]]
    write_csv(REPORTS / "associations.csv", ["confederacao", "codigo_fonte", "codigo_fifa", "iso2", "associacao", "edicoes"], arows)
    # Conflitos: público só com chaves anonimizadas e IDs internos; local com nomes.
    pub, loc = [], []
    for x in sorted(cat.conflicts, key=lambda x: (x["kind"], x["key"])):
        h = hashlib.sha1(x["key"].encode()).hexdigest()[:12]
        pub.append([x["kind"], x["source"], h, " ".join(x["candidates"]), x["reason"]])
        loc.append([x["kind"], x["source"], x["key"], " ".join(cat.clubs[c]["name"] if c in cat.clubs else c for c in x["candidates"]), x["reason"], ""])
    write_csv(REPORTS / "conflicts.csv", ["tipo", "fonte", "chave_sha1", "candidatos_ids", "motivo"], pub)
    write_csv(LOCAL_REPORTS / "conflicts.csv", ["tipo", "fonte", "chave", "candidatos", "motivo", "decisao_club_id"], loc)
    summary = summary_of(cat, manifest, index)
    dump_json(REPORTS / "summary.json", summary)
    dump_json(REPORTS / "sources.json", sources_state)
    credits_md(manifest["credits"], sources_state)
    changelog(cat, index, previous_index)
    brazil_md(cat, manifest)
    return summary


# Conferência explícita do Brasil pedida na especificação. "Ausente" sempre com o motivo.
BRAZIL = [
    ("BRA-SA", "Série A"), ("BRA-SB", "Série B"), ("BRA-SC", "Série C"), ("BRA-SD", "Série D"),
    ("BRA-CB", "Copa do Brasil"), ("BRA-NE", "Copa do Nordeste"), ("BRA-VE", "Copa Verde"), ("BRA-SC0", "Supercopa do Brasil"),
    ("CONMEBOL-CL", "Copa Libertadores"), ("CONMEBOL-CS", "Copa Sul-Americana"),
]
STATES = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split()
ABSENT = {
    "BRA-SB": "a OFB não traz a Série B; o openfootball só tem a edição 2025 (sem elencos)",
    "BRA-SC": "nenhuma fonte habilitada traz participantes, calendário ou elencos da Série C",
    "BRA-SD": "nenhuma fonte habilitada traz a Série D (64 clubes em grupos regionais)",
    "BRA-CB": "a OFB tem só a lista parcial de clubes; sem chave completa nem elencos dos clubes de divisões inferiores",
    "BRA-NE": "nenhuma fonte habilitada traz a Copa do Nordeste",
    "BRA-VE": "nenhuma fonte habilitada traz a Copa Verde",
    "BRA-SC0": "nenhuma fonte habilitada traz a Supercopa do Brasil",
    "CONMEBOL-CS": "nenhuma fonte habilitada traz a Sul-Americana",
}


def brazil_md(cat, manifest):
    by = defaultdict(list)
    for e in cat.editions.values():
        by[e["competition"]].append(e)
    lines = [f"# Conferência do Brasil · base {manifest['dataVersion']}", "", "Situação por competição exigida. Contagens reais desta versão; nada inventado para completar.", "", "| Competição | Edições | Com dados reais | Com complementos | Só consulta | Observação |", "|---|---|---|---|---|---|"]
    for code, name in BRAZIL:
        eds = sorted(by.get(code, []), key=lambda e: e["startYear"])
        sit = Counter(e["situation"] for e in eds)
        if eds:
            last = eds[-1]
            why = "; ".join(sorted({r for e in eds for r in e.get("reasons", []) + e.get("approximations", [])}))[:300]
            obs = f"{eds[0]['label']} a {last['label']}. " + (why or "")
            if code == "BRA-SB" and sit.get("complementos"):
                obs += " Divisão vizinha da Série A para acesso e rebaixamento."
        else:
            obs = "Ausente: " + ABSENT.get(code, "sem fonte habilitada")
        lines.append(f"| {name} ({code}) | {len(eds)} | {sit.get('real', 0)} | {sit.get('complementos', 0)} | {sit.get('consulta', 0)} | {obs} |")
    lines += ["", "## Estaduais (26 estados + DF)", "", "Ausentes nas fontes habilitadas: " + ", ".join(STATES) + ".",
              "Motivo: a OFB e o openfootball não publicam participantes, regulamentos nem elencos dos estaduais. O Brasfoot (avaliado) lista clubes por estado sem participantes por edição e com nível de reputação, não regulamento; não foi importado.",
              "", "### Alagoas (conferência pedida): CRB, CSA e ASA", ""]
    want = {"crb", "csa", "asa", "clube de regatas brasil", "centro sportivo alagoano", "agremiacao sportiva arapiraquense", "asa de arapiraca"}
    al = [c for c in cat.clubs.values() if (c.get("iso2") or "").upper() == "BR" and ({norm(c.get("name") or "")} | set(c.get("aliases", []))) & want]
    played = defaultdict(list)
    for e in cat.editions.values():
        for cid in e["clubs"]:
            played[cid].append(f"{e['competition']} {e['label']}")
    if al:
        for c in al:
            lines.append(f"- {c['id']}: {len(played[c['id']])} edições nas fontes ({', '.join(sorted(played[c['id']])[-4:]) or 'nenhuma'}).")
    else:
        lines.append("- Nenhum dos três foi encontrado nas fontes habilitadas.")
    if len(al) < 3:
        lines.append(f"- {3 - len(al)} dos três não foram ligados a nenhuma identidade da OFB: no Brasil as fontes cobrem só a Série A (OFB, 2010–2026) e a Série B 2025 (openfootball, sem elencos; clube sem correspondência única fica com identidade própria da fonte, listada no relatório local).")
    lines += ["", "Nomes de clubes ficam fora deste relatório público (só IDs internos); a lista com nomes está em data/reports-local/."]
    atomic_write(REPORTS / "brasil.md", ("\n".join(lines) + "\n").encode("utf-8"))


def summary_of(cat, manifest, index):
    sit = Counter(e["situation"] for e in cat.editions.values())
    total = len(cat.editions)
    assert sum(sit.values()) == total
    by_country = defaultdict(lambda: Counter())
    for e in cat.editions.values():
        by_country[cat.comps[e["competition"]]["country"]][e["situation"]] += 1
    playable_comps = sorted({e["competition"] for e in cat.editions.values() if e["situation"] in ("real", "complementos")})
    return {
        "dataVersion": manifest["dataVersion"], "asOf": manifest["asOf"],
        "editions": {"discoveredAfterDedup": total, **{LABEL[k]: sit.get(k, 0) for k in LABEL}, "reconciled": sum(sit.values()) == total},
        "uniqueCompetitions": index["counts"]["competitionsTotal"], "competitionsPlayable": len(playable_comps),
        "countriesWithEditions": index["counts"]["countriesWithEdition"], "associationsSeen": index["counts"]["associations"] + index["counts"]["associationsWithoutCompetition"],
        "clubsKnown": index["counts"]["clubsKnown"], "clubsInPlayableEditions": index["counts"]["clubsInPlayableEditions"],
        "realPlayersUnique": index["counts"]["realPlayers"], "clubSeasonsWithGeneratedAthletes": index["counts"]["clubSeasonsGenerated"],
        "crests": {"authorized": 0, "generated": index["counts"]["clubsInPlayableEditions"]},
        "kits": {"authorized": 0, "generated": index["counts"]["clubsInPlayableEditions"]},
        "conflicts": len(cat.conflicts), "duplicatesResolved": cat.resolved_dupes, "rejected": dict(cat.rejected),
        "publicBuild": {"realEditions": 0, "reason": "nomes reais só em pacote local", "packsBytes": sum(p["bytes"] for p in manifest["packs"])},
        "packs": [{"season": p["season"], "editions": len(p["editions"]), "bytes": p["bytes"], "sha256": p["sha256"]} for p in manifest["packs"]],
        "byCountry": {k: dict(v) for k, v in sorted(by_country.items())},
    }


def credits_md(credits, sources_state):
    lines = ["# Créditos e licenças da base mundial", "", "A licença MIT do Onze da Casa vale para o código. Não se estende aos dados nem às marcas.", ""]
    for s in sources_state["sources"]:
        lines += [f"## {s['name']}", "", f"- Endereço: {s['url']}", f"- Situação: {'habilitada' if s.get('enabled') else 'não importada'}"]
        for k, lab in (("version", "Versão"), ("codeLicense", "Licença do código"), ("dataLicense", "Licença dos dados"), ("imageTerms", "Imagens"), ("attribution", "Atribuição"), ("limits", "Limites"), ("distributionReason", "Distribuição")):
            if s.get(k):
                lines.append(f"- {lab}: {s[k]}")
        lines.append("")
    lines += ["## Compartilhamento pela mesma licença", "", "Os pacotes locais derivam da Wikipedia via OpenFootballBase e ficam sob CC BY-SA 4.0. Quem redistribuir um pacote (o que este projeto não faz, por causa de marcas e direito de imagem) precisa manter esta atribuição e a mesma licença.", "", "## Arte", "", "Escudos e uniformes do modo mundial são gerados pelo jogo a partir das cores (formas geométricas e iniciais). Nenhum escudo, camisa ou pacote gráfico de terceiros é usado.", ""]
    atomic_write(REPORTS / "CREDITS.md", "\n".join(lines).encode("utf-8"))


def changelog(cat, index, previous):
    now = {e["id"]: e for e in index["editions"]}
    lines = [f"# Changelog da base mundial · {index['dataVersion']}", ""]
    if not previous:
        lines += ["Primeira versão gerada: não há versão anterior para comparar.", ""]
        sit = Counter(e["situation"] for e in index["editions"])
        lines += [f"- {LABEL[k]}: {v} edições" for k, v in sorted(sit.items())]
    else:
        old = {e["id"]: e for e in previous["editions"]}
        added = sorted(set(now) - set(old))
        gone = sorted(set(old) - set(now))
        changed = [(i, old[i]["situation"], now[i]["situation"]) for i in set(now) & set(old) if old[i]["situation"] != now[i]["situation"]]
        lines += [f"Comparado com {previous['dataVersion']}.", "", f"- Edições novas: {len(added)}", f"- Edições removidas: {len(gone)}", f"- Mudanças de situação: {len(changed)}", ""]
        for i, a, b in sorted(changed)[:200]:
            e = now[i]
            lines.append(f"  - {e['competition']} {e['label']}: {LABEL[a]} → {LABEL[b]}")
        sq = [(i, old[i]["squads"].get("players", 0), now[i]["squads"].get("players", 0)) for i in set(now) & set(old)]
        moved = [(i, a, b) for i, a, b in sq if a != b]
        lines += ["", f"- Edições com mudança no número de atletas (entradas e saídas): {len(moved)}"]
        for i, a, b in sorted(moved)[:100]:
            lines.append(f"  - {now[i]['competition']} {now[i]['label']}: {a} → {b} atletas")
        lines.append("")
        lines.append("Transferências nominais ficam no changelog local (data/reports-local), porque citam atletas.")
    atomic_write(REPORTS / "changelog.md", ("\n".join(lines) + "\n").encode("utf-8"))
