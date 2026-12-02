# Genera data/musica.json: la banda sonora de las campañas y del desfile.
# Solo grabaciones libres de Wikimedia Commons: bandas militares de Estados Unidos (obra del Gobierno federal,
# dominio público), Musopen (dominio público) y archivos con licencia Creative Commons. Las partituras son
# todas de compositores muertos hace más de setenta años. Uso: python tools/musica.py
import json, re, html, time, urllib.parse, urllib.request
UA = {"User-Agent": "ORBIS-atlas-build/1.0 (https://github.com/orbis-atlas/orbis)"}
OUT = "data/musica.json"
# id, archivo en Commons, título en español, compositor, intérprete
P = [
 ("valquirias", "Richard Wagner - Ride of the Valkyries.ogg", "La cabalgata de las valquirias", "Richard Wagner", "American Symphony Orchestra (Edison, años veinte)"),
 ("o1812", "1812 Overture - United States Marine Band.opus", "Obertura 1812", "Piotr Ilich Chaikovski", "Banda de los Marines de Estados Unidos (2019)"),
 ("siegfried", "Siegfrieds funeral march and finale.ogg", "Marcha fúnebre de Sigfrido", "Richard Wagner", "Banda de los Marines de Estados Unidos (1981)"),
 ("marte", "Holst- mars.ogg", "Marte, el portador de la guerra", "Gustav Holst", "Banda de la Fuerza Aérea de Estados Unidos"),
 ("quinta", "Ludwig van Beethoven - symphony no. 5 in c minor, op. 67 - i. allegro con brio.ogg", "Quinta sinfonía: Allegro con brio", "Ludwig van Beethoven", "Orquesta del Skidmore College (Musopen)"),
 ("eroica", "@Beethoven Symphony 3 Eroica|02-Mar", "Sinfonía Heroica: Marcha fúnebre", "Ludwig van Beethoven", "Musopen"),
 ("montepelado", "Modest Mussorgsky - night on bald mountain.ogg", "Una noche en el monte Pelado", "Modest Músorgski", "Musopen"),
 ("kiev", "@Great Gate of Kiev|grande porte", "La gran puerta de Kiev", "Modest Músorgski", "Musopen"),
 ("diesirae", "ICBSA Verdi - Messa da requiem parte 03, Dies irae.ogg", "Réquiem: Dies irae", "Giuseppe Verdi", "Grabación histórica de La voce del padrone (ICBSA)"),
 ("reymontana", "Musopen - In the Hall Of The Mountain King.ogg", "En la gruta del rey de la montaña", "Edvard Grieg", "Orquesta Sinfónica Nacional Checa (Musopen)"),
 ("semperfi", "John Philip Sousa - U.S. Marine Band - Semper Fidelis March.ogg", "Semper Fidelis", "John Philip Sousa", "Banda de los Marines de Estados Unidos (Edison, 1909)"),
 ("tierramar", "Kenneth J. Alford's \"By Land and Sea\" performed by the U.S. Marine Band in May 1992.mp3", "Por tierra y por mar", "Kenneth J. Alford", "Banda de los Marines de Estados Unidos (1992)"),
 ("usaac", "Sousa's \"USAAC March\" - United States Marine Band (2019).ogg", "Marcha del Cuerpo Aéreo del Ejército", "John Philip Sousa", "Banda de los Marines de Estados Unidos (2019)"),
]
LIBRES = ("Public domain", "CC0", "CC BY", "CC BY-SA")
def api(**q):
    q.update(format="json")
    return json.load(urllib.request.urlopen(urllib.request.Request("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(q), headers=UA)))
def busca(q, sub):
    j = api(action="query", list="search", srsearch=q + " filetype:audio", srnamespace=6, srlimit=20)
    return next(x["title"][5:] for x in j["query"]["search"] if sub in x["title"])
out = []
for i, f, n, comp, inter in P:
    if f.startswith("@"): f = busca(*f[1:].split("|"))
    j = api(action="query", titles="File:" + f, prop="videoinfo", viprop="url|extmetadata|derivatives|mime", viextmetadatafilter="LicenseShortName")
    v = list(j["query"]["pages"].values())[0]["videoinfo"][0]
    lic = re.sub("<[^>]+>", "", html.unescape(v["extmetadata"]["LicenseShortName"]["value"])).strip()
    assert lic.startswith(LIBRES), (f, lic)
    # primero el MP3 (lo reproducen todos los navegadores, también Safari), después el original
    src = [d["src"] for d in v.get("derivatives", []) if d.get("type", "").startswith("audio/mpeg")][:1]
    src = [u.split("?")[0] for u in src]
    if v["url"].split("?")[0] not in src: src.append(v["url"].split("?")[0])
    out.append({"id": i, "n": n, "comp": comp, "int": inter, "lic": "Dominio público" if lic == "Public domain" else lic, "src": src, "page": v["descriptionurl"]})
    time.sleep(.5)
doc = {"fuente": "Grabaciones libres de Wikimedia Commons. Las de las bandas militares de Estados Unidos son obra del Gobierno federal y de dominio público.", "p": out}
with open(OUT, "w", encoding="utf8") as fh:
    fh.write('{\n"fuente": ' + json.dumps(doc["fuente"], ensure_ascii=False) + ',\n"p": [\n' + ",\n".join(json.dumps(x, ensure_ascii=False) for x in out) + "\n]}\n")
print("ok", len(out), "pistas")
