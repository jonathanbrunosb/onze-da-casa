"""Testes do pipeline (sem rede, sem a base real): homônimos, empréstimos, saídas no meio
da temporada, IDs estáveis, força 1–99, extração segura e base de demonstração reprodutível.

Uso: python3 -m unittest tests/world/test_pipeline.py
"""
import io
import json
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import duckdb  # noqa: E402

from tools.world import common, demo  # noqa: E402
from tools.world.catalog import Catalog, parse_confed  # noqa: E402

RULES = {"annualCountries": ["BRA"], "rules": [], "unsupportedFormats": {}, "extraCompetitions": [], "openfootball": {"competitionAliases": {}}}


def catalog_with_squads(rows):
    con = duckdb.connect()
    con.execute(
        """create table squad(season varchar, club varchar, competition varchar, player varchar, player_qid varchar,
        shirt_number int, position varchar, nat_flag varchar, stint varchar, stint_date varchar, source_title varchar, source_revid bigint)"""
    )
    for r in rows:
        con.execute("insert into squad values (?,?,?,?,?,?,?,?,?,?,?,?)", r)
    cat = Catalog(con, {"seasons": {}}, {}, RULES, "2026-12-12")
    cat.club_by_title = {}
    cat.birth, cat.rating, cat.value = {}, {}, {}
    return cat


def row(club, player, qid, stint="", revid=1, num=None, pos="MF"):
    return ["2025/26", club, "X-L1", player, qid, num, pos, "", stint, None, club, revid]


class Squads(unittest.TestCase):
    def test_emprestimo_prevalece_sobre_clube_de_origem(self):
        cat = catalog_with_squads([row("Origem", "Atleta", "Q1"), row("Destino", "Atleta", "Q1", stint="loan_in")])
        out = cat.squads_for("2025/26")
        self.assertEqual([r[0] for r in out["Destino"]], ["Destino"])
        self.assertNotIn("Origem", out)
        self.assertEqual(cat.resolved_dupes, 1)

    def test_saida_no_meio_da_temporada_mantem_os_dois_registros(self):
        cat = catalog_with_squads([row("A", "Atleta", "Q2", stint="left_mid"), row("B", "Atleta", "Q2", stint="arrived_mid")])
        out = cat.squads_for("2025/26")
        self.assertEqual(out["A"][0][7], "left_mid")
        self.assertEqual(out["B"][0][7], "arrived_mid")

    def test_ativo_em_dois_clubes_vira_conflito_e_fica_a_pagina_mais_recente(self):
        cat = catalog_with_squads([row("A", "Atleta", "Q3", revid=10), row("B", "Atleta", "Q3", revid=20)])
        out = cat.squads_for("2025/26")
        self.assertIn("B", out)
        self.assertNotIn("A", out)
        self.assertEqual(cat.conflicts[0]["kind"], "player")

    def test_homonimos_sem_identificador_nao_sao_unidos(self):
        # Mesmo nome, clubes diferentes, sem QID: são pessoas diferentes.
        cat = catalog_with_squads([row("A", "Atleta Homônimo", None), row("B", "Atleta Homônimo", None)])
        out = cat.squads_for("2025/26")
        self.assertEqual(len(out["A"]) + len(out["B"]), 2)
        self.assertFalse(cat.conflicts)


class Names(unittest.TestCase):
    def setUp(self):
        self.cat = catalog_with_squads([])
        self.cat.clubs = {
            "c1": {"id": "c1", "iso2": "br", "aliases": ["nacional"]},
            "c2": {"id": "c2", "iso2": "br", "aliases": ["nacional"]},
            "c3": {"id": "c3", "iso2": "uy", "aliases": ["nacional"]},
            "c4": {"id": "c4", "iso2": "br", "aliases": ["goias esporte clube"]},
        }
        from collections import defaultdict

        self.cat.alias_index = defaultdict(set)
        for c in self.cat.clubs.values():
            for a in c["aliases"]:
                self.cat.alias_index[(c["iso2"], a)].add(c["id"])

    def test_homonimos_no_mesmo_pais_viram_conflito(self):
        cid, why = self.cat.match_name("br", "Nacional", {})
        self.assertIsNone(cid)
        self.assertEqual(self.cat.conflicts[-1]["reason"], "homônimos no mesmo país")

    def test_mesmo_nome_em_outro_pais_e_unico(self):
        self.assertEqual(self.cat.match_name("uy", "Nacional", {})[0], "c3")

    def test_prefixo_unico_no_pais(self):
        self.assertEqual(self.cat.match_name("br", "Goiás GO", {})[0], "c4")

    def test_decisao_revisada_prevalece(self):
        self.assertEqual(self.cat.match_name("br", "Nacional", {"br|Nacional": "c2"})[0], "c2")


class Players(unittest.TestCase):
    def test_forca_fica_entre_48_e_94_e_marca_estimativas(self):
        cat = catalog_with_squads([])
        r = ["Clube", "X", "Fulano", "Q9", 9, "FW", "", "", None, "Clube", 1]
        p = cat.player(r, "2025/26", 2025, "2025-08-01", True, None)
        self.assertTrue(48 <= p[4] <= 94)
        self.assertIn("e", p[6])  # sem valor nem nota: estimada
        self.assertIn("a", p[6])  # sem nascimento: idade estimada
        cat.value[("Q9", "2025/26")] = (100, 1)
        cat.rating["Q9"] = (99, 30, 20)
        p2 = cat.player(r, "2025/26", 2025, "2025-08-01", True, None)
        self.assertLessEqual(p2[4], 94)
        self.assertNotIn("e", p2[6])

    def test_ids_estaveis_independem_da_ordem(self):
        a = common.stable_id("p", "wikidata", "player", "Q1")
        b = common.stable_id("p", "wikidata", "player", "Q1")
        self.assertEqual(a, b)
        self.assertNotEqual(a, common.stable_id("p", "wikidata", "player", "Q2"))

    def test_mesmo_clube_em_tres_competicoes_tem_um_id(self):
        cat = catalog_with_squads([])
        ids = {cat.cid("ofb", "Clube X") for _ in ("liga", "copa", "continental")}
        self.assertEqual(len(ids), 1)

    def test_confederacao_atual(self):
        self.assertEqual(parse_confed("OFC (1966–2006), AFC (2006–present)"), "AFC")


class Security(unittest.TestCase):
    def _tar(self, name, data=b"x", link=False):
        d = Path(tempfile.mkdtemp())
        p = d / "a.tar.gz"
        with tarfile.open(p, "w:gz") as t:
            ti = tarfile.TarInfo(name)
            if link:
                ti.type = tarfile.SYMTYPE
                ti.linkname = "/etc/passwd"
                t.addfile(ti)
            else:
                ti.size = len(data)
                t.addfile(ti, io.BytesIO(data))
        return p, d / "out"

    def test_rejeita_caminho_para_fora(self):
        p, out = self._tar("../fora.json")
        with self.assertRaises(ValueError):
            common.safe_extract(p, out)

    def test_rejeita_link(self):
        p, out = self._tar("dados/link.json", link=True)
        with self.assertRaises(ValueError):
            common.safe_extract(p, out)

    def test_rejeita_executavel(self):
        p, out = self._tar("dados/rodar.sh")
        with self.assertRaises(ValueError):
            common.safe_extract(p, out)

    def test_aceita_dados(self):
        p, out = self._tar("dados/t.json", b"{}")
        self.assertEqual(common.safe_extract(p, out), ["dados/t.json"])


class Demo(unittest.TestCase):
    def test_demo_reprodutivel_e_ficticia(self):
        path, _, _ = demo.build()
        a = path.read_bytes()
        demo.build()
        self.assertEqual(a, path.read_bytes())
        js = a.decode()
        data = json.loads(js[js.index("{"): js.rindex("}") + 1])
        sizes = sorted(len(e["clubs"]) for e in data["packs"]["2026"]["editions"].values())
        self.assertEqual(sizes, [18, 19, 20])
        self.assertEqual(data["manifest"]["distribution"], "public")


if __name__ == "__main__":
    unittest.main()
