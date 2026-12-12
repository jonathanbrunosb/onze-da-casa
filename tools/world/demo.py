"""Base de demonstração 100% fictícia (pública): public/world/demo-pack.js.

Serve para quem não tem base local e para os testes de CI. Nenhum nome real de clube,
atleta, país ou competição. Gerada de forma determinística (mesma saída a cada execução).
"""
from __future__ import annotations

import json
import random

from .common import PUBLIC, SCHEMA_VERSION, atomic_write, stable_id

VERSION = "demo-1"
AS_OF = "2026-12-12T00:00:00Z"
PREFIX = ["Esporte Clube", "Atlético", "União", "Sociedade Esportiva", "Associação", "Recreativo", "Operário", "Clube Atlético", "Desportiva", "Ferroviário"]
PLACE_A = ["Vila", "Serra", "Porto", "Campo", "Vale", "Morro", "Lagoa", "Praia", "Ponte", "Alto", "Barra", "Enseada"]
PLACE_B = ["Coral", "Lume", "Anil", "Cedro", "Garça", "Âmbar", "Jade", "Marola", "Sereno", "Ventania", "Cobre", "Bruma", "Quartzo", "Orvalho", "Cipó", "Corisco", "Seda", "Prata"]
FIRST = "Talo Brino Caeto Duvi Eron Faco Gido Hilo Ilan Jarbo Keno Lauri Moque Nilo Otelo Pairo Quelo Rani Sauro Tibo Uriel Vaco Xeno Zaqui Abel Bento Ciro Dario Elmo Fiel".split()
SUR = "Aramu Belcor Cimar Dorval Esquel Furtan Galvo Horim Ibaré Jutai Lessa Morvan Nunel Orlan Pestre Quirão Ruvel Sertã Tavim Urbel Valmor Xaraí".split()
COLORS = ["#1d6fd1", "#d12f2f", "#1f9d55", "#f2b705", "#6b3fa0", "#111111", "#ff7a00", "#0aa3a3", "#ffffff", "#7a1f2b"]
BIAS = {"G": [4, 2, -6, -3], "D": [-14, -3, 6, 3], "M": [-5, 6, -3, 0], "A": [7, -2, -14, 1]}


def club_names(n, rnd, used):
    out = []
    while len(out) < n:
        name = f"{rnd.choice(PREFIX)} {rnd.choice(PLACE_A)} {rnd.choice(PLACE_B)}"
        place = " ".join(name.split()[-2:])
        if place in used:
            continue
        used.add(place)
        out.append((name, place))
    return out


def players(rnd, cid, base, with_players=True):
    if not with_players:
        return None
    out = []
    used = set()
    for n, pos in enumerate("GGGDDDDDDDDMMMMMMMMAAAAAA"):
        name = f"{rnd.choice(FIRST)} {rnd.choice(SUR)}"
        while name in used:
            name = f"{rnd.choice(FIRST)} {rnd.choice(SUR)}"
        used.add(name)
        pid = stable_id("p", "demo", cid, str(n))
        skill = max(48, min(92, round(base + rnd.gauss(0, 4))))
        att = [b + rnd.randint(-4, 4) for b in BIAS[pos]]
        out.append([pid, name, pos, rnd.randint(18, 35), skill, n + 1, "", "dm", att])
    return out


def league(rnd, code, name, country, country_name, level, season, n, used, *, missing=0, rule=None, situation="real", reasons=None, base=(66, 80)):
    eid = stable_id("e", "demo", code, season)
    clubs = []
    for k, (cname, place) in enumerate(club_names(n, rnd, used)):
        cid = stable_id("c", "demo", place)
        power = base[0] + (base[1] - base[0]) * (n - k) / n
        pl = players(rnd, cid, power, with_players=k < n - missing)
        c = {"id": cid, "name": cname, "short": place, "city": place, "stadium": f"Estádio {place}", "capacity": rnd.randrange(8000, 70000, 500), "founded": str(rnd.randint(1900, 1990)), "colors": rnd.sample(COLORS, 2), "qid": None}
        if pl:
            c["players"] = pl
            top = sorted((p[4] for p in pl), reverse=True)[:14]
            c["power"] = round(sum(top) / len(top), 1)
        clubs.append(c)
    stats = {"confirmed": n - missing, "playable": n - missing, "missing": missing, "players": sum(len(c.get("players", [])) for c in clubs), "estimated": 0}
    pub = {
        "id": eid, "competition": code, "name": name, "label": season, "season": season, "startYear": int(season[:4]), "country": country, "countryName": country_name,
        "confed": "DEMO", "level": level, "kind": "league", "category": "masculino", "situation": situation, "reasons": reasons or [], "clubs": n, "expected": n,
        "squads": stats, "cut": f"{season[:4]}-04-01", "open": False, "sources": ["demo"],
    }
    full = {"schemaVersion": SCHEMA_VERSION, "edition": pub | {"rule": rule, "approximations": reasons or [], "squadMode": "fictício"}, "competition": {"code": code, "name": name, "level": level, "country": country, "confed": "DEMO"}, "clubs": clubs, "neighbours": []}
    return pub, full


def build():
    rnd = random.Random(20261212)
    used: set[str] = set()
    tb = ["points", "wins", "gd", "gf", "h2h_points", "fewer_red", "fewer_yellow", "lot"]
    a1p, a1 = league(rnd, "DEM-A1", "Liga Pindorama · Primeira", "PIN", "Pindorama (fictício)", 1, "2026", 20, used,
                     rule={"competition": "DEM-A1", "format": "league", "legs": 2, "teams": 20, "relegated": 4, "lower": "DEM-A2", "tiebreak": tb})
    a2p, a2 = league(rnd, "DEM-A2", "Liga Pindorama · Acesso", "PIN", "Pindorama (fictício)", 2, "2026", 19, used, missing=5, situation="complementos",
                     reasons=["5 de 19 clubes sem elenco na fonte: atletas gerados para eles"], base=(60, 70),
                     rule={"competition": "DEM-A2", "format": "league", "legs": 2, "teams": 19, "promoted": 4, "relegated": 0, "upper": "DEM-A1", "tiebreak": tb})
    b1p, b1 = league(rnd, "DEM-B1", "Liga Insular do Norte", "BOR", "Ilhas Boreais (fictício)", 1, "2026", 18, used, base=(64, 78),
                     rule={"competition": "DEM-B1", "format": "league", "legs": 2, "teams": 18, "relegated": 0, "tiebreak": ["points", "gd", "gf", "h2h_points", "h2h_away_gf", "decision_match"]})
    # Divisões vizinhas: a Primeira e o Acesso se enxergam (acesso e rebaixamento de 4).
    a1["neighbours"] = [{"relation": "lower", "competition": "DEM-A2", "edition": a2p["id"], "label": "2026", "name": a2p["name"], "level": 2, "sameYear": True, "clubs": a2["clubs"]}]
    a2["neighbours"] = [{"relation": "upper", "competition": "DEM-A1", "edition": a1p["id"], "label": "2026", "name": a1p["name"], "level": 1, "sameYear": True, "clubs": a1["clubs"]}]
    cup = {"id": stable_id("e", "demo", "DEM-CUP", "2026"), "competition": "DEM-CUP", "name": "Taça Pindorama", "label": "2026", "season": "2026", "startYear": 2026, "country": "PIN", "countryName": "Pindorama (fictício)", "confed": "DEMO", "level": 1, "kind": "cup", "category": "masculino", "situation": "consulta", "reasons": ["Copa em mata-mata: só consulta nesta versão (chave completa ausente nas fontes)"], "clubs": 32, "expected": None, "squads": {}, "cut": None, "open": False, "sources": ["demo"]}
    blocked = {"id": stable_id("e", "demo", "DEM-X", "2026"), "competition": "DEM-X", "name": "Liga Austral", "label": "2026", "season": "2026", "startYear": 2026, "country": "AUS-X", "countryName": "Terra Austral (fictício)", "confed": "DEMO", "level": 1, "kind": "league", "category": "masculino", "situation": "bloqueada", "reasons": ["Exemplo: fonte com licença incerta não entra no jogo"], "clubs": 16, "expected": 16, "squads": {}, "cut": None, "open": False, "sources": []}
    eds = [a1p, a2p, b1p, cup, blocked]
    credits = [{"name": "Onze da Casa · base de demonstração", "license": "MIT", "version": VERSION, "attribution": "Clubes, atletas, países e competições fictícios gerados por tools/world/demo.py."}]
    pack = {"kind": "onze-da-casa/world-pack", "schemaVersion": SCHEMA_VERSION, "dataVersion": VERSION, "season": "2026", "editions": {a1p["id"]: a1, a2p["id"]: a2, b1p["id"]: b1}, "credits": credits}
    counts = {"editions": {"real": 2, "complementos": 1, "consulta": 1, "bloqueada": 1}, "editionsTotal": 5}
    index = {"kind": "onze-da-casa/world-index", "schemaVersion": SCHEMA_VERSION, "dataVersion": VERSION, "asOf": AS_OF, "editions": eds, "defaults": {}, "packs": {"2026": "demo"}, "counts": counts}
    manifest = {"kind": "onze-da-casa/world-manifest", "schemaVersion": SCHEMA_VERSION, "dataVersion": VERSION, "asOf": AS_OF, "credits": credits, "distribution": "public", "notice": "Dados fictícios: podem ser publicados e redistribuídos (MIT)."}
    body = json.dumps({"manifest": manifest, "index": index, "packs": {"2026": pack}}, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    js = "// Gerado por tools/world/demo.py. Base 100% fictícia (MIT). Não edite à mão.\nwindow.ODC_DEMO = " + body + ";\n"
    out = PUBLIC / "demo-pack.js"
    atomic_write(out, js.encode("utf-8"))
    return out, len(js), {k: len(v["clubs"]) for k, v in pack["editions"].items()}


if __name__ == "__main__":
    print(build())
