"""Reúne las últimas noticias de geopolítica en data/noticias.json.

Lee los canales RSS internacionales de varios medios en español, se queda con
las piezas de geopolítica, las etiqueta con los actores y lugares del atlas y
guarda las más recientes. Solo usa la biblioteca estándar de Python.
La ejecuta cada dos horas .github/workflows/noticias.yml.
"""
import email.utils, html, json, re, sys, unicodedata, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / "data"

# (id, medio, url, ¿toda la sección es internacional?)
FUENTES = [
    ("elpais", "El País", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada", True),
    ("ep", "Europa Press", "https://www.europapress.es/rss/rss.aspx?ch=00069", True),
    ("f24am", "France 24", "https://www.france24.com/es/am%C3%A9rica-latina/rss", False),
    ("f24", "France 24", "https://www.france24.com/es/rss", False),
    ("bbc", "BBC Mundo", "https://feeds.bbci.co.uk/mundo/rss.xml", False),
    ("dw", "DW", "https://rss.dw.com/xml/rss-sp-all", False),
]

# Términos que delatan una noticia de geopolítica (se comparan sin tildes)
CLAVE = re.compile(r"\b(guerra|militar|ejercito|tropas|misil|dron|ataque|bombarde|ofensiva|alto el fuego|tregua|"
                   r"sancion|arancel|otan|onu|cumbre|diplomac|canciller|embajad|frontera|nuclear|conflicto|invasi|"
                   r"soberan|golpe de estado|tratado|acuerdo|petroleo|gas natural|estrecho|armada|naval|geopolit|"
                   r"aliad|rebeld|milicia|terroris|hamas|hezbola|huties|kremlin|pentagono|casa blanca|g7|g20|brics|"
                   r"elecciones|presidente|primer ministro|gobierno|crisis|refugiad|ocupaci|anexi|defensa)", re.I)

# Alias que no salen del nombre del actor o del lugar
ALIAS = {
    "eeuu": ["EE.UU.", "EEUU", "EE UU", "Washington", "Casa Blanca", "Pentágono", "Trump", "estadounidense"],
    "china": ["Pekín", "Beijing", "Xi Jinping", "chino", "china"],
    "rusia": ["Moscú", "Kremlin", "Putin", "ruso", "rusa"],
    "ue": ["UE", "Bruselas", "Comisión Europea", "europeos"],
    "india": ["Nueva Delhi", "Modi", "indio"],
    "japon": ["Tokio", "japonés", "japonesa"],
    "alemania": ["Berlín", "alemán", "alemana", "Merz"],
    "francia": ["París", "Macron", "francés", "francesa"],
    "reino_unido": ["Londres", "británico", "británica", "Starmer"],
    "polonia": ["Varsovia", "polaco", "polaca"],
    "ucrania": ["Kiev", "Zelenski", "Zelensky", "ucraniano", "ucraniana"],
    "turquia": ["Ankara", "Erdogan", "turco", "turca"],
    "iran": ["Teherán", "iraní"],
    "israel": ["Netanyahu", "israelí", "Tel Aviv", "Jerusalén"],
    "arabia": ["Riad", "saudí", "Bin Salmán"],
    "pakistan": ["Islamabad", "pakistaní"],
    "corea_n": ["Pyongyang", "Kim Jong Un", "norcoreano", "norcoreana"],
    "corea_s": ["Seúl", "surcoreano", "surcoreana"],
    "taiwan": ["Taipéi", "taiwanés", "taiwanesa"],
    "australia": ["Canberra", "australiano"],
    "indonesia": ["Yakarta", "indonesio"],
    "brasil": ["Brasilia", "Lula", "brasileño", "brasileña"],
    "mexico": ["México", "mexicano", "mexicana", "Sheinbaum"],
    "chile": ["Santiago de Chile", "chileno", "chilena"],
    "venezuela": ["Caracas", "Maduro", "venezolano", "venezolana"],
    "egipto": ["El Cairo", "egipcio"],
    "argentina": ["Buenos Aires", "Milei", "argentino", "argentina", "Casa Rosada"],
    "colombia": ["Bogotá", "colombiano", "colombiana"],
    "peru": ["Perú", "Lima", "peruano", "peruana"],
    "ecuador": ["Quito", "Guayaquil", "Noboa", "ecuatoriano", "ecuatoriana"],
    "bolivia": ["La Paz", "boliviano", "boliviana"],
    "paraguay": ["Asunción", "paraguayo", "paraguaya"],
    "uruguay": ["Montevideo", "uruguayo", "uruguaya"],
    "cuba": ["La Habana", "cubano", "cubana", "Díaz-Canel"],
    "rep_dominicana": ["República Dominicana", "Santo Domingo", "dominicano", "dominicana"],
    "guatemala": ["guatemalteco", "guatemalteca", "Arévalo"],
    "honduras": ["Tegucigalpa", "hondureño", "hondureña"],
    "el_salvador": ["El Salvador", "Bukele", "salvadoreño", "salvadoreña"],
    "nicaragua": ["Managua", "Ortega", "nicaragüense"],
    "costa_rica": ["Costa Rica", "costarricense"],
    "panama": ["Panamá", "panameño", "panameña", "Mulino"],
    "haiti": ["Haití", "Puerto Príncipe", "haitiano", "haitiana"],
    "canada": ["Ottawa", "canadiense", "Carney"],
    "italia": ["Roma", "italiano", "italiana", "Meloni"],
    "espana": ["Madrid", "español", "española", "Moncloa"],
    "paises_bajos": ["Holanda", "neerlandés", "neerlandesa", "La Haya", "Ámsterdam"],
    "suecia": ["Estocolmo", "sueco", "sueca"],
    "finlandia": ["Helsinki", "finlandés", "finlandesa"],
    "noruega": ["Oslo", "noruego", "noruega"],
    "grecia": ["Atenas", "griego", "griega"],
    "rumania": ["Rumania", "Bucarest", "rumano", "rumana"],
    "hungria": ["Budapest", "húngaro", "húngara", "Orbán"],
    "bielorrusia": ["Minsk", "Lukashenko", "bielorruso", "bielorrusa"],
    "serbia": ["Belgrado", "serbio", "serbia", "Vucic"],
    "emiratos": ["Emiratos", "EAU", "Abu Dabi", "Dubái", "emiratí"],
    "catar": ["Qatar", "Doha", "catarí", "qatarí"],
    "irak": ["Iraq", "Bagdad", "iraquí"],
    "siria": ["Damasco", "sirio", "siria", "Al Sharaa"],
    "yemen": ["Saná", "yemení", "hutíes", "hutí"],
    "jordania": ["Amán", "jordano", "jordana"],
    "vietnam": ["Hanói", "vietnamita"],
    "filipinas": ["Manila", "filipino", "filipina", "Marcos"],
    "tailandia": ["Bangkok", "tailandés", "tailandesa"],
    "malasia": ["Kuala Lumpur", "malasio", "malasia"],
    "singapur": ["singapurense"],
    "bangladesh": ["Bangladesh", "Daca", "bangladesí"],
    "kazajistan": ["Kazajstán", "Astaná", "kazajo", "kazaja"],
    "afganistan": ["Kabul", "talibanes", "talibán", "afgano", "afgana"],
    "myanmar": ["Birmania", "birmano", "birmana", "junta militar birmana"],
    "nigeria": ["Abuya", "nigeriano", "nigeriana"],
    "etiopia": ["Adís Abeba", "etíope"],
    "argelia": ["Argel", "argelino", "argelina"],
    "marruecos": ["Rabat", "marroquí"],
    "kenia": ["Nairobi", "keniano", "keniana"],
    "rd_congo": ["RDC", "Kinsasa", "congoleño", "congoleña"],
    "libia": ["Trípoli", "Haftar", "libio", "libia"],
    "nueva_zelanda": ["Wellington", "neozelandés", "neozelandesa"],
    "sudafrica": ["Pretoria", "sudafricano"],
    "otan": ["OTAN", "Alianza Atlántica"],
    "onu": ["ONU", "Naciones Unidas", "Consejo de Seguridad"],
    "opep": ["OPEP"],
    "ua": ["Unión Africana"],
    "gaza": ["Gaza", "Hamás", "Cisjordania"],
    "donbas": ["Donbás", "Donetsk", "Lugansk", "Zaporiyia", "Járkov"],
    "taiwan_est": ["estrecho de Taiwán"],
    "mcm": ["mar de China Meridional", "Filipinas", "Spratly", "Paracel"],
    "mar_rojo": ["mar Rojo", "Yemen", "hutíes"],
    "natanz": ["programa nuclear iraní", "uranio enriquecido", "OIEA"],
    "sudan": ["Sudán", "Jartum", "Darfur"],
    "sahel": ["Sahel", "Malí", "Burkina Faso", "Níger"],
    "kivu": ["Congo", "M23", "Goma"],
    "groenlandia": ["Groenlandia"],
    "esequibo": ["Esequibo", "Guyana"],
    "siria": ["Siria", "Damasco"],
    "corea_dmz": ["zona desmilitarizada"],
    "cachemira": ["Cachemira"],
    "artico": ["Ártico"],
    "malvinas": ["Malvinas", "Falkland"],
    "haiti_crisis": ["bandas haitianas"],
    "darien": ["Darién"],
    "chancay": ["Chancay"],
    "vaca_muerta": ["Vaca Muerta"],
    "ormuz": ["Ormuz"], "panama": ["canal de Panamá"], "suez": ["canal de Suez"], "malaca": ["Malaca"],
}


def sin_tildes(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def limpiar(s):
    s = re.sub(r"<[^>]+>", " ", html.unescape(s or ""))
    return re.sub(r"\s+", " ", s).strip()


def etiquetador():
    act = json.loads((DATOS / "actores.json").read_text("utf8"))["a"]
    lug = json.loads((DATOS / "lugares.json").read_text("utf8"))["l"]
    pares = []
    for a in act:
        pares.append(("a", a["id"], [a["n"]] + ALIAS.get(a["id"], [])))
    for l in lug:
        if l["cat"] == "hito":
            continue
        n = re.sub(r"\s*\(.*?\)", "", l["n"]).split(":")[-1].strip()
        pares.append(("l", l["id"], ([n] if len(n) >= 4 else []) + ALIAS.get(l["id"], [])))
    reglas = []
    for k, i, nombres in pares:
        # distingue mayúsculas para no confundir «UE» o «China» con palabras comunes
        nombres = [x for x in set(nombres) if x]
        if not nombres:
            continue
        pat = "|".join(re.escape(sin_tildes(x)).replace(r"\ ", r"[\s-]") for x in sorted(nombres, key=len, reverse=True))
        reglas.append((k, i, re.compile(r"(?<![\w])(" + pat + r")(?![\w])")))

    def etiquetar(texto):
        t = sin_tildes(texto)
        a = [i for k, i, r in reglas if k == "a" and r.search(t)]
        l = [i for k, i, r in reglas if k == "l" and r.search(t)]
        return a[:6], l[:4]
    return etiquetar


def leer(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; ORBIS-atlas/1.0; +https://github.com/orbis-atlas/orbis)"})
    return urllib.request.urlopen(req, timeout=25).read()


def fecha(s):
    try:
        d = email.utils.parsedate_to_datetime(s)
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)
    except Exception:
        return None


def main():
    etiquetar = etiquetador()
    ahora = datetime.now(timezone.utc)
    vistos, items, fallos = set(), [], []
    for fid, medio, url, todo in FUENTES:
        try:
            raiz = ET.fromstring(leer(url))
        except Exception as e:
            fallos.append(f"{medio}: {e}")
            continue
        for it in raiz.iter("item"):
            tit = limpiar(it.findtext("title"))
            enl = (it.findtext("link") or "").strip()
            res = limpiar(it.findtext("description"))
            d = fecha(it.findtext("pubDate") or "")
            if not tit or not enl or not d or (ahora - d).days > 4:
                continue
            clave = sin_tildes(tit.lower())[:70]
            if clave in vistos:
                continue
            texto = tit + " " + res
            if not todo and not CLAVE.search(sin_tildes(texto)):
                continue
            a, l = etiquetar(texto)
            if not todo and not a and not l:
                continue
            vistos.add(clave)
            if len(res) > 260:
                res = res[: res.rfind(" ", 0, 260)] + "…"
            items.append({"t": tit, "u": enl, "m": medio, "f": d.strftime("%Y-%m-%dT%H:%M:%SZ"), "r": res, "a": a, "l": l})
    if not items:
        print("Sin noticias; se conserva el archivo anterior.", *fallos, sep="\n")
        sys.exit(0 if (DATOS / "noticias.json").exists() else 1)
    items.sort(key=lambda x: x["f"], reverse=True)
    salida = {"act": ahora.strftime("%Y-%m-%dT%H:%M:%SZ"),
              "fuentes": sorted({x["m"] for x in items}), "n": items[:80]}
    (DATOS / "noticias.json").write_text(json.dumps(salida, ensure_ascii=False, indent=0), "utf8")
    print(f"{len(salida['n'])} noticias guardadas de {len(salida['fuentes'])} medios.", *fallos, sep="\n")


if __name__ == "__main__":
    main()
