import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from tools.world.classic_import import convert


class Exports(unittest.TestCase):
    def test_csv(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base/"club.toml").write_text('name="Vale Lunar"\ncolors=["#ABCDEF"]')
            (base/"squad.csv").write_text("name,starter\nIvo,false\nCaio,true\n")
            result = convert("toml",[base])
            self.assertEqual(result["elenco"],["Caio","Ivo"])
            self.assertEqual(result["clubes"][0]["cor"],"#ABCDEF")
            with self.assertRaises(ValueError):
                convert("toml",[base,base])

    def test_api(self):
        with TemporaryDirectory() as tmp:
            file = Path(tmp)/"team.json"
            file.write_text(json.dumps({"response":[{"team":{"name":"Vale Lunar"},"players":[{"name":"Ivo"}]}]}))
            self.assertEqual(convert("api",[file])["elenco"],["Ivo"])
            file.write_text('{"errors":["limite"]}')
            with self.assertRaises(ValueError):
                convert("api",[file])
