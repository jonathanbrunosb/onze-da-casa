"""Adaptador do openfootball/football.json (CC0): calendários e resultados."""
from __future__ import annotations

import json
import re
from pathlib import Path

from .common import RAW, git_checkout, git_ls_remote

REPO = "https://github.com/openfootball/football.json"


def discover(src: dict) -> dict:
    refs = git_ls_remote(REPO)
    head = refs.get("HEAD")
    return {"available": bool(head), "latest": head, "pin": src.get("pin")}


def folder() -> Path:
    return RAW / "openfootball" / "football.json"


def sync(src: dict, commit: str, *, offline=False) -> dict:
    dest = folder()
    if offline:
        if not (dest / ".git").exists():
            raise RuntimeError("modo offline e openfootball não está no cache")
        import subprocess

        have = subprocess.run(["git", "-C", str(dest), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        return {"commit": have}
    return {"commit": git_checkout(REPO, dest, commit)}


FILE_RE = re.compile(r"^(?P<code>[a-z]+(?:\.[a-z0-9]+)?)\.json$")


def editions(aliases: dict) -> list[dict]:
    """Lista arquivos de liga/copa (ignora as variantes -full e .clubs)."""
    out = []
    for season_dir in sorted(p for p in folder().iterdir() if p.is_dir() and re.match(r"^\d{4}(-\d{2})?$", p.name)):
        for f in sorted(season_dir.glob("*.json")):
            m = FILE_RE.match(f.name)
            if not m or m["code"] not in aliases:
                continue
            raw = json.loads(f.read_text(encoding="utf-8"))
            matches = raw.get("matches") or []
            for r in raw.get("rounds") or []:
                matches += r.get("matches") or []
            out.append({
                "file": f"{season_dir.name}/{f.name}",
                "code": m["code"],
                "competition": aliases[m["code"]],
                "season": season_dir.name,
                "name": raw.get("name"),
                "matches": [
                    {
                        "round": x.get("round"),
                        "date": x.get("date"),
                        "home": x.get("team1"),
                        "away": x.get("team2"),
                        "ft": score_ft(x),
                        "group": x.get("group"),
                    }
                    for x in matches
                ],
            })
    return out


def score_ft(x):
    sc = x.get("score")
    if isinstance(sc, dict):
        return sc.get("ft")
    if isinstance(sc, list) and len(sc) == 2:
        return sc
    s1, s2 = x.get("score1"), x.get("score2")
    return [s1, s2] if s1 is not None and s2 is not None else None
