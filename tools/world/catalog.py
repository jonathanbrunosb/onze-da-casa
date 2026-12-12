"""Normalização, correspondência de identidades e classificação das edições.

Entrada: release da OFB (DuckDB sobre Parquet) + arquivos do openfootball.
Saída: um catálogo em memória, reproduzível (mesmas entradas → mesmos IDs, contagens e hashes).
"""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from datetime import date

from .common import norm, stable_id

CONFEDS = ["CONMEBOL", "CONCACAF", "UEFA", "CAF", "AFC", "OFC"]
PSEUDO = {"SAM": "CONMEBOL", "EUR": "UEFA", "AFR": "CAF", "ASI": "AFC", "NAM": "CONCACAF", "OCE": "OFC"}
POS = {"GK": "G", "DF": "D", "MF": "M", "FW": "A"}
# Viés por posição sobre os quatro atributos do motor (igual ao index.html: BIAS).
BIAS = {"G": [4, 2, -6, -3], "D": [-14, -3, 6, 3], "M": [-5, 6, -3, 0], "A": [7, -2, -14, 1]}


def parse_confed(text: str | None) -> str | None:
    if not text:
        return None
    parts = re.split(r"\),|;|,", text)
    hits = [c for c in CONFEDS if c in text.upper()]
    if not hits:
        return None
    if len(hits) == 1:
        return hits[0]
    # Várias confederações ao longo do tempo: a que vale até o presente.
    m = re.search(r"(CONMEBOL|CONCACAF|UEFA|CAF|AFC|OFC)[^A-Z]*?\([^)]*present", text)
    if m:
        return m.group(1)
    m = re.search(r"(CONMEBOL|CONCACAF|UEFA|CAF|AFC|OFC)[^,;]*present", text)
    return m.group(1) if m else hits[0]


def edition_label(start_year: int, annual: bool) -> str:
    return str(start_year) if annual else f"{start_year}/{str(start_year + 1)[-2:]}"


def hash_int(*parts) -> int:
    import hashlib

    return int(hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()[:8], 16)


class Catalog:
    def __init__(self, con, manifest, of_editions, rules_cfg, as_of: str):
        self.con = con
        self.manifest = manifest
        self.of = of_editions
        self.cfg = rules_cfg
        self.as_of = as_of
        self.annual = set(rules_cfg["annualCountries"])
        self.conflicts: list[dict] = []
        self.rejected: Counter = Counter()
        self.resolved_dupes = 0
        self.idmap: dict[tuple, str] = {}

    # ---------- identidades ----------
    def cid(self, source, ext):
        key = (source, "club", ext)
        if key not in self.idmap:
            self.idmap[key] = stable_id("c", source, "club", ext)
        return self.idmap[key]

    def pid(self, source, ext):
        key = (source, "player", ext)
        if key not in self.idmap:
            self.idmap[key] = stable_id("p", source, "player", ext)
        return self.idmap[key]

    def q(self, sql, *a):
        return self.con.execute(sql, a).fetchall()

    # ---------- associações ----------
    def load_associations(self):
        countries = {c: (n, f) for c, n, f in self.q("select code, name_en, flag from country")}
        teams = self.q("select name, fifa_code, confederation, association from national_team")
        by_name = {}
        for name, fifa, conf, assoc in teams:
            if name and parse_confed(conf):
                by_name[norm(name)] = (fifa, parse_confed(conf), assoc)
        alias = {"united states": "united states", "turkiye": "turkey", "czechia": "czech republic", "kosovo": "kosovo",
                 "republic of ireland": "republic of ireland", "ireland": "republic of ireland", "south korea": "south korea",
                 "ivory coast": "ivory coast", "north macedonia": "north macedonia", "china": "china", "china pr": "china"}
        self.assoc = {}
        for code, (name, flag) in countries.items():
            if code in PSEUDO:
                continue
            hit = by_name.get(norm(name)) or by_name.get(alias.get(norm(name), "~"))
            self.assoc[code] = {
                "id": stable_id("a", "ofb", "country", code),
                "code": code,
                "name": name,
                "fifa": hit[0] if hit else None,
                "iso2": (flag or "").upper()[:2] or None,
                "confed": hit[1] if hit else None,
            }
        # Associações filiadas sem competição nas fontes: entram no relatório como cobertura zero.
        known_fifa = {a["fifa"] for a in self.assoc.values()}
        self.assoc_without = sorted(
            {(f, c, n) for n, (f, c, _) in ((n, v) for n, v in by_name.items()) if f and f not in known_fifa},
            key=lambda x: (x[1], x[0]),
        )
        self.national_team_names = {v[0]: k for k, v in by_name.items()}

    # ---------- competições ----------
    def load_competitions(self):
        self.comps = {}
        for code, name, cc, level in self.q("select code, name_en, country_code, level from competition"):
            self.comps[code] = {"code": code, "name": name, "country": cc, "level": level}
        for x in self.cfg.get("extraCompetitions", []):
            self.comps.setdefault(x["code"], {"code": x["code"], "name": x["name"], "country": x["country_code"], "level": x["level"]})
        for c in self.comps.values():
            cc = c["country"]
            c["id"] = stable_id("k", "comp", c["code"])
            c["continental"] = cc in PSEUDO
            c["confed"] = PSEUDO.get(cc) or (self.assoc.get(cc) or {}).get("confed")
            if c["code"].startswith(("UEFA", "CONMEBOL", "CAF", "AFC", "CONCACAF", "OFC")):
                c["confed"] = c["code"].split("-")[0]
                c["continental"] = True
            c["kind"] = "continental" if c["continental"] else ("cup" if c["level"] == 5 else "league")
            c["category"] = "masculino"
            c["annual"] = cc in self.annual

    # ---------- clubes ----------
    def load_clubs(self):
        rows = self.q(
            """select wikidata_qid, wikipedia_title, name_en, name_local, nickname, country_iso, country_code, city, stadium,
                      stadium_capacity, founded, colors_hex from club where has_squads or wikipedia_title in
                      (select distinct club from competition_club)"""
        )
        self.clubs = {}
        self.club_by_title = {}
        for qid, title, en, local, nick, iso, cc, city, stadium, cap, founded, colors in rows:
            if not title:
                continue
            cid = self.cid("wikidata", qid) if qid else self.cid("enwiki", title)
            name = local or en or title
            cols = [c.strip() for c in (colors or "").split("|") if re.match(r"^#[0-9A-Fa-f]{6}$", c.strip())]
            self.clubs[cid] = {
                "id": cid, "qid": qid, "title": title, "name": name, "nameEn": en, "short": short_name(name),
                "city": city, "stadium": stadium, "capacity": cap, "founded": (founded or "")[:4] or None,
                "colors": cols[:3], "country": cc, "iso2": iso,
                "aliases": sorted({norm(x) for x in (name, en, title, nick) if x}),
            }
            self.club_by_title[title] = cid
        # Apelidos vindos dos resultados (nome publicado → página do clube), conferidos pela OFB.
        self.alias_index = defaultdict(set)
        for c in self.clubs.values():
            for a in c["aliases"]:
                self.alias_index[(c["iso2"], a)].add(c["id"])
        for hn, hc in self.q("select distinct home_name, home_club from match where home_club is not null and home_name is not null"):
            cid = self.club_by_title.get(hc)
            if cid:
                self.alias_index[(self.clubs[cid]["iso2"], norm(hn))].add(cid)

    def match_name(self, iso2: str, name: str, decisions: dict):
        """Liga um nome do openfootball a um clube conhecido. Nunca une só pelo nome sem país."""
        key = f"{iso2}|{name}"
        if key in decisions:
            d = decisions[key]
            return (d or None), "decisão revisada"
        n = norm(name)
        variants = [n, re.sub(r"\s[a-z]{2}$", "", n), re.sub(r"^(ec|fc|sc|ac|cr|se|ca|cd|club)\s", "", n), re.sub(r"\s(fc|sc|ec|ac)$", "", n)]
        cands = set()
        for v in variants:
            cands |= self.alias_index.get((iso2, v), set())
            if cands:
                break
        if len(cands) == 1:
            return next(iter(cands)), "apelido verificado"
        # Prefixo único dentro do país (ex.: "Goiás GO" → "Goiás Esporte Clube").
        base = variants[1]
        pref = {c["id"] for c in self.clubs.values() if c["iso2"] == iso2 and any(a == base or a.startswith(base + " ") for a in c["aliases"])}
        if len(pref) == 1:
            return next(iter(pref)), "prefixo único no país"
        self.conflicts.append({"kind": "club", "source": "openfootball", "key": key, "candidates": sorted(cands or pref), "reason": "sem candidato único: criada identidade própria da fonte" if not (cands or pref) else "homônimos no mesmo país"})
        return None, "sem correspondência"

    # ---------- elencos ----------
    def load_people(self):
        self.birth = {q: b for q, b, p in self.q("select player_qid, birth_date, precision from birth where precision = 11")}
        self.rating = {q: (r, a, g) for q, r, a, g in self.q("select player_qid, rating, apps, goals from player_rating")}
        self.value = {}
        for q, season, vi, eur in self.q("select player_qid, season, value_index, value_eur from player_value"):
            self.value[(q, season.replace("–", "/"))] = (vi, eur)
        self.foot = {}

    def squads_for(self, season: str):
        """Elencos de uma temporada da OFB, com cada pessoa em um único clube de atuação."""
        rows = self.q(
            """select club, competition, player, player_qid, shirt_number, position, nat_flag, stint, stint_date,
                      source_title, source_revid from squad where season = ? order by club, coalesce(shirt_number, 999), player""",
            season,
        )
        by_person = defaultdict(list)
        for r in rows:
            key = r[3] or f"name:{r[0]}:{r[2]}"
            by_person[key].append(r)
        out = defaultdict(list)
        for key, rs in by_person.items():
            pick = rs
            if len(rs) > 1:
                active = [r for r in rs if r[7] != "left_mid"]
                loan = [r for r in active if r[7] == "loan_in"]
                arr = [r for r in active if r[7] == "arrived_mid"]
                if loan:
                    pick = [loan[0]] + [r for r in rs if r[7] == "left_mid"]
                    self.resolved_dupes += 1
                elif arr:
                    pick = [arr[0]] + [r for r in rs if r[7] == "left_mid"]
                    self.resolved_dupes += 1
                elif len(active) > 1:
                    active.sort(key=lambda r: -(r[10] or 0))
                    pick = [active[0]] + [r for r in rs if r[7] == "left_mid"]
                    self.conflicts.append({"kind": "player", "source": "ofb", "key": f"{season}|{key}", "candidates": sorted({self.club_by_title.get(r[0], r[0]) for r in active}), "reason": "listado como ativo em mais de um clube; mantido o da página mais recente"})
            for r in pick:
                out[r[0]].append(r)
        return out

    def player(self, r, season: str, start_year: int, ref_date: str, opening: bool, club_skill: float | None):
        club, comp, name, qid, num, pos, nat, stint, sdate, stitle, srev = r
        flags = ""
        p = POS.get(pos or "")
        if not p:
            p = "M"
            flags += "p"
        age = None
        b = self.birth.get(qid) if qid else None
        if b:
            try:
                y, m, d = map(int, b[:10].split("-"))
                ry, rm, rd = map(int, ref_date.split("-"))
                age = ry - y - ((rm, rd) < (m, d))
            except ValueError:
                age = None
        if age is None or not 15 <= age <= 45:
            age = 25 + hash_int(qid or name) % 6
            flags += "a"
        s1 = s2 = None
        val = self.value.get((qid, season)) if qid else None
        if val and val[0] is not None:
            s1 = 56 + val[0] * 0.36
        rt = self.rating.get(qid) if qid else None
        if rt and rt[0] is not None:
            s2 = 50 + (rt[0] - 45) * 0.8
        known = [x for x in (s1, s2) if x is not None]
        if known:
            skill = sum(known) / len(known)
            # Veteranos e garotos: índice de carreira superestima ou subestima a fase atual.
            if age >= 33:
                skill -= (age - 32) * 1.2
            elif age <= 20:
                skill -= (21 - age) * 1.5
        else:
            skill = (club_skill or 62) - 3 + (hash_int(qid or name, "s") % 5)
            flags += "e"
        skill = int(max(48, min(94, round(skill))))
        att = [b + (hash_int(qid or name, k) % 9) - 4 for k, b in enumerate(BIAS[p])]
        if rt and rt[1] and rt[2] is not None and rt[1] >= 10 and p != "G":
            ratio = rt[2] / rt[1]
            att[0] += int(round(max(-4, min(8, (ratio - {"D": 0.03, "M": 0.12, "A": 0.35}[p]) * 25))))
        pid = self.pid("wikidata", qid) if qid else self.pid("ofb-name", f"{season}|{club}|{name}")
        if stint == "loan_in":
            flags += "l"
        if not qid:
            flags += "u"
        return [pid, name, p, age, skill, num if isinstance(num, int) and 0 < num < 100 else None, flags, (nat or "")[:6], att]

    # ---------- edições ----------
    def rules_for(self, comp: str, start_year: int):
        for r in self.cfg["rules"]:
            if r["competition"] == comp and r["from"] <= start_year <= r["to"]:
                return r
        return None

    def build(self, filters=None):
        self.load_associations()
        self.load_competitions()
        self.load_clubs()
        self.load_people()
        decisions = {}
        try:
            import csv

            from .common import CONFIG

            with open(CONFIG / "mappings" / "club_decisions.csv", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    decisions[row["key"]] = row["club_id"]
        except FileNotFoundError:
            pass
        seasons = {s: v for s, v in self.manifest["seasons"].items()}
        open_season = next((s for s, v in seasons.items() if v["status"] == "open"), None)
        cs_rows = self.q("select season, competition, club, players from club_season")
        cc_rows = self.q("select season, competition, club from competition_club")
        match_rows = self.q("select competition, season, home_club, away_club, ft_home, ft_away, match_date from match")
        self.editions = {}
        members = defaultdict(set)
        for season, comp, club, n in cs_rows:
            members[(comp, season)].add(club)
        for season, comp, club in cc_rows:
            members[(comp, season)].add(club)
        mt = defaultdict(list)
        for comp, season, h, a, x, y, d in match_rows:
            sy = int(season[:4])
            mt[(comp, sy)].append((h, a, x, y, str(d) if d else None))
        # Edições da OFB (ligas e copas continentais com participantes).
        for (comp, season), clubs in sorted(members.items()):
            sy = int(season[:4])
            c = self.comps.get(comp)
            if not c:
                self.rejected["edição sem competição"] += 1
                continue
            self.add_edition(c, sy, season, sorted(self.club_by_title[t] for t in clubs if t in self.club_by_title), "ofb", mt.get((comp, sy)), season == open_season)
        # Edições do openfootball que a OFB não cobre (ex.: Série B, League One).
        for ed in self.of:
            c = self.comps.get(ed["competition"])
            if not c:
                continue
            sy = int(ed["season"][:4])
            key = (c["code"], sy)
            if key in self.editions:
                self.editions[key]["sources"].append("openfootball")
                self.check_participants(self.editions[key], ed)
                continue
            iso2 = (self.assoc.get(c["country"]) or {}).get("iso2") or ("GB" if c["country"] == "ENG" else None)
            ids = []
            names = sorted({m["home"] for m in ed["matches"] if m["home"]} | {m["away"] for m in ed["matches"] if m["away"]})
            for nm in names:
                cid, how = self.match_name(iso2, nm, decisions)
                if not cid:
                    cid = self.cid("openfootball", f"{c['country']}:{nm}")
                    self.clubs.setdefault(cid, {"id": cid, "qid": None, "title": None, "name": nm, "nameEn": nm, "short": short_name(nm), "city": None, "stadium": None, "capacity": None, "founded": None, "colors": [], "country": c["country"], "iso2": iso2, "aliases": [norm(nm)]})
                ids.append(cid)
            games = [(m["home"], m["away"], (m["ft"] or [None, None])[0], (m["ft"] or [None, None])[1], m["date"]) for m in ed["matches"] if m["home"] and m["away"]]
            sid = {nm: i for nm, i in zip(names, ids)}
            games = [(sid.get(h), sid.get(a), x, y, d) for h, a, x, y, d in games]
            self.add_edition(c, sy, f"{sy}/{str(sy + 1)[-2:]}", sorted(set(ids)), "openfootball", games, False, ids_are_ids=True)
        if filters:
            self.editions = {k: v for k, v in self.editions.items() if filters(v)}
        sizes = defaultdict(Counter)
        for e in self.editions.values():
            sizes[e["competition"]][len(e["clubs"])] += 1
        self.size_mode = {k: v.most_common(1)[0][0] for k, v in sizes.items()}
        for e in self.editions.values():
            self.classify(e)
        return self

    def check_participants(self, e, ed):
        n = len({m["home"] for m in ed["matches"]} | {m["away"] for m in ed["matches"]})
        if n and n != len(e["clubs"]):
            e["notes"].append(f"openfootball lista {n} clubes nos jogos e a OFB {len(e['clubs'])}")

    def add_edition(self, c, sy, season, clubs, source, games, is_open, ids_are_ids=False):
        label = edition_label(sy, c["annual"])
        played, fixtures = [], []
        for h, a, x, y, d in games or []:
            hi = h if ids_are_ids else self.club_by_title.get(h)
            ai = a if ids_are_ids else self.club_by_title.get(a)
            if not (hi and ai):
                continue
            fixtures.append((hi, ai))
            if x is not None and y is not None:
                played.append((hi, ai, x, y))
        e = {
            "id": stable_id("e", c["code"], label),
            "competition": c["code"], "label": label, "season": season, "startYear": sy,
            "clubs": clubs, "sources": [source], "games": played, "fixtures": fixtures, "open": is_open, "notes": [],
        }
        self.editions[(c["code"], sy)] = e

    def format_check(self, e):
        """Confere o formato pelo calendário: ida e volta, turno único, fases extras ou parcial."""
        n = len(e["clubs"])
        fx = e["fixtures"]
        if not fx:
            return "none"
        ordered = Counter(fx)
        pairs = Counter(tuple(sorted(p)) for p in fx)
        teams = {t for p in fx for t in p}
        if teams == set(e["clubs"]) and len(fx) == n * (n - 1) and max(ordered.values()) == 1:
            return "double"
        if teams == set(e["clubs"]) and len(fx) == n * (n - 1) // 2 and max(pairs.values()) == 1 and not e["open"]:
            return "single"
        if max(pairs.values()) > 2:
            return "extra"
        if not e["open"] and len(fx) < n * (n - 1) * 0.9:
            return "irregular"
        return "partial"

    def classify(self, e):
        c = self.comps[e["competition"]]
        reasons, approx = [], []
        e["reasons"], e["approximations"] = reasons, approx
        e["squadStats"] = {"confirmed": 0, "playable": 0, "missing": 0}
        e["situation"] = None
        if c["kind"] == "cup":
            e["situation"] = "consulta"
            reasons.append("copa nacional: a fonte só traz vencedores ou jogos parciais, sem chave completa por edição")
            return
        if c["kind"] == "continental":
            e["situation"] = "consulta"
            reasons.append("formato continental (fase de liga, grupos ou chaves com vagas de várias associações) ainda não suportado pelo motor; participantes disponíveis para consulta")
            return
        rule = self.rules_for(c["code"], e["startYear"])
        n = len(e["clubs"])
        fmt = self.format_check(e)
        e["formatCheck"] = fmt
        unsupported = self.cfg.get("unsupportedFormats", {}).get(c["code"])
        if unsupported and not rule:
            e["situation"] = "consulta"
            reasons.append(f"formato da liga ainda não suportado: {unsupported}")
            return
        if fmt in ("extra", "irregular") and not rule:
            e["situation"] = "consulta"
            reasons.append("o calendário da fonte mostra fases adicionais ou turno irregular; formato não suportado sem regulamento cadastrado")
            return
        teams_in = {t for p in e["fixtures"] for t in p}
        if teams_in and not teams_in <= set(e["clubs"]):
            e["situation"] = "consulta"
            reasons.append("clubes no calendário que não constam na lista de participantes")
            return
        if rule:
            expected = rule["teams"]
        elif fmt in ("double", "single"):
            expected = n
        elif n >= 8 and "ofb" in e["sources"] and fmt in ("partial", "none"):
            expected = None
        else:
            expected = None
        e["expected"] = expected
        if expected is not None and n != expected:
            e["situation"] = "consulta"
            reasons.append(f"participantes incompletos: {n} clubes na fonte, {expected} esperados")
            return
        if expected is None:
            stable = n == self.size_mode.get(c["code"]) and fmt == "none"
            if not (n >= 8 and "ofb" in e["sources"] and (fmt == "partial" or stable)):
                e["situation"] = "consulta"
                reasons.append(f"participantes não conferidos: {n} clubes na fonte, total oficial desconhecido" + (" e calendário ausente" if fmt == "none" else ""))
                return
            approx.append("participantes pela lista da fonte, sem total oficial cadastrado (" + ("calendário parcial compatível" if fmt == "partial" else "sem calendário; mesmo número de clubes das demais edições") + ")")
        if rule:
            e["rule"] = {k: v for k, v in rule.items() if k not in ("from", "to")}
            if not rule.get("verified"):
                approx.append("regulamento sem fonte conferida")
            approx.extend(rule.get("approximations", []))
            if rule.get("promotionPlayoff") or rule.get("relegationPlayoff"):
                approx.append("playoff de acesso ou descenso simulado automaticamente, sem partida jogável")
        else:
            legs = 1 if fmt == "single" else 2
            e["rule"] = {"competition": c["code"], "format": "league", "teams": n, "legs": legs, "tiebreak": ["points", "gd", "gf", "lot"], "relegated": 0, "inferred": True}
            how = {"double": "ida e volta conferido pelo calendário completo", "single": "turno único conferido pelo calendário completo", "partial": "ida e volta presumido (calendário parcial)", "none": "ida e volta presumido (sem calendário na fonte)"}[fmt]
            approx.append(f"regulamento não cadastrado: pontos corridos, {how}; desempate genérico por pontos, saldo e gols; sem acesso e descenso")
        if "ofb" not in e["sources"]:
            e["needsGenerated"] = True
            e["squadStats"]["missing"] = n
            approx.append("sem elencos na fonte: atletas gerados para todos os clubes")
            e["situation"] = "complementos"
            return
        e["needsGenerated"] = False


def short_name(name: str) -> str:
    words = [w for w in re.split(r"[\s\-]+", name or "") if w and w.lower() not in {"fc", "cf", "sc", "ec", "ac", "afc", "cd", "club", "clube", "de", "do", "da", "futebol", "football", "esporte", "sport", "regatas"}]
    return (" ".join(words[:2]) or name or "?")[:18]
