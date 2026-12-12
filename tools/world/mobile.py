"""Prepare a private one-file import without changing the source packs."""
import base64
import hashlib
import json
from pathlib import Path
from .common import DIST


def bundle(folder):
    raw = (folder / "manifest.json").read_bytes()
    manifest = json.loads(raw)
    files = {"manifest.json": raw}
    for entry in [manifest["index"], *manifest["packs"]]:
        path = (folder / entry["path"]).resolve()
        if not path.is_relative_to(folder.resolve()) or path.name in files:
            raise ValueError("Nome duplicado ou caminho inválido")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError(path.name)
        files[path.name] = data
    return {"format": "odc-mobile-1", "files": {
        name: base64.b64encode(data).decode("ascii") for name, data in files.items()
    }}


if __name__ == "__main__":
    root = DIST
    folder = root / json.loads((root / "current.json").read_text())["path"]
    out = root / "Onze-Mundial.odc.json"
    out.write_text(json.dumps(bundle(folder), separators=(",", ":")))
    print(out)
