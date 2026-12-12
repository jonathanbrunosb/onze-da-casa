"""Utilidades comuns: caminhos, hashes, HTTP com espera progressiva, extração segura."""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "config" / "world"
DATA = Path(os.environ.get("ODC_WORLD_DATA", ROOT / "data"))
RAW = DATA / "raw"
STAGING = DATA / "staging"
DIST = Path(os.environ.get("ODC_WORLD_DIST", ROOT / "dist" / "world"))
REPORTS = ROOT / "reports" / "world"
LOCAL_REPORTS = DATA / "reports-local"
PUBLIC = ROOT / "public" / "world"

SCHEMA_VERSION = 1
UA = "OnzeDaCasa-world-pipeline/1.0 (+https://github.com/jonathanbrunosb/onze-da-casa)"

MAX_ARCHIVE = 400 * 1024 * 1024  # 400 MB por arquivo baixado
MAX_MEMBER = 200 * 1024 * 1024  # 200 MB por arquivo extraído
MAX_MEMBERS = 5000
SAFE_SUFFIXES = {".parquet", ".json", ".md", ".csv", ".toml", ".txt"}


def log(*a):
    print("[world]", *a, flush=True)


def load_json(path: Path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def dump_json(path: Path, data, *, compact=False) -> bytes:
    """Grava JSON de forma reproduzível (chaves ordenadas) e atômica."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        raw = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    else:
        raw = json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2)
    raw_b = (raw + "\n").encode("utf-8")
    atomic_write(path, raw_b)
    return raw_b


def atomic_write(path: Path, data: bytes):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    os.fchmod(fd, 0o644)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def stable_id(prefix: str, *parts: str) -> str:
    """ID interno estável: independe da ordem de importação."""
    h = hashlib.sha1("\x1f".join(parts).encode("utf-8")).hexdigest()
    return prefix + h[:12]


def norm(text: str | None) -> str:
    """Forma normalizada só para busca e correspondência (o original é preservado)."""
    if not text:
        return ""
    t = unicodedata.normalize("NFKD", text)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    out = []
    for c in t:
        out.append(c if c.isalnum() else " ")
    return " ".join("".join(out).split())


def http_get(url: str, dest: Path | None = None, *, timeout=60, retries=5, max_bytes=MAX_ARCHIVE, headers=None):
    """GET com tempo máximo, espera progressiva, HTTP 429 e retomada por Range."""
    hdr = {"User-Agent": UA, **(headers or {})}
    for attempt in range(retries):
        try:
            h = dict(hdr)
            part = None
            if dest is not None:
                part = Path(str(dest) + ".part")
                if part.exists():
                    h["Range"] = f"bytes={part.stat().st_size}-"
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if dest is None:
                    data = r.read(max_bytes + 1)
                    if len(data) > max_bytes:
                        raise ValueError("resposta maior que o limite")
                    return data
                mode = "ab" if r.status == 206 else "wb"
                size = part.stat().st_size if (part.exists() and mode == "ab") else 0
                with open(part, mode) as f:
                    while True:
                        chunk = r.read(1 << 20)
                        if not chunk:
                            break
                        size += len(chunk)
                        if size > max_bytes:
                            raise ValueError("download maior que o limite de segurança")
                        f.write(chunk)
                os.replace(part, dest)
                return dest
        except urllib.error.HTTPError as e:
            if e.code == 416 and part is not None and part.exists():
                os.replace(part, dest)
                return dest
            if e.code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                wait = int(e.headers.get("Retry-After") or 0) or 2 ** (attempt + 1)
                log(f"HTTP {e.code} em {url}; nova tentativa em {wait}s")
                time.sleep(min(wait, 120))
                continue
            raise
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt < retries - 1:
                wait = 2 ** (attempt + 1)
                log(f"falha de rede ({e}); nova tentativa em {wait}s")
                time.sleep(wait)
                continue
            raise
    raise RuntimeError("tentativas esgotadas: " + url)


def git_ls_remote(url: str) -> dict[str, str]:
    out = subprocess.run(["git", "ls-remote", url], capture_output=True, text=True, timeout=120, check=True).stdout
    refs = {}
    for line in out.splitlines():
        sha, ref = line.split("\t")
        refs[ref] = sha
    return refs


def git_checkout(url: str, dest: Path, commit: str | None = None):
    """Clona raso (ou atualiza) e fixa no commit pedido. Sem LFS, sem hooks, sem submódulos."""
    env = {**os.environ, "GIT_LFS_SKIP_SMUDGE": "1", "GIT_TERMINAL_PROMPT": "0"}
    if not (dest / ".git").exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "-c", "core.hooksPath=/dev/null", "clone", "-q", "--depth", "1", url, str(dest)], check=True, env=env, timeout=900)
    if commit:
        have = subprocess.run(["git", "-C", str(dest), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        if have != commit:
            subprocess.run(["git", "-C", str(dest), "fetch", "-q", "--depth", "1", "origin", commit], check=True, env=env, timeout=900)
            subprocess.run(["git", "-C", str(dest), "-c", "core.hooksPath=/dev/null", "checkout", "-q", commit], check=True, env=env)
    return subprocess.run(["git", "-C", str(dest), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()


def safe_extract(archive: Path, dest: Path) -> list[str]:
    """Extrai um .tar.gz rejeitando links, caminhos absolutos/relativos para fora,
    tipos de arquivo inesperados e tamanhos acima do limite. Extrai numa pasta
    temporária e só então move para o destino."""
    dest = Path(dest)
    names = []
    tmp = Path(tempfile.mkdtemp(prefix="odc-extract-", dir=dest.parent if dest.parent.exists() else None))
    try:
        with tarfile.open(archive, "r:gz") as t:
            members = t.getmembers()
            if len(members) > MAX_MEMBERS:
                raise ValueError("arquivo com membros demais")
            for m in members:
                p = Path(m.name)
                if m.issym() or m.islnk() or m.isdev() or m.isfifo():
                    raise ValueError(f"membro perigoso rejeitado: {m.name}")
                if p.is_absolute() or ".." in p.parts:
                    raise ValueError(f"caminho fora da pasta rejeitado: {m.name}")
                if m.isdir():
                    continue
                if p.suffix.lower() not in SAFE_SUFFIXES:
                    raise ValueError(f"tipo de arquivo não esperado: {m.name}")
                if m.size > MAX_MEMBER:
                    raise ValueError(f"arquivo grande demais: {m.name}")
                names.append(m.name)
            t.extractall(tmp, members=[m for m in members if m.isfile()], filter="data")
        if dest.exists():
            shutil.rmtree(dest)
        os.replace(tmp, dest)
        return sorted(names)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp, ignore_errors=True)
