# Añade a data/armas.json la ficha técnica y las guerras de cada arma, sacadas de la tabla de datos (infobox)
# de su artículo en la Wikipedia inglesa, con los nombres de las guerras en español cuando existen.
# Uso: python tools/armas_fichas.py [caché.json]   (después de tools/armas.py; solo biblioteca estándar)
import json, os, re, sys, time, urllib.parse, urllib.request
AQUI = os.path.dirname(os.path.abspath(__file__))
RUTA = os.path.join(AQUI, "..", "data", "armas.json")
CACHE = sys.argv[1] if len(sys.argv) > 1 else None
sys.path.insert(0, AQUI)
from armas_datos import FT_FIX
UA = {"User-Agent": "ORBIS-atlas-build/1.0 (https://github.com/orbis-atlas/orbis)"}

def api(base, **p):
    p.update(format="json", formatversion=2)
    for intento in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(base + "?" + urllib.parse.urlencode(p), headers=UA), timeout=60))
        except Exception: time.sleep(3 * (intento + 1))
    raise SystemExit("Wikipedia no responde")

def textos(titulos, seccion0=True):
    r, n = {}, 40 if seccion0 else 10
    for k in range(0, len(titulos), n):
        p = dict(action="query", titles="|".join(titulos[k:k + n]), prop="revisions", rvprop="content", rvslots="main")
        if seccion0: p["rvsection"] = 0
        for pg in api("https://en.wikipedia.org/w/api.php", **p)["query"]["pages"]:
            r[pg["title"]] = pg.get("revisions", [{}])[0].get("slots", {}).get("main", {}).get("content", "")
        time.sleep(1)
    return r

def plantilla(s, ini):
    """Texto de la primera plantilla que empieza por ini, con las llaves equilibradas."""
    i = s.find(ini)
    if i < 0: return ""
    n, j = 0, i
    while j < len(s) - 1:
        if s[j:j + 2] == "{{": n += 1; j += 2; continue
        if s[j:j + 2] == "}}":
            n -= 1; j += 2
            if n == 0: return s[i:j]
            continue
        j += 1
    return s[i:]

# unidad -> (unidad métrica, factor)
UNID = {"t": ("t", 1), "tonnes": ("t", 1), "tonne": ("t", 1), "MT": ("t", 1), "LT": ("t", 1.016), "long tons": ("t", 1.016), "ST": ("t", .907), "short tons": ("t", .907),
        "kg": ("kg", 1), "lb": ("kg", .4536), "km/h": ("km/h", 1), "kmh": ("km/h", 1), "mph": ("km/h", 1.609), "kn": ("nudos", 1), "knots": ("nudos", 1), "knot": ("nudos", 1),
        "km": ("km", 1), "mi": ("km", 1.609), "nmi": ("km", 1.852), "m": ("m", 1), "ft": ("m", .3048), "mm": ("mm", 1), "in": ("mm", 25.4)}
NUM = r"(\d[\d,]*(?:\.\d+)?)"

def es_num(x, dec=0):
    s = f"{x:,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return s[:-2] if dec and s.endswith(",0") else s

def convert_txt(a):
    a = [x.strip() for x in a.split("|") if x.strip() and "=" not in x]
    if len(a) >= 4 and a[1] in ("-", "to", "–", "to(-)", "and"): return f"{a[0]}-{a[2]} {a[3]}"
    return " ".join(a[:2])

def limpia(v):
    v = re.sub(r"<ref[^>]*/>", "", v)
    v = re.sub(r"<ref[^>]*>.*?(</ref>|$)", "", v, flags=re.S)
    v = re.sub(r"<!--.*?-->", "", v, flags=re.S)
    v = re.sub(r"\{\{sfn[^{}]*\}\}", "", v, flags=re.I)
    for _ in range(3):
        v = re.sub(r"\{\{(?:convert|cvt)\|([^{}]*)\}\}", lambda m: convert_txt(m.group(1)), v, flags=re.I)
        v = re.sub(r"\{\{(?:US\$|USD)\|([^{}|]*)[^{}]*\}\}", r"$\1", v)
        v = re.sub(r"\{\{[^{}|]*\|([^{}]*)\}\}", r"\1", v)
        v = re.sub(r"\{\{[^{}]*\}\}", "", v)
    v = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"<[^>]+>", " ", v).replace("&nbsp;", " ").replace("'''", "").replace("''", "")
    return re.sub(r"\s+", " ", v).strip()

def magnitud(v, prefer=None):
    """Primera cifra con unidad reconocida, pasada al sistema métrico: «45 mph» -> «72 km/h»."""
    pat = NUM + r"(?:\s*[-–]\s*" + NUM + r")?\s*(long tons|short tons|tonnes|tonne|knots|knot|km/h|kmh|mph|nmi|MT|LT|ST|kg|lb|kn|km|mi|mm|in|ft|m|t)\b"
    for m in re.finditer(pat, v):
        u, f = UNID[m.group(3)]
        if prefer and u not in prefer: continue
        a = float(m.group(1).replace(",", "")) * f
        b = float(m.group(2).replace(",", "")) * f if m.group(2) else None
        if a <= 0: continue
        dec = 1 if (u in ("t", "m") and a < 100) else 0
        return (f"{es_num(a, dec)}–{es_num(b, dec)}" if b else es_num(a, dec)) + " " + u
    return None

def entero(v):
    m = re.search(NUM, v)
    if not m: return None
    n = float(m.group(1).replace(",", ""))
    if n <= 0: return None
    mas = "+" if re.match(r"\s*\+", v[m.end():]) else ""
    ano = re.search(r"\b(19[5-9]\d|20[0-2]\d)\b", v[m.end():m.end() + 40])
    aprox = "≈ " if re.search(r"approx|about|around|~|c\.|over|more than", v[:m.start() + 1], re.I) else ""
    return f"{aprox}{es_num(n)}{mas}" + (f" ({ano.group(1)})" if ano else "")

def coste(v):
    m = re.search(r"\$\s?" + NUM + r"\s*(million|billion|bn|m)?\b", v, re.I)
    if not m: return None
    n = float(m.group(1).replace(",", "")); u = (m.group(2) or "").lower()
    if u in ("million", "m"): return f"{es_num(n, 1)} millones de dólares"
    if u in ("billion", "bn"): return f"{es_num(n, 1)} mil millones de dólares"
    if n >= 1e6: return f"{es_num(n / 1e6, 1)} millones de dólares"
    return f"{es_num(n)} dólares" if n >= 1000 else None

def mach(v):
    m = re.search(r"Mach\s*([\d.]+)", v, re.I) or re.match(r"^\s*([\d.]+)", v)
    return f"Mach {m.group(1).replace('.', ',')}" if m else None

def metrico(unidad):
    def f(v):
        m = re.search(NUM, v)
        return f"{es_num(float(m.group(1).replace(',', '')))} {unidad}" if m and float(m.group(1).replace(",", "")) > 0 else None
    return f

def campos_lineas(t):
    """Todos los «| clave = valor» de un texto, a cualquier nivel (las tablas de buques los anidan)."""
    out = {}
    for m in re.finditer(r"^\s*\|\s*([A-Za-z][\w ]*?)\s*=\s*(.*)$", t, re.M):
        k = m.group(1).lower().replace("_", " ")
        if k not in out and m.group(2).strip(): out[k] = m.group(2)
    return out

def guerras_txt(t):
    m = re.search(r"^\s*\|\s*(?:wars|battles)\s*=(.*?)(?=^\s*\|\s*[A-Za-z_ ]+\s*=|\Z)", t, re.M | re.S | re.I)
    return m.group(1) if m else ""

def guerras(v):
    """Enlaces de primer nivel del campo de guerras (sin los subconflictos)."""
    v = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", v, flags=re.S)
    out = []
    for linea in re.split(r"\n|<br\s*/?>", v):
        if re.match(r"^\s*\*\*", linea): continue
        for m in re.finditer(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]", linea):
            t = m.group(1).strip()
            if t.lower().startswith(("file:", "category:")) or "operators" in t.lower() or t.startswith("List of"): continue
            if not re.search(r"war|conflict|invasion|crisis|operation|battle|insurgen|siege|intervention|uprising|attack|strike|campaign|revolution|coup|incident|clash|offensive|rebellion|occupation|terror|skirmish|standoff|unrest|Spring|Storm|Freedom|Shield", t, re.I): continue
            if t not in out: out.append(t)
    return out[:14]

# qué campo de la tabla alimenta cada dato de ORBIS y cómo se limpia
REGLAS = [
    ("trip", ["crew", "complement", "ship complement"], entero),
    ("peso", ["mass", "weight"], lambda v: magnitud(v, ("t", "kg"))),
    ("desp", ["displacement", "ship displacement"], lambda v: magnitud(v, ("t",))),
    ("long", ["length", "ship length"], lambda v: magnitud(v, ("m", "mm"))),
    ("vel", ["speed", "max speed", "ship speed"], lambda v: magnitud(v, ("km/h", "nudos"))),
    ("alc", ["vehicle range", "range", "operational range", "ship range"], lambda v: magnitud(v, ("km",))),
    ("cal", ["calibre", "caliber"], lambda v: magnitud(v, ("mm",))),
    ("coste", ["unit cost", "ship cost", "cost"], coste),
    ("num", ["number built", "number", "production", "ship completed", "completed", "built", "in service", "ship in service", "active"], entero),
]
SPECS = [("trip", "crew", entero), ("vel", "max speed kmh", metrico("km/h")), ("mach", "max speed mach", mach), ("alc", "range km", metrico("km")),
         ("radio", "combat range km", metrico("km")), ("techo", "ceiling m", metrico("m")), ("peso", "empty weight kg", metrico("kg"))]

d = json.load(open(RUTA, encoding="utf8"))
if CACHE and os.path.exists(CACHE):
    raw, raw_full = json.load(open(CACHE, encoding="utf8"))
else:
    raw = textos([s["we"] for s in d["s"]])
    raw_full = textos([s["we"] for s in d["s"] if s["c"] in ("avion", "helicoptero", "dron")], seccion0=False)
    if CACHE: json.dump([raw, raw_full], open(CACHE, "w", encoding="utf8"))

todas = set()
for s in d["s"]:
    txt = raw.get(s["we"], "")
    ib = txt[txt.find("{{Infobox ship"):] if "{{Infobox ship" in txt else plantilla(txt, "{{Infobox")
    c = campos_lineas(ib)
    ft = {}
    for clave, ks, fn in REGLAS:
        for k in ks:
            if k in c:
                try: v = fn(limpia(c[k]))
                except Exception: v = None
                if v: ft[clave] = v; break
    if s["c"] in ("avion", "helicoptero", "dron"):
        sp = plantilla(raw_full.get(s["we"], ""), "{{Aircraft specs")
        if sp:
            cs = campos_lineas(sp)
            for clave, k, fn in SPECS:
                if cs.get(k, "").strip():
                    try: v = fn(limpia(cs[k]))
                    except Exception: v = None
                    if v: ft[clave] = v
    # reglas de sentido común contra los errores de lectura de la tabla
    def cifra(v): m = re.search(r"[\d.]+", v.replace(".", "").replace(",", ".")) if v else None; return float(m.group()) if m else 0
    if s["c"] in ("submarino", "buque", "misil", "antiaerea"): ft.pop("num", None)
    if s["c"] in ("submarino", "buque"):
        ft.pop("peso", None)
        if cifra(ft.get("trip")) < 25: ft.pop("trip", None)
    elif "num" in ft and cifra(ft["num"]) < 20: ft.pop("num", None)
    if cifra(ft.get("techo")) > 30000: ft.pop("techo", None)
    if s["c"] in ("tanque", "blindado", "artilleria") and "millones" in ft.get("coste", "") and cifra(ft["coste"]) > 50: ft.pop("coste", None)
    if ft.get("long", "").endswith(" mm") and cifra(ft["long"]) > 1000: ft["long"] = es_num(cifra(ft["long"]) / 1000, 1) + " m"
    for k, v in FT_FIX.get(s["id"], {}).items():
        if v is None: ft.pop(k, None)
        else: ft[k] = v
    g = guerras(guerras_txt(ib))
    if ft: s["ft"] = ft
    else: s.pop("ft", None)
    if g: s["gu"] = g; todas.update(g)
    else: s.pop("gu", None)

# nombres de las guerras en español
es, lista = {}, sorted(todas)
for k in range(0, len(lista), 45):
    j = api("https://en.wikipedia.org/w/api.php", action="query", titles="|".join(lista[k:k + 45]), redirects=1, prop="langlinks", lllang="es", lllimit=500)
    red = {r["from"]: r["to"] for r in j["query"].get("normalized", []) + j["query"].get("redirects", [])}
    pags = {p["title"]: p for p in j["query"]["pages"]}
    for t in lista[k:k + 45]:
        f = t
        while f in red: f = red[f]
        ll = pags.get(f, {}).get("langlinks")
        if ll: es[t] = ll[0]["title"]
    time.sleep(1)
for s in d["s"]:
    if "gu" in s: s["gu"] = [[es[t], 1] if t in es else [t, 0] for t in s["gu"]]

with open(RUTA, "w", encoding="utf8") as f:
    f.write('{\n"fuente": ' + json.dumps(d["fuente"], ensure_ascii=False) + ',\n"cats": ' + json.dumps(d["cats"], ensure_ascii=False) + ',\n"s": [\n')
    f.write(",\n".join(json.dumps(x, ensure_ascii=False) for x in d["s"]))
    f.write('\n],\n"p": {\n' + ",\n".join(f'"{k}": ' + json.dumps(v) for k, v in d["p"].items()))
    f.write('\n},\n"notas": ' + json.dumps(d["notas"], ensure_ascii=False, indent=0) + "\n}\n")
print(f"ok: ficha técnica en {sum('ft' in s for s in d['s'])} de {len(d['s'])}, guerras en {sum('gu' in s for s in d['s'])}, {len(es)} de {len(lista)} guerras en español")
