# ORBIS

**Atlas de geopolítica.** Un visor a pantalla completa para entender el tablero mundial: quién tiene poder, dónde choca, por dónde pasa lo que mueve la economía y quién lo pensó primero. Proyecto hermano de ARCANUM y NEREO.

## Qué incluye

- **Mapa** (proyección de Miller) con 26 Estados, cuyo círculo crece con el PIB y cuyo color indica el bloque, y 50 lugares en cinco capas: puntos calientes (laten), pasos marítimos, recursos críticos, bases y puertos, y tratados históricos. Al tocar una potencia aparecen sus alianzas, asociaciones, dependencias y rivalidades.
- **Red de relaciones**: los 36 actores (Estados y organizaciones como OTAN, BRICS, OCS, ASEAN o AUKUS) en un grafo de fuerzas con unos 100 vínculos de cinco tipos, que se activan y desactivan desde la leyenda.
- **Cronología**: 44 hitos de Tordesillas (1494) a 2025, en cinco eras, con el mapa sincronizado.
- **Fichas** con intereses, fortalezas, vulnerabilidades, indicadores (población, PIB, gasto militar, ojivas), vínculos, lugares y cronología, más el resumen **en vivo** de Wikipedia y un enlace a las noticias del día. Cada ficha se puede **escuchar** en voz alta (botón ESCUCHAR o tecla `L`), con la voz en español del propio navegador.
- **Pensadores**: 18, de Tucídides y Mackinder a Mearsheimer y Dugin, con su idea central y por qué importa hoy.
- **Glosario** de 25 conceptos (Heartland, Rimland, zona gris, friend-shoring…).
- **Comparar potencias**: cara a cara con seis indicadores y una clasificación que se puede ordenar.
- **Ponte a prueba**: diez preguntas generadas al azar a partir de los datos.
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
| `css/app.css` | Sistema visual |
| `js/app.js` | Mapa, red, cronología, fichas, secciones, buscador y prueba |
| `data/actores.json` | Estados y organizaciones, bloques e indicadores |
| `data/lugares.json` | Conflictos, pasos, recursos, bases e hitos |
| `data/vinculos.json` | Relaciones entre actores |
| `data/eventos.json` | Cronología y eras |
| `data/teorias.json` | Pensadores, escuelas y glosario |
| `data/world.json` | Costas, lagos y fronteras (el mismo de ARCANUM) |

Para añadir un país, un lugar o un vínculo basta con editar el JSON correspondiente: los identificadores cortos (`china`, `ormuz`, `mackinder`) enlazan unas entradas con otras.

## Datos

Indicadores aproximados de 2024: FMI (PIB), ONU (población) y SIPRI (gasto militar y ojivas, 2025). Textos revisados a mediados de 2026. La situación cambia rápido; por eso cada ficha consulta Wikipedia en vivo y enlaza a las noticias.
