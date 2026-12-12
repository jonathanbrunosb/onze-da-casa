"""Escudos oficiais para a base pública: casa os clubes da base com os repositórios de escudos.

Uso: python -m tools.world.crests --repos /caminho/dos/clones [--base public/world/base] [--out public/world/crests]

Repositórios esperados dentro de --repos (clones rasos):
  JoseArroyave_football-logos      SVG por país (preferido: vetorial)
  luukhopman_football-logos        PNG 139x181 por liga europeia
  Lobobinho_Escudos-dos-Clubes-do-Brasileirao-2026   PNG da Série A 2026

Saída: um arquivo por clube, nomeado pelo id da base (sem nome de clube no caminho),
e index.json {id: arquivo}. SVGs passam pelo mesmo filtro de segurança do jogo.
Publicação por decisão do responsável (12/12/2026); escudos são marcas dos clubes.
"""
import argparse
import difflib
import glob
import gzip
import json
import re
import shutil
import unicodedata
from pathlib import Path

ISO = {
    "ENG": "england", "ESP": "spain", "ITA": "italy", "FRA": "france", "DEU": "germany", "BRA": "brazil",
    "SRB": "serbia", "TUR": "turkey", "RUS": "russia", "ROU": "romania", "POL": "poland", "DZA": "algeria",
    "BGR": "bulgaria", "BLR": "belarus", "UKR": "ukraine", "MKD": "north-macedonia", "PRT": "portugal",
    "ZAF": "south-africa", "CHN": "china", "WAL": "wales", "EGY": "egypt", "MAR": "morocco", "SWE": "sweden",
    "VNM": "vietnam", "JPN": "japan", "TUN": "tunisia", "CZE": "czech-republic", "LUX": "luxembourg",
    "BIH": "bosnia-and-herzegovina", "NLD": "netherlands", "FIN": "finland", "NOR": "norway", "AUT": "austria",
    "SVN": "slovenia", "CHL": "chile", "LTU": "lithuania", "LVA": "latvia", "HUN": "hungary", "SVK": "slovakia",
    "AZE": "azerbaijan", "ALB": "albania", "MDA": "moldova", "GEO": "georgia", "ARE": "uae", "MLT": "malta",
    "KAZ": "kazakhstan", "SAU": "saudi-arabia", "EST": "estonia", "KOR": "south-korea", "ISL": "iceland",
    "IRL": "republic-of-ireland", "NIR": "northern-ireland", "HRV": "croatia", "QAT": "qatar", "AND": "andorra",
    "XKS": "kosovo", "ARM": "armenia", "GIB": "gibraltar", "TZA": "tanzania", "SCO": "scotland", "BEL": "belgium",
    "CHE": "switzerland", "DNK": "denmark", "GRC": "greece", "CYP": "cyprus", "ISR": "israel", "ARG": "argentina",
    "MEX": "mexico", "USA": "usa", "URY": "uruguay", "COL": "colombia", "MNE": "montenegro", "FRO": "faroe-islands",
    "SMR": "san-marino", "LIE": "liechtenstein",
}
# Pastas de liga do luukhopman por país (prefixo antes de " - ").
LUUK = {"England": "ENG", "Spain": "ESP", "Italy": "ITA", "France": "FRA", "Germany": "DEU", "Portugal": "PRT",
        "Netherlands": "NLD", "Belgium": "BEL", "Austria": "AUT", "Switzerland": "CHE", "Scotland": "SCO",
        "Turkey": "TUR", "Greece": "GRC", "Denmark": "DNK", "Sweden": "SWE", "Norway": "NOR", "Poland": "POL",
        "Czech Republic": "CZE", "Croatia": "HRV", "Serbia": "SRB", "Romania": "ROU", "Bulgaria": "BGR",
        "Hungary": "HUN", "Ukraine": "UKR", "Russia": "RUS", "Cyprus": "CYP", "Israel": "ISR", "Slovakia": "SVK",
        "Slovenia": "SVN"}
STOP = set("fc cf sc ac afc cd ud sd ca club clube futebol football fk nk sk ks kf fsv vfb vfl sv tsv bk if ik "
           "de da do del la le the and e y 1 calcio associacao futbol klub nogometni nogometno drustvo nd ns pfc ofc mfk dfk "
           "cau lac bo bong da f c".split())
SAFE = re.compile(r"<script|<foreignObject|javascript:|on[a-z]+\s*=|<iframe|<embed|<object", re.I)
REMOTE = re.compile(r"(href|src)\s*=\s*[\"'](?!#|data:image/(png|jpeg|webp);base64,)", re.I)


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(w for w in s.split() if w not in STOP) or s.strip()


def svg_ok(path):
    t = Path(path).read_text(errors="ignore")
    if len(t) > 200000 or not re.match(r"\s*(<\?xml[^>]*>\s*)?(<!--.*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]", t, re.S):
        return False
    return not SAFE.search(t) and not REMOTE.search(t) and not re.search(r"url\(\s*[\"']?(?!#)", t)


def candidates(repos):
    """{país ISO3: [(nome normalizado, caminho, prioridade)]}"""
    out = {}
    ja = Path(repos, "JoseArroyave_football-logos", "logos")
    inv = {v: k for k, v in ISO.items()}
    for d in ja.iterdir() if ja.exists() else []:
        if d.name in inv:
            for f in d.glob("*.svg"):
                if svg_ok(f):
                    out.setdefault(inv[d.name], []).append((norm(f.stem.replace("_", " ")), f, 0))
    lu = Path(repos, "luukhopman_football-logos", "logos")
    for d in lu.iterdir() if lu.exists() else []:
        c = LUUK.get(d.name.split(" - ")[0])
        if c:
            for f in d.glob("*.png"):
                out.setdefault(c, []).append((norm(f.stem), f, 1))
    lb = Path(repos, "Lobobinho_Escudos-dos-Clubes-do-Brasileirao-2026")
    for f in lb.glob("*.png") if lb.exists() else []:
        if "Brasileir" not in f.stem:
            out.setdefault("BRA", []).append((norm(f.stem), f, 2))
    return out


# Pares conferidos à mão e recusados: o escudo achado é de outro clube.
DENY = {("UKR", "FC Desna Chernihiv"), ("PRT", "Clube de Futebol União")}

# Palavras que acompanham o nome sem mudar o clube (cidade, sigla de estado, ano).
GENERIC = set("city town united utd county athletic atletico afc b ii".split())


# Palavras de abertura de nome jurídico ("Real Club Deportivo Mallorca" começa em "Mallorca").
LEAD = set("real deportivo deportiva sociedad union unione uniao sportiva sport sporting us as ss lr cd ud sd "
           "grupo desportivo desportiva jk tj gks fsc skn pofc fo zp sport asociacion agrupacion associacao "
           "atletica social y deportes cultural esporte".split())


def lead_strip(k):
    w = k.split()
    while len(w) > 1 and (w[0] in LEAD or len(w[0]) <= 2):
        w.pop(0)
    return w


def extra_ok(words, city=""):
    town = set(norm(city or "").split())
    return all(w in GENERIC or w in town or w.isdigit() or len(w) <= 2 for w in words)


def score(name, short, n, common=None, city=""):
    """2 = nome igual; 0.9 a 0.99 = um nome contém o outro; senão a semelhança do texto.

    Logo com nome menor que o do clube ("Atalanta" para "Atalanta Bergamasca") vale quando
    as palavras do logo não se repetem em outro clube do país (common). Logo com nome maior
    ("Vitória de Guimarães" para "Vitória") só vale se a sobra for genérica ("City", "PA")."""
    keys = {norm(name), norm(short or name)}
    if n in keys:
        return 2.0
    best = difflib.SequenceMatcher(None, n, norm(name)).ratio()
    best = best if best >= 0.92 else 0
    tn = set(n.split())
    for k in keys:
        tk = set(k.split())
        if not tn or not tk or tn == tk:
            continue
        head = lead_strip(k)[: len(tn)]
        if tn < tk and (set(head) == tn or (len(tn) >= 2 and all(common.get(w, 0) <= 1 for w in tn) if common else False)):
            best = max(best, 0.9 + 0.09 * len(tn) / len(tk))
        elif len(tn) == 1 and common and common.get(next(iter(tn)), 0) == 1 and k.split()[-1] in tn:
            best = max(best, 0.9)  # "Benfica" para "Sport Lisboa e Benfica": última palavra, única no país
        elif tk < tn and extra_ok(tn - tk, city):
            best = max(best, 0.9 + 0.09 * len(tk) / len(tn))
    return best


def assign(clubs, cands, cut=0.9):
    """Casa clubes e arquivos, melhor nota primeiro; cada arquivo serve um clube só,
    salvo quando o nome é igual (time B com o mesmo nome curto, por exemplo)."""
    words = {}
    for name, short, cc, _ in clubs.values():
        for w in set(norm(name).split()) | set(norm(short or name).split()):
            words[(cc, w)] = words.get((cc, w), 0) + 1
    pairs = []
    for cid, (name, short, cc, city) in clubs.items():
        if (cc, name) in DENY:
            continue
        common = {w: c for (c2, w), c in words.items() if c2 == cc}
        for n, f, pr in cands.get(cc, []):
            sc = score(name, short, n, common, city)
            if sc >= cut:
                pairs.append((sc, -pr, cid, f, (cc, n)))
    pairs.sort(key=lambda x: (-x[0], -x[1], x[2], str(x[3])))
    got, used = {}, {}
    # O mesmo escudo pode vir de dois repositórios: conta como um só (país + nome).
    for sc, _, cid, f, key in pairs:
        if cid in got or (key in used and sc < 2.0):
            continue
        got[cid] = (sc, f)
        used.setdefault(key, sc)
    return got


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repos", required=True)
    ap.add_argument("--base", default="public/world/base")
    ap.add_argument("--out", default="public/world/crests")
    a = ap.parse_args()
    clubs = {}
    for f in sorted(glob.glob(f"{a.base}/packs/*.odcpack.json.gz")):
        for ed in json.load(gzip.open(f))["editions"].values():
            cc = ed["competition"].get("country")
            for c in ed["clubs"]:
                clubs.setdefault(c["id"], (c["name"], c.get("short"), cc, c.get("city") or ""))
    cands = candidates(a.repos)
    out = Path(a.out)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    index = {}
    for cid, (sc, src) in sorted(assign(clubs, cands).items()):
        dst = out / f"{cid}{src.suffix.lower()}"
        shutil.copyfile(src, dst)
        index[cid] = dst.name
    (out / "index.json").write_text(json.dumps(index, separators=(",", ":"), sort_keys=True))
    size = sum(p.stat().st_size for p in out.iterdir())
    print(json.dumps({"clubs": len(clubs), "withCrest": len(index), "sizeMB": round(size / 1e6, 1)}))


if __name__ == "__main__":
    main()
