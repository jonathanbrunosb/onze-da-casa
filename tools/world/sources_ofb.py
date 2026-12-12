"""Adaptador da OpenFootballBase-Data: resolve a versão, baixa, verifica e extrai."""
from __future__ import annotations

import json
import re
from pathlib import Path

from .common import RAW, git_ls_remote, http_get, log, safe_extract, sha256_file

REPO = "https://github.com/florentfougeres/OpenFootballBase-Data"


def discover(src: dict) -> dict:
    refs = git_ls_remote(REPO)
    tags = sorted(
        {r.split("/")[-1].removesuffix("^{}") for r in refs if r.startswith("refs/tags/data-")},
        key=lambda t: [int(x) for x in re.findall(r"\d+", t)],
    )
    return {"available": bool(tags), "latest": tags[-1] if tags else None, "versions": tags[-5:], "pin": src.get("pin")}


def folder(tag: str) -> Path:
    return RAW / "ofb" / tag


def sync(src: dict, tag: str, *, offline=False) -> dict:
    base = folder(tag)
    base.mkdir(parents=True, exist_ok=True)
    archive = base / src["asset"]
    ext = base / "x"
    if not archive.exists():
        if offline:
            raise RuntimeError(f"modo offline e {archive} não está no cache")
        url = f"{REPO}/releases/download/{tag}/{src['asset']}"
        log("baixando", url)
        http_get(url, archive, timeout=120)
    digest = sha256_file(archive)
    marker = base / "extracted.sha256"
    have = marker.read_text().strip() if marker.exists() else ""
    if not (ext / "manifest.json").exists() or have != digest:
        log("extraindo com verificação de caminhos e tipos")
        safe_extract(archive, ext)
        marker.write_text(digest)
    problems = verify_manifest(ext)
    if problems:
        raise RuntimeError("manifesto da OFB não confere: " + "; ".join(problems[:5]))
    m = json.loads((ext / "manifest.json").read_text())
    return {"tag": tag, "archive": str(archive.relative_to(RAW)), "archiveSha256": digest, "schemaVersion": m.get("schema_version"), "generatedAt": m.get("generated_at"), "files": count_files(m)}


def manifest_files(m: dict):
    for name, t in (m.get("tables") or {}).items():
        yield name, t
    for season, s in (m.get("seasons") or {}).items():
        for name, t in (s.get("files") or {}).items():
            yield f"{name}:{season}", t


def count_files(m):
    return sum(1 for _ in manifest_files(m))


def verify_manifest(ext: Path) -> list[str]:
    m = json.loads((ext / "manifest.json").read_text())
    bad = []
    for name, t in manifest_files(m):
        p = ext / t["path"]
        if not p.exists():
            bad.append(f"{name}: arquivo ausente")
        elif sha256_file(p) != t["sha256"]:
            bad.append(f"{name}: SHA-256 diferente")
    return bad


def connect(tag: str):
    """Conexão DuckDB em memória com uma visão por tabela da release (leitura em lotes)."""
    import duckdb

    ext = folder(tag) / "x"
    m = json.loads((ext / "manifest.json").read_text())
    con = duckdb.connect()
    con.execute("SET threads TO 4")
    for name, t in (m.get("tables") or {}).items():
        con.execute(f"CREATE VIEW {name} AS SELECT * FROM read_parquet('{(ext / t['path']).as_posix()}')")
    for kind in ("squad", "club_season"):
        paths = [str(ext / s["files"][kind]["path"]) for s in m["seasons"].values() if kind in s.get("files", {})]
        con.execute(f"CREATE VIEW {kind} AS SELECT * FROM read_parquet({paths!r}, union_by_name=true)")
    return con, m
