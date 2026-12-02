# Genera data/armas.json a partir de tools/armas_datos.py: resuelve cada título en la Wikipedia inglesa,
# busca su artículo en español y su imagen principal. Uso: python tools/armas.py (solo biblioteca estándar).
import json, os, sys, time, urllib.parse, urllib.request
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from armas_datos import S, P, NOTAS, GEN, TAGS, FAM
OUT = os.path.join(AQUI, "..", "data", "armas.json")
UA = {"User-Agent": "ORBIS-atlas-build/1.0 (https://github.com/orbis-atlas/orbis)"}

ids = [s[0] for s in S]
assert len(ids) == len(set(ids)), "ids repetidos"
for i in list(GEN) + list(FAM) + list(FAM.values()) + [x for l in TAGS.values() for x in l.split()]: assert i in ids, i
for p, l in P.items():
    for i in l.split():
        assert i in ids, (p, i)

info = {}
titles = [s[1] for s in S]
for k in range(0, len(titles), 40):
    lote = titles[k:k + 40]
    q = urllib.parse.urlencode({"action": "query", "format": "json", "redirects": 1, "titles": "|".join(lote),
        "prop": "langlinks|pageimages", "lllang": "es", "lllimit": 500, "piprop": "thumbnail|name", "pithumbsize": 480})
    j = json.load(urllib.request.urlopen(urllib.request.Request("https://en.wikipedia.org/w/api.php?" + q, headers=UA)))
    q_ = j["query"]
    mapa = {t: t for t in lote}
    for n in q_.get("normalized", []):
        for t, v in list(mapa.items()):
            if v == n["from"]: mapa[t] = n["to"]
    for r in q_.get("redirects", []):
        for t, v in list(mapa.items()):
            if v == r["from"]: mapa[t] = r["to"]
    pags = {p["title"]: p for p in q_["pages"].values()}
    for t in lote:
        p = pags.get(mapa[t])
        if not p or "missing" in p: info[t] = None; continue
        info[t] = {"we": p["title"], "w": (p.get("langlinks") or [{}])[0].get("*"),
                   "img": p.get("thumbnail", {}).get("source"), "imgf": p.get("pageimage")}
    time.sleep(1)

# segunda pasada: imagen del artículo en español cuando el inglés no tiene
pend = [(t, v["w"]) for t, v in info.items() if v and not v["img"] and v["w"]]
if pend:
    q = urllib.parse.urlencode({"action": "query", "format": "json", "redirects": 1, "titles": "|".join(w for _, w in pend), "prop": "pageimages", "piprop": "thumbnail|name", "pithumbsize": 480})
    j = json.load(urllib.request.urlopen(urllib.request.Request("https://es.wikipedia.org/w/api.php?" + q, headers=UA)))
    red = {r["from"]: r["to"] for r in j["query"].get("redirects", []) + j["query"].get("normalized", [])}
    pags = {p["title"]: p for p in j["query"]["pages"].values()}
    for t, w in pend:
        p = pags.get(red.get(w, w)) or {}
        if p.get("thumbnail"): info[t]["img"] = p["thumbnail"]["source"]; info[t]["imgf"] = p.get("pageimage")
faltan = [t for t, v in info.items() if v is None]
sin_img = [t for t, v in info.items() if v and not v["img"]]
print("faltan:", faltan)
print("sin imagen:", sin_img)
print("sin español:", [t for t, v in info.items() if v and not v["w"]])

CATS = {
 "tanque": {"n": "Carros de combate", "c": "#c98b4f"},
 "blindado": {"n": "Blindados", "c": "#b5a06a"},
 "artilleria": {"n": "Artillería y lanzacohetes", "c": "#e07b3f"},
 "avion": {"n": "Aviones", "c": "#6fa8dc"},
 "helicoptero": {"n": "Helicópteros", "c": "#7fb8b0"},
 "buque": {"n": "Buques de superficie", "c": "#5e8fd6"},
 "submarino": {"n": "Submarinos", "c": "#4f6fb5"},
 "misil": {"n": "Misiles", "c": "#e0503f"},
 "antiaerea": {"n": "Defensa antiaérea", "c": "#a98be0"},
 "dron": {"n": "Drones", "c": "#7fbf8f"},
}
# imágenes corregidas a mano cuando la principal del artículo no muestra el arma
FIJAS = {"b2": ("https://thumb.wikimedia.org/wikipedia/commons/thumb/4/47/B-2_Spirit_original.jpg/500px-B-2_Spirit_original.jpg", "B-2_Spirit_original.jpg")}
for (i, t, *_r) in S:
    if i in FIJAS and info.get(t): info[t]["img"], info[t]["imgf"] = FIJAS[i]
for v in info.values():
    if v and v.get("img"): v["img"] = v["img"].split("?")[0]
out = []
for (i, t, n, c, o, y, d) in S:
    v = info.get(t) or {}
    oid, _, on = o.partition("/")
    e = {"id": i, "n": n, "c": c, "o": oid or None, "y": y, "d": d, "w": v.get("w"), "we": v.get("we"), "img": v.get("img"), "imgf": v.get("imgf")}
    if on: e["on"] = on
    if i in GEN: e["gen"] = GEN[i]
    tg = [k for k, l in TAGS.items() if i in l.split()]
    if tg: e["tag"] = tg
    if i in FAM: e["base"] = FAM[i]
    out.append({k: x for k, x in e.items() if x is not None})
doc = {"fuente": "Inventarios aproximados a 2025 según The Military Balance (IISS), SIPRI y fuentes abiertas; imágenes de Wikimedia Commons con sus licencias.",
       "cats": CATS, "s": out, "p": {k: v.split() for k, v in P.items()}, "notas": NOTAS}
with open(OUT, "w", encoding="utf8") as f:
    f.write('{\n"fuente": ' + json.dumps(doc["fuente"], ensure_ascii=False) + ',\n"cats": ' + json.dumps(CATS, ensure_ascii=False) + ',\n"s": [\n')
    f.write(",\n".join(json.dumps(x, ensure_ascii=False) for x in out))
    f.write('\n],\n"p": {\n' + ",\n".join(f'"{k}": ' + json.dumps(v) for k, v in doc["p"].items()))
    f.write('\n},\n"notas": ' + json.dumps(NOTAS, ensure_ascii=False, indent=0) + "\n}\n")
json.load(open(OUT, encoding="utf8"))
print("ok", len(out), "sistemas,", len(P), "países")
