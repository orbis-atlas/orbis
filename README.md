# ORBIS

**Atlas de geopolítica.** Un visor a pantalla completa para entender el tablero mundial: quién tiene poder, dónde choca, por dónde pasa lo que mueve la economía y quién lo pensó primero.

En línea: **https://orbis-atlas.github.io/orbis/** (se puede instalar como app).

## Qué incluye

- **Mapa** (proyección de Miller) con 78 Estados (entre ellos todos los de América Latina), cuyo círculo crece con el PIB y cuyo color indica el bloque, y 50 lugares en cinco capas: puntos calientes (laten), pasos marítimos, recursos críticos, bases y puertos, y tratados históricos. Al tocar una potencia aparecen sus alianzas, asociaciones, dependencias y rivalidades.
- **Países coloreados**: cada Estado del atlas se pinta con su silueta real según el bloque, el PIB, la población, el gasto militar (total o en % del PIB), el poder militar, las ojivas nucleares o cuánto sale en las noticias (selector «Colorear» en la barra inferior). Se puede tocar el país entero para abrir su ficha.
- **Red de relaciones**: los 36 actores (Estados y organizaciones como OTAN, BRICS, OCS, ASEAN o AUKUS) en un grafo de fuerzas con unos 100 vínculos de cinco tipos, que se activan y desactivan desde la leyenda.
- **Cronología**: 44 hitos de Tordesillas (1494) a 2025, en cinco eras, con el mapa sincronizado.
- **Fichas** con intereses, fortalezas, vulnerabilidades, indicadores (población, PIB, gasto militar, ojivas), vínculos, lugares y cronología, más el resumen **en vivo** de Wikipedia y un enlace a las noticias del día. Cada ficha se puede **escuchar** en voz alta (botón ESCUCHAR o tecla `L`), con la voz en español del propio navegador.
- **Capacidad militar** de los 78 Estados: efectivos, reservistas, carros, aviones de combate, helicópteros de ataque, submarinos, buques principales, portaaviones y ojivas, con una valoración de calidad tecnológica y de proyección.
- **Armamento**: 250 sistemas de armas (carros, blindados, artillería, aviones, helicópteros, buques, submarinos, misiles, defensa antiaérea y drones) con foto de Wikimedia Commons, origen, año y resumen de Wikipedia en vivo. Cada ficha de país muestra su arsenal y de dónde vienen sus armas; cada arma tiene su ficha (`#w=f16`) con los países que la usan, teñidos en el mapa, sus rivales, ficha técnica (velocidad, alcance, peso, coste, unidades), capacidades especiales, generación de los cazas, familia de diseños, guerras en las que se usó, línea de tiempo de su categoría y conversación con la IA. La sección «Armamento» es un catálogo con buscador, filtros y la clasificación de quién arma al mundo.
- **Campañas históricas**: doce campañas, de Alejandro Magno y Aníbal a Normandía, las Malvinas y Ucrania, reproducidas fase a fase. El mapa anima los avances, retiradas, desembarcos y bombardeos de cada bando, marca las batallas, y una voz narra cada fase y pasa sola a la siguiente (`#camp=normandia`). Cada campaña tiene su banda sonora libre de derechos (Wagner, Chaikovski, Holst, Beethoven, Músorgski, Verdi, marchas de Sousa…), que baja de volumen mientras habla el narrador; el desfile de armas suena con marchas militares.
- **Laboratorio de armas**: diez experiencias: adivina el arma por la foto, ¿quién lo fabrica?, duelo de armas con la IA de árbitro, mapa de proveedores, embargo de armas, carrera armamentística año a año, árbol de familias, generaciones de cazas, capacidades especiales (furtivos, hipersónicos, nucleares…) y un desfile a pantalla completa narrado en voz alta.
- **Simulador de conflictos**: elige dos bandos (países o coaliciones como OTAN o AUKUS), un teatro del mapa, el tipo de guerra, la duración y cuánta fuerza compromete cada uno. El modelo reparte el poder por dominios (tierra, aire, mar), lo corrige por distancia al punto de apoyo más cercano (capital, bases o aliados), calidad y ventaja del defensor, y libra la guerra 500 veces con ecuaciones de desgaste de Lanchester y ruido. Muestra probabilidades, desgaste, evolución y factores clave, y dibuja el despliegue en el mapa. Es didáctico, no predictivo.
- **Simulador de bloqueos marítimos**: cierra Ormuz, Malaca, Bab el-Mandeb, Suez, Panamá, el Bósforo, los estrechos daneses, Gibraltar o Taiwán (total, grave o parcial, de 7 a 180 días). Calcula cuánto petróleo, gas, comercio, trigo o chips se corta, cuánto absorben los oleoductos, las rutas alternativas y las reservas estratégicas, la subida de precios día a día y el efecto orientativo en el crecimiento mundial. Pinta en el mapa los países que sufren y los que ganan, y dibuja la ruta alternativa. Cada bloqueo tiene su enlace (`#bloq=ormuz,c:100,d:30`).
- **Asistente IA de código abierto**: conversa sobre el atlas, la ficha abierta y los titulares, y analiza los escenarios del simulador. Funciona en el navegador con [WebLLM](https://github.com/mlc-ai/web-llm) (Qwen 2.5 o Llama 3.2 sobre WebGPU, sin servidor y sin enviar datos fuera) o con un servidor local compatible con la API de OpenAI (Ollama, LM Studio, llama.cpp).
- **Últimas noticias** de geopolítica de El País, Europa Press, BBC Mundo, DW y France 24, etiquetadas con los actores y lugares del atlas. Una acción de GitHub (`.github/workflows/noticias.yml`) las renueva cada dos horas en `data/noticias.json`; la página las vuelve a leer cada 15 minutos, marca cuántas son nuevas y muestra las relacionadas en cada ficha. El **briefing del día** resume los titulares en cinco puntos con la IA abierta y se puede escuchar; también se pueden escuchar todas las respuestas del asistente.
- **Pensadores**: 18, de Tucídides y Mackinder a Mearsheimer y Dugin, con su idea central y por qué importa hoy.
- **Glosario** de 25 conceptos (Heartland, Rimland, zona gris, friend-shoring…).
- **Comparar potencias**: cara a cara con seis indicadores y una clasificación que se puede ordenar.
- **Ponte a prueba**: diez preguntas generadas al azar a partir de los datos.
- **Capa «En las noticias»** en el mapa: brillan los países y lugares que salen en las noticias de las últimas 48 horas, con más intensidad cuantas más menciones. Los titulares también se pueden **escuchar**.
- **Simulaciones para compartir**: cada simulación tiene su enlace (`#sim=a:china,b:taiwan.eeuu,l:taiwan_est,k:aeronaval,d:90,ca:80,cb:60`).
- **Instalable como app** (PWA) en el teléfono o el ordenador, con accesos directos a noticias, simulador y asistente, y funciona sin conexión con los últimos datos descargados.
- Buscador global (`/`), enlaces directos (`#a=china`, `#l=ormuz`, `#p=mackinder`, `#ver=comparar`) y diseño para teléfono.

## Cómo abrirlo

Los datos se cargan con `fetch`, así que hace falta un servidor local:

```
python -m http.server 8792
```

y abrir http://localhost:8792/

## Estructura

| Archivo | Contenido |
|---|---|
| `index.html` | Estructura de la interfaz |
| `manifest.webmanifest`, `sw.js` | App instalable y caché sin conexión |
| `css/app.css` | Sistema visual |
| `js/app.js` | Mapa, red, cronología, fichas, secciones, buscador y prueba |
| `data/actores.json` | Estados y organizaciones, bloques e indicadores |
| `data/lugares.json` | Conflictos, pasos, recursos, bases e hitos |
| `data/vinculos.json` | Relaciones entre actores |
| `data/eventos.json` | Cronología y eras |
| `data/teorias.json` | Pensadores, escuelas y glosario |
| `data/noticias.json` | Últimas noticias (lo genera `tools/noticias.py`) |
| `data/bloqueos.json` | Pasos bloqueables: tráfico, alternativas y países que dependen de ellos |
| `data/campanas.json` | Campañas históricas: fases, movimientos de cada bando, batallas y narración |
| `data/musica.json` | Banda sonora: grabaciones libres de Wikimedia Commons con su intérprete y licencia (lo genera `tools/musica.py`) |
| `data/armas.json` | Catálogo de armas y arsenal de cada país (lo genera `tools/armas.py` a partir de `tools/armas_datos.py`; `tools/armas_fichas.py` añade la ficha técnica y las guerras desde Wikipedia) |
| `data/paises.json` | Siluetas de 177 países (Natural Earth 1:110m, dominio público) |
| `data/world.json` | Costas, lagos y fronteras |
| `tools/noticias.py` | Reúne y etiqueta las noticias (solo biblioteca estándar de Python) |

Para añadir un país, un lugar o un vínculo basta con editar el JSON correspondiente: los identificadores cortos (`china`, `ormuz`, `mackinder`) enlazan unas entradas con otras.

## Datos

Indicadores aproximados de 2024: FMI (PIB), ONU (población) y SIPRI (gasto militar y ojivas, 2025). Fuerzas armadas aproximadas a 2025 según The Military Balance (IISS) y fuentes abiertas; las cifras de países en guerra son muy inciertas y la calidad y la proyección son estimaciones de ORBIS. Textos revisados a mediados de 2026. La situación cambia rápido; por eso cada ficha consulta Wikipedia en vivo y enlaza a las noticias.
