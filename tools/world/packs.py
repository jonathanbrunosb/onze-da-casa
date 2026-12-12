"""Elencos por edição, situação final e exportação dos pacotes (local) e do catálogo público."""
from __future__ import annotations

import gzip
import io
import json
from collections import Counter, defaultdict

from .catalog import hash_int
from .common import SCHEMA_VERSION, sha256_bytes

SITUATIONS = ["real", "complementos", "consulta", "bloqueada"]
LABEL = {"real": "Jogável com dados reais", "complementos": "Jogável com complementos", "consulta": "Somente consulta", "bloqueada": "Bloqueada"}


def ref_date(cat, e) -> tuple[str, bool]:
    """Data de corte da carreira. Temporada encerrada: início da edição (elenco de abertura).
    Temporada aberta: data da release (elenco atual)."""
    if e["open"]:
        return cat.as_of[:10], False
    c = cat.comps[e["competition"]]
    return (f"{e['startYear']}-04-01" if c["annual"] else f"{e['startYear']}-08-01"), True


def finalize(cat):
    """Carrega os elencos temporada a temporada (em lotes) e fecha a situação de cada edição."""
    by_season = defaultdict(list)
    for e in cat.editions.values():
        if e["situation"] is None:
            by_season[e["season"]].append(e)
    cat.rosters = {}
    for season in sorted(by_season):
        sq = cat.squads_for(season)
        # Quem saiu no meio da temporada estava no clube antigo na abertura.
        left = {r[3] or f"name:{r[0]}:{r[2]}" for rows in sq.values() for r in rows if r[7] == "left_mid"}
        for e in by_season[season]:
            cut, opening = ref_date(cat, e)
            e["cut"] = cut
            e["squadMode"] = "abertura da temporada (sem chegadas do meio da temporada)" if opening else "instantâneo atual da fonte"
            stats = {"confirmed": 0, "playable": 0, "missing": 0, "players": 0, "estimated": 0}
            rosters = {}
            taken = {}
            for cid in e["clubs"]:
                title = cat.clubs[cid]["title"]
                rows = sq.get(title, [])
                if opening:
                    rows = [r for r in rows if r[7] != "arrived_mid" and not (r[7] != "left_mid" and (r[3] or f"name:{r[0]}:{r[2]}") in left)]
                else:
                    rows = [r for r in rows if r[7] != "left_mid"]
                keep = []
                for r in rows:
                    k = r[3] or f"name:{r[0]}:{r[2]}"
                    if k in taken and taken[k] != cid:
                        cat.conflicts.append({"kind": "player", "source": "ofb", "key": f"{e['id']}|{k}", "candidates": sorted({taken[k], cid}), "reason": "ainda em dois clubes da mesma edição após as regras de empréstimo e saída; mantido no primeiro"})
                        continue
                    taken[k] = cid
                    keep.append(r)
                rows = keep
                pl = [cat.player(r, season, e["startYear"], cut, opening, None) for r in rows]
                known = [p[4] for p in pl if "e" not in p[6]]
                if known:
                    med = sorted(known)[len(known) // 2]
                    pl = [cat.player(r, season, e["startYear"], cut, opening, med) if "e" in p[6] else p for r, p in zip(rows, pl)]
                gk = sum(1 for p in pl if p[2] == "G")
                if len(pl) >= 18 and gk >= 2:
                    stats["confirmed"] += 1
                if len(pl) >= 11 and gk >= 1:
                    stats["playable"] += 1
                else:
                    stats["missing"] += 1
                stats["players"] += len(pl)
                stats["estimated"] += sum(1 for p in pl if "e" in p[6])
                rosters[cid] = pl
            e["squadStats"] = stats
            cat.rosters[e["id"]] = rosters
            n = len(e["clubs"])
            if stats["playable"] == n and not e["approximations"]:
                e["situation"] = "real"
            else:
                if stats["playable"] < n:
                    e["approximations"].append(f"{n - stats['playable']} de {n} clubes sem elenco escalável na fonte: atletas gerados para eles")
                    e["needsGenerated"] = True
                e["situation"] = "complementos"
    for e in cat.editions.values():
        if e["situation"] is None:
            e["situation"] = "consulta"
        if e["situation"] in ("real", "complementos") and "cut" not in e:
            e["cut"], _ = ref_date(cat, e)
            e["squadMode"] = "atletas gerados"
    return cat


def club_power(pl):
    top = sorted((p[4] for p in pl), reverse=True)[:14]
    return round(sum(top) / len(top), 1) if top else None


def lower_of(cat, e):
    r = e.get("rule") or {}
    out = []
    for key in ("lower", "upper"):
        code = r.get(key)
        if code and (code, e["startYear"]) in cat.editions:
            out.append((key, cat.editions[(code, e["startYear"])]))
        elif code:
            # Divisão vizinha sem edição no mesmo ano: usa a mais recente anterior (aproximação).
            prev = [k for k in cat.editions if k[0] == code and k[1] < e["startYear"]]
            if prev:
                out.append((key, cat.editions[max(prev)]))
    return out


def club_entry(cat, cid, players):
    c = cat.clubs[cid]
    d = {"id": cid, "name": c["name"], "short": c["short"], "city": c["city"], "stadium": c["stadium"], "capacity": c["capacity"], "founded": c["founded"], "colors": c["colors"], "qid": c["qid"]}
    if players is not None:
        d["players"] = players
        d["power"] = club_power(players)
    return d


def edition_pack(cat, e):
    comp = cat.comps[e["competition"]]
    rosters = cat.rosters.get(e["id"], {})
    clubs = [club_entry(cat, cid, rosters.get(cid)) for cid in e["clubs"]]
    nb = []
    for rel, o in lower_of(cat, e):
        ros = cat.rosters.get(o["id"], {})
        nb.append({"relation": rel, "competition": o["competition"], "edition": o["id"], "label": o["label"], "name": cat.comps[o["competition"]]["name"], "level": cat.comps[o["competition"]]["level"], "sameYear": o["startYear"] == e["startYear"], "clubs": [club_entry(cat, cid, ros.get(cid)) for cid in o["clubs"]]})
    return {
        "schemaVersion": SCHEMA_VERSION,
        "edition": public_edition(cat, e) | {"rule": e.get("rule"), "approximations": e.get("approximations", []), "squadMode": e.get("squadMode")},
        "competition": {"code": comp["code"], "name": comp["name"], "level": comp["level"], "country": comp["country"], "confed": comp["confed"]},
        "clubs": clubs,
        "neighbours": nb,
    }


def public_edition(cat, e, names=True):
    comp = cat.comps[e["competition"]]
    a = cat.assoc.get(comp["country"]) or {}
    d = {
        "id": e["id"], "competition": comp["code"], "label": e["label"], "season": e["season"], "startYear": e["startYear"],
        "country": comp["country"], "countryName": a.get("name") or comp["country"], "confed": comp["confed"],
        "level": comp["level"], "kind": comp["kind"], "category": comp["category"], "situation": e["situation"],
        "reasons": e.get("reasons", []) + e.get("approximations", []), "clubs": len(e["clubs"]), "expected": e.get("expected"),
        "squads": e.get("squadStats", {}), "cut": e.get("cut"), "open": e["open"], "sources": e["sources"],
    }
    if names:
        d["name"] = comp["name"]
    return d


def default_editions(cat):
    """Temporada padrão por competição: a mais recente jogável, sem misturar 2026 e 2026/27."""
    best = {}
    for e in cat.editions.values():
        if e["situation"] not in ("real", "complementos"):
            continue
        cur = best.get(e["competition"])
        rank = (e["situation"] == "real", e["startYear"])
        if not cur or rank > cur[0]:
            best[e["competition"]] = (rank, e["id"])
    return {k: v[1] for k, v in best.items()}


def gz(data: bytes) -> bytes:
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0, compresslevel=9) as f:
        f.write(data)
    return buf.getvalue()


def canon(obj) -> bytes:
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def export(cat, data_version: str, credits: list[dict]):
    """Retorna {caminho: bytes} da versão candidata local. Nada aqui vai para o repositório."""
    files = {}
    defaults = default_editions(cat)
    by_season = defaultdict(dict)
    for e in cat.editions.values():
        if e["situation"] in ("real", "complementos"):
            by_season[e["season"].replace("/", "-")][e["id"]] = edition_pack(cat, e)
    packs = []
    for season, eds in sorted(by_season.items()):
        body = canon({"kind": "onze-da-casa/world-pack", "schemaVersion": SCHEMA_VERSION, "dataVersion": data_version, "season": season, "editions": eds, "credits": credits})
        blob = gz(body)
        path = f"packs/{season}.odcpack.json.gz"
        files[path] = blob
        packs.append({"path": path, "season": season, "editions": sorted(eds), "bytes": len(blob), "rawBytes": len(body), "sha256": sha256_bytes(blob), "contentSha256": sha256_bytes(body)})
    index = {
        "kind": "onze-da-casa/world-index", "schemaVersion": SCHEMA_VERSION, "dataVersion": data_version, "asOf": cat.as_of,
        "editions": sorted((public_edition(cat, e) for e in cat.editions.values()), key=lambda x: (x["country"], x["level"], x["competition"], x["startYear"])),
        "defaults": defaults, "packs": {p["season"]: p["path"] for p in packs},
        "counts": counts(cat),
    }
    ib = canon(index)
    files["index.json"] = ib
    manifest = {
        "kind": "onze-da-casa/world-manifest", "schemaVersion": SCHEMA_VERSION, "dataVersion": data_version, "asOf": cat.as_of,
        "index": {"path": "index.json", "bytes": len(ib), "sha256": sha256_bytes(ib)}, "packs": packs,
        "dependencies": {"onze-da-casa": ">=8"}, "credits": credits, "distribution": "local",
        "notice": "Pacote local com nomes reais de clubes e atletas. Uso privado no próprio aparelho. Não publique nem redistribua: marcas (Lei 9.615/98, art. 87; Lei 9.279/96) e direito de imagem (CC art. 20; Lei 9.615/98, art. 87-A). Dados derivados da Wikipedia sob CC BY-SA 4.0.",
    }
    files["manifest.json"] = canon(manifest)
    return files, manifest, index


def counts(cat):
    sit = Counter(e["situation"] for e in cat.editions.values())
    comps = defaultdict(set)
    for e in cat.editions.values():
        comps[e["situation"]].add(e["competition"])
    players = set()
    clubs_used = set()
    gen_clubs = 0
    for eid, ros in cat.rosters.items():
        for cid, pl in ros.items():
            clubs_used.add(cid)
            for p in pl:
                players.add(p[0])
    for e in cat.editions.values():
        if e["situation"] in ("real", "complementos"):
            clubs_used.update(e["clubs"])
            gen_clubs += e.get("squadStats", {}).get("missing", 0) if e.get("needsGenerated") else 0
    countries = {cat.comps[e["competition"]]["country"] for e in cat.editions.values()}
    return {
        "editions": dict(sit), "editionsTotal": len(cat.editions),
        "competitionsWithEdition": {k: len(v) for k, v in comps.items()},
        "competitionsTotal": len({e["competition"] for e in cat.editions.values()}),
        "countriesWithEdition": len(countries - {"SAM", "EUR", "AFR", "ASI"}),
        "clubsInPlayableEditions": len(clubs_used), "clubsKnown": len(cat.clubs),
        "realPlayers": len(players), "clubSeasonsGenerated": gen_clubs,
        "associations": len(cat.assoc), "associationsWithoutCompetition": len(cat.assoc_without),
        "conflicts": len(cat.conflicts), "duplicatesResolved": cat.resolved_dupes, "rejected": dict(cat.rejected),
    }
