"""Convert authorized offline exports to the existing private Social pack format."""
import argparse
import base64
import csv
import json
import re
import tomllib
import unicodedata
from pathlib import Path

from .common import DIST


def label(raw):
    value = unicodedata.normalize("NFC", str(raw))
    value = "".join(c if c.isalnum() or c in ".-" else " " for c in value)
    value = " ".join(value.split())[:20].strip()
    if len(value) < 2:
        raise ValueError(f"Nome inválido para o editor: {raw!r}")
    return value


def read_team(path, source):
    if source == "toml":
        club = tomllib.loads((path / "club.toml").read_text("utf-8"))
        with (path / "squad.csv").open(encoding="utf-8-sig") as stream:
            rows = list(csv.DictReader(stream))
        rows.sort(key=lambda row: row.get("starter", "").lower() != "true")
        return club["name"], (club.get("colors") or [None])[0], [r["name"] for r in rows]
    if source == "api":
        payload = json.loads(path.read_text("utf-8"))
        if payload.get("errors") or len(payload["response"]) != 1:
            raise ValueError("Use uma resposta players/squads por clube.")
        team = payload["response"][0]
        return team["team"]["name"], None, [p["name"] for p in team["players"]]
    raise ValueError("Formato desconhecido")


def convert(source, paths, player_team=0, crests=None):
    if not 0 <= player_team < len(paths) <= 32:
        raise ValueError("Use de 1 a 32 clubes e uma posição válida para o elenco.")
    clubs, players = [], []
    for i, path in enumerate(paths):
        name, color, roster = read_team(path, source)
        item = {"nome":label(name)}
        if any(c["nome"].casefold() == item["nome"].casefold() for c in clubs):
            raise ValueError("Nomes coincidentes após abreviação. Revise as fontes.")
        if color and re.fullmatch(r"#[a-fA-F0-9]{6}",color):
            item["cor"] = color
        if crests:
            png = crests / f"{i+1}.png"
            if png.exists():
                data = png.read_bytes()
                if not data.startswith(b"\x89PNG\r\n\x1a\n") or len(data)>224000:
                    raise ValueError(f"Confira formato e tamanho de {png}")
                item["escudo"] = "data:image/png;base64,"+base64.b64encode(data).decode()
        clubs.append(item)
        if i == player_team:
            players = [label(p) for p in roster[:40]]
    return {"formato":"onze-da-casa-pacote/1","nome":"Importação local","clubes":clubs,"elenco":players}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",choices=["toml","api"])
    parser.add_argument("paths",type=Path,nargs="+")
    parser.add_argument("--elenco",type=int,default=1)
    parser.add_argument("--escudos",type=Path)
    args = parser.parse_args()
    payload = json.dumps(convert(args.source,args.paths,args.elenco-1,args.escudos),ensure_ascii=False)
    if len(payload.encode())>3000000:
        raise ValueError("Reduza os escudos para caber em 3 MB.")
    DIST.mkdir(parents=True,exist_ok=True)
    target = DIST / "Social-local.json"
    target.write_text(payload,encoding="utf-8")
    print(target)
