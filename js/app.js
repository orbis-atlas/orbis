"use strict";
/* ORBIS · Atlas de geopolítica. Sin dependencias: canvas para el mapa y la red, HTML para paneles y fichas. */

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fmt = (n, d = 0) => n == null ? "—" : Number(n).toLocaleString("es-ES", {maximumFractionDigits: d, minimumFractionDigits: d, useGrouping: "always"});
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOVIL = () => innerWidth <= 820;

/* ───────────── datos ───────────── */
let W0, AC, LU, VI, EV, TE, PA, BQ, AR, CA, MU;
const ISOA = {};
const A = {}, L = {}, P = {};
let V = [];

async function cargar(){
  const f = n => fetch(`data/${n}.json`).then(r => { if (!r.ok) throw new Error(n); return r.json(); });
  [W0, AC, LU, VI, EV, TE, PA, BQ, AR, CA, MU] = await Promise.all(["world","actores","lugares","vinculos","eventos","teorias","paises","bloqueos","armas","campanas","musica"].map(f));
  AC.a.forEach(a => { A[a.id] = a; if (a.iso) ISOA[a.iso] = a.id; });
  LU.l.forEach(l => L[l.id] = l);
  TE.p.forEach(p => P[p.id] = p);
  V = VI.v.map(([a, b, t, d]) => ({a, b, t, d})).filter(v => A[v.a] && A[v.b]);
  prepararArmas();
}

/* ───────────── proyección (Miller) ───────────── */
const R2D = 180 / Math.PI;
const mx = lon => lon;
const my = lat => -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * Math.max(-89, Math.min(89, lat)) / R2D)) * R2D;

const cv = $("#stage"), ctx = cv.getContext("2d");
let Wd = 0, Ht = 0, DPR = 1;
const cam = {x: 20, y: my(22), s: 3};
const camRed = {x: 0, y: 0, s: 1};
let landP, lakeP, bordP, gratP, PAISES = [];

function construirMapa(){
  const pth = (polys, close) => { const p = new Path2D(); for (const poly of polys){ poly.forEach(([lo, la], i) => i ? p.lineTo(mx(lo), my(la)) : p.moveTo(mx(lo), my(la))); if (close) p.closePath(); } return p; };
  landP = pth(W0.land, true); lakeP = pth(W0.lakes, true); bordP = pth(W0.borders, false);
  PAISES = PA.c.map(c => {
    const path = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const r of c.p){
      r.forEach(([lo, la], i) => { const x = mx(lo), y = my(la); i ? path.lineTo(x, y) : path.moveTo(x, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
      path.closePath();
    }
    return {iso: c.iso, n: c.n, path, bb: [x0, y0, x1, y1], a: ISOA[c.iso] || null};
  });
  gratP = new Path2D();
  for (let lo = -180; lo <= 180; lo += 30){ gratP.moveTo(lo, my(84)); gratP.lineTo(lo, my(-84)); }
  for (let la = -60; la <= 80; la += 20){ gratP.moveTo(-180, my(la)); gratP.lineTo(180, my(la)); }
}

function tam(){
  DPR = Math.min(2, devicePixelRatio || 1);
  Wd = innerWidth; Ht = innerHeight;
  cv.width = Wd * DPR; cv.height = Ht * DPR;
  pedir();
}
function encuadre(){
  const usable = Wd - (MOVIL() ? 0 : 80);
  cam.s = Math.max(1.2, Math.min(usable / 330, (Ht - 120) / 190));
  cam.x = MOVIL() ? 40 : 15; cam.y = my(24);
  pedir();
}
const C = () => S.view === "red" ? camRed : cam;
const aPantalla = (wx, wy, c = C()) => [(wx - c.x) * c.s + Wd / 2, (wy - c.y) * c.s + Ht / 2];
const aMundo = (sx, sy, c = C()) => [(sx - Wd / 2) / c.s + c.x, (sy - Ht / 2) / c.s + c.y];

/* ───────────── estado ───────────── */
const S = {
  view: "mapa", sel: null, hov: null,
  offCat: new Set(["hito"]), offBloq: new Set(), offTipo: new Set(["miembro"]),
  hits: [], t0: performance.now(), ev: null
};

/* ───────────── países coloreados ───────────── */
const poderMil = a => { const m = a.mil; if (!m) return null; const v = (m.act + m.tan * .25 + m.cmb + m.hel * .5 + m.sup * 12 + m.sub * 10 + m.pa * 80) * m.cal ** 1.5; return v > 0 ? v : null; };
const CORO = {
  bloque: {n: "Bloque"},
  pib: {n: "PIB", v: a => a.ind.pib, log: true, u: " mm $"},
  gm: {n: "Gasto militar", v: a => a.ind.gm, log: true, u: " mm $"},
  pgm: {n: "Gasto militar / PIB", v: a => a.ind.gm && a.ind.pib ? a.ind.gm / a.ind.pib * 100 : null, log: true, u: " % del PIB", d: 1},
  pob: {n: "Población", v: a => a.ind.pob, log: true, u: " M"},
  mil: {n: "Poder militar", v: poderMil, log: true, u: " (índice)"},
  nuc: {n: "Ojivas nucleares", v: a => a.ind.nuc || null, log: true, u: ""},
  noticias: {n: "En las noticias", v: a => NTC["a" + a.id] || null, log: true, u: " noticias (48 h)"},
  no: {n: "Sin color"}
};
S.coro = CORO[localStorage.getItem("orbis.coro")] ? localStorage.getItem("orbis.coro") : "bloque";
let coroRango = null;
function rangoCoro(){
  const m = CORO[S.coro]; coroRango = null; if (!m.v) return;
  const vs = AC.a.filter(a => a.t === "e").map(a => m.v(a)).filter(v => v > 0);
  if (!vs.length) return;
  const f = m.log ? Math.log : x => x;
  coroRango = [f(Math.min(...vs)), f(Math.max(...vs))];
}
function colorPais(id){
  if (S.camp) return null; // en las campañas históricas, el mapa sin colores para que se lean los movimientos
  if (S.bloq){ const g = S.bloq.imp[id]; if (g) return `rgba(224,80,63,${(.1 + Math.min(1, g / 70) * .5).toFixed(3)})`; return S.bloq.gana.has(id) ? "rgba(127,191,143,.3)" : null; }
  if (S.sel?.k === "w"){ const s = ARM[S.sel.id]; return OPER[s.id]?.includes(id) ? AR.cats[s.c].c + "70" : null; }
  if (S.xmap) return S.xmap[id] || null;
  const a = A[id], m = CORO[S.coro]; if (!a || S.coro === "no") return null;
  if (S.coro === "bloque") return AC.bloques[a.b].c + "2e";
  const v = m.v(a); if (!(v > 0) || !coroRango) return null;
  const [lo, hi] = coroRango, t = hi > lo ? ((m.log ? Math.log(v) : v) - lo) / (hi - lo) : 1;
  return `rgba(140,200,230,${(.07 + Math.max(0, Math.min(1, t)) * .55).toFixed(3)})`;
}
function paisEn(wx, wy){
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  let r = null;
  for (const p of PAISES){ const [x0, y0, x1, y1] = p.bb; if (wx < x0 || wx > x1 || wy < y0 || wy > y1) continue; if (ctx.isPointInPath(p.path, wx, wy)){ r = p; break; } }
  ctx.restore(); return r;
}
function valorCoro(a){
  const m = CORO[S.coro]; if (!m.v) return "";
  const v = m.v(a); return v > 0 ? `${m.n}: ${fmt(v, m.d || 0)}${m.u}` : `${m.n}: sin datos`;
}

/* ───────────── dibujo ───────────── */
let pendiente = false;
function pedir(){ if (!pendiente){ pendiente = true; requestAnimationFrame(dibujar); } }

// en pantallas táctiles, cuando solo se animan pulsos y halos, basta con 30 fotogramas por segundo
const TACTIL = matchMedia("(pointer: coarse)").matches;
let ultimoT = 0;
function dibujar(t){
  pendiente = false;
  if (TACTIL && !vuelo && !moviendo() && t - ultimoT < 30){ pedir(); return; }
  ultimoT = t;
  if (vuelo) vuelo(t);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = "#060a0e"; ctx.fillRect(0, 0, Wd, Ht);
  S.hits = [];
  if (S.view === "red") dibujarRed(t); else dibujarMapa(t);
  if (S.camp && S.view !== "red"){ ctx.setTransform(DPR, 0, 0, DPR, 0, 0); dibujarCamp(t); }
  if (animando()) pedir();
}
const animando = () => !RM && (S.view !== "red" || simAlpha > 0.01) || vuelo;

/* El mapa base (tierra, países teñidos, costas, lagos y fronteras: unos 34.000 puntos) se pinta en un lienzo aparte
   y solo se repinta cuando cambian la cámara, el tamaño o los colores. Así las animaciones (pulsos, halos) no obligan
   a redibujar el mundo entero en cada fotograma, que en el móvil era lo que lo hacía ir lento. Mientras se arrastra,
   se pellizca o se vuela, se reutiliza la imagen anterior desplazada y escalada, y se repinta nítida al parar. */
const BASE = {cv: document.createElement("canvas"), k: "", c: null, m: 0};
let movT = 0, baseT = 0;
const moviendo = () => !!vuelo || ptrs.size > 0 || performance.now() - movT < 160;
function claveBase(){ let k = `${Wd}x${Ht}@${DPR}|`; for (const p of PAISES) if (p.a) k += (colorPais(p.a) || "") + ","; return k; }
function pintarBase(c, k){
  const b = BASE.cv, mg = BASE.m = Math.round(Math.max(Wd, Ht) * .3), w = Math.round((Wd + 2 * mg) * DPR), h = Math.round((Ht + 2 * mg) * DPR);
  if (b.width !== w || b.height !== h){ b.width = w; b.height = h; }
  const g = b.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#060a0e"; g.fillRect(0, 0, w, h);
  g.setTransform(DPR * c.s, 0, 0, DPR * c.s, DPR * (Wd / 2 + mg - c.x * c.s), DPR * (Ht / 2 + mg - c.y * c.s));
  g.lineWidth = 1 / c.s;
  g.strokeStyle = "rgba(140,200,230,.05)"; g.stroke(gratP);
  g.fillStyle = "#0c141b"; g.fill(landP, "evenodd");
  for (const p of PAISES){ if (!p.a) continue; const col = colorPais(p.a); if (col){ g.fillStyle = col; g.fill(p.path); } }
  g.strokeStyle = "rgba(140,200,230,.26)"; g.stroke(landP);
  g.fillStyle = "#060a0e"; g.fill(lakeP);
  g.strokeStyle = "rgba(140,200,230,.11)"; g.setLineDash([3 / c.s, 3 / c.s]); g.stroke(bordP); g.setLineDash([]);
  BASE.k = k; BASE.c = {x: c.x, y: c.y, s: c.s};
}
function base(c){
  const k = claveBase(), b = BASE.c;
  if (k === BASE.k && b && b.x === c.x && b.y === c.y && b.s === c.s){ ctx.drawImage(BASE.cv, -BASE.m, -BASE.m, Wd + 2 * BASE.m, Ht + 2 * BASE.m); return; }
  if (k === BASE.k && b && moviendo()){
    // la imagen anterior, llevada a la cámara actual, si todavía cubre la pantalla y no está demasiado estirada
    const r = c.s / b.s, mg = BASE.m, ox = Wd / 2 - (Wd / 2 + mg) * r + (b.x - c.x) * c.s, oy = Ht / 2 - (Ht / 2 + mg) * r + (b.y - c.y) * c.s;
    const ww = (Wd + 2 * mg) * r, hh = (Ht + 2 * mg) * r;
    if (r > .6 && r < 1.7 && ox <= 0 && oy <= 0 && ox + ww >= Wd && oy + hh >= Ht && performance.now() - baseT < 400){
      ctx.drawImage(BASE.cv, ox, oy, ww, hh);
      clearTimeout(base.t); base.t = setTimeout(pedir, 180);
      return;
    }
  }
  pintarBase(c, k); baseT = performance.now();
  ctx.drawImage(BASE.cv, -BASE.m, -BASE.m, Wd + 2 * BASE.m, Ht + 2 * BASE.m);
}
function dibujarMapa(t){
  const c = cam;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  base(c);
  ctx.setTransform(DPR * c.s, 0, 0, DPR * c.s, DPR * (Wd / 2 - c.x * c.s), DPR * (Ht / 2 - c.y * c.s));
  // contorno del país seleccionado o bajo el cursor
  const contorno = (iso, col, w) => { const p = PAISES.find(x => x.iso === iso); if (p){ ctx.strokeStyle = col; ctx.lineWidth = w / c.s; ctx.stroke(p.path); } };
  if (S.hov?.pais) contorno(S.hov.pais, "rgba(205,234,248,.55)", 1.2);
  if (S.sel?.k === "a" && A[S.sel.id]?.iso) contorno(A[S.sel.id].iso, "#cdeaf8", 1.6);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const sel = S.sel, foco = focoSel();
  // relaciones de la selección
  if (sel && sel.k === "a" && A[sel.id] && A[sel.id].t === "e"){
    for (const v of V){
      if (v.t === "miembro" || S.offTipo.has(v.t)) continue;
      const o = v.a === sel.id ? v.b : v.b === sel.id ? v.a : null;
      if (!o || A[o].t !== "e") continue;
      arco(A[sel.id].cap, A[o].cap, VI.tipos[v.t].c, v.t === "rival");
    }
  }
  if (sel && sel.k === "l" && L[sel.id]){
    for (const id of L[sel.id].act) if (A[id] && A[id].t === "e") arco(L[sel.id], A[id].cap, LU.cats[L[sel.id].cat].c, true, .55);
  }

  if (S.sim){
    S.sim.a.forEach(p => arco(p, S.sim.T, "#6fa8dc", false, .8));
    S.sim.b.forEach(p => arco(p, S.sim.T, "#e0503f", true, .8));
    const [x, y] = aPantalla(mx(S.sim.T.lon), my(S.sim.T.lat));
    ctx.strokeStyle = "#cdeaf8"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.moveTo(x - 17, y); ctx.lineTo(x - 6, y); ctx.moveTo(x + 6, y); ctx.lineTo(x + 17, y); ctx.moveTo(x, y - 17); ctx.lineTo(x, y - 6); ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 17); ctx.stroke();
    etiqueta("TEATRO · " + S.sim.T.n.toUpperCase(), x + 20, y - 8, "#cdeaf8", 10, .12);
  }
  if (S.bloq){
    ctx.strokeStyle = "#5ec4d6"; ctx.lineWidth = 1.6; ctx.globalAlpha = .9; ctx.setLineDash([6, 5]);
    for (const r of S.bloq.rutas){ ctx.beginPath(); r.forEach(([la, lo], i) => { const [x, y] = aPantalla(mx(lo), my(la)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    const [x, y] = aPantalla(mx(S.bloq.l.lon), my(S.bloq.l.lat));
    ctx.strokeStyle = "#e0503f"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - 7, y - 7); ctx.lineTo(x + 7, y + 7); ctx.moveTo(x + 7, y - 7); ctx.lineTo(x - 7, y + 7); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.stroke();
    etiqueta("BLOQUEO · " + S.bloq.l.n.toUpperCase(), x + 20, y - 8, "#f08a7c", 10, .12);
  }
  const pulso = ((t - S.t0) / 1800) % 1;
  // lugares
  for (const l of LU.l){
    if (S.camp) break;
    if (S.offCat.has(l.cat) && !(sel && (sel.id === l.id || sel.k === "e" && EV.e[sel.id].l === l.id))) continue;
    const [x, y] = aPantalla(mx(l.lon), my(l.lat));
    if (x < -20 || y < -20 || x > Wd + 20 || y > Ht + 20) continue;
    const col = LU.cats[l.cat].c, on = sel && (sel.k === "l" && sel.id === l.id || sel.k === "e" && EV.e[sel.id].l === l.id);
    const tenue = foco && !foco.has("l:" + l.id) && !on;
    ctx.globalAlpha = tenue ? .25 : 1;
    const r = on ? 7 : 4.5;
    if (l.cat === "conflicto" && !RM && !tenue){
      ctx.strokeStyle = col; ctx.globalAlpha = (1 - pulso) * .7; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, r + pulso * 14, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (NTC["l" + l.id] && !S.offBloq.has("_nt") && !tenue) halo(x, y, r, NTC["l" + l.id], t);
    forma(l.cat, x, y, r, col, on);
    if (on || S.hov?.id === l.id || (c.s > 7 && !tenue)) etiqueta(l.n, x + r + 5, y + 3, col, 10);
    ctx.globalAlpha = 1;
    S.hits.push({k: "l", id: l.id, x, y, r: r + 5});
  }
  // actores (Estados)
  if (!S.offBloq.has("_act") && !S.camp) for (const a of AC.a){
    if (a.t !== "e" || S.offBloq.has(a.b)) continue;
    const [x, y] = aPantalla(mx(a.cap.lon), my(a.cap.lat));
    if (x < -40 || y < -20 || x > Wd + 40 || y > Ht + 20) continue;
    const col = AC.bloques[a.b].c, on = sel && (sel.k === "a" && sel.id === a.id || sel.k === "e" && EV.e[sel.id].a === a.id);
    const tenue = foco && !foco.has("a:" + a.id) && !on;
    const r = radioA(a);
    ctx.globalAlpha = tenue ? .22 : 1;
    if (NTC["a" + a.id] && !S.offBloq.has("_nt") && !tenue) halo(x, y, r, NTC["a" + a.id], t);
    ctx.fillStyle = col + "33"; ctx.strokeStyle = col; ctx.lineWidth = on ? 2 : 1.1;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill();
    if (on){ ctx.strokeStyle = "#cdeaf8"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.stroke(); }
    const grande = (a.ind.pib || 0) > 1700 || c.s > 5.5;
    if (on || grande || S.hov?.id === a.id) etiqueta(a.n.toUpperCase(), x + r + 5, y + 3.5, on ? "#cdeaf8" : "#a3b3bd", 10, .14);
    ctx.globalAlpha = 1;
    S.hits.push({k: "a", id: a.id, x, y, r: r + 4});
  }
}
const radioA = a => 3.5 + Math.sqrt(a.ind.pib || 120) / 26;

function forma(cat, x, y, r, col, on){
  ctx.fillStyle = on ? col : col + "55"; ctx.strokeStyle = col; ctx.lineWidth = 1.3;
  ctx.beginPath();
  if (cat === "paso"){ ctx.moveTo(x, y - r - 1); ctx.lineTo(x + r + 1, y); ctx.lineTo(x, y + r + 1); ctx.lineTo(x - r - 1, y); ctx.closePath(); }
  else if (cat === "recurso"){ ctx.rect(x - r * .85, y - r * .85, r * 1.7, r * 1.7); }
  else if (cat === "base"){ ctx.moveTo(x, y - r - 1); ctx.lineTo(x + r, y + r * .8); ctx.lineTo(x - r, y + r * .8); ctx.closePath(); }
  else if (cat === "hito"){ ctx.arc(x, y, r, 0, 7); ctx.fillStyle = "transparent"; }
  else ctx.arc(x, y, r * .85, 0, 7);
  ctx.fill(); ctx.stroke();
}
// halo de actualidad: más ancho cuantas más noticias recientes; respira suavemente
function halo(x, y, r, n, t){
  const k = Math.min(1, Math.log2(1 + n) / 4), fase = RM ? .5 : (Math.sin((t - S.t0) / 900) + 1) / 2;
  const R = r + 5 + k * 10 + fase * 3;
  const g = ctx.createRadialGradient(x, y, r, x, y, R);
  g.addColorStop(0, "rgba(205,234,248,0)"); g.addColorStop(.7, `rgba(205,234,248,${.10 + k * .18})`); g.addColorStop(1, "rgba(205,234,248,0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
}
function etiqueta(txt, x, y, col, size = 10, sp = 0){
  ctx.font = `500 ${size}px "IBM Plex Mono", monospace`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = sp ? `${sp}em` : "0px";
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(6,10,14,.85)"; ctx.strokeText(txt, x, y);
  ctx.fillStyle = col; ctx.fillText(txt, x, y);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
}
function arco(p, q, col, disc, alpha = .85){
  const [x1, y1] = aPantalla(mx(p.lon), my(p.lat)), [x2, y2] = aPantalla(mx(q.lon), my(q.lat));
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  const cx = (x1 + x2) / 2 - dy * .18, cy = (y1 + y2) / 2 + dx * .18 - d * .08;
  ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = 1.4;
  if (disc) ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}
function focoSel(){
  const s = S.sel; if (!s) return null;
  const f = new Set();
  if (s.k === "a"){ f.add("a:" + s.id); V.forEach(v => { if (v.a === s.id) f.add("a:" + v.b); if (v.b === s.id) f.add("a:" + v.a); }); LU.l.forEach(l => l.act.includes(s.id) && f.add("l:" + l.id)); return f; }
  if (s.k === "l"){ f.add("l:" + s.id); L[s.id].act.forEach(a => f.add("a:" + a)); return f; }
  if (s.k === "w"){ (OPER[s.id] || []).forEach(a => f.add("a:" + a)); return f; }
  return null;
}

/* ───────────── red de relaciones (fuerzas) ───────────── */
let nodos = [], simAlpha = 0;
function iniciarRed(){
  nodos = AC.a.map(a => ({id: a.id, x: mx(a.cap.lon) * 2.2 + (Math.random() - .5) * 20, y: my(a.cap.lat) * 2.2 + (Math.random() - .5) * 20, vx: 0, vy: 0}));
  simAlpha = 1;
  for (let i = 0; i < 260; i++) paso(1);
  simAlpha = .3;
  camRed.x = 0; camRed.y = 0; camRed.s = Math.min(Wd, Ht) / 820;
}
const NID = () => Object.fromEntries(nodos.map(n => [n.id, n]));
function paso(k = 1){
  const N = NID(), n = nodos.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++){
    const a = nodos[i], b = nodos[j]; let dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy + .01;
    const f = 5200 / d2 * simAlpha * k, d = Math.sqrt(d2);
    a.vx -= dx / d * f; a.vy -= dy / d * f; b.vx += dx / d * f; b.vy += dy / d * f;
  }
  for (const v of V){
    if (S.offTipo.has(v.t) && v.t !== "miembro") continue;
    const a = N[v.a], b = N[v.b]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const L0 = v.t === "miembro" ? 90 : v.t === "rival" ? 210 : 130, kk = v.t === "miembro" ? .012 : .02;
    const f = (d - L0) * kk * simAlpha * k;
    a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
  }
  for (const a of nodos){ a.vx -= a.x * .004 * simAlpha; a.vy -= a.y * .006 * simAlpha; a.x += a.vx; a.y += a.vy; a.vx *= .55; a.vy *= .55; }
  simAlpha *= .985;
}
function dibujarRed(){
  if (simAlpha > .01) paso();
  const N = NID(), sel = S.sel && S.sel.k === "a" ? S.sel.id : null;
  const vec = new Set(); if (sel){ vec.add(sel); V.forEach(v => { if (v.a === sel) vec.add(v.b); if (v.b === sel) vec.add(v.a); }); }
  for (const v of V){
    if (S.offTipo.has(v.t)) continue;
    const a = N[v.a], b = N[v.b];
    const [x1, y1] = aPantalla(a.x, a.y), [x2, y2] = aPantalla(b.x, b.y);
    const act = sel && (v.a === sel || v.b === sel);
    ctx.globalAlpha = sel ? (act ? .95 : .07) : (v.t === "miembro" ? .3 : .55);
    ctx.strokeStyle = VI.tipos[v.t].c; ctx.lineWidth = act ? 1.8 : 1;
    if (v.t === "rival") ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
  for (const nd of nodos){
    const a = A[nd.id]; if (S.offBloq.has(a.b)) continue;
    const [x, y] = aPantalla(nd.x, nd.y), col = AC.bloques[a.b].c;
    const tenue = sel && !vec.has(a.id), on = sel === a.id;
    ctx.globalAlpha = tenue ? .2 : 1;
    const r = a.t === "o" ? 8 : radioA(a) + 1;
    ctx.fillStyle = col + "40"; ctx.strokeStyle = on ? "#cdeaf8" : col; ctx.lineWidth = on ? 2 : 1.2;
    ctx.beginPath(); if (a.t === "o") ctx.rect(x - r, y - r, r * 2, r * 2); else ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    etiqueta(a.n.length > 18 ? a.id.toUpperCase() : a.n.toUpperCase(), x + r + 5, y + 3.5, on ? "#cdeaf8" : "#a3b3bd", 10, .1);
    ctx.globalAlpha = 1;
    S.hits.push({k: "a", id: a.id, x, y, r: r + 4});
  }
}

/* ───────────── cámara y vuelo ───────────── */
let vuelo = null;
function volar(lon, lat, s){
  S.toco = true;
  const c = cam, de = {x: c.x, y: c.y, s: c.s};
  let px = mx(lon), py = my(lat);
  // compensa los paneles para que el punto quede en la zona visible
  if (!MOVIL()){
    const tgt = s || Math.max(c.s, 5);
    const izq = !$("#panel").hidden ? ($("#panel").offsetWidth + 60) : 60, der = !$("#dossier").hidden ? ($("#dossier").offsetWidth + 20) : 0;
    px += ((der - izq) / 2) / tgt;
    if (S.view === "crono") py += 100 / tgt;
  } else {
    const hoja = [$("#dossier"), $("#panel")].find(x => !x.hidden), bot = hoja ? hoja.getBoundingClientRect().top : Ht - 90;
    py += (Ht / 2 - (52 + bot) / 2) / (s || Math.max(c.s, 5));
  }
  const a = {x: px, y: py, s: s || Math.max(c.s, 5)};
  if (RM){ Object.assign(cam, a); pedir(); return; }
  const t0 = performance.now(), dur = 900;
  vuelo = t => {
    const k = Math.min(1, (t - t0) / dur), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const zoomOut = Math.sin(k * Math.PI) * .25;
    cam.x = de.x + (a.x - de.x) * e; cam.y = de.y + (a.y - de.y) * e;
    cam.s = (de.s + (a.s - de.s) * e) * (1 - zoomOut);
    if (k >= 1) vuelo = null;
  };
  pedir();
}

/* ───────────── interacción con el lienzo ───────────── */
const ptrs = new Map(); let arr = null, movido = 0, pinch = null;
cv.addEventListener("pointerdown", e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY}); S.toco = true;
  if (ptrs.size === 1){ arr = {x: e.clientX, y: e.clientY}; movido = 0; }
  if (ptrs.size === 2){ const [p, q] = [...ptrs.values()]; pinch = {d: Math.hypot(p.x - q.x, p.y - q.y), s: C().s}; }
  vuelo = null;
});
cv.addEventListener("pointermove", e => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (ptrs.size === 2 && pinch){
    const [p, q] = [...ptrs.values()], d = Math.hypot(p.x - q.x, p.y - q.y);
    zoomEn((p.x + q.x) / 2, (p.y + q.y) / 2, pinch.s * d / pinch.d / C().s); movido = 99; return;
  }
  if (arr && ptrs.size === 1){
    const dx = e.clientX - arr.x, dy = e.clientY - arr.y; movido += Math.abs(dx) + Math.abs(dy);
    const c = C(); c.x -= dx / c.s; c.y -= dy / c.s; arr = {x: e.clientX, y: e.clientY}; movT = performance.now();
    if (movido > 4) cv.classList.add("drag");
    pedir(); return;
  }
  hover(e.clientX, e.clientY);
});
const soltar = e => {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (ptrs.size === 0){
    cv.classList.remove("drag");
    if (arr && movido < 6 && e.type === "pointerup"){
      const h = golpe(e.clientX, e.clientY);
      if (h && h.k !== "x") abrir(h.k, h.id, S.view !== "red" && !h.pais); else if (S.sel){ cerrarFicha(); }
    }
    arr = null;
  }
};
cv.addEventListener("pointerup", soltar);
cv.addEventListener("pointercancel", soltar);
cv.addEventListener("pointerleave", () => { $("#tip").hidden = true; S.hov = null; });
cv.addEventListener("wheel", e => { e.preventDefault(); S.toco = true; zoomEn(e.clientX, e.clientY, Math.exp(-e.deltaY * .0015)); }, {passive: false});
function zoomEn(sx, sy, f){
  const c = C(), [wx, wy] = aMundo(sx, sy);
  const min = S.view === "red" ? .3 : 1.1, max = S.view === "red" ? 6 : 60;
  c.s = Math.max(min, Math.min(max, c.s * f));
  c.x = wx - (sx - Wd / 2) / c.s; c.y = wy - (sy - Ht / 2) / c.s;
  movT = performance.now(); pedir();
}
function golpe(x, y){
  let m = null, md = 1e9;
  for (const h of S.hits){ const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < md){ md = d; m = h; } }
  if (m || S.view === "red") return m;
  const p = paisEn(...aMundo(x, y));
  if (!p) return null;
  return p.a ? {k: "a", id: p.a, pais: p.iso} : {k: "x", id: p.iso, n: p.n, pais: p.iso};
}
function hover(x, y){
  const h = golpe(x, y), tip = $("#tip");
  const id = h ? h.k + h.id : null;
  if (id !== (S.hov ? S.hov.k + S.hov.id : null)){ S.hov = h; pedir(); }
  cv.classList.toggle("hov", !!h && h.k !== "x");
  if (!h){ tip.hidden = true; return; }
  if (h.k === "x"){ tip.innerHTML = `<b>${esc(h.n)}</b><small>Fuera del atlas</small>`; tip.hidden = false; tip.style.left = Math.min(x + 14, Wd - tip.offsetWidth - 8) + "px"; tip.style.top = (y + 14) + "px"; return; }
  const o = h.k === "a" ? A[h.id] : L[h.id];
  const sub = h.k === "a" ? (o.t === "o" ? "Organización" : AC.bloques[o.b].n) : LU.cats[o.cat].n;
  const nn = NTC[h.k + h.id];
  const vc = h.k === "a" && o.t === "e" && S.coro !== "bloque" ? valorCoro(o) : "";
  tip.innerHTML = `<b>${esc(o.n)}</b><small>${esc(sub)}</small>${vc ? `<small class="tip-nt">${esc(vc)}</small>` : ""}${nn ? `<small class="tip-nt">${nn} ${nn === 1 ? "noticia" : "noticias"} en las últimas 48 h</small>` : ""}`;
  tip.hidden = false;
  tip.style.left = Math.min(x + 14, Wd - tip.offsetWidth - 8) + "px"; tip.style.top = (y + 14) + "px";
}

/* ───────────── vistas ───────────── */
function vista(v){
  S.view = v;
  document.querySelectorAll("#views button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  $("#crono").hidden = v !== "crono";
  $("#app").className = "v-" + v;
  $("#stMode").innerHTML = `<b>${{mapa: "MAPA", red: "RED", crono: "CRONOLOGÍA"}[v]}</b>`;
  $("#stInfo").textContent = v === "red" ? "ARRASTRA · RUEDA PARA ACERCAR · TOCA UN ACTOR PARA VER SUS VÍNCULOS" : v === "crono" ? "DESLIZA LA LÍNEA DEL TIEMPO · TOCA UN HITO" : "ARRASTRA · RUEDA PARA ACERCAR · TOCA UN PUNTO";
  if (v === "red" && !nodos.length) iniciarRed();
  if (v === "red") simAlpha = Math.max(simAlpha, .15);
  if (v === "crono") renderCrono();
  leyenda(); pedir();
}
document.querySelectorAll("#views button").forEach(b => b.onclick = () => vista(b.dataset.v));

function selectorCoro(){
  const box = $("#coro"); if (!box) return;
  box.hidden = S.view === "red";
  box.innerHTML = `<span>COLOREAR</span><select id="coroSel" aria-label="Colorear los países por">${Object.entries(CORO).map(([k, m]) => `<option value="${k}" ${S.coro === k ? "selected" : ""}>${m.n}</option>`).join("")}</select>${CORO[S.coro].v ? `<i class="coro-esc" title="De menos a más"></i>` : ""}`;
  box.querySelector("select").onchange = e => { S.coro = e.target.value; localStorage.setItem("orbis.coro", S.coro); rangoCoro(); selectorCoro(); pedir(); };
}
function leyenda(){
  selectorCoro();
  const lg = $("#legend"); let h = "";
  if (S.view === "red"){
    for (const [k, t] of Object.entries(VI.tipos)) h += `<button data-t="${k}" class="${S.offTipo.has(k) ? "off" : ""}" aria-pressed="${!S.offTipo.has(k)}"><i class="ln" style="background:${t.c}"></i>${t.n}</button>`;
  } else {
    h += `<button data-b="_act" class="${S.offBloq.has("_act") ? "off" : ""}"><i style="background:transparent;border:1px solid var(--bl)"></i>Potencias</button>`;
    if (NT) h += `<button data-b="_nt" class="${S.offBloq.has("_nt") ? "off" : ""}" aria-pressed="${!S.offBloq.has("_nt")}" title="Brillan los actores y lugares que aparecen en las noticias de las últimas 48 horas"><i style="background:radial-gradient(#cdeaf8,transparent 70%)"></i>En las noticias</button>`;
    for (const [k, c] of Object.entries(LU.cats)) h += `<button data-c="${k}" class="${S.offCat.has(k) ? "off" : ""}" aria-pressed="${!S.offCat.has(k)}"><i style="background:${c.c}"></i>${c.n}</button>`;
  }
  lg.innerHTML = h;
  lg.querySelectorAll("button").forEach(b => b.onclick = () => {
    const [set, k] = b.dataset.t ? [S.offTipo, b.dataset.t] : b.dataset.c ? [S.offCat, b.dataset.c] : [S.offBloq, b.dataset.b];
    set.has(k) ? set.delete(k) : set.add(k);
    if (b.dataset.t) simAlpha = .3;
    leyenda(); pedir();
  });
}

/* ───────────── cronología ───────────── */
function renderCrono(){
  const box = $("#cronoIn"); if (box.dataset.ok) return marcarCrono();
  const PASO = 158, x = i => 24 + i * PASO;
  let h = `<div class="cr-track" style="width:${x(EV.e.length) + 40}px"><div class="cr-axis"></div>`;
  for (const er of EV.eras){
    const i0 = EV.e.findIndex(e => e.y >= er.y0); if (i0 < 0) continue;
    h += `<div class="cr-era" style="left:${x(i0) - 8}px">${esc(er.n.toUpperCase())}</div>`;
  }
  EV.e.forEach((e, i) => h += `<button class="cr-ev" data-i="${i}" style="left:${x(i)}px"><div class="cr-y">${e.y}</div><div class="cr-t">${esc(e.n)}</div></button>`);
  box.innerHTML = h + "</div>"; box.dataset.ok = 1;
  box.querySelectorAll(".cr-ev").forEach(b => b.onclick = () => abrir("e", +b.dataset.i, true));
  box.addEventListener("wheel", e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)){ box.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive: false});
  box.scrollLeft = box.scrollWidth;
  marcarCrono();
}
function marcarCrono(){
  document.querySelectorAll(".cr-ev").forEach(b => b.classList.toggle("on", S.sel?.k === "e" && +b.dataset.i === S.sel.id));
}

/* ───────────── fichas ───────────── */
const ds = $("#dossier"), dsB = $("#dsB");
function abrir(k, id, fly){
  if (k === "a" && !A[id] || k === "l" && !L[id] || k === "p" && !P[id] || k === "e" && !EV.e[id] || k === "w" && !ARM[id]) return;
  S.sel = {k, id};
  if (hablando) callar();
  // abrir una ficha devuelve al mapa de hoy: se para la campaña (sigue en su panel, lista para reanudar)
  if (S.camp){ salirCamp(); botonPlay(); }
  ({a: fichaActor, l: fichaLugar, p: fichaPensador, e: fichaEvento, w: fichaArma})[k](id);
  ds.hidden = false; dsB.scrollTop = 0;
  if (MOVIL()) $("#panel").hidden = true;
  history.replaceState(null, "", `#${k}=${k === "e" ? id : id}`);
  if (fly && k === "w" && S.view === "mapa") encuadre(); // el mundo entero, para ver todos los países que usan el arma
  if (fly && S.view !== "red" && k !== "w"){
    const p = k === "a" ? A[id].cap : k === "l" ? L[id] : k === "e" ? posEvento(EV.e[id]) : P[id].mapa;
    if (p) volar(p.lon, p.lat, k === "l" ? 6.5 : k === "a" && A[id].t === "o" ? 4 : 4.5);
  }
  if (S.view === "red" && k !== "a") vista("mapa");
  marcarCrono(); pedir();
}
function posEvento(e){ return e.l ? L[e.l] : e.a ? A[e.a].cap : e.t && P[e.t].mapa ? P[e.t].mapa : null; }

/* ───────────── escuchar (voz del navegador) ───────────── */
const VOZ = "speechSynthesis" in window ? speechSynthesis : null, oir = $("#dsOir");
let hablando = false, vozBtn = null;
if (VOZ){ oir.hidden = false; oir.onclick = () => hablando ? callar() : leerFicha(); }
function vozEs(){
  const vs = VOZ.getVoices().filter(v => /^es/i.test(v.lang));
  return vs.find(v => /419|MX|US|CL|AR|CO/i.test(v.lang) && /natural|online|google/i.test(v.name))
      || vs.find(v => /natural|online|google/i.test(v.name))
      || vs.find(v => /419|MX|US|CL|AR|CO/i.test(v.lang)) || vs[0];
}
const frase = t => { t = t.trim().replace(/\s+/g, " "); return t && !/[.!?…:]$/.test(t) ? t + "." : t; };
const titulo = t => t.charAt(0) + t.slice(1).toLowerCase();
function textoFicha(){
  const out = [];
  dsB.querySelectorAll(".ds-k,.ds-n,.ds-s,.dato,.prose,blockquote,.wiki:not(.cargando)>div,h4,.lst li").forEach(el => {
    if (el.matches(".ds-k")){ out.push(frase(titulo(el.textContent))); return; }
    if (el.matches("h4")){ const n = el.nextElementSibling; if (n?.matches(".lst,.prose")) out.push(frase(titulo(el.textContent))); return; }
    if (el.closest(".wiki")){ const c = el.cloneNode(true); c.querySelectorAll(".w-k,a").forEach(x => x.remove()); out.push(frase("Según Wikipedia: " + c.textContent)); return; }
    out.push(frase(el.textContent.replace(/·/g, ",").replace(/(\d)°/g, "$1 grados").replace(/\ba\. C\./g, "antes de Cristo")));
  });
  return out.filter(Boolean);
}
function trozos(partes){
  // Chrome corta los enunciados largos: se leen en trozos de una o dos oraciones
  const r = [];
  partes.forEach(p => (p.match(/[^.!?…]+[.!?…]+["»”)]?\s*|[^.!?…]+$/g) || [p]).forEach(o => {
    o = o.trim(); if (!o) return;
    if (r.length && r[r.length - 1].length + o.length < 180 && !r[r.length - 1].endsWith(":")) r[r.length - 1] += " " + o; else r.push(o);
  }));
  return r;
}
function leerFicha(){ if (VOZ && !ds.hidden) hablar(textoFicha(), oir); }
// lee una lista de textos y refleja el estado en el botón que la lanzó
function hablar(partes, btn){
  if (!VOZ) return;
  VOZ.cancel(); if (hablando) estadoVoz(false);
  const t = trozos(partes); if (!t.length) return;
  const v = vozEs();
  vozBtn = btn; estadoVoz(true);
  t.forEach((s, i) => {
    const u = new SpeechSynthesisUtterance(s);
    u.lang = v?.lang || "es-ES"; if (v) u.voice = v; u.rate = 1;
    if (i === t.length - 1) u.onend = () => estadoVoz(false);
    u.onerror = e => { if (e.error !== "interrupted" && e.error !== "canceled") estadoVoz(false); };
    VOZ.speak(u);
  });
}
function callar(){ if (VOZ){ VOZ.cancel(); estadoVoz(false); } }
function estadoVoz(on){
  hablando = on;
  const b = vozBtn || oir;
  b.setAttribute("aria-pressed", on);
  b.setAttribute("aria-label", on ? "Detener lectura" : b.dataset.l || "Escuchar ficha");
  b.querySelector("span").textContent = on ? "DETENER" : b.dataset.t || "ESCUCHAR";
  if (!on) vozBtn = null;
}
const OIR_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8h3l4-3.5v11L6 12H3zM13 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10"/></svg>`;
VOZ?.getVoices(); // Chrome carga las voces de forma diferida

function cerrarFicha(){ callar(); ds.hidden = true; S.sel = null; history.replaceState(null, "", location.pathname + location.search); marcarCrono(); pedir(); }
$("#dsX").onclick = cerrarFicha;

const enlace = (k, id, txt) => `<a href="#${k}=${id}" data-go="${k}:${id}">${esc(txt)}</a>`;
dsB.addEventListener("click", irA); $("#panelB").addEventListener("click", irA);
function irA(e){
  const g = e.target.closest("[data-go]"); if (!g) return;
  e.preventDefault(); const [k, id] = g.dataset.go.split(":");
  abrir(k, k === "e" ? +id : id, true);
}
function wikiCaja(titulo, sinImg){
  const id = "w" + Math.random().toString(36).slice(2, 8);
  setTimeout(() => wiki(titulo).then(w => {
    const el = document.getElementById(id); if (!el) return;
    if (!w){ el.innerHTML = `<div><span class="w-k">WIKIPEDIA</span>Sin conexión con Wikipedia en este momento.</div>`; return; }
    el.classList.remove("cargando");
    el.innerHTML = (w.img && !sinImg ? `<img src="${esc(w.img)}" alt="" loading="lazy">` : "") + `<div><span class="w-k">WIKIPEDIA · EN VIVO</span>${esc(w.txt)} <a href="${esc(w.url)}" target="_blank" rel="noopener">Leer más</a></div>`;
  }));
  return `<div class="wiki cargando" id="${id}"><div><span class="w-k">WIKIPEDIA</span>Consultando…</div></div>`;
}
const WK = new Map();
async function wiki(t){
  if (WK.has(t)) return WK.get(t);
  try{
    const r = await fetch(`https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t)}`);
    if (!r.ok) throw 0;
    const j = await r.json();
    let txt = j.extract || ""; if (txt.length > 520) txt = txt.slice(0, txt.lastIndexOf(" ", 520)) + "…";
    const w = {txt, img: j.thumbnail?.source, url: j.content_urls?.desktop?.page || `https://es.wikipedia.org/wiki/${t}`};
    WK.set(t, w); return w;
  }catch{ return null; }
}
const noticias = q => `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=es-419&gl=US&ceid=US:es-419`;
const lista = (arr, cls = "") => arr && arr.length ? `<ul class="lst ${cls}">${arr.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";

function maxInd(k){ return Math.max(...AC.a.filter(a => a.t === "e" || a.id === "ue").map(a => a.ind[k] || 0)); }
function barras(a){
  const filas = [["pob", "Población", "M"], ["pib", "PIB", "mm $"], ["gm", "Gasto militar", "mm $"], ["nuc", "Ojivas nucleares", ""]];
  return `<div class="ind">${filas.map(([k, n, u]) => {
    const v = a.ind[k], m = maxInd(k), w = v ? Math.max(1.5, Math.sqrt(v / m) * 100) : 0;
    return `<div class="ind-r"><span>${n}</span><div class="bar"><i style="width:${w}%"></i></div><b>${v == null ? "s/d" : fmt(v) + (u ? " " + u : "")}</b></div>`;
  }).join("")}</div><p class="nota">Barras en escala de raíz cuadrada respecto al máximo. ${esc(AC.nota)}</p>`;
}

function militar(a){
  const m = a.mil, F = [["act", "Efectivos activos", " mil"], ["res", "Reservistas", " mil"], ["tan", "Carros de combate", ""], ["cmb", "Aviones de combate", ""], ["hel", "Helicópteros de ataque", ""], ["sub", "Submarinos", ""], ["sup", "Buques principales", ""], ["pa", "Portaaviones", ""]];
  return `<h4>CAPACIDAD MILITAR</h4><div class="mil">${F.map(([k, n, u]) => `<div><b>${fmt(m[k])}${u}</b><span>${n}</span></div>`).join("")}<div><b>${fmt(a.ind.nuc || 0)}</b><span>Ojivas nucleares</span></div></div>
  <div class="mil-q"><span>Calidad tecnológica</span><div class="bar"><i style="width:${m.cal * 100}%"></i></div><span>Proyección lejos de casa</span><div class="bar"><i style="width:${m.proy * 100}%"></i></div></div>
  <p class="prose" style="font-size:15px;margin-top:10px">${esc(m.txt)}</p>
  <div class="links" style="border:0;padding:0;margin-top:10px"><button class="btn pri" data-sim="${a.id}">SIMULAR UN CONFLICTO</button></div>`;
}
function fichaActor(id){
  const a = A[id], bl = AC.bloques[a.b];
  $("#dsT").textContent = a.t === "o" ? "ORGANIZACIÓN" : "ACTOR";
  const vs = V.filter(v => v.a === id || v.b === id);
  const porTipo = {};
  vs.forEach(v => (porTipo[v.t] ||= []).push(v));
  const lug = LU.l.filter(l => l.act.includes(id));
  const evs = EV.e.map((e, i) => [e, i]).filter(([e]) => e.a === id || (e.l && L[e.l].act.includes(id)));
  const miembros = a.t === "o" ? vs.filter(v => v.t === "miembro" && v.b === id).map(v => v.a) : [];
  let h = `<div class="ds-k"><i style="background:${bl.c}"></i>${esc(bl.n.toUpperCase())}</div>
  <div class="ds-n">${esc(a.n)}</div>
  <div class="ds-s">${a.t === "o" ? `Fundación ${a.fund} · ${a.miem} miembros · Sede: ${esc(a.cap.n)}` : `Capital: ${esc(a.cap.n)}`}</div>
  <p class="prose" style="margin-top:16px">${esc(a.res)}</p>
  ${wikiCaja(a.w)}`;
  if (a.t === "e" || a.id === "ue") h += `<h4>INDICADORES</h4>${barras(a)}`;
  if (a.t === "e" && a.ind.pib && a.ind.gm) h += `<p class="nota">Gasto militar: ${fmt(a.ind.gm / a.ind.pib * 100, 1)} % del PIB · PIB por habitante: ${fmt(a.ind.pib / a.ind.pob * 1000)} $</p>`;
  if (a.mil) h += militar(a);
  if (a.t === "e") h += arsenal(id);
  h += `<h4>INTERESES</h4>${lista(a.int)}`;
  h += `<div class="cols"><div><h4>FORTALEZAS</h4>${lista(a.fz, "fz")}</div><div><h4>VULNERABILIDADES</h4>${lista(a.vu, "vu")}</div></div>`;
  if (miembros.length) h += `<h4>MIEMBROS EN EL ATLAS</h4><div class="chips">${miembros.map(m => `<button class="chip" data-go="a:${m}"><i style="background:${AC.bloques[A[m].b].c}"></i>${esc(A[m].n)}</button>`).join("")}</div>`;
  for (const t of ["alianza", "socio", "depende", "rival", "miembro"]){
    const arr = (porTipo[t] || []).filter(v => !(t === "miembro" && v.b === id));
    if (!arr.length) continue;
    h += `<h4>${VI.tipos[t].n.toUpperCase()}</h4>` + arr.map(v => { const o = v.a === id ? v.b : v.a; return `<button class="vin" data-go="a:${o}"><i style="background:${VI.tipos[t].c}"></i><div><b>${esc(A[o].n)}</b>${v.d ? `<small>${esc(v.d)}</small>` : ""}</div></button>`; }).join("");
  }
  if (lug.length) h += `<h4>EN EL MAPA</h4>` + lug.map(l => `<button class="vin" data-go="l:${l.id}"><i style="background:${LU.cats[l.cat].c}"></i><div><b>${esc(l.n)}</b><small>${esc(LU.cats[l.cat].n)}</small></div></button>`).join("");
  if (evs.length) h += `<h4>EN LA CRONOLOGÍA</h4>` + evs.map(([e, i]) => `<button class="vin" data-go="e:${i}"><i style="background:var(--ice)"></i><div><b>${e.y} · ${esc(e.n)}</b></div></button>`).join("");
  h += noticiasDe("a", id);
  h += `<div class="links"><a class="btn pri" href="${noticias(a.n + " geopolítica")}" target="_blank" rel="noopener">NOTICIAS DE HOY ↗</a><a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(a.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a>${a.t === "e" ? `<button class="btn" data-cmp="${id}">COMPARAR</button>` : ""}</div>`;
  dsB.innerHTML = h;
  dsB.querySelector("[data-cmp]")?.addEventListener("click", () => { CMP[0] = id; seccion("comparar"); });
  dsB.querySelector("[data-sim]")?.addEventListener("click", () => {
    if (!SIM.a.includes(id) && !SIM.b.includes(id)){
      const r = V.find(v => v.t === "rival" && (v.a === id || v.b === id) && A[v.a === id ? v.b : v.a].mil);
      SIM.a = [id]; SIM.b = [r ? (r.a === id ? r.b : r.a) : id === "eeuu" ? "china" : "eeuu"]; SIM.lugar = "capB"; SIM.ult = null;
    }
    seccion("simular");
  });
}

function fichaLugar(id){
  const l = L[id], c = LU.cats[l.cat];
  $("#dsT").textContent = c.n.toUpperCase();
  const evs = EV.e.map((e, i) => [e, i]).filter(([e]) => e.l === id);
  let h = `<div class="ds-k"><i style="background:${c.c}"></i>${esc(c.n.toUpperCase())}</div>
  <div class="ds-n">${esc(l.n)}</div>
  <div class="ds-s">${fmt(Math.abs(l.lat), 2)}° ${l.lat >= 0 ? "N" : "S"} · ${fmt(Math.abs(l.lon), 2)}° ${l.lon >= 0 ? "E" : "O"}</div>
  <div class="dato" style="border-color:${c.c};background:${c.c}12">${esc(l.dato)}</div>
  <p class="prose">${esc(l.res)}</p>
  ${wikiCaja(l.w)}`;
  if (l.act.length) h += `<h4>ACTORES IMPLICADOS</h4><div class="chips">${l.act.filter(a => A[a]).map(a => `<button class="chip" data-go="a:${a}"><i style="background:${AC.bloques[A[a].b].c}"></i>${esc(A[a].n)}</button>`).join("")}</div>`;
  const cerca = LU.l.filter(o => o.id !== id && Math.hypot(o.lat - l.lat, o.lon - l.lon) < 14).slice(0, 5);
  if (cerca.length) h += `<h4>CERCA</h4>` + cerca.map(o => `<button class="vin" data-go="l:${o.id}"><i style="background:${LU.cats[o.cat].c}"></i><div><b>${esc(o.n)}</b><small>${esc(LU.cats[o.cat].n)}</small></div></button>`).join("");
  if (evs.length) h += `<h4>EN LA CRONOLOGÍA</h4>` + evs.map(([e, i]) => `<button class="vin" data-go="e:${i}"><i style="background:var(--ice)"></i><div><b>${e.y} · ${esc(e.n)}</b></div></button>`).join("");
  h += noticiasDe("l", id);
  h += `<div class="links">${l.cat !== "hito" ? `<a class="btn pri" href="${noticias(l.n.replace(/\(.*\)/, ""))}" target="_blank" rel="noopener">NOTICIAS DE HOY ↗</a>` : ""}<a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(l.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a>${BQ.p[id] ? `<button class="btn" data-bq="${id}">SIMULAR UN BLOQUEO</button>` : ""}</div>`;
  dsB.innerHTML = h;
  dsB.querySelector("[data-bq]")?.addEventListener("click", () => { BLQ.p = id; BLQ.ult = true; seccion("bloqueos"); });
}

function fichaPensador(id){
  const p = P[id], es = TE.escuelas[p.es];
  $("#dsT").textContent = "PENSADOR";
  const gl = TE.g.filter(g => g.t === id);
  const evs = EV.e.map((e, i) => [e, i]).filter(([e]) => e.t === id);
  const fecha = p.y0 < 0 ? `c. ${-p.y0} – ${-p.y1} a. C.` : `${p.y0} – ${p.y1 ?? ""}`;
  let h = `<div class="ds-k"><i style="background:${es.c}"></i>${esc(es.n.toUpperCase())}</div>
  <div class="ds-n">${esc(p.n)}</div><div class="ds-s">${fecha} · ${esc(p.obra)}</div>
  <blockquote>${esc(p.idea)}</blockquote>
  <h4>POR QUÉ IMPORTA HOY</h4><p class="prose">${esc(p.hoy)}</p>
  ${wikiCaja(p.w)}`;
  if (gl.length) h += `<h4>CONCEPTOS</h4>` + gl.map(g => `<div class="vin"><i style="background:${es.c}"></i><div><b>${esc(g.n)}</b><small>${esc(g.d)}</small></div></div>`).join("");
  if (evs.length) h += `<h4>EN LA CRONOLOGÍA</h4>` + evs.map(([e, i]) => `<button class="vin" data-go="e:${i}"><i style="background:var(--ice)"></i><div><b>${e.y} · ${esc(e.n)}</b></div></button>`).join("");
  h += `<div class="links"><a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(p.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a></div>`;
  dsB.innerHTML = h;
}

function fichaEvento(i){
  const e = EV.e[i], era = EV.eras.find(r => e.y >= r.y0 && e.y <= r.y1);
  $("#dsT").textContent = "HITO";
  let h = `<div class="ds-k">${esc((era?.n || "").toUpperCase())}</div>
  <div class="ds-n" style="font-size:44px">${e.y}</div><div class="ds-n" style="font-size:26px;margin-top:0">${esc(e.n)}</div>
  <p class="prose" style="margin-top:12px">${esc(e.res)}</p><h4>RELACIONADO</h4>`;
  if (e.l) h += `<button class="vin" data-go="l:${e.l}"><i style="background:${LU.cats[L[e.l].cat].c}"></i><div><b>${esc(L[e.l].n)}</b><small>${esc(L[e.l].res.slice(0, 140))}…</small></div></button>`;
  if (e.a) h += `<button class="vin" data-go="a:${e.a}"><i style="background:${AC.bloques[A[e.a].b].c}"></i><div><b>${esc(A[e.a].n)}</b></div></button>`;
  if (e.t) h += `<button class="vin" data-go="p:${e.t}"><i style="background:var(--am)"></i><div><b>${esc(P[e.t].n)}</b><small>${esc(P[e.t].obra)}</small></div></button>`;
  const ant = EV.e[i - 1], sig = EV.e[i + 1];
  h += `<div class="links">${ant ? `<button class="btn" data-go="e:${i - 1}">← ${ant.y}</button>` : ""}${sig ? `<button class="btn" data-go="e:${i + 1}">${sig.y} →</button>` : ""}</div>`;
  dsB.innerHTML = h;
  if (S.view === "crono"){ const b = document.querySelector(`.cr-ev[data-i="${i}"]`); b?.scrollIntoView({behavior: RM ? "auto" : "smooth", inline: "center", block: "nearest"}); }
}

/* ───────────── secciones ───────────── */
const IC = {
  indice: "M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z",
  actores: "M10 2a8 8 0 1 0 0 16a8 8 0 1 0 0-16M2 10h16M10 2c3 3 3 13 0 16M10 2c-3 3-3 13 0 16",
  conflictos: "M10 2v4M10 14v4M2 10h4M14 10h4M10 6a4 4 0 1 0 0 8a4 4 0 1 0 0-8",
  pasos: "M10 2l8 8-8 8-8-8z",
  recursos: "M4 4h12v12H4zM4 9h12M9 4v12",
  bases: "M10 2l8 15H2z",
  hitos: "M5 2v16M5 3h10l-2 4 2 4H5",
  campanas: "M2 16c4-2 5-8 9-8 2 0 3 1 5 0M13 5l3 3-3 3M3 5l3 3M6 5L3 8",
  pensadores: "M4 3h9l3 3v11H4zM7 8h6M7 11h6M7 14h4",
  glosario: "M3 4h6a2 2 0 0 1 2 2v11a2 2 0 0 0-2-2H3zM17 4h-6M17 4v11h-6",
  comparar: "M4 17V9M8 17V4M12 17v-6M16 17V7",
  prueba: "M10 18a8 8 0 1 0 0-16a8 8 0 1 0 0 16M7.5 7.5a2.5 2.5 0 1 1 3 2.4c-.5.2-.5.6-.5 1.1M10 14v.1",
  noticias: "M3 4h11v12H5a2 2 0 0 1-2-2zM14 7h3v7a2 2 0 0 1-2 2M6 7h5M6 10h5M6 13h3",
  bloqueos: "M10 2l7 8-7 8-7-8zM7 7l6 6M13 7l-6 6",
  armas: "M2 13h16l-2 3H4zM5 13v-3h9v3M9 10V8h8",
  armlab: "M7 2h6M8 2v5l-5 9a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5-9V2M5.5 12h9",
  simular: "M3 3l9 9M3 3h3.5M3 3v3.5M17 3l-9 9M17 3h-3.5M17 3v3.5M5.5 12.5l2 2M14.5 12.5l-2 2M4 16l2-2M16 16l-2-2",
  asistente: "M10 2l1.8 5.2L17 9l-5.2 1.8L10 16l-1.8-5.2L3 9l5.2-1.8zM16 14l.7 1.8 1.8.7-1.8.7L16 19l-.7-1.8-1.8-.7 1.8-.7z",
  acerca: "M10 18a8 8 0 1 0 0-16a8 8 0 1 0 0 16M10 9v5M10 6v.1"
};
const SECC = [
  ["indice", "ÍNDICE", "Todas las secciones del atlas"],
  ["noticias", "ÚLTIMAS NOTICIAS", "Lo que pasa hoy en el tablero, actualizado cada dos horas"],
  ["actores", "POTENCIAS Y BLOQUES", "Estados y organizaciones: intereses, fortalezas y vulnerabilidades"],
  ["conflictos", "PUNTOS CALIENTES", "Guerras, disputas y tensiones activas"],
  ["pasos", "PASOS ESTRATÉGICOS", "Estrechos y canales por los que pasa el comercio mundial"],
  ["recursos", "RECURSOS CRÍTICOS", "Petróleo, gas, chips, litio, cobre y tierras raras"],
  ["bases", "BASES Y PUERTOS", "La proyección militar sobre el mapa"],
  ["hitos", "TRATADOS Y CUMBRES", "Los acuerdos que dibujaron el orden mundial"],
  ["campanas", "CAMPAÑAS HISTÓRICAS", "De Alejandro Magno a Ucrania: los movimientos de doce campañas, animados en el mapa y narrados"],
  ["pensadores", "PENSADORES", "De Tucídides a Mearsheimer: las teorías que explican el tablero"],
  ["glosario", "GLOSARIO", "Conceptos clave de la geopolítica"],
  ["comparar", "COMPARAR POTENCIAS", "Cara a cara y clasificación por indicadores"],
  ["armas", "ARMAMENTO", "Carros, aviones, buques, misiles y drones: quién fabrica qué y quién lo usa"],
  ["armlab", "LABORATORIO DE ARMAS", "Diez experiencias: adivina, compara, embarga y haz desfilar los arsenales del mundo"],
  ["simular", "SIMULADOR DE CONFLICTOS", "Enfrenta bandos con su capacidad militar y lánzalo 500 veces"],
  ["bloqueos", "BLOQUEOS MARÍTIMOS", "Cierra Ormuz, Malaca o Suez y mira quién se queda sin petróleo, gas o comercio"],
  ["asistente", "ASISTENTE IA", "Inteligencia artificial de código abierto que conoce el atlas"],
  ["prueba", "PONTE A PRUEBA", "Diez preguntas generadas con los datos del atlas"],
  ["acerca", "ACERCA DE ORBIS", "Qué es, de dónde salen los datos y cómo usarlo"]
];
const CATSEC = {conflictos: "conflicto", pasos: "paso", recursos: "recurso", bases: "base", hitos: "hito"};
const ANCHO = new Set(["comparar", "indice", "simular", "bloqueos", "armas", "armlab"]);
let secAct = null;

function rail(){
  const r = $("#rail");
  r.innerHTML = SECC.map(([id, t], i) => `${[1, 2, 8, 11].includes(i) ? '<div class="sep"></div>' : ""}<button data-s="${id}" aria-label="${t}"><svg viewBox="0 0 20 20"><path d="${IC[id]}"/></svg><span>${t}</span></button>`).join("");
  r.querySelectorAll("button").forEach(b => b.onclick = () => secAct === b.dataset.s && !$("#panel").hidden ? cerrarPanel() : seccion(b.dataset.s));
  marcaNoticias();
}
function seccion(id){
  const s = SECC.find(x => x[0] === id); if (!s) return;
  if (id !== "simular" && S.sim){ S.sim = null; pedir(); }
  if (id !== "bloqueos" && S.bloq){ S.bloq = null; rangoCoro(); pedir(); }
  if (id !== "armlab" && S.xmap){ S.xmap = null; pedir(); }
  if (id !== "campanas") salirCamp();
  secAct = id;
  $("#panelT").textContent = s[1];
  $("#panel").classList.toggle("ancho", ANCHO.has(id));
  $("#panel").hidden = false;
  if (MOVIL()) ds.hidden = true;
  document.querySelectorAll("#rail button").forEach(b => b.classList.toggle("on", b.dataset.s === id));
  const B = $("#panelB"); B.scrollTop = 0;
  if (CATSEC[id]){ S.offCat.delete(CATSEC[id]); leyenda(); pedir(); }
  (RENDER[id] || (() => B.innerHTML = ""))(B);
  if (!S.sel && !(id === "simular" && location.hash.startsWith("#sim=")) && !(id === "bloqueos" && location.hash.startsWith("#bloq=")) && !(id === "campanas" && location.hash.startsWith("#camp="))) history.replaceState(null, "", `#ver=${id}`);
}
function cerrarPanel(){ $("#panel").hidden = true; secAct = null; if (S.sim){ S.sim = null; pedir(); } if (S.bloq){ S.bloq = null; rangoCoro(); pedir(); } if (S.xmap){ S.xmap = null; pedir(); } salirCamp(); marcaNoticias(); document.querySelectorAll("#rail button").forEach(b => b.classList.remove("on")); }
$("#panelX").onclick = cerrarPanel;

const RENDER = {};
RENDER.indice = B => {
  B.innerHTML = `<p class="lead">El tablero mundial en un mapa: quién tiene poder, dónde choca, por dónde pasa lo que mueve la economía y quién lo pensó primero.</p>
  <div class="grid-ix">${SECC.slice(1).map(([id, t, d]) => `<button class="ix" data-s="${id}"><svg viewBox="0 0 20 20"><path d="${IC[id]}"/></svg><b>${t}</b><small>${d}</small></button>`).join("")}
  <button class="ix" data-v="red"><svg viewBox="0 0 20 20"><path d="M5 5a2 2 0 1 0 0 .1M15 5a2 2 0 1 0 0 .1M10 15a2 2 0 1 0 0 .1M6.5 6l2.5 7.5M13.5 6L11 13.5M7 5h6"/></svg><b>RED DE RELACIONES</b><small>Alianzas, rivalidades y dependencias como un grafo de fuerzas</small></button>
  <button class="ix" data-v="crono"><svg viewBox="0 0 20 20"><path d="M2 10h16M5 7v6M10 5v10M15 7v6"/></svg><b>CRONOLOGÍA</b><small>De Tordesillas a hoy, con el mapa sincronizado</small></button></div>`;
  B.querySelectorAll("[data-s]").forEach(b => b.onclick = () => seccion(b.dataset.s));
  B.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { vista(b.dataset.v); cerrarPanel(); });
};
RENDER.actores = B => {
  B.innerHTML = `<p class="sub">${AC.a.filter(a => a.t === "e").length} Estados y ${AC.a.filter(a => a.t === "o").length} organizaciones. El tamaño del círculo en el mapa es proporcional al PIB.</p><input class="filt" placeholder="Filtrar…" aria-label="Filtrar actores"><div id="lsA"></div>`;
  const pinta = q => {
    let h = "";
    for (const [k, bl] of Object.entries(AC.bloques)){
      const arr = AC.a.filter(a => a.b === k && (!q || norm(a.n).includes(q))).sort((x, y) => (y.ind.pib || 0) - (x.ind.pib || 0));
      if (!arr.length) continue;
      h += `<h3>${esc(bl.n)}</h3>` + arr.map(a => `<button class="it" data-go="a:${a.id}"><span class="dot" style="background:${bl.c}"></span><div><b>${esc(a.n)}</b><small>${a.t === "o" ? `${a.miem} miembros · desde ${a.fund}` : esc(a.cap.n)}</small></div><span class="r">${a.ind.pib ? fmt(a.ind.pib) + " mm $" : ""}</span></button>`).join("");
    }
    B.querySelector("#lsA").innerHTML = h || `<p class="sub">Sin resultados.</p>`;
  };
  B.querySelector(".filt").oninput = e => pinta(norm(e.target.value.trim()));
  pinta("");
};
const INTRO = {
  conflicto: "Las guerras y disputas que más pesan en el equilibrio mundial. Los puntos laten en el mapa; toca uno para ver qué está en juego y quién participa.",
  paso: "La mayor parte del comercio mundial viaja por mar y debe atravesar unos pocos estrechos. Quien puede cerrarlos tiene una palanca enorme: es la lección de Mahan.",
  recurso: "La transición energética y la revolución digital han creado nuevas dependencias: además del petróleo y el gas, el cobre, el litio, el cobalto, las tierras raras y los chips.",
  base: "Las bases y los puertos en el extranjero muestran hasta dónde llega el brazo militar de cada potencia.",
  hito: "Los tratados y conferencias que crearon, repartieron o reordenaron el mundo."
};
for (const [sec, cat] of Object.entries(CATSEC)) RENDER[sec] = B => {
  const c = LU.cats[cat], arr = LU.l.filter(l => l.cat === cat);
  B.innerHTML = `<p class="lead" style="font-size:16px">${INTRO[cat]}</p>` + arr.map(l => `<button class="it" data-go="l:${l.id}"><span class="dot" style="background:${c.c}"></span><div><b>${esc(l.n)}</b><small>${esc(l.dato)}</small></div></button>`).join("");
};
RENDER.pensadores = B => {
  const arr = [...TE.p].sort((a, b) => a.y0 - b.y0);
  B.innerHTML = `<p class="lead" style="font-size:16px">La geopolítica nació a finales del siglo XIX con la idea de que la geografía condiciona el poder. Junto a ella, el realismo y el liberalismo ofrecen las dos grandes lecturas de las relaciones internacionales.</p>
  <div class="chips">${Object.entries(TE.escuelas).map(([k, e]) => `<button class="chip" data-es="${k}"><i style="background:${e.c}"></i>${e.n}</button>`).join("")}</div><div id="lsP"></div>`;
  let f = null;
  const pinta = () => B.querySelector("#lsP").innerHTML = arr.filter(p => !f || p.es === f).map(p => `<button class="it" data-go="p:${p.id}"><span class="mono">${esc(p.n.split(" ").pop()[0])}</span><div><b>${esc(p.n)}</b><small>${esc(p.obra)}</small></div><span class="r" style="color:${TE.escuelas[p.es].c}">${p.y0 < 0 ? "s. V a. C." : p.y0}</span></button>`).join("");
  B.querySelectorAll("[data-es]").forEach(b => b.onclick = () => { f = f === b.dataset.es ? null : b.dataset.es; B.querySelectorAll("[data-es]").forEach(x => x.classList.toggle("on", x.dataset.es === f)); pinta(); });
  pinta();
};
RENDER.glosario = B => {
  B.innerHTML = `<input class="filt" placeholder="Buscar un concepto…" aria-label="Buscar en el glosario"><div id="lsG"></div>`;
  const pinta = q => B.querySelector("#lsG").innerHTML = [...TE.g].sort((a, b) => a.n.localeCompare(b.n, "es")).filter(g => !q || norm(g.n + " " + g.d).includes(q)).map(g => `<div class="vin" id="g-${norm(g.n).replace(/\W+/g, "-")}"><i style="background:var(--ice)"></i><div><b>${esc(g.n)}</b><small style="font-size:12px">${esc(g.d)}${g.t ? ` · ${enlace("p", g.t, P[g.t].n)}` : ""}</small></div></div>`).join("") || `<p class="sub">Sin resultados.</p>`;
  B.querySelector(".filt").oninput = e => pinta(norm(e.target.value.trim()));
  pinta("");
};

const CMP = ["eeuu", "china"];
let rankK = "pib";
RENDER.comparar = B => {
  const est = AC.a.filter(a => a.t === "e" || a.id === "ue");
  const opts = sel => est.map(a => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.n)}</option>`).join("");
  B.innerHTML = `<div class="cmp-sel"><select id="c0" aria-label="Primer actor">${opts(CMP[0])}</select><em>VS</em><select id="c1" aria-label="Segundo actor">${opts(CMP[1])}</select></div><div class="duel" id="duel"></div><div id="cmpV"></div>
  <h3>Clasificación</h3><p class="sub">Toca una columna para ordenar; toca una fila para abrir la ficha. ${esc(AC.nota)}</p><div id="rank"></div>`;
  const ex = a => ({...a.ind, ppc: a.ind.pib && a.ind.pob ? a.ind.pib / a.ind.pob * 1000 : null, pgm: a.ind.gm && a.ind.pib ? a.ind.gm / a.ind.pib * 100 : null});
  const COLS = [["pob", "POBLACIÓN (M)", 0], ["pib", "PIB (MM $)", 0], ["ppc", "PIB/HAB ($)", 0], ["gm", "GASTO MIL. (MM $)", 0], ["pgm", "% PIB MIL.", 1], ["nuc", "OJIVAS", 0]];
  const MCOLS = [["mact", "EFECTIVOS (MIL)", 0], ["mtan", "CARROS", 0], ["mcmb", "AVIONES COMBATE", 0], ["mnav", "BUQUES Y SUBM.", 0]];
  const duel = () => {
    const [a, b] = CMP.map(id => A[id]), mm = o => o.mil ? {mact: o.mil.act, mtan: o.mil.tan, mcmb: o.mil.cmb, mnav: o.mil.sup + o.mil.sub + o.mil.pa} : {};
    const xa = {...ex(a), ...mm(a)}, xb = {...ex(b), ...mm(b)};
    B.querySelector("#duel").innerHTML = [...COLS, ...MCOLS].map(([k, n, d]) => {
      const va = xa[k], vb = xb[k], m = Math.max(va || 0, vb || 0) || 1;
      const w = v => v ? Math.max(2, v / m * 100) : 0;
      return `<div class="duel-r"><div class="l"><b>${va == null ? "s/d" : fmt(va, d)}</b><div class="bar"><i style="width:${w(va)}%;background:${AC.bloques[a.b].c}"></i></div></div><div class="c">${n}</div><div class="r"><div class="bar"><i style="width:${w(vb)}%;background:${AC.bloques[b.b].c}"></i></div><b>${vb == null ? "s/d" : fmt(vb, d)}</b></div></div>`;
    }).join("");
    const rel = V.filter(v => (v.a === a.id && v.b === b.id) || (v.a === b.id && v.b === a.id));
    const comun = LU.l.filter(l => l.act.includes(a.id) && l.act.includes(b.id));
    B.querySelector("#cmpV").innerHTML = (rel.length ? `<h4>RELACIÓN DIRECTA</h4>` + rel.map(v => `<div class="vin"><i style="background:${VI.tipos[v.t].c}"></i><div><b>${VI.tipos[v.t].n}</b><small>${esc(v.d)}</small></div></div>`).join("") : "")
      + (comun.length ? `<h4>DONDE SE CRUZAN</h4><div class="chips">${comun.map(l => `<button class="chip" data-go="l:${l.id}"><i style="background:${LU.cats[l.cat].c}"></i>${esc(l.n)}</button>`).join("")}</div>` : "");
  };
  const rank = () => {
    const filas = est.map(a => [a, ex(a)]).sort((x, y) => (y[1][rankK] ?? -1) - (x[1][rankK] ?? -1));
    B.querySelector("#rank").innerHTML = `<table class="rank"><thead><tr><th>ACTOR</th>${COLS.map(([k, n]) => `<th data-k="${k}" class="${k === rankK ? "on" : ""}">${n}${k === rankK ? " ↓" : ""}</th>`).join("")}</tr></thead><tbody>${filas.map(([a, x]) => `<tr data-go="a:${a.id}"><td><i style="background:${AC.bloques[a.b].c}"></i>${esc(a.n)}</td>${COLS.map(([k, , d]) => `<td>${x[k] == null ? "—" : fmt(x[k], d)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    B.querySelectorAll("th[data-k]").forEach(th => th.onclick = () => { rankK = th.dataset.k; rank(); });
  };
  B.querySelector("#c0").onchange = e => { CMP[0] = e.target.value; duel(); };
  B.querySelector("#c1").onchange = e => { CMP[1] = e.target.value; duel(); };
  duel(); rank();
};

/* prueba */
const baraja = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--){ const j = Math.random() * (i + 1) | 0; [b[i], b[j]] = [b[j], b[i]]; } return b; };
const elige = (arr, n, ex) => baraja(arr.filter(x => x !== ex)).slice(0, n);
function preguntas(){
  const est = AC.a.filter(a => a.t === "e");
  const gen = [
    () => { const l = baraja(LU.l.filter(l => l.cat === "paso"))[0]; return {q: `¿Qué paso estratégico es este? «${l.dato}»`, ok: l.n, op: [l.n, ...elige(LU.l.filter(x => x.cat === "paso"), 3, l).map(x => x.n)], x: l.res, go: "l:" + l.id}; },
    () => { const p = baraja(TE.p)[0]; return {q: `¿Quién escribió «${p.obra}»?`, ok: p.n, op: [p.n, ...elige(TE.p, 3, p).map(x => x.n)], x: p.idea, go: "p:" + p.id}; },
    () => { const e = baraja(EV.e.filter(e => e.y > 1800))[0]; const ys = new Set([e.y]); while (ys.size < 4){ ys.add(e.y + (Math.random() < .5 ? -1 : 1) * (1 + (Math.random() * 12 | 0))); } return {q: `¿En qué año ocurrió esto: ${e.n}?`, ok: String(e.y), op: [...ys].map(String), x: e.res}; },
    () => { const a = baraja(est)[0]; return {q: `¿Cuál es la capital de ${a.n}?`, ok: a.cap.n, op: [a.cap.n, ...elige(est, 3, a).map(x => x.cap.n)], x: a.res.split(". ")[0] + ".", go: "a:" + a.id}; },
    () => { const g = baraja(TE.g)[0]; return {q: `¿Qué concepto se define así? «${g.d}»`, ok: g.n, op: [g.n, ...elige(TE.g, 3, g).map(x => x.n)], x: ""}; },
    () => { const c = baraja(est.filter(a => a.ind.gm)).slice(0, 4); const m = c.reduce((x, y) => y.ind.gm > x.ind.gm ? y : x); return {q: "¿Cuál de estos países tiene mayor gasto militar?", ok: m.n, op: c.map(x => x.n), x: c.map(x => `${x.n}: ${fmt(x.ind.gm)} mm $`).join(" · ")}; },
    () => { const l = baraja(LU.l.filter(l => l.cat === "conflicto" || l.cat === "recurso"))[0]; return {q: `¿A qué lugar corresponde este dato? «${l.dato}»`, ok: l.n, op: [l.n, ...elige(LU.l.filter(x => x.cat === l.cat), 3, l).map(x => x.n)], x: l.res, go: "l:" + l.id}; },
    () => { const c = baraja(est.filter(a => a.ind.nuc)).slice(0, 1)[0]; const no = elige(est.filter(a => !a.ind.nuc), 3); return {q: "¿Cuál de estos países tiene armas nucleares?", ok: c.n, op: [c.n, ...no.map(x => x.n)], x: `${c.n} tiene unas ${fmt(c.ind.nuc)} ojivas según el SIPRI.`, go: "a:" + c.id}; }
  ];
  const out = [], vistos = new Set();
  while (out.length < 10){ const q = gen[Math.random() * gen.length | 0](); if (vistos.has(q.q) || new Set(q.op).size < 4) continue; vistos.add(q.q); q.op = baraja(q.op); out.push(q); }
  return out;
}
RENDER.prueba = B => {
  const qs = preguntas(); let i = 0, pts = 0;
  const pinta = () => {
    if (i >= qs.length){
      const msg = pts >= 9 ? "Nivel estratega: podrías asesorar a una cancillería." : pts >= 6 ? "Buen ojo para el tablero." : pts >= 3 ? "Vas entendiendo el mapa. Explora las fichas y repite." : "El mundo es complicado: empieza por los puntos calientes y los pasos.";
      B.innerHTML = `<p class="q-n">RESULTADO</p><p class="score">${pts}<span style="font-size:24px;color:var(--txt-faint)"> / ${qs.length}</span></p><p class="q-x" style="margin:12px 0 20px">${msg}</p><button class="btn pri" id="otra">OTRA RONDA</button>`;
      B.querySelector("#otra").onclick = () => RENDER.prueba(B); return;
    }
    const q = qs[i];
    B.innerHTML = `<p class="q-n">PREGUNTA ${i + 1} DE ${qs.length} · ${pts} ACIERTOS</p><p class="q-q">${esc(q.q)}</p><div class="q-o">${q.op.map(o => `<button>${esc(o)}</button>`).join("")}</div><div id="qx"></div>`;
    B.querySelectorAll(".q-o button").forEach(b => b.onclick = () => {
      const ok = b.textContent === q.ok; if (ok) pts++;
      B.querySelectorAll(".q-o button").forEach(x => { x.disabled = true; if (x.textContent === q.ok) x.classList.add("ok"); else if (x === b) x.classList.add("ko"); });
      B.querySelector("#qx").innerHTML = `<p class="q-x">${ok ? "Correcto." : `Era <b>${esc(q.ok)}</b>.`} ${esc(q.x)}</p><div class="links" style="border:0;margin-top:10px;padding:0">${q.go ? `<button class="btn" data-go="${q.go}">VER FICHA</button>` : ""}<button class="btn pri" id="sig">${i + 1 < qs.length ? "SIGUIENTE →" : "VER RESULTADO"}</button></div>`;
      B.querySelector("#sig").onclick = () => { i++; pinta(); B.scrollTop = 0; };
    });
  };
  pinta();
};
RENDER.acerca = B => {
  B.innerHTML = `<p class="lead">ORBIS es un atlas para entender la geopolítica: cómo la geografía, los recursos, las alianzas y las ideas condicionan el poder de los Estados.</p>
  <p class="prose">Un visor a pantalla completa con mapa, red de relaciones y cronología, un simulador de conflictos, noticias que se actualizan solas y un asistente de inteligencia artificial de código abierto.</p>
  <h3>Cómo se usa</h3>
  <ul class="lst"><li>En el <b>mapa</b>, el tamaño de cada potencia es proporcional a su PIB y su color indica el bloque. Al tocarla aparecen sus alianzas (líneas continuas) y rivalidades (discontinuas).</li><li>La <b>red</b> dibuja todas las relaciones como un grafo de fuerzas: los aliados se atraen y los rivales se repelen.</li><li>La <b>cronología</b> recorre cinco siglos; cada hito lleva el mapa a su lugar.</li><li>El <b>simulador</b> enfrenta dos bandos con su capacidad militar y libra la guerra 500 veces; el <b>asistente IA</b> analiza el resultado.</li><li>La leyenda inferior activa y desactiva capas. Atajos: <b>/</b> busca, <b>L</b> lee la ficha en voz alta, <b>Esc</b> cierra.</li></ul>
  <h3>Datos y actualidad</h3>
  <p class="prose">Los indicadores son aproximados y proceden del FMI (PIB), la ONU (población) y el SIPRI (gasto militar y ojivas nucleares) y The Military Balance del IISS (fuerzas armadas). Las noticias llegan cada dos horas de los canales internacionales de El País, Europa Press, BBC Mundo, DW y France 24. Los textos están revisados a mediados de 2026. La geopolítica cambia rápido: cada ficha carga en vivo el resumen de Wikipedia y enlaza a las noticias del día para comprobar la situación actual.</p>
  <p class="prose">La clasificación en bloques es una simplificación: muchos países, como India, Turquía o Arabia Saudí, practican un alineamiento múltiple que no encaja en ningún campo.</p>
  <h3>En cifras</h3>
  <p class="sub">${AC.a.length} actores · ${LU.l.length} lugares · ${V.length} vínculos · ${EV.e.length} hitos · ${TE.p.length} pensadores · ${TE.g.length} conceptos</p>`;
};

/* ───────────── noticias ───────────── */
let NT = null;
const haceT = f => {
  const m = (Date.now() - new Date(f)) / 6e4;
  return m < 60 ? `hace ${Math.max(1, m | 0)} min` : m < 1440 ? `hace ${m / 60 | 0} h` : `hace ${m / 1440 | 0} d`;
};
async function cargarNoticias(){
  try{
    const r = await fetch("data/noticias.json", {cache: "no-cache"}); if (!r.ok) return;
    const j = await r.json(); if (NT && NT.act === j.act) return;
    NT = j; marcaNoticias(); contarNoticias(); rangoCoro(); leyenda(); pedir();
    if (secAct === "noticias") RENDER.noticias($("#panelB"));
  }catch{}
}
function marcaNoticias(){
  const b = document.querySelector('#rail [data-s="noticias"]'); if (!b || !NT) return;
  const visto = +(localStorage.getItem("orbis.noticias") || 0);
  const n = NT.n.filter(x => new Date(x.f) > visto).length;
  let i = b.querySelector(".badge"); if (!i){ i = document.createElement("i"); i.className = "badge"; b.append(i); }
  i.textContent = n > 99 ? "99+" : n; i.hidden = !n || secAct === "noticias";
}
const noticiaHTML = x => `<a class="nt" href="${esc(x.u)}" target="_blank" rel="noopener"><span class="nt-m">${esc(x.m.toUpperCase())} · ${haceT(x.f)}</span><b>${esc(x.t)}</b>${x.r ? `<small>${esc(x.r)}</small>` : ""}</a>`;
function noticiasDe(k, id, n = 4){
  if (!NT) return "";
  const arr = NT.n.filter(x => (k === "a" ? x.a : x.l).includes(id)).slice(0, n);
  return arr.length ? `<h4>EN LAS NOTICIAS</h4>${arr.map(noticiaHTML).join("")}` : "";
}
// cuántas noticias de las últimas 48 horas menciona a cada actor o lugar (capa «En las noticias»)
let NTC = {};
function contarNoticias(){
  NTC = {};
  const lim = Date.now() - 48 * 36e5;
  NT.n.forEach(x => { if (new Date(x.f) < lim) return; x.a.forEach(i => NTC["a" + i] = (NTC["a" + i] || 0) + 1); x.l.forEach(i => NTC["l" + i] = (NTC["l" + i] || 0) + 1); });
}
let ntFiltro = null;
RENDER.noticias = B => {
  localStorage.setItem("orbis.noticias", Date.now()); marcaNoticias();
  if (!NT){ B.innerHTML = `<p class="sub">Todavía no hay noticias descargadas. Se actualizan cada dos horas.</p>`; return; }
  const cuenta = {};
  NT.n.forEach(x => [...x.a.map(i => "a:" + i), ...x.l.map(i => "l:" + i)].forEach(k => cuenta[k] = (cuenta[k] || 0) + 1));
  const top = Object.entries(cuenta).filter(([k]) => { const [t, i] = k.split(":"); return t === "a" ? A[i] : L[i]; }).sort((a, b) => b[1] - a[1]).slice(0, 12);
  B.innerHTML = `<p class="sub">${NT.n.length} noticias de ${NT.fuentes.join(", ")} · actualizado ${haceT(NT.act)} · se renuevan solas cada dos horas.</p>
  <div class="brf" id="brf"></div>
  ${VOZ ? `<button class="oir nt-oir" data-t="ESCUCHAR TITULARES" data-l="Escuchar los titulares" aria-pressed="false">${OIR_SVG}<span>ESCUCHAR TITULARES</span></button>` : ""}
  <div class="chips">${top.map(([k, n]) => { const [t, i] = k.split(":"), o = t === "a" ? A[i] : L[i]; return `<button class="chip ${ntFiltro === k ? "on" : ""}" data-f="${k}">${esc(o.n.replace(/\s*\(.*\)/, ""))} <span style="color:var(--txt-faint)">${n}</span></button>`; }).join("")}</div><div id="lsN"></div>`;
  const filtradas = () => NT.n.filter(x => { if (!ntFiltro) return true; const [t, i] = ntFiltro.split(":"); return (t === "a" ? x.a : x.l).includes(i); });
  const bo = B.querySelector(".nt-oir");
  if (bo) bo.onclick = () => {
    if (hablando && vozBtn === bo) return callar();
    const arr = filtradas().slice(0, 12);
    hablar([`Titulares de ORBIS, ${haceT(NT.act).replace("hace", "actualizados hace")}.`, ...arr.map((x, i) => `${i ? "Siguiente. " : ""}${x.t}. Fuente: ${x.m}.`)], bo);
  };
  const pinta = () => {
    const arr = filtradas();
    B.querySelector("#lsN").innerHTML = arr.map(x => `<div class="nt-w">${noticiaHTML(x)}<div class="nt-tags">${x.a.filter(i => A[i]).map(i => `<button class="chip" data-go="a:${i}">${esc(A[i].n)}</button>`).join("")}${x.l.filter(i => L[i]).map(i => `<button class="chip" data-go="l:${i}">${esc(L[i].n.replace(/\s*\(.*\)/, ""))}</button>`).join("")}</div></div>`).join("");
  };
  briefing(B.querySelector("#brf"));
  B.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { ntFiltro = ntFiltro === b.dataset.f ? null : b.dataset.f; B.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("on", x.dataset.f === ntFiltro)); pinta(); });
  pinta();
};

/* ───────────── briefing del día con IA ───────────── */
// La IA abierta lee los titulares y escribe cinco puntos con contexto del atlas. Se guarda hasta que llegan noticias nuevas.
const BRF = "orbis.briefing";
const textoIA = s => s.split("\n").map(l => l.replace(/\*\*|__/g, "").replace(/^\s*(?:#+|[-*•]|\d+[.)])\s*/, "").trim()).filter(Boolean).map(frase);
function promptBriefing(){
  const lim = Date.now() - 24 * 36e5;
  let arr = NT.n.filter(x => new Date(x.f) > lim); if (arr.length < 10) arr = NT.n;
  arr = arr.slice(0, 20);
  const cuenta = {}; arr.forEach(x => x.a.forEach(i => cuenta[i] = (cuenta[i] || 0) + 1));
  const ctxA = Object.entries(cuenta).filter(([i]) => A[i]).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([i]) => `- ${A[i].n}: ${A[i].res.slice(0, 220)}`).join("\n");
  return `Escribe el briefing geopolítico de hoy para los lectores de ORBIS a partir de estos titulares (actualizados ${haceT(NT.act)}):
${arr.map(x => `- ${x.t} (${x.m})${x.r ? ": " + x.r.slice(0, 90) : ""}`).join("\n")}

Contexto del atlas sobre los actores que más aparecen:
${ctxA}

Formato: una primera línea con un título corto; después exactamente 5 puntos, cada uno con una frase en negrita que resuma el hecho y una o dos frases que expliquen por qué importa; termina con una línea que empiece por «Qué vigilar:» con una sola cosa. Agrupa los titulares que traten del mismo asunto y elige los más importantes para el tablero mundial. No inventes hechos que no estén en los titulares. Máximo 280 palabras.`;
}
function briefing(box){
  if (!box || !NT) return;
  const g = JSON.parse(localStorage.getItem(BRF) || "null"), listo = g && g.act === NT.act;
  box.innerHTML = `<div class="brf-h"><b>BRIEFING DEL DÍA</b><span>${listo ? `escrito ${haceT(g.f)} por ${esc(g.m)}, a partir de los titulares` : "Cinco puntos escritos por la IA abierta a partir de los titulares, para leer o escuchar en dos minutos"}</span></div>
    <div class="brf-b">${listo ? md(g.t) : ""}</div>
    <div class="brf-a">${listo ? `${VOZ ? `<button class="oir" data-t="ESCUCHAR BRIEFING" data-l="Escuchar el briefing" aria-pressed="false">${OIR_SVG}<span>ESCUCHAR BRIEFING</span></button>` : ""}<button class="btn" data-g>REESCRIBIR</button>` : `<button class="btn pri" data-g>ESCRIBIR EL BRIEFING DE HOY</button><span class="nota" style="margin:0">Con ${esc(iaNombre())}${iaListo() || IA.motor !== "web" ? "" : ", que se descarga la primera vez"} · <a href="#ver=asistente" data-cfg>cambiar</a></span>`}</div>`;
  const bo = box.querySelector(".oir");
  if (bo) bo.onclick = () => hablando && vozBtn === bo ? callar() : hablar(["Briefing de ORBIS.", ...textoIA(g.t)], bo);
  box.querySelector("[data-cfg]")?.addEventListener("click", e => { e.preventDefault(); seccion("asistente"); });
  box.querySelector("[data-g]").onclick = () => escribirBriefing(box);
}
async function escribirBriefing(box){
  const out = box.querySelector(".brf-b"), acc = box.querySelector(".brf-a"), corte = new AbortController();
  if (hablando) callar();
  acc.innerHTML = `<button class="btn" data-stop>DETENER</button>`;
  acc.querySelector("[data-stop]").onclick = () => corte.abort();
  try{
    if (!(await permisoDescarga(out, corte.signal))){ briefing(box); return; }
    if (!iaListo()){
      out.innerHTML = `<p class="ia-esp">Preparando ${esc(iaNombre())}. La primera vez se descarga y queda guardado en el navegador.</p><div class="bar"><i style="width:0"></i></div><small class="ia-esp"></small>`;
      iaProg = (p, t) => { const i = out.querySelector(".bar i"), s = out.querySelector("small"); if (i) i.style.width = (p * 100).toFixed(1) + "%"; if (s) s.textContent = t; };
      await iaPreparar();
    }
    out.innerHTML = `<p class="ia-esp">Leyendo los titulares…</p>`;
    const t = await iaHablar([{role: "system", content: IA_SISTEMA()}, {role: "user", content: promptBriefing()}], s => out.innerHTML = md(s), corte);
    if (corte.signal.aborted || !t.trim()) throw Object.assign(new Error("Detenido."), {name: "AbortError"});
    localStorage.setItem(BRF, JSON.stringify({act: NT.act, f: new Date().toISOString(), m: iaNombre(), t}));
    briefing(box);
  }catch(e){
    out.innerHTML += `<p class="ia-b err">${esc(e.name === "AbortError" ? "Detenido." : e.message || "No se pudo conectar con la IA.")}</p>`;
    acc.innerHTML = `<button class="btn pri" data-g>VOLVER A INTENTARLO</button>`;
    acc.querySelector("[data-g]").onclick = () => escribirBriefing(box);
  }
}

/* ───────────── IA de código abierto ───────────── */
// En el navegador con WebLLM (modelos abiertos Qwen y Llama sobre WebGPU) o en un servidor local
// compatible con la API de OpenAI (Ollama, LM Studio, llama.cpp). Nada sale del equipo del usuario.
const IA_MODELOS = [
  ["Qwen2.5-1.5B-Instruct-q4f16_1-MLC", "Qwen 2.5 · 1,5 B", "descarga ≈1 GB · rápido", 1],
  ["Qwen2.5-3B-Instruct-q4f16_1-MLC", "Qwen 2.5 · 3 B", "descarga ≈2 GB · razona mejor", 2],
  ["Llama-3.2-3B-Instruct-q4f16_1-MLC", "Llama 3.2 · 3 B", "descarga ≈2 GB", 2],
  ["Qwen2.5-7B-Instruct-q4f16_1-MLC", "Qwen 2.5 · 7 B", "descarga ≈5 GB · el mejor, pide una GPU potente", 5]
];
// teléfonos y tabletas: el modelo ligero por defecto y aviso antes de descargar (el iPad moderno se presenta como Mac)
const ES_MOVIL = navigator.userAgentData?.mobile ?? (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const WEBLLM = "https://esm.run/@mlc-ai/web-llm@0.2.89";
const IA = Object.assign({motor: "web", modelo: IA_MODELOS[0][0], url: "http://localhost:11434/v1", local: "qwen2.5:7b"}, JSON.parse(localStorage.getItem("orbis.ia") || "{}"));
const guardaIA = () => localStorage.setItem("orbis.ia", JSON.stringify(IA));
// en el móvil se usa el modelo de 1,5 B salvo que el usuario haya elegido otro a sabiendas desde el móvil
if (ES_MOVIL && !IA.movilOk) IA.modelo = IA_MODELOS[0][0];
const WEBGPU = "gpu" in navigator;
let iaEng = null, iaEngId = null, iaCarga = null, iaProg = null;
const iaListo = () => IA.motor === "local" || (iaEng && iaEngId === IA.modelo);
const iaNombre = () => IA.motor === "local" ? `${IA.local} · servidor local` : IA_MODELOS.find(m => m[0] === IA.modelo)?.[1] || IA.modelo;

// ¿el modelo ya está descargado? WebLLM lo guarda en la caché «webllm/model»
async function iaEnCache(id){
  try{ if (!(await caches.has("webllm/model"))) return false; return (await (await caches.open("webllm/model")).keys()).some(r => r.url.includes(id)); }
  catch{ return false; }
}
// en el móvil o con datos móviles, pide permiso antes de bajar el modelo; resuelve true si se puede descargar
async function permisoDescarga(el, signal){
  if (IA.motor !== "web" || !WEBGPU || iaListo()) return true;
  const con = navigator.connection || {};
  const datos = con.type === "cellular" || con.saveData;
  if (!ES_MOVIL && !datos) return true;
  if (await iaEnCache(IA.modelo)) return true;
  const m = IA_MODELOS.find(x => x[0] === IA.modelo) || IA_MODELOS[0];
  const red = con.type === "cellular" ? "Parece que estás con <b>datos móviles</b>: mejor espera a tener wifi." : con.type === "wifi" ? "Estás conectado por wifi." : "Si estás con datos móviles, mejor espera a tener wifi.";
  return new Promise(ok => {
    el.innerHTML = `<p>Para usar la IA hay que descargar una sola vez el modelo <b>${esc(m[1])}</b> (cerca de <b>${m[3]} GB</b>). Después queda guardado en el navegador y funciona sin conexión.</p><p class="ia-esp">${red}</p><div class="links" style="border:0;padding:0;margin-top:10px"><button class="btn pri" type="button" data-si>DESCARGAR AHORA</button><button class="btn" type="button" data-no>AHORA NO</button></div>`;
    el.querySelector("[data-si]").onclick = () => ok(true);
    el.querySelector("[data-no]").onclick = () => ok(false);
    signal?.addEventListener("abort", () => ok(false));
  });
}
async function iaPreparar(){
  if (iaListo()) return;
  if (!WEBGPU) throw new Error("Este navegador no tiene WebGPU. Usa Chrome o Edge recientes (en escritorio o Android), o elige «Servidor local» en el Asistente IA.");
  if (!iaCarga) iaCarga = (async () => {
    const web = await import(WEBLLM);
    const cb = r => iaProg?.(r.progress, r.text);
    if (iaEng){ iaEng.setInitProgressCallback(cb); await iaEng.reload(IA.modelo); }
    else iaEng = await web.CreateMLCEngine(IA.modelo, {initProgressCallback: cb});
    iaEngId = IA.modelo;
  })().finally(() => iaCarga = null);
  return iaCarga;
}
async function iaHablar(msgs, onTok, corte){
  let out = "";
  if (IA.motor === "local"){
    const r = await fetch(IA.url.replace(/\/+$/, "") + "/chat/completions", {method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({model: IA.local, messages: msgs, stream: true, temperature: .6}), signal: corte.signal});
    if (!r.ok) throw new Error(`El servidor local respondió ${r.status}. Comprueba que el modelo «${IA.local}» está instalado.`);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;){
      const {done, value} = await rd.read(); if (done) break;
      buf += dec.decode(value, {stream: true});
      let i;
      while ((i = buf.indexOf("\n")) >= 0){
        const ln = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!ln.startsWith("data:") || ln.includes("[DONE]")) continue;
        try{ const t = JSON.parse(ln.slice(5)).choices?.[0]?.delta?.content; if (t){ out += t; onTok(out); } }catch{}
      }
    }
    return out;
  }
  const it = await iaEng.chat.completions.create({messages: msgs, stream: true, temperature: .6, max_tokens: 1000});
  for await (const c of it){
    if (corte.signal.aborted){ iaEng.interruptGenerate(); break; }
    const t = c.choices[0]?.delta?.content; if (t){ out += t; onTok(out); }
  }
  return out;
}
// Markdown mínimo: párrafos, listas, títulos y negritas
function md(s){
  const linea = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\W)\*(\S.*?)\*(?=\W|$)/g, "$1<i>$2</i>");
  let h = "", lista = null;
  for (const raw of s.split("\n")){
    const l = raw.trim(), li = l.match(/^(?:[-*•]|\d+[.)])\s+(.*)/), hd = l.match(/^#{1,4}\s+(.*)/);
    if (li){ if (!lista){ h += "<ul>"; lista = true; } h += `<li>${linea(li[1])}</li>`; continue; }
    if (lista){ h += "</ul>"; lista = null; }
    if (hd) h += `<h5>${linea(hd[1])}</h5>`; else if (l) h += `<p>${linea(l)}</p>`;
  }
  return h + (lista ? "</ul>" : "");
}
const IA_SISTEMA = () => `Eres el asistente de ORBIS, un atlas de geopolítica. Respondes siempre en español, con claridad y en no más de 300 palabras salvo que te pidan más. Te apoyas en los datos del atlas que se te dan y adviertes cuando algo es incierto o puede estar desactualizado: no inventes cifras ni hechos. Tus análisis de conflictos son académicos y de prospectiva; no das instrucciones operativas ni tácticas para causar daño real. Hoy es ${new Date().toLocaleDateString("es-ES", {day: "numeric", month: "long", year: "numeric"})}.`;

/* Caja de conversación reutilizable. ops: {contexto: () => texto, inicial: {etiqueta, texto}, sugerencias: [] } */
function chatIA(cont, ops = {}){
  const hist = [];
  let corte = null;
  cont.innerHTML = `<div class="ia">
    <div class="ia-top"><span class="ia-m"></span><button class="ia-cfg" type="button">CAMBIAR MODELO</button></div>
    <div class="ia-log" aria-live="polite"></div>
    ${ops.sugerencias ? `<div class="chips ia-sug">${ops.sugerencias.map(s => `<button class="chip" type="button">${esc(s)}</button>`).join("")}</div>` : ""}
    <form class="ia-f"><textarea rows="2" placeholder="${esc(ops.placeholder || "Pregunta lo que quieras…")}" aria-label="Mensaje para la IA"></textarea><button class="btn pri" type="submit">ENVIAR</button></form>
    <div class="ia-prog" hidden><div class="bar"><i></i></div><small></small></div>
  </div>`;
  const log = cont.querySelector(".ia-log"), f = cont.querySelector(".ia-f"), ta = f.querySelector("textarea"), go = f.querySelector("button");
  const prog = cont.querySelector(".ia-prog");
  const pintaM = () => cont.querySelector(".ia-m").textContent = `IA ABIERTA · ${iaNombre().toUpperCase()}${iaListo() ? "" : IA.motor === "web" ? " · SE DESCARGA AL PRIMER USO" : ""}`;
  pintaM();
  cont.querySelector(".ia-cfg").onclick = () => seccion("asistente");
  const burbuja = (cls, html) => { const d = document.createElement("div"); d.className = "ia-b " + cls; d.innerHTML = html; log.append(d); log.scrollTop = log.scrollHeight; d.scrollIntoView({block: "nearest"}); return d; };
  async function enviar(texto, etiqueta){
    if (corte){ corte.abort(); return; }
    texto = texto.trim(); if (!texto) return;
    burbuja("yo", esc(etiqueta || texto));
    hist.push({role: "user", content: texto});
    const r = burbuja("ia", `<p class="ia-esp">Pensando…</p>`);
    corte = new AbortController(); go.textContent = "DETENER"; ta.value = "";
    try{
      if (!(await permisoDescarga(r, corte.signal))){ hist.pop(); r.innerHTML = `<p class="ia-esp">Descarga aplazada. Cuando tengas wifi, vuelve a preguntar.</p>`; return; }
      if (!iaListo()){
        prog.hidden = false; r.innerHTML = `<p class="ia-esp">Preparando el modelo ${esc(iaNombre())}. La primera vez se descarga y queda guardado en el navegador.</p>`;
        iaProg = (p, t) => { prog.querySelector("i").style.width = (p * 100).toFixed(1) + "%"; prog.querySelector("small").textContent = t; };
        await iaPreparar(); prog.hidden = true; pintaM();
      }
      const sis = IA_SISTEMA() + (ops.contexto ? "\n\n" + ops.contexto() : "");
      const out = await iaHablar([{role: "system", content: sis}, ...hist.slice(-8)], t => { r.innerHTML = md(t); log.scrollTop = log.scrollHeight; }, corte);
      hist.push({role: "assistant", content: out || "(sin respuesta)"});
      if (!out) r.innerHTML = `<p class="ia-esp">Sin respuesta.</p>`;
      else if (VOZ){
        const b = document.createElement("button"); b.className = "oir ia-oir"; b.type = "button";
        Object.assign(b.dataset, {t: "ESCUCHAR", l: "Escuchar la respuesta"}); b.setAttribute("aria-pressed", "false"); b.innerHTML = OIR_SVG + "<span>ESCUCHAR</span>";
        b.onclick = () => hablando && vozBtn === b ? callar() : hablar(textoIA(out), b); r.append(b);
      }
    }catch(e){
      prog.hidden = true; hist.pop();
      r.classList.add("err");
      r.innerHTML = `<p>${esc(e.name === "AbortError" ? "Detenido." : e.message || "No se pudo conectar con la IA.")}</p>${IA.motor === "local" && e.name !== "AbortError" ? `<p class="ia-esp">Comprueba que el servidor está en marcha y permite peticiones desde esta página (en Ollama: variable OLLAMA_ORIGINS). Instrucciones en el Asistente IA.</p>` : ""}`;
    }finally{ corte = null; go.textContent = "ENVIAR"; }
  }
  f.onsubmit = e => { e.preventDefault(); enviar(ta.value); };
  ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey){ e.preventDefault(); enviar(ta.value); } };
  cont.querySelectorAll(".ia-sug .chip").forEach(b => b.onclick = () => enviar(b.textContent));
  if (ops.inicial) enviar(ops.inicial.texto, ops.inicial.etiqueta);
  return {enviar};
}

function contextoAtlas(){
  let t = "";
  const s = S.sel;
  if (s?.k === "a"){ const a = A[s.id]; t += `Ficha abierta en el atlas: ${a.n}. ${a.res} Intereses: ${a.int.join("; ")}. Fortalezas: ${a.fz.join("; ")}. Vulnerabilidades: ${a.vu.join("; ")}.` + (a.mil ? ` Fuerzas armadas: ${milTexto(a)}.` : "") + "\n"; }
  if (s?.k === "l"){ const l = L[s.id]; t += `Ficha abierta en el atlas: ${l.n} (${LU.cats[l.cat].n}). ${l.dato}. ${l.res} Actores: ${l.act.map(i => A[i]?.n).filter(Boolean).join(", ")}.\n`; }
  if (s?.k === "w"){ const w = ARM[s.id]; t += `Ficha abierta en el atlas: el arma ${w.n} (${AR.cats[w.c].n}, de ${origen(w)}, en servicio desde ${w.y}). ${w.d}. La usan: ${(OPER[w.id] || []).map(i => A[i].n).join(", ")}.\n`; }
  if (s?.k === "a" && AR.p[s.id]) t += `Armas principales de ${A[s.id].n}: ${AR.p[s.id].map(i => ARM[i].n).join(", ")}.\n`;
  if (s?.k === "p"){ const p = P[s.id]; t += `Ficha abierta en el atlas: ${p.n}, ${p.obra}. Idea central: ${p.idea} Por qué importa hoy: ${p.hoy}\n`; }
  if (NT) t += `Titulares recientes (${haceT(NT.act)}):\n` + NT.n.slice(0, 12).map(x => `- ${x.t} (${x.m})`).join("\n");
  return t;
}
const milTexto = a => { const m = a.mil; return `${fmt(m.act)} mil efectivos activos y ${fmt(m.res)} mil reservistas, ${fmt(m.tan)} carros de combate, ${fmt(m.cmb)} aviones de combate, ${fmt(m.hel)} helicópteros de ataque, ${m.sub} submarinos, ${m.sup} buques de superficie principales, ${m.pa} portaaviones, ${fmt(a.ind.nuc || 0)} ojivas nucleares, gasto militar ${a.ind.gm ? fmt(a.ind.gm) + " mil millones de dólares" : "desconocido"}`; };

RENDER.asistente = B => {
  const opt = IA_MODELOS.map(([id, n, d], i) => `<option value="${id}" ${IA.modelo === id ? "selected" : ""}>${n} — ${d}${ES_MOVIL && i ? " · no recomendado en el móvil" : ""}</option>`).join("");
  B.innerHTML = `<p class="lead" style="font-size:16px">Un asistente con <b>inteligencia artificial de código abierto</b> que conoce los datos del atlas, la ficha que tengas abierta y los últimos titulares. También analiza los escenarios del simulador.</p>
  <div class="ia-conf">
    <label class="ia-op"><input type="radio" name="motor" value="web" ${IA.motor === "web" ? "checked" : ""}><span><b>En el navegador</b><small>WebLLM ejecuta modelos abiertos (Qwen, Llama) en tu tarjeta gráfica. Gratis, privado y sin servidor; necesita WebGPU (Chrome o Edge) y descargar el modelo una vez.${WEBGPU ? "" : " <em>Este navegador no tiene WebGPU.</em>"}</small></span></label>
    <div class="ia-sub" data-m="web"><select id="iaMod" aria-label="Modelo">${opt}</select>${ES_MOVIL ? `<p class="nota">En el teléfono conviene <b>Qwen 2.5 · 1,5 B</b>: los modelos mayores piden más memoria de la que suele tener un móvil y pueden cerrar la pestaña. Antes de descargar se pide confirmación.</p>` : ""}</div>
    <label class="ia-op"><input type="radio" name="motor" value="local" ${IA.motor === "local" ? "checked" : ""}><span><b>Servidor local</b><small>Usa Ollama, LM Studio o llama.cpp en tu ordenador, con modelos más grandes (Llama, Qwen, Mistral, Gemma…).</small></span></label>
    <div class="ia-sub" data-m="local"><input id="iaUrl" value="${esc(IA.url)}" aria-label="Dirección del servidor"><input id="iaLoc" value="${esc(IA.local)}" aria-label="Nombre del modelo">
      <p class="nota">Con Ollama: <code>ollama pull ${esc(IA.local)}</code> y arráncalo permitiendo esta página: <code>$env:OLLAMA_ORIGINS="${esc(location.origin)}"; ollama serve</code> (PowerShell) o <code>OLLAMA_ORIGINS=${esc(location.origin)} ollama serve</code> (macOS y Linux).</p></div>
  </div>
  <h4>CONVERSACIÓN</h4><div id="iaChat"></div>`;
  const sub = () => B.querySelectorAll(".ia-sub").forEach(d => d.hidden = d.dataset.m !== IA.motor);
  const nuevo = () => chatIA(B.querySelector("#iaChat"), {contexto: contextoAtlas, sugerencias: ["Hazme el briefing de hoy", "¿Qué está pasando hoy en el mundo?", "Explícame la ficha que tengo abierta", "¿Qué pasaría si se cerrara el estrecho de Ormuz?", "¿Por qué importa tanto Taiwán?"]});
  B.querySelectorAll("[name=motor]").forEach(r => r.onchange = () => { IA.motor = r.value; guardaIA(); sub(); nuevo(); });
  B.querySelector("#iaMod").onchange = e => {
    const v = e.target.value, pesado = v !== IA_MODELOS[0][0];
    if (ES_MOVIL && pesado && !confirm("Este modelo pide más memoria de la que suelen tener los teléfonos y puede cerrar la pestaña. ¿Usarlo de todos modos?")){ e.target.value = IA.modelo; return; }
    IA.modelo = v; if (ES_MOVIL) IA.movilOk = pesado; guardaIA(); nuevo();
  };
  B.querySelector("#iaUrl").onchange = e => { IA.url = e.target.value.trim(); guardaIA(); nuevo(); };
  B.querySelector("#iaLoc").onchange = e => { IA.local = e.target.value.trim(); guardaIA(); nuevo(); };
  sub(); nuevo();
};

/* ───────────── armamento: qué armas usa cada país ───────────── */
const ARM = {}, OPER = {};
const ICA = {
  tanque: "M2 13h16l-2 3H4zM5 13v-3h9v3M9 10V8h8",
  blindado: "M2 14h16v-3l-3-3H5l-3 3zM5 14a1.5 1.5 0 1 0 0 .1M15 14a1.5 1.5 0 1 0 0 .1",
  artilleria: "M3 15h8l1-3H4zM8 12l9-7",
  avion: "M10 2v16M3 10l7-2 7 2M7 17l3-1 3 1",
  helicoptero: "M3 5h14M10 5v3M5 11a5 3 0 0 0 10 0a5 3 0 0 0-10 0M15 11h3",
  buque: "M2 13h16l-2 4H4zM6 13V9h7v4M9 9V6",
  submarino: "M2 11a8 3 0 0 0 16 0a8 3 0 0 0-16 0M9 8V5h3v3",
  misil: "M10 2l2 4v9l2 3H6l2-3V6z",
  antiaerea: "M3 16h10l-1-3H4zM8 13l8-9M6 13l8-9",
  dron: "M10 9v2M4 10h12M4 7v6M16 7v6M2 7h4M14 7h4"
};
const icoArma = c => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${ICA[c]}"/></svg>`;
// colores de los grandes proveedores, para la barra de origen de cada arsenal
const COL_ORG = {eeuu: "#6fa8dc", rusia: "#e0503f", china: "#e0a23f", francia: "#9fc5e8", alemania: "#c9b47a", reino_unido: "#a98be0", israel: "#7fbf8f", corea_s: "#5ec4d6", turquia: "#d98bb5", suecia: "#e8d36f"};
const colOrg = o => COL_ORG[o] || "#7f909b";
const nomOrg = o => A[o]?.n || "Otros";
const origen = s => s.on || A[s.o]?.n || "—";
function prepararArmas(){
  AR.s.forEach(s => ARM[s.id] = s);
  for (const [p, l] of Object.entries(AR.p)) if (A[p]) l.forEach(i => (OPER[i] ||= []).push(p));
}
const tarjetaArma = i => { const s = ARM[i]; return `<button class="arm" data-go="w:${i}" title="${esc(s.d)}">${s.img ? `<img loading="lazy" src="${esc(s.img)}" alt="" referrerpolicy="no-referrer">` : `<span class="arm-x" style="color:${AR.cats[s.c].c}">${icoArma(s.c)}</span>`}<b>${esc(s.n)}</b><small>${esc(origen(s))}</small></button>`; };
function arsenal(id){
  const l = (AR.p[id] || []).filter(i => ARM[i]), nota = AR.notas[id];
  if (!l.length && !nota) return "";
  let h = `<h4>ARSENAL · QUÉ ARMAS USA</h4>${nota ? `<p class="nota" style="margin:0 0 8px">${esc(nota)}</p>` : ""}`;
  if (!l.length) return h;
  const org = {}; l.forEach(i => { const o = ARM[i].o || "_"; org[o] = (org[o] || 0) + 1; });
  const prov = Object.entries(org).sort((a, b) => b[1] - a[1]);
  h += `<div class="prov" role="img" aria-label="Origen de sus armas">${prov.map(([o, n]) => `<span style="flex:${n};background:${colOrg(o)}" title="${esc(nomOrg(o))}: ${n}"></span>`).join("")}</div>
    <p class="nota" style="margin-top:6px">Origen de sus ${l.length} sistemas principales: ${prov.slice(0, 4).map(([o, n]) => `<span style="color:${colOrg(o)}">■</span> ${esc(nomOrg(o))} ${Math.round(n / l.length * 100)} %`).join(" · ")}${prov.length > 4 ? " · otros" : ""}</p>`;
  for (const [c, cat] of Object.entries(AR.cats)){
    const xs = l.filter(i => ARM[i].c === c); if (!xs.length) continue;
    h += `<div class="ars-c"><span style="color:${cat.c}">${esc(cat.n.toUpperCase())}</span><div class="ars">${xs.map(tarjetaArma).join("")}</div></div>`;
  }
  return h + `<div class="links" style="border:0;padding:0;margin-top:10px"><button class="btn" data-dsf="${l.join(",")}">VER SU ARSENAL EN DESFILE</button></div><p class="nota">Toca un arma para ver su ficha. ${esc(AR.fuente)}</p>`;
}
// campos de la ficha técnica, en el orden en que se muestran
const FT_N = [["trip", "Tripulación"], ["desp", "Desplazamiento"], ["peso", "Peso"], ["long", "Longitud"], ["vel", "Velocidad máxima"], ["mach", "Velocidad (Mach)"], ["alc", "Alcance"], ["radio", "Radio de combate"], ["techo", "Techo de vuelo"], ["cal", "Calibre"], ["coste", "Coste unitario"], ["num", "Unidades fabricadas"]];
const TAG = {
  furtivo: ["Furtivo", "#9fc5e8", "Diseñado para escapar al radar"],
  nuclear: ["Capacidad nuclear", "#e0503f", "Puede lanzar armas nucleares, o es en sí un arma nuclear"],
  hipersonico: ["Hipersónico", "#e0a23f", "Vuela a más de cinco veces la velocidad del sonido"],
  propnuclear: ["Propulsión nuclear", "#7fbf8f", "Un reactor le da autonomía casi ilimitada"],
  antibuque: ["Antibuque", "#5e8fd6", "Hecho para hundir barcos"],
  antimisil: ["Antimisil", "#a98be0", "Intercepta misiles balísticos o de crucero"]
};
const GEN_N = {5: "5.ª generación", 4.5: "Generación 4,5", 4: "4.ª generación", 3: "3.ª generación"};
const GEN_C = {5: "#e0503f", 4.5: "#e0a23f", 4: "#6fa8dc", 3: "#7f909b"};
// primer número de un valor de la ficha («≈ 10.300 (2017)» -> 10300) y su unidad («72 km/h» -> «km/h»)
const numFt = v => { const m = String(v || "").replace(/\.(?=\d{3})/g, "").replace(",", ".").match(/\d+(\.\d+)?/); return m ? +m[0] : null; };
const uniFt = v => String(v || "").replace(/^[^\d]*[\d.,]+\s*/, "").split(/[\s(]/)[0];
const etiquetas = s => `${s.gen ? `<span class="w-tag" style="--c:${GEN_C[s.gen]}" title="Generación del caza">Caza de ${GEN_N[s.gen].toLowerCase()}</span>` : ""}${(s.tag || []).map(t => `<span class="w-tag" style="--c:${TAG[t][1]}" title="${esc(TAG[t][2])}">${TAG[t][0]}</span>`).join("")}`;
const mini = (s, extra = "") => `<button class="fam-n" data-go="w:${s.id}">${s.img ? `<img loading="lazy" src="${esc(s.img)}" alt="" referrerpolicy="no-referrer">` : `<span class="arm-x" style="color:${AR.cats[s.c].c}">${icoArma(s.c)}</span>`}<span><b>${esc(s.n)}</b><small>${esc(origen(s))} · ${s.y}${extra}</small></span></button>`;
function ctxArma(s){
  const ft = s.ft ? FT_N.filter(([k]) => s.ft[k]).map(([k, n]) => `${n.toLowerCase()} ${s.ft[k]}`).join(", ") : "";
  const riv = AR.s.filter(x => x.c === s.c && x.o !== s.o).sort((a, b) => (OPER[b.id]?.length || 0) - (OPER[a.id]?.length || 0)).slice(0, 5).map(x => `${x.n} (${origen(x)})`);
  return `Ficha de arma abierta en el atlas: ${s.n} (${AR.cats[s.c].n.toLowerCase()}, diseñado en ${origen(s)}, en servicio desde ${s.y}). ${s.d}.`
    + (ft ? ` Ficha técnica: ${ft}.` : "")
    + (s.gen ? ` Caza de ${GEN_N[s.gen].toLowerCase()}.` : "")
    + (s.tag ? ` Capacidades: ${s.tag.map(t => TAG[t][0].toLowerCase()).join(", ")}.` : "")
    + (s.base ? ` Deriva del ${ARM[s.base].n}.` : "")
    + (s.gu ? ` Usado en: ${s.gu.map(g => g[0]).join(", ")}.` : "")
    + ` Lo usan: ${(OPER[s.id] || []).map(i => A[i].n).join(", ") || "ningún país del atlas"}.`
    + ` Rivales de su categoría: ${riv.join(", ")}.`;
}
function fichaArma(id){
  const s = ARM[id], cat = AR.cats[s.c], ops = (OPER[id] || []).sort((a, b) => A[a].n.localeCompare(A[b].n, "es"));
  $("#dsT").textContent = "ARMAMENTO";
  // sistemas del mismo tipo fabricados por otros: sus rivales en el mercado y en el campo de batalla
  const rivales = AR.s.filter(x => x.c === s.c && x.id !== id && x.o !== s.o).sort((a, b) => (OPER[b.id]?.length || 0) - (OPER[a.id]?.length || 0)).slice(0, 6);
  const mismos = AR.s.filter(x => x.c === s.c && x.id !== id && x.o === s.o).slice(0, 6);
  const serie = AR.s.filter(x => x.c === s.c).sort((a, b) => a.y - b.y || a.n.localeCompare(b.n, "es"));
  const k = serie.indexOf(s), ant = serie[k - 1], sig = serie[k + 1];
  const base = s.base && ARM[s.base], hijos = AR.s.filter(x => x.base === id), herm = base ? AR.s.filter(x => x.base === s.base && x.id !== id) : [];
  const ft = s.ft ? FT_N.filter(([k]) => s.ft[k]) : [];
  let h = `${s.img ? `<figure class="arm-f"><img src="${esc(s.img)}" alt="${esc(s.n)}" referrerpolicy="no-referrer"><figcaption><a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(s.imgf || "")}" target="_blank" rel="noopener">Imagen: Wikimedia Commons ↗</a></figcaption></figure>` : ""}
  <div class="ds-k"><i style="background:${cat.c}"></i>${esc(cat.n.toUpperCase())}</div>
  <div class="ds-n">${esc(s.n)}</div>
  <div class="ds-s">${esc(origen(s))} · en servicio desde ${s.y}</div>
  ${s.gen || s.tag ? `<div class="w-tags">${etiquetas(s)}</div>` : ""}
  <div class="dato" style="border-color:${cat.c};background:${cat.c}12">${esc(s.d)}</div>
  ${ft.length ? `<h4>FICHA TÉCNICA</h4><dl class="ft">${ft.map(([k, n]) => `<div><dt>${n}</dt><dd>${esc(s.ft[k])}</dd></div>`).join("")}</dl><p class="nota" style="margin-top:6px">De la ficha de Wikipedia, pasada al sistema métrico. Los datos cambian según la versión del sistema.</p>` : ""}
  ${s.w ? wikiCaja(s.w, true) : ""}
  <h4>LO USAN ${ops.length} ${ops.length === 1 ? "PAÍS" : "PAÍSES"} DEL ATLAS</h4>
  <div class="chips">${ops.map(p => `<button class="chip" data-go="a:${p}"><i style="background:${AC.bloques[A[p].b].c}"></i>${esc(A[p].n)}</button>`).join("") || `<span class="sub" style="margin:0">Ninguno de los países del atlas.</span>`}</div>
  <p class="nota" style="margin-top:0">En el mapa se tiñen los países que lo usan.</p>
  ${s.gu ? `<h4>EN COMBATE · ${s.gu.length} ${s.gu.length === 1 ? "GUERRA U OPERACIÓN" : "GUERRAS Y OPERACIONES"}</h4><div class="chips">${s.gu.map(([g, es_]) => `<a class="chip" href="https://${es_ ? "es" : "en"}.wikipedia.org/wiki/${encodeURIComponent(g)}" target="_blank" rel="noopener">${esc(g)}${es_ ? "" : " (en inglés)"} ↗</a>`).join("")}</div>` : ""}
  ${base || hijos.length ? `<h4>FAMILIA</h4>${base ? `<p class="nota" style="margin:0 0 6px">Deriva de:</p>${mini(base)}` : ""}${herm.length ? `<p class="nota" style="margin:8px 0 6px">Hermanos de diseño:</p>${herm.map(x => mini(x)).join("")}` : ""}${hijos.length ? `<p class="nota" style="margin:8px 0 6px">De él nacieron:</p>${hijos.map(x => mini(x)).join("")}` : ""}<button class="btn" data-xp="familias" style="margin-top:8px">ÁRBOL DE FAMILIAS</button>` : ""}
  <h4>LÍNEA DE TIEMPO · ${esc(cat.n.toUpperCase())}</h4>
  <div class="tl" role="list">${serie.map(x => `<button role="listitem" class="${x === s ? "on" : ""}" data-go="w:${x.id}" title="${esc(x.n)} · ${esc(origen(x))}"><i style="background:${colOrg(x.o)}"></i><b>${x.y}</b><span>${esc(x.n)}</span></button>`).join("")}</div>
  ${mismos.length ? `<h4>MÁS ${esc(cat.n.toUpperCase())} DE ${esc(nomOrg(s.o).toUpperCase())}</h4><div class="ars">${mismos.map(x => tarjetaArma(x.id)).join("")}</div>` : ""}
  ${rivales.length ? `<h4>SUS RIVALES</h4><div class="ars">${rivales.map(x => tarjetaArma(x.id)).join("")}</div>` : ""}
  <h4>PREGUNTA A LA IA</h4><div id="wIA"><button class="btn pri" id="wIAgo">CONVERSAR SOBRE EL ${esc(s.n.toUpperCase())}</button></div>
  <div class="links">${ant ? `<button class="btn" data-go="w:${ant.id}" title="${esc(ant.n)}">← ${ant.y}</button>` : ""}${sig ? `<button class="btn" data-go="w:${sig.id}" title="${esc(sig.n)}">${sig.y} →</button>` : ""}<button class="btn pri" id="wDuel">COMPARAR CON OTRA</button><button class="btn" id="wLink">COPIAR ENLACE</button>${s.w ? `<a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(s.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a>` : ""}<a class="btn" href="https://en.wikipedia.org/wiki/${encodeURIComponent(s.we)}" target="_blank" rel="noopener">WIKIPEDIA EN INGLÉS ↗</a><button class="btn" data-cat="1">CATÁLOGO DE ARMAS</button></div>`;
  dsB.innerHTML = h;
  dsB.querySelector("[data-cat]").onclick = () => { armCat = s.c; seccion("armas"); };
  dsB.querySelector("[data-xp]")?.addEventListener("click", () => xpIr("familias"));
  // el rival del duelo: el más extendido de otro fabricante y, si es un caza, de su misma generación
  const par = (s.gen && AR.s.filter(x => x.c === s.c && x.o !== s.o && x.gen === s.gen).sort((a, b) => (OPER[b.id]?.length || 0) - (OPER[a.id]?.length || 0))[0]) || rivales[0] || serie.find(x => x !== s);
  dsB.querySelector("#wDuel").onclick = () => { xpDuelo = [id, par.id]; xpIr("duelo"); };
  dsB.querySelector("#wLink").onclick = async e => {
    const u = location.origin + location.pathname + "#w=" + id;
    try{ await navigator.clipboard.writeText(u); e.target.textContent = "ENLACE COPIADO"; }
    catch{ prompt("Copia este enlace:", u); }
  };
  dsB.querySelector("#wIAgo").onclick = () => chatIA(dsB.querySelector("#wIA"), {contexto: () => ctxArma(s),
    sugerencias: [`¿Para qué sirve el ${s.n}?`, "¿Cómo se compara con sus rivales?", "¿Qué ventajas y puntos débiles tiene?", s.gu ? "¿Qué papel ha tenido en combate?" : "¿Por qué lo compran estos países?"],
    placeholder: `Pregunta sobre el ${s.n}…`});
  // la ficha aún no es visible al pintarse: se centra la línea de tiempo en el siguiente fotograma
  requestAnimationFrame(() => { const tl = dsB.querySelector(".tl"), on = tl?.querySelector(".on"); if (on) tl.scrollLeft += on.getBoundingClientRect().left - tl.getBoundingClientRect().left - tl.clientWidth / 2 + on.offsetWidth / 2; });
}
let armCat = null, armOrg = null, armQ = "";
RENDER.armas = B => {
  // quién arma al mundo: cuántos países del atlas usan armas diseñadas en cada país (sin contarse a sí mismo)
  const cli = {};
  for (const [p, l] of Object.entries(AR.p)) l.forEach(i => { const o = ARM[i]?.o; if (o && o !== p) (cli[o] ||= new Set()).add(p); });
  const rank = Object.entries(cli).map(([o, s]) => [o, s.size]).sort((a, b) => b[1] - a[1]).slice(0, 10);
  B.innerHTML = `<p class="lead" style="font-size:16px">Los ${AR.s.length} sistemas de armas principales de los ejércitos del atlas: carros, aviones, buques, submarinos, misiles, defensas antiaéreas y drones. Toca uno para ver su foto, su historia y qué países lo usan.</p>
  <input class="filt" id="aQ" placeholder="Buscar: Leopard, F-16, Patriot, Shahed…" aria-label="Buscar un arma" value="${esc(armQ)}">
  <div class="chips" id="aC"><button class="chip ${armCat ? "" : "on"}" data-c="">Todas <span style="color:var(--txt-faint)">${AR.s.length}</span></button>${Object.entries(AR.cats).map(([k, c]) => `<button class="chip ${armCat === k ? "on" : ""}" data-c="${k}"><i style="background:${c.c}"></i>${esc(c.n)} <span style="color:var(--txt-faint)">${AR.s.filter(s => s.c === k).length}</span></button>`).join("")}</div>
  <h4>QUIÉN ARMA AL MUNDO</h4><p class="nota" style="margin:-4px 0 8px">Países del atlas que usan armas diseñadas en cada país. Toca uno para filtrar.</p>
  <div id="aO">${rank.map(([o, n]) => `<button class="sim-p org ${armOrg === o ? "on" : ""}" data-o="${o}"><span>${esc(nomOrg(o))}</span><div class="bar"><i style="width:${n / rank[0][1] * 100}%;background:${colOrg(o)}"></i></div><b>${n}</b></button>`).join("")}</div>
  <div id="aL"></div>`;
  const pinta = () => {
    const q = norm(armQ.trim());
    const xs = AR.s.filter(s => (!armCat || s.c === armCat) && (!armOrg || s.o === armOrg) && (!q || norm(s.n + " " + s.d + " " + origen(s) + " " + (s.we || "")).includes(q)))
      .sort((a, b) => (OPER[b.id]?.length || 0) - (OPER[a.id]?.length || 0));
    const L_ = B.querySelector("#aL");
    if (!xs.length){ L_.innerHTML = `<p class="sub">Ningún arma coincide.</p>`; return; }
    L_.innerHTML = Object.entries(AR.cats).map(([k, c]) => { const g = xs.filter(s => s.c === k); return g.length ? `<h4 style="color:${c.c}">${esc(c.n.toUpperCase())} · ${g.length}</h4><div class="ars big">${g.map(s => tarjetaArma(s.id).replace("</small>", ` · ${OPER[s.id]?.length || 0} países</small>`)).join("")}</div>` : ""; }).join("");
  };
  B.querySelector("#aQ").oninput = e => { armQ = e.target.value; pinta(); };
  B.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { armCat = b.dataset.c || null; B.querySelectorAll("[data-c]").forEach(x => x.classList.toggle("on", x === b)); pinta(); });
  B.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { armOrg = armOrg === b.dataset.o ? null : b.dataset.o; B.querySelectorAll("[data-o]").forEach(x => x.classList.toggle("on", x.dataset.o === armOrg)); pinta(); });
  pinta();
};

/* ───────────── banda sonora: música libre de derechos ───────────── */
// suena de fondo en las campañas y el desfile, y baja de volumen mientras habla el narrador
const MUS = {a: null, id: null, k: 0, on: localStorage.getItem("orbis.musica") !== "0", sonando: false, vol: 0, t: null};
const pista = id => MU.p.find(p => p.id === id);
const NOTA_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 15V4l9-2v11M8 15a2.5 2 0 1 1-5 0a2.5 2 0 1 1 5 0M17 13a2.5 2 0 1 1-5 0a2.5 2 0 1 1 5 0"/></svg>`;
function mezcla(){
  if (MUS.t) return;
  MUS.t = setInterval(() => {
    const a = MUS.a; if (!a){ clearInterval(MUS.t); MUS.t = null; return; }
    const meta = !MUS.on || !MUS.sonando ? 0 : hablando ? .1 : .38;
    MUS.vol += (meta - MUS.vol) * (meta < MUS.vol ? .22 : .12);
    if (Math.abs(meta - MUS.vol) < .004) MUS.vol = meta;
    a.volume = Math.max(0, Math.min(1, MUS.vol));
    if (!MUS.sonando && MUS.vol === 0){ a.pause(); clearInterval(MUS.t); MUS.t = null; }
  }, 80);
}
function musicaPlay(id){
  const p = pista(id); if (!MUS.on || !p) return;
  if (!MUS.a){
    MUS.a = new Audio(); MUS.a.loop = true; MUS.a.preload = "none"; MUS.a.volume = 0;
    // si el MP3 no carga, se prueba con el archivo original
    MUS.a.addEventListener("error", () => { const q = pista(MUS.id); if (q && MUS.k + 1 < q.src.length){ MUS.k++; MUS.a.src = q.src[MUS.k]; if (MUS.sonando) MUS.a.play().catch(() => {}); } });
  }
  if (MUS.id !== id){ MUS.id = id; MUS.k = 0; MUS.a.src = p.src[0]; MUS.vol = 0; MUS.a.volume = 0; }
  MUS.sonando = true;
  MUS.a.play().catch(() => {});
  mezcla();
}
function musicaPausa(){ MUS.sonando = false; if (MUS.a) mezcla(); }
function musicaOnOff(on){ MUS.on = on; localStorage.setItem("orbis.musica", on ? "1" : "0"); }
const creditoMusica = id => { const p = pista(id); return p ? `<a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.n)}</a> · ${esc(p.comp)} · ${esc(p.int)} · ${esc(p.lic)}` : ""; };

/* ───────────── laboratorio de armas: diez experiencias ───────────── */
let xp = null, xpDuelo = null, xpEmb = "rusia", xpCap = "furtivo", xpAno = 1991;
const XP = [
  ["adivina", "ADIVINA EL ARMA", "Diez fotos y cuatro nombres: ¿distingues un T-90 de un Leopard?", "M10 18a8 8 0 1 0 0-16a8 8 0 1 0 0 16M7.5 7.5a2.5 2.5 0 1 1 3 2.4c-.5.2-.5.6-.5 1.1M10 14v.1"],
  ["fabrica", "¿QUIÉN LO FABRICA?", "Del Rafale al Shahed: adivina qué país diseñó cada arma", "M2 17V9l5 3V9l5 3V4h6v13z"],
  ["duelo", "DUELO DE ARMAS", "Dos sistemas cara a cara, dato a dato, y la IA de árbitro", "M3 3l9 9M3 3h3.5M3 3v3.5M17 3l-9 9M17 3h-3.5M17 3v3.5M5.5 12.5l2 2M14.5 12.5l-2 2M4 16l2-2M16 16l-2-2"],
  ["proveedores", "MAPA DE PROVEEDORES", "El mundo coloreado según de dónde vienen sus armas", "M10 2a8 8 0 1 0 0 16a8 8 0 1 0 0-16M2 10h16M10 2c3 3 3 13 0 16M10 2c-3 3-3 13 0 16"],
  ["embargo", "EMBARGO DE ARMAS", "Corta el grifo a un fabricante y mira quién se queda sin recambios", "M10 2a8 8 0 1 0 0 16a8 8 0 1 0 0-16M4.3 4.3l11.4 11.4"],
  ["carrera", "CARRERA ARMAMENTÍSTICA", "De 1950 a hoy: cómo se llenaron los arsenales, año a año", "M2 17h16M4 17v-4M8 17V9M12 17v-6M16 17V4"],
  ["familias", "ÁRBOL DE FAMILIAS", "Qué arma nació de cuál: del Su-27 al J-11, del T-72 al T-90", "M10 3v6M5 14v-5h10v5M10 3a1.5 1.5 0 1 0 0 .1M5 15a1.5 1.5 0 1 0 0 .1M15 15a1.5 1.5 0 1 0 0 .1"],
  ["generaciones", "GENERACIONES DE CAZAS", "Quién vuela cazas furtivos de 5.ª generación y quién sigue en la 3.ª", ICA.avion],
  ["capacidades", "CAPACIDADES ESPECIALES", "Furtivos, hipersónicos, nucleares, antimisiles: quién tiene qué", "M10 2l2.4 5 5.6.8-4 3.9 1 5.5-5-2.7-5 2.7 1-5.5-4-3.9 5.6-.8z"],
  ["desfile", "DESFILE", "Pase de fotos a pantalla completa, narrado en voz alta", "M3 4h14v10H3zM8.5 7v4l3.5-2zM6 17h8"]
];
const XPR = {};
function xpIr(id){
  xp = id;
  if (secAct === "armlab" && !$("#panel").hidden) RENDER.armlab($("#panelB")); else seccion("armlab");
  $("#panelB").scrollTop = 0;
}
// tinte del mapa propio de cada experiencia: {idPaís: color}
function xpMapa(m){ S.xmap = m; if (m && S.view === "mapa" && !S.sel) encuadre(); pedir(); }
const verMapa = () => MOVIL() ? `<button class="btn" data-vm style="margin:4px 0 12px">VER EN EL MAPA</button>` : "";
function xpVerMapa(B){ B.querySelectorAll("[data-vm]").forEach(b => b.onclick = () => { $("#panel").hidden = true; if (S.view !== "mapa") vista("mapa"); encuadre(); }); }
const chipPais = (p, extra = "") => `<button class="chip" data-go="a:${p}"><i style="background:${AC.bloques[A[p].b].c}"></i>${esc(A[p].n)}${extra}</button>`;
// cuántos países del atlas usan armas diseñadas en cada país (sin contarse a sí mismo)
function clientes(){
  const cli = {};
  for (const [p, l] of Object.entries(AR.p)) if (A[p]) l.forEach(i => { const o = ARM[i]?.o; if (o && o !== p) (cli[o] ||= new Set()).add(p); });
  return Object.entries(cli).map(([o, s]) => [o, s.size]).sort((a, b) => b[1] - a[1]);
}
const arsenalDe = p => (AR.p[p] || []).filter(i => ARM[i] && A[p]);

RENDER.armlab = B => {
  xpMapa(null);
  if (!xp){
    B.innerHTML = `<p class="lead">Diez maneras de explorar los ${AR.s.length} sistemas de armas del atlas: juega, compara, corta el suministro y mira cómo cambia el mapa.</p>
    <div class="grid-ix">${XP.map(([id, t, d, ic], i) => `<button class="ix" data-x="${id}"><svg viewBox="0 0 20 20"><path d="${ic}"/></svg><b><span class="xp-i">${String(i + 1).padStart(2, "0")}</span> ${t}</b><small>${d}</small></button>`).join("")}</div>
    <p class="nota">${esc(AR.fuente)}</p>`;
    B.querySelectorAll("[data-x]").forEach(b => b.onclick = () => xpIr(b.dataset.x));
    return;
  }
  const x = XP.find(e => e[0] === xp);
  B.innerHTML = `<button class="btn" id="xpV">← LAS 10 EXPERIENCIAS</button><h3 class="xp-h"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${x[3]}"/></svg>${x[1]}</h3><p class="nota" style="margin:-4px 0 14px">${x[2]}</p><div id="xpB"></div>`;
  B.querySelector("#xpV").onclick = () => xpIr(null);
  XPR[xp](B.querySelector("#xpB"));
};

/* 1 y 2 · concursos de fotos */
function xpQuiz(B, hacer, nombre){
  const qs = [], vistos = new Set(); let n = 0;
  while (qs.length < 10 && n++ < 600){ const q = hacer(); if (!q || vistos.has(q.k) || new Set(q.op).size < 4) continue; vistos.add(q.k); q.op = baraja(q.op); qs.push(q); }
  let i = 0, pts = 0;
  const pinta = () => {
    if (i >= qs.length){
      const msg = pts >= 9 ? "Ojo de analista de inteligencia: reconocerías un convoy desde un satélite." : pts >= 6 ? "Buen conocimiento de los arsenales del mundo." : pts >= 3 ? "Vas aprendiendo. Repasa el catálogo y vuelve a intentarlo." : "Los arsenales se parecen mucho entre sí: explora el catálogo y repite.";
      B.innerHTML = `<p class="q-n">RESULTADO · ${nombre}</p><p class="score">${pts}<span style="font-size:24px;color:var(--txt-faint)"> / ${qs.length}</span></p><p class="q-x" style="margin:12px 0 20px">${msg}</p><button class="btn pri" id="otra">OTRA RONDA</button>`;
      B.querySelector("#otra").onclick = () => xpQuiz(B, hacer, nombre); return;
    }
    const q = qs[i];
    B.innerHTML = `<p class="q-n">PREGUNTA ${i + 1} DE ${qs.length} · ${pts} ACIERTOS</p>${q.img ? `<figure class="arm-f xp-img"><img src="${esc(q.img)}" alt="Foto del arma que hay que adivinar" referrerpolicy="no-referrer"></figure>` : ""}<p class="q-q">${esc(q.q)}</p><div class="q-o">${q.op.map(o => `<button>${esc(o)}</button>`).join("")}</div><div id="qx"></div>`;
    if (qs[i + 1]?.img) new Image().src = qs[i + 1].img;
    B.querySelectorAll(".q-o button").forEach(b => b.onclick = () => {
      const ok = b.textContent === q.ok; if (ok) pts++;
      B.querySelectorAll(".q-o button").forEach(x => { x.disabled = true; if (x.textContent === q.ok) x.classList.add("ok"); else if (x === b) x.classList.add("ko"); });
      B.querySelector("#qx").innerHTML = `<p class="q-x">${ok ? "Correcto." : `Era <b>${esc(q.ok)}</b>.`} ${esc(q.x)}</p><div class="links" style="border:0;margin-top:10px;padding:0"><button class="btn" data-go="${q.go}">VER FICHA</button><button class="btn pri" id="sig">${i + 1 < qs.length ? "SIGUIENTE →" : "VER RESULTADO"}</button></div>`;
      B.querySelector("#sig").onclick = () => { i++; pinta(); $("#panelB").scrollTop = 0; };
    });
  };
  pinta();
}
const usan = s => { const n = OPER[s.id]?.length || 0; return n ? `Lo usan ${n} ${n === 1 ? "país" : "países"} del atlas.` : ""; };
XPR.adivina = B => xpQuiz(B, () => {
  const s = baraja(AR.s.filter(x => x.img))[0];
  // los distractores son de la misma categoría, para que no baste con distinguir un barco de un avión
  return {k: s.id, img: s.img, q: "¿Qué arma es esta?", ok: s.n, op: [s.n, ...elige(AR.s.filter(x => x.c === s.c), 3, s).map(x => x.n)], x: `${s.d}. Diseñado en ${origen(s)}, en servicio desde ${s.y}. ${usan(s)}`, go: "w:" + s.id};
}, "ADIVINA EL ARMA");
XPR.fabrica = B => {
  const grandes = Object.keys(COL_ORG).map(nomOrg), todos = [...new Set(AR.s.map(origen))];
  xpQuiz(B, () => {
    const s = baraja(AR.s)[0], ok = origen(s);
    const otros = baraja([...new Set([...baraja(grandes).slice(0, 5), ...baraja(todos).slice(0, 2)])].filter(o => o !== ok)).slice(0, 3);
    return {k: s.id, img: s.img, q: `¿Qué país diseñó el ${s.n}?`, ok, op: [ok, ...otros], x: `${s.d} (${s.y}). ${usan(s)}`, go: "w:" + s.id};
  }, "¿QUIÉN LO FABRICA?");
};

/* 3 · duelo */
const MEJOR = new Set(["vel", "mach", "alc", "radio", "techo", "cal", "num"]);
XPR.duelo = B => {
  if (!xpDuelo || !ARM[xpDuelo[0]] || !ARM[xpDuelo[1]]) xpDuelo = ["leo2", "t90"];
  const sel = (n, v) => `<select class="filt" data-d="${n}" aria-label="Arma ${n + 1}">${Object.entries(AR.cats).map(([k, c]) => `<optgroup label="${esc(c.n)}">${AR.s.filter(s => s.c === k).sort((a, b) => a.n.localeCompare(b.n, "es")).map(s => `<option value="${s.id}" ${s.id === v ? "selected" : ""}>${esc(s.n)}</option>`).join("")}</optgroup>`).join("")}</select>`;
  B.innerHTML = `<div class="du-s">${sel(0, xpDuelo[0])}<span>VS</span>${sel(1, xpDuelo[1])}</div><div class="links" style="border:0;padding:0;margin:0 0 12px"><button class="btn" id="duR">AL AZAR (MISMA CATEGORÍA)</button><button class="btn" id="duX">⇄ INTERCAMBIAR</button></div><div id="duT"></div><h4>EL ÁRBITRO</h4><div id="duIA"><button class="btn pri" id="duIAgo">PEDIR A LA IA QUE ANALICE EL DUELO</button></div>`;
  const pinta = () => {
    const [a, b] = xpDuelo.map(i => ARM[i]);
    const filas = [
      ["Categoría", AR.cats[a.c].n, AR.cats[b.c].n],
      ["Diseñado en", origen(a), origen(b)],
      ["En servicio desde", a.y, b.y, "y"],
      ...FT_N.filter(([k]) => a.ft?.[k] || b.ft?.[k]).map(([k, n]) => [n, a.ft?.[k] || "—", b.ft?.[k] || "—", k]),
      ["Países que lo usan", OPER[a.id]?.length || 0, OPER[b.id]?.length || 0, "ops"],
      ["Guerras y operaciones", a.gu?.length || 0, b.gu?.length || 0, "gu"],
      ["Capacidades", [a.gen ? "caza " + GEN_N[a.gen].toLowerCase() : "", ...(a.tag || []).map(t => TAG[t][0].toLowerCase())].filter(Boolean).join(", ") || "—", [b.gen ? "caza " + GEN_N[b.gen].toLowerCase() : "", ...(b.tag || []).map(t => TAG[t][0].toLowerCase())].filter(Boolean).join(", ") || "—"]
    ];
    let pa = 0, pb = 0;
    const tr = ([n, x, y, k]) => {
      let ca = "", cb = "";
      // solo se marca el ganador cuando los dos valores son comparables (mismo campo y misma unidad)
      if (k && (MEJOR.has(k) || ["y", "ops", "gu"].includes(k))){
        const nx = numFt(x), ny = numFt(y);
        if (nx != null && ny != null && nx !== ny && (k === "y" || k === "ops" || k === "gu" || uniFt(x) === uniFt(y))){ if (nx > ny){ ca = "win"; pa++; } else { cb = "win"; pb++; } }
      }
      return `<tr><td class="${ca}">${esc(String(x))}</td><th>${esc(n)}</th><td class="${cb}">${esc(String(y))}</td></tr>`;
    };
    const cab = s => `<div class="du-c" data-go="w:${s.id}">${s.img ? `<img src="${esc(s.img)}" alt="${esc(s.n)}" referrerpolicy="no-referrer">` : `<span class="arm-x" style="color:${AR.cats[s.c].c}">${icoArma(s.c)}</span>`}<b>${esc(s.n)}</b></div>`;
    const cuerpo = filas.map(tr).join("");
    B.querySelector("#duT").innerHTML = `<div class="du-h">${cab(a)}${cab(b)}</div><table class="du"><tbody>${cuerpo}</tbody></table>
      <p class="du-m"><b>${pa}</b> datos a favor del ${esc(a.n)} · <b>${pb}</b> del ${esc(b.n)}</p><p class="nota">Se marca en verde el valor más alto cuando los dos son comparables (más moderno, más rápido, más alcance, más usado). Un duelo real depende de la doctrina, el entrenamiento y el apoyo, no solo de la ficha técnica.</p>`;
  };
  const cambiar = () => { pinta(); B.querySelectorAll("[data-d]").forEach(s => s.value = xpDuelo[s.dataset.d]); B.querySelector("#duIA").innerHTML = `<button class="btn pri" id="duIAgo">PEDIR A LA IA QUE ANALICE EL DUELO</button>`; enlazaIA(); };
  const enlazaIA = () => B.querySelector("#duIAgo").onclick = () => {
    const [a, b] = xpDuelo.map(i => ARM[i]);
    chatIA(B.querySelector("#duIA"), {inicial: {etiqueta: `Compara el ${a.n} con el ${b.n}`, texto: `Compara estos dos sistemas de armas para un público general, en español y en menos de 250 palabras: para qué fue pensado cada uno, en qué es mejor cada cual, cómo les ha ido en combate real si lo hay, y en qué situación ganaría cada uno. Termina con una frase de veredicto prudente.\n\nA) ${ctxArma(a)}\n\nB) ${ctxArma(b)}`}, placeholder: "¿Y si se enfrentaran en Ucrania?…"});
  };
  B.querySelectorAll("[data-d]").forEach(s => s.onchange = () => { xpDuelo[s.dataset.d] = s.value; cambiar(); });
  B.querySelector("#duX").onclick = () => { xpDuelo.reverse(); cambiar(); };
  B.querySelector("#duR").onclick = () => { const c = ARM[xpDuelo[0]].c, [x, y] = baraja(AR.s.filter(s => s.c === c)); xpDuelo = [x.id, y.id]; cambiar(); };
  pinta(); enlazaIA();
};

/* 4 · mapa de proveedores */
XPR.proveedores = B => {
  const prin = {};
  for (const p of Object.keys(AR.p)){
    const l = arsenalDe(p); if (!l.length) continue;
    const c = {}; l.forEach(i => { const o = ARM[i].o || "_"; c[o] = (c[o] || 0) + 1; });
    const [o, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    prin[p] = {o: o === p ? "propio" : o, n, t: l.length};
  }
  const col = o => o === "propio" ? "#e8e8e8" : colOrg(o);
  xpMapa(Object.fromEntries(Object.entries(prin).map(([p, x]) => [p, col(x.o) + (x.o === "propio" ? "55" : "88")])));
  const grupos = {}; for (const [p, x] of Object.entries(prin)) (grupos[x.o] ||= []).push(p);
  const orden = Object.entries(grupos).sort((a, b) => b[1].length - a[1].length);
  B.innerHTML = `<p class="prose">Cada país se tiñe con el color de su <b>proveedor principal</b>: el país que diseñó más sistemas de su arsenal. Los que se arman sobre todo con diseños propios aparecen en blanco.</p>${verMapa()}
  <div class="xp-ley">${orden.map(([o, l]) => `<span><i style="background:${col(o)}"></i>${o === "propio" ? "Fabricación propia" : esc(nomOrg(o))} · ${l.length}</span>`).join("")}</div>
  ${orden.map(([o, l]) => `<h4 style="color:${col(o)}">${o === "propio" ? "SE ARMAN SOBRE TODO A SÍ MISMOS" : "PROVEEDOR PRINCIPAL: " + esc(nomOrg(o).toUpperCase())} · ${l.length}</h4><div class="chips">${l.sort((a, b) => A[a].n.localeCompare(A[b].n, "es")).map(p => chipPais(p, ` <span style="color:var(--txt-faint)">${Math.round(prin[p].n / prin[p].t * 100)} %</span>`)).join("")}</div>`).join("")}
  <p class="nota">El porcentaje es la parte de sus sistemas principales que viene de ese proveedor. Se cuentan tipos de sistema, no unidades.</p>`;
  xpVerMapa(B);
};

/* 5 · embargo */
XPR.embargo = B => {
  const rank = clientes().slice(0, 10);
  if (!rank.some(r => r[0] === xpEmb)) xpEmb = rank[0][0];
  B.innerHTML = `<p class="prose">Elige un fabricante y simula que deja de vender armas, recambios y munición. Cuanto más rojo, más parte de su arsenal depende de él.</p>
  <div class="chips" id="emO">${rank.map(([o, n]) => `<button class="chip ${o === xpEmb ? "on" : ""}" data-o="${o}"><i style="background:${colOrg(o)}"></i>${esc(nomOrg(o))} <span style="color:var(--txt-faint)">${n}</span></button>`).join("")}</div>${verMapa()}<div id="emR"></div>`;
  const pinta = () => {
    const o = xpEmb, res = [];
    for (const p of Object.keys(AR.p)){
      if (p === o) continue;
      const l = arsenalDe(p), d = l.filter(i => ARM[i].o === o); if (!d.length) continue;
      res.push({p, sh: d.length / l.length, d});
    }
    res.sort((a, b) => b.sh - a.sh || b.d.length - a.d.length);
    const m = Object.fromEntries(res.map(r => [r.p, `rgba(224,80,63,${(.12 + r.sh * .6).toFixed(3)})`])); m[o] = colOrg(o) + "aa";
    xpMapa(m);
    const graves = res.filter(r => r.sh >= .5);
    B.querySelector("#emR").innerHTML = `<div class="xp-k"><div><b>${res.length}</b><small>países afectados</small></div><div><b>${graves.length}</b><small>pierden la mitad o más de su arsenal</small></div><div><b>${new Set(res.flatMap(r => r.d)).size}</b><small>sistemas sin recambios</small></div></div>
      ${res.map(r => `<button class="vin bq" data-go="a:${r.p}"><i style="background:rgba(224,80,63,${(.3 + r.sh * .7).toFixed(2)})"></i><div><b>${esc(A[r.p].n)} <em>${Math.round(r.sh * 100)} % del arsenal</em></b><small>${r.d.map(i => esc(ARM[i].n)).join(" · ")}</small><span class="bar"><i style="width:${r.sh * 100}%;background:#e0503f"></i></span></div></button>`).join("")}
      <p class="nota">Un embargo no desarma de golpe: los ejércitos tiran de reservas, canibalizan piezas y buscan proveedores alternativos. Pero en meses o años los aviones dejan de volar y los carros de rodar sin repuestos. Es lo que pasó a Irán tras 1979 con sus F-14 estadounidenses.</p>
      <h4>ANÁLISIS</h4><div id="emIA"><button class="btn pri" id="emIAgo">PEDIR A LA IA QUE ANALICE EL EMBARGO</button></div>`;
    B.querySelector("#emIAgo").onclick = () => chatIA(B.querySelector("#emIA"), {inicial: {etiqueta: `Analiza un embargo de armas de ${nomOrg(o)}`, texto: `Analiza en español, en menos de 250 palabras, qué pasaría si ${nomOrg(o)} cortara la venta de armas, recambios y munición a todos sus clientes. Quiénes quedarían más expuestos y por qué, qué alternativas tendrían y a quién beneficiaría. Datos del atlas (parte de su arsenal que depende de ${nomOrg(o)}): ${res.slice(0, 14).map(r => `${A[r.p].n} ${Math.round(r.sh * 100)} % (${r.d.slice(0, 4).map(i => ARM[i].n).join(", ")})`).join("; ")}.`}, placeholder: "¿Quién ocuparía su lugar?…"});
  };
  B.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { xpEmb = b.dataset.o; B.querySelectorAll("[data-o]").forEach(x => x.classList.toggle("on", x === b)); pinta(); });
  pinta(); xpVerMapa(B);
};

/* 6 · carrera armamentística */
XPR.carrera = B => {
  const y0 = Math.min(...AR.s.map(s => s.y)), y1 = new Date().getFullYear();
  xpAno = Math.max(y0, Math.min(y1, xpAno));
  const tot = {}; for (const p of Object.keys(AR.p)) tot[p] = arsenalDe(p).length;
  B.innerHTML = `<p class="prose">Mueve el año y mira qué sistemas de los arsenales actuales ya existían. El mapa se ilumina según la parte del arsenal de hoy que cada país podría tener en esa fecha.</p>
  <div class="cr-ctl"><button class="btn pri" id="crP">▶ REPRODUCIR</button><input type="range" id="crY" min="${y0}" max="${y1}" value="${xpAno}" aria-label="Año"><b id="crN">${xpAno}</b></div>${verMapa()}<div id="crR"></div>`;
  const pinta = () => {
    const Y = xpAno, ya = AR.s.filter(s => s.y <= Y);
    B.querySelector("#crN").textContent = Y; B.querySelector("#crY").value = Y;
    const m = {};
    for (const p of Object.keys(AR.p)){ const l = arsenalDe(p); if (!l.length) continue; const f = l.filter(i => ARM[i].y <= Y).length / l.length; if (f > 0) m[p] = `rgba(140,200,230,${(.08 + f * .6).toFixed(3)})`; }
    xpMapa(m);
    const org = {}; ya.forEach(s => { const o = s.o || "_"; org[o] = (org[o] || 0) + 1; });
    const top = Object.entries(org).sort((a, b) => b[1] - a[1]).slice(0, 8), mx = Math.max(...Object.values(org), 1);
    const nuevos = AR.s.filter(s => s.y === Y);
    B.querySelector("#crR").innerHTML = `<h4>SISTEMAS DE HOY QUE YA EXISTÍAN EN ${Y} · ${ya.length} DE ${AR.s.length}</h4>
      ${top.map(([o, n]) => `<div class="sim-p"><span>${esc(o === "_" ? "Otros" : nomOrg(o))}</span><div class="bar"><i style="width:${n / mx * 100}%;background:${colOrg(o)}"></i></div><b>${n}</b></div>`).join("")}
      <h4>ENTRAN EN SERVICIO EN ${Y}</h4>${nuevos.length ? `<div class="ars">${nuevos.map(s => tarjetaArma(s.id)).join("")}</div>` : `<p class="sub">Ningún sistema del catálogo se estrenó este año.</p>`}
      <p class="nota">Se usa el año de entrada en servicio del primer modelo; muchos sistemas antiguos siguen vivos gracias a modernizaciones.</p>`;
  };
  let t = null;
  const parar = () => { clearInterval(t); t = null; B.querySelector("#crP").textContent = "▶ REPRODUCIR"; };
  B.querySelector("#crY").oninput = e => { xpAno = +e.target.value; pinta(); };
  B.querySelector("#crP").onclick = () => {
    if (t) return parar();
    if (xpAno >= y1) xpAno = y0;
    B.querySelector("#crP").textContent = "❚❚ PAUSA";
    t = setInterval(() => { if (!B.isConnected || xp !== "carrera" || $("#panel").hidden && !MOVIL()){ clearInterval(t); return; } if (xpAno >= y1) return parar(); xpAno++; pinta(); }, RM ? 900 : 450);
  };
  pinta(); xpVerMapa(B);
};

/* 7 · árbol de familias */
XPR.familias = B => {
  const hijos = id => AR.s.filter(s => s.base === id).sort((a, b) => a.y - b.y);
  const raices = AR.s.filter(s => !s.base && hijos(s.id).length).sort((a, b) => a.y - b.y);
  const rama = s => `<li>${mini(s)}${hijos(s.id).length ? `<ul>${hijos(s.id).map(rama).join("")}</ul>` : ""}</li>`;
  B.innerHTML = `<p class="prose">Pocas armas nacen de cero: copias con licencia, versiones mejoradas o rediseños completos. Estas son las familias del catálogo, del diseño original a sus descendientes.</p>
  ${Object.entries(AR.cats).map(([k, c]) => { const r = raices.filter(s => s.c === k); return r.length ? `<h4 style="color:${c.c}">${esc(c.n.toUpperCase())}</h4><ul class="fam">${r.map(rama).join("")}</ul>` : ""; }).join("")}
  <p class="nota">Toca un arma para ver su ficha. Ejemplos célebres: el chino J-11 es una copia del ruso Su-27; el japonés F-2 nació del F-16; el carro T-90 es una evolución del T-72.</p>`;
};

/* 8 · generaciones de cazas */
XPR.generaciones = B => {
  const mejor = {};
  for (const p of Object.keys(AR.p)){
    const c = arsenalDe(p).map(i => ARM[i]).filter(s => s.gen); if (!c.length) continue;
    const g = Math.max(...c.map(s => s.gen)); mejor[p] = {g, s: c.filter(s => s.gen === g)};
  }
  xpMapa(Object.fromEntries(Object.entries(mejor).map(([p, x]) => [p, GEN_C[x.g] + "88"])));
  const gens = [5, 4.5, 4, 3];
  const sin = Object.keys(AR.p).filter(p => A[p] && arsenalDe(p).length && !mejor[p]);
  B.innerHTML = `<p class="prose">Los cazas se agrupan por generaciones: la <b>3.ª</b> (años sesenta, misiles y radar), la <b>4.ª</b> (maniobrables y multirol), la <b>4,5</b> (electrónica moderna y menor firma de radar) y la <b>5.ª</b> (furtivos, con sensores fusionados). El mapa tiñe cada país con su mejor caza.</p>${verMapa()}
  <div class="xp-ley">${gens.map(g => `<span><i style="background:${GEN_C[g]}"></i>${GEN_N[g]} · ${Object.values(mejor).filter(x => x.g === g).length}</span>`).join("")}</div>
  ${gens.map(g => { const ps = Object.keys(mejor).filter(p => mejor[p].g === g).sort((a, b) => A[a].n.localeCompare(A[b].n, "es")); const cz = AR.s.filter(s => s.gen === g); return `<h4 style="color:${GEN_C[g]}">${GEN_N[g].toUpperCase()} · ${ps.length} PAÍSES</h4><div class="ars">${cz.map(s => tarjetaArma(s.id)).join("")}</div><div class="chips" style="margin-top:8px">${ps.map(p => chipPais(p, ` <span style="color:var(--txt-faint)">${esc(mejor[p].s.map(s => s.n).join(", "))}</span>`)).join("") || `<span class="sub" style="margin:0">Ningún país del atlas.</span>`}</div>`; }).join("")}
  ${sin.length ? `<h4>SIN CAZAS DE COMBATE EN EL CATÁLOGO</h4><div class="chips">${sin.map(p => chipPais(p)).join("")}</div>` : ""}`;
  xpVerMapa(B);
};

/* 9 · capacidades especiales */
XPR.capacidades = B => {
  const tiene = {}; // país -> set de capacidades
  for (const p of Object.keys(AR.p)) arsenalDe(p).forEach(i => (ARM[i].tag || []).forEach(t => (tiene[p] ||= new Set()).add(t)));
  const rk = Object.entries(tiene).sort((a, b) => b[1].size - a[1].size || A[a[0]].n.localeCompare(A[b[0]].n, "es"));
  B.innerHTML = `<p class="prose">Algunas armas cambian las reglas del juego. Elige una capacidad para ver qué sistemas la tienen y qué países la poseen.</p>
  <div class="chips" id="cpT">${Object.entries(TAG).map(([k, t]) => `<button class="chip ${k === xpCap ? "on" : ""}" data-t="${k}"><i style="background:${t[1]}"></i>${t[0]} <span style="color:var(--txt-faint)">${AR.s.filter(s => s.tag?.includes(k)).length}</span></button>`).join("")}</div>${verMapa()}
  <div id="cpR"></div>
  <h4>QUIÉN LO TIENE TODO</h4><p class="nota" style="margin:-4px 0 8px">Países ordenados por cuántas de las seis capacidades reúnen.</p>
  ${rk.slice(0, 15).map(([p, s]) => `<button class="sim-p org" data-go="a:${p}"><span>${esc(A[p].n)}</span><div class="cp-d">${Object.keys(TAG).map(t => `<i title="${TAG[t][0]}" style="background:${s.has(t) ? TAG[t][1] : "transparent"}"></i>`).join("")}</div><b>${s.size}</b></button>`).join("")}`;
  const pinta = () => {
    const t = TAG[xpCap], ss = AR.s.filter(s => s.tag?.includes(xpCap));
    const ps = Object.keys(tiene).filter(p => tiene[p].has(xpCap)).sort((a, b) => A[a].n.localeCompare(A[b].n, "es"));
    xpMapa(Object.fromEntries(ps.map(p => [p, t[1] + "88"])));
    B.querySelector("#cpR").innerHTML = `<div class="dato" style="border-color:${t[1]};background:${t[1]}12"><b>${t[0]}.</b> ${esc(t[2])}. ${ss.length} sistemas en el catálogo, en manos de ${ps.length} países del atlas.</div>
      <div class="ars">${ss.map(s => tarjetaArma(s.id)).join("")}</div>
      <h4>LA TIENEN</h4><div class="chips">${ps.map(p => chipPais(p, ` <span style="color:var(--txt-faint)">${esc(arsenalDe(p).filter(i => ARM[i].tag?.includes(xpCap)).map(i => ARM[i].n).join(", "))}</span>`)).join("")}</div>`;
  };
  B.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { xpCap = b.dataset.t; B.querySelectorAll("[data-t]").forEach(x => x.classList.toggle("on", x === b)); pinta(); });
  pinta(); xpVerMapa(B);
};

/* 10 · desfile */
XPR.desfile = B => {
  const ps = Object.keys(AR.p).filter(p => A[p] && arsenalDe(p).length).sort((a, b) => A[a].n.localeCompare(A[b].n, "es"));
  B.innerHTML = `<p class="prose">Un pase de fotos a pantalla completa. Con la narración activada, el atlas lee la ficha de cada arma y pasa a la siguiente cuando termina.</p>
  <label class="xp-f">QUÉ DESFILA<select class="filt" id="dfQ"><option value="">Todo el catálogo</option><optgroup label="Por categoría">${Object.entries(AR.cats).map(([k, c]) => `<option value="c:${k}">${esc(c.n)}</option>`).join("")}</optgroup><optgroup label="El arsenal de un país">${ps.map(p => `<option value="p:${p}">${esc(A[p].n)}</option>`).join("")}</optgroup><optgroup label="Una capacidad">${Object.entries(TAG).map(([k, t]) => `<option value="t:${k}">${t[0]}</option>`).join("")}</optgroup></select></label>
  <label class="xp-f">ORDEN<select class="filt" id="dfO"><option value="y">Cronológico</option><option value="r">Al azar</option></select></label>
  ${VOZ ? `<label class="xp-c"><input type="checkbox" id="dfV" checked> Narrar en voz alta</label>` : ""}
  <button class="btn pri" id="dfGo" style="margin-top:6px">EMPEZAR EL DESFILE</button>`;
  B.querySelector("#dfGo").onclick = () => {
    const q = B.querySelector("#dfQ").value, [k, v] = q.split(":");
    let l = !q ? AR.s.map(s => s.id) : k === "c" ? AR.s.filter(s => s.c === v).map(s => s.id) : k === "p" ? arsenalDe(v) : AR.s.filter(s => s.tag?.includes(v)).map(s => s.id);
    l = B.querySelector("#dfO").value === "r" ? baraja(l) : l.sort((a, b) => ARM[a].y - ARM[b].y);
    desfile(l, !!B.querySelector("#dfV")?.checked);
  };
};
function desfile(lista, voz){
  if (!lista.length) return;
  document.querySelector(".dsf")?.remove();
  callar();
  const el = document.createElement("div");
  el.className = "dsf"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Desfile de armas");
  el.innerHTML = `<div class="dsf-img"><img alt="" referrerpolicy="no-referrer"></div>
    <div class="dsf-t"><div class="dsf-k"></div><div class="dsf-n"></div><div class="dsf-s"></div><p class="dsf-d"></p></div>
    <div class="dsf-c"><button class="btn" data-a="ant" aria-label="Anterior">←</button><button class="btn pri" data-a="pp">❚❚ PAUSA</button><button class="btn" data-a="sig" aria-label="Siguiente">→</button>
    ${VOZ ? `<button class="btn oir" data-a="voz" data-t="NARRACIÓN" data-l="Narración" aria-pressed="false">${OIR_SVG}<span>NARRACIÓN</span></button>` : ""}<button class="btn mu ${MUS.on ? "on" : ""}" data-a="mus" aria-pressed="${MUS.on}">${NOTA_SVG}<span>MÚSICA</span></button><button class="btn" data-a="ficha">FICHA</button><span class="dsf-i"></span><button class="btn" data-a="x" aria-label="Cerrar el desfile">✕ CERRAR</button></div>
    <div class="dsf-p"><i></i></div>`;
  document.body.append(el);
  let i = 0, play = true, t0 = 0, raf = 0;
  const vb = el.querySelector("[data-a=voz]"), img = el.querySelector("img"), pr = el.querySelector(".dsf-p i");
  const DUR = 6500;
  const marcaVoz = () => vb?.classList.toggle("on", voz);
  const muestra = () => {
    const s = ARM[lista[i]], c = AR.cats[s.c];
    img.style.opacity = 0;
    // a pantalla completa se pide una miniatura más grande; si Commons no la tiene, se vuelve a la de 500 px
    const src = s.img ? s.img.replace("/500px-", "/960px-") : "";
    img.onload = () => img.style.opacity = 1;
    img.onerror = () => { if (s.img && img.src !== s.img) img.src = s.img; };
    if (src) img.src = src; else img.removeAttribute("src");
    el.querySelector(".dsf-img").style.setProperty("--c", c.c);
    el.querySelector(".dsf-k").innerHTML = `<i style="background:${c.c}"></i>${esc(c.n.toUpperCase())}`;
    el.querySelector(".dsf-n").textContent = s.n;
    el.querySelector(".dsf-s").textContent = `${origen(s)} · ${s.y}${OPER[s.id]?.length ? ` · lo usan ${OPER[s.id].length} países` : ""}`;
    el.querySelector(".dsf-d").textContent = s.d + ".";
    el.querySelector(".dsf-i").textContent = `${i + 1} / ${lista.length}`;
    const n = ARM[lista[(i + 1) % lista.length]]; if (n.img) new Image().src = n.img.replace("/500px-", "/960px-");
    t0 = performance.now();
    if (voz && play && VOZ) hablar([`${s.n}.`, `${s.d}.`, `Diseñado en ${origen(s)} y en servicio desde ${s.y}.`], vb);
  };
  // avanza cuando acaba la narración o, sin voz, al cabo de unos segundos
  const tic = now => {
    raf = requestAnimationFrame(tic);
    if (!play) return;
    const dt = now - t0;
    pr.style.width = voz ? (hablando ? "100%" : "0") : Math.min(100, dt / DUR * 100) + "%";
    if (voz ? !hablando && dt > 1500 : dt > DUR){ if (i + 1 >= lista.length){ play = false; el.querySelector("[data-a=pp]").textContent = "▶ OTRA VEZ"; return; } i++; muestra(); }
  };
  // una marcha militar de fondo, distinta en cada desfile
  const marcha = baraja(["tierramar", "usaac", "semperfi", "valquirias"])[0];
  const cerrar = () => { cancelAnimationFrame(raf); callar(); musicaPausa(); el.remove(); removeEventListener("keydown", tecla, true); };
  const ir = d => { i = (i + d + lista.length) % lista.length; callar(); muestra(); };
  const pp = () => {
    if (!play && i + 1 >= lista.length && !hablando){ i = 0; play = true; muestra(); el.querySelector("[data-a=pp]").textContent = "❚❚ PAUSA"; return; }
    play = !play; el.querySelector("[data-a=pp]").textContent = play ? "❚❚ PAUSA" : "▶ SEGUIR";
    if (play){ muestra(); musicaPlay(marcha); } else { callar(); musicaPausa(); }
  };
  const tecla = e => {
    if (e.key === "Escape") cerrar(); else if (e.key === "ArrowRight") ir(1); else if (e.key === "ArrowLeft") ir(-1); else if (e.key === " ") pp(); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  addEventListener("keydown", tecla, true);
  el.querySelector(".dsf-c").onclick = e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "ant") ir(-1); else if (a === "sig") ir(1); else if (a === "pp") pp(); else if (a === "x") cerrar();
    else if (a === "ficha"){ const id = lista[i]; cerrar(); abrir("w", id, true); }
    else if (a === "mus"){ const b = e.target.closest("[data-a]"); musicaOnOff(!MUS.on); b.classList.toggle("on", MUS.on); b.setAttribute("aria-pressed", MUS.on); if (MUS.on && play) musicaPlay(marcha); else musicaPausa(); }
    else if (a === "voz"){ voz = !voz; marcaVoz(); callar(); t0 = performance.now(); if (voz && play) muestra(); }
  };
  marcaVoz(); muestra(); musicaPlay(marcha); raf = requestAnimationFrame(tic);
  el.querySelector("[data-a=pp]").focus();
}
// el arsenal de cada país puede desfilar desde su ficha
document.addEventListener("click", e => { const b = e.target.closest("[data-dsf]"); if (b) desfile(b.dataset.dsf.split(","), false); });

/* ───────────── campañas históricas: movimientos en el mapa, narrados ───────────── */
const CPN = {id: null, f: 0, play: false, voz: !!VOZ, tick: null};
const campDe = id => CA.c.find(c => c.id === id);
// Catmull-Rom: convierte los puntos de paso en una curva suave en pantalla
function curvaCamp(p){
  const s = p.map(([lo, la]) => aPantalla(mx(lo), my(la)));
  if (s.length < 3) return s;
  const out = [];
  for (let i = 0; i < s.length - 1; i++){
    const p0 = s[i - 1] || s[i], p1 = s[i], p2 = s[i + 1], p3 = s[i + 2] || p2;
    for (let k = 0; k < 10; k++){
      const t = k / 10, t2 = t * t, t3 = t2 * t;
      const f = j => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(s[s.length - 1]);
  return out;
}
const ESTILO = {a: [3.2, []], r: [2.2, [7, 5]], n: [2, [2, 5]], v: [1.6, [9, 6]]};
// dibuja una flecha hasta la fracción k de su recorrido y devuelve dónde está la punta
function trazo(pts, k, col, tipo, alpha){
  const ls = [0];
  for (let i = 1; i < pts.length; i++) ls.push(ls[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const lim = ls[ls.length - 1] * k;
  const camino = [pts[0]];
  for (let i = 1; i < pts.length; i++){
    if (ls[i] <= lim){ camino.push(pts[i]); continue; }
    const f = (lim - ls[i - 1]) / (ls[i] - ls[i - 1] || 1);
    camino.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
    break;
  }
  if (camino.length < 2) return null;
  const [lw, dash] = ESTILO[tipo];
  const linea = () => { ctx.beginPath(); camino.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = col;
  if (tipo === "a"){ ctx.globalAlpha = alpha * .18; ctx.lineWidth = lw * 3; ctx.setLineDash([]); linea(); }
  ctx.globalAlpha = alpha; ctx.lineWidth = lw; ctx.setLineDash(dash); linea(); ctx.setLineDash([]);
  // punta de flecha orientada según el último tramo
  const [x, y] = camino[camino.length - 1], [px, py] = camino[Math.max(0, camino.length - 3)];
  const ang = Math.atan2(y - py, x - px), r = tipo === "a" ? 10 : 8;
  ctx.fillStyle = col; ctx.beginPath();
  ctx.moveTo(x + Math.cos(ang) * r * .6, y + Math.sin(ang) * r * .6);
  ctx.lineTo(x + Math.cos(ang + 2.5) * r, y + Math.sin(ang + 2.5) * r);
  ctx.lineTo(x + Math.cos(ang - 2.5) * r, y + Math.sin(ang - 2.5) * r);
  ctx.closePath(); ctx.fill();
  ctx.lineCap = "butt"; ctx.globalAlpha = 1;
  return [x, y];
}
function marcaCamp(pt, alpha, rotulo, t){
  const [x, y] = aPantalla(mx(pt.p[0]), my(pt.p[1]));
  ctx.globalAlpha = alpha;
  if (pt.k === "b"){
    // dos espadas cruzadas
    ctx.strokeStyle = "#f0d080"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
    ctx.moveTo(x - 7, y + 3); ctx.lineTo(x - 3, y + 7); ctx.moveTo(x + 7, y + 3); ctx.lineTo(x + 3, y + 7); ctx.stroke();
    if (!RM && rotulo){ const pu = ((t / 1400) % 1); ctx.globalAlpha = alpha * (1 - pu) * .6; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 9 + pu * 14, 0, 7); ctx.stroke(); ctx.globalAlpha = alpha; }
  } else if (pt.k === "x"){
    ctx.strokeStyle = "#f08a7c"; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let i = 0; i < 8; i++){ const a = i * Math.PI / 4; ctx.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); ctx.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); }
    ctx.stroke(); ctx.fillStyle = "#f08a7c"; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = "#e8e0c8"; ctx.strokeStyle = "#060a0e"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (rotulo) etiqueta(pt.n, x + 11, y + 4, pt.k === "x" ? "#f6b0a6" : pt.k === "b" ? "#f3dfa6" : "#e8e0c8", 10.5);
  ctx.globalAlpha = 1;
}
function dibujarCamp(t){
  const c = campDe(S.camp.id), cur = S.camp.f, dt = t - S.camp.t0;
  const cajas = [];
  const fase = (f, actual) => {
    const pend = [];
    if (f.fr){
      const pts = curvaCamp(f.fr);
      ctx.globalAlpha = actual ? Math.min(1, Math.max(0, dt / 900)) * .9 : .25; ctx.strokeStyle = "#f0d080"; ctx.lineWidth = 2; ctx.setLineDash([10, 4, 2, 4]);
      ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      if (actual) etiqueta("LÍNEA DEL FRENTE", pts[0][0] + 8, pts[0][1] - 6, "#f0d080", 9, .14);
    }
    f.m.forEach((m, i) => {
      const k = !actual ? 1 : RM ? 1 : Math.min(1, Math.max(0, (dt - i * 450) / 2400));
      if (k <= 0) return;
      const e = k < 1 ? 1 - Math.pow(1 - k, 2.2) : 1;
      const pts = curvaCamp(m.p), tip = trazo(pts, e, c.b[m.b].c, m.k, actual ? 1 : .2);
      // el nombre de la unidad va a mitad de recorrido, para no pisar las batallas de la punta
      if (actual && k >= 1 && tip && !(f.pt || []).some(p => p.n === m.n)){ const [x, y] = pts[Math.floor(pts.length * .5)]; pend.push([m.n, x + 8, y - 8, c.b[m.b].c]); }
    });
    (f.pt || []).forEach((p, i) => {
      const a = !actual ? .35 : RM ? 1 : Math.min(1, Math.max(0, (dt - 1300 - i * 250) / 500));
      if (a > 0){ marcaCamp(p, a, actual, t); if (actual){ const [x, y] = aPantalla(mx(p.p[0]), my(p.p[1])); cajas.push([x + 11, y - 7, p.n.length * 6.4, 13]); } }
    });
    // los nombres de las unidades solo se escriben donde no tapan a otro rótulo
    for (const [n, x, y, col] of pend){
      const b = [x, y - 10, n.length * 6.2, 13];
      if (cajas.some(o => b[0] < o[0] + o[2] && o[0] < b[0] + b[2] && b[1] < o[1] + o[3] && o[1] < b[1] + b[3])) continue;
      cajas.push(b); etiqueta(n, x, y, col, 10, .06);
    }
  };
  c.f.slice(0, cur).forEach(f => fase(f, false));
  fase(c.f[cur], true);
}
const vozTexto = s => s.replace(/\ba\. C\./g, "antes de Cristo").replace(/\s*–\s*/g, " a ");
function hudCamp(){
  let h = $("#campHud");
  if (!S.camp){ h?.remove(); return; }
  const c = campDe(S.camp.id), f = c.f[S.camp.f];
  if (!h){ h = document.createElement("div"); h.id = "campHud"; h.className = "chud"; h.setAttribute("aria-hidden", "true"); document.body.append(h); }
  h.innerHTML = `<b>${esc(c.n.toUpperCase())}</b><span>${S.camp.f + 1} / ${c.f.length} · ${esc(f.t)}</span><small>${esc(f.d)}</small>`;
}
function irFase(i, hablarYa = CPN.play){
  const c = campDe(CPN.id); if (!c) return;
  CPN.f = Math.max(0, Math.min(c.f.length - 1, i));
  const f = c.f[CPN.f];
  callar();
  if (S.view !== "mapa") vista("mapa");
  // el zoom de los datos va de 2 (un océano) a 11 (una ciudad); la cámara usa píxeles por grado
  volar(f.cam[0], f.cam[1], Math.min(160, 3.3 * Math.pow(1.72, f.cam[2] - 1.5)));
  S.camp = {id: c.id, f: CPN.f, t0: performance.now() + (RM ? 0 : 950)};
  hudCamp(); pedir();
  const B = $("#panelB");
  const caja = B.querySelector("#cpF");
  if (caja){
    caja.innerHTML = `<p class="cp-d">FASE ${CPN.f + 1} DE ${c.f.length} · ${esc(f.d.toUpperCase())}</p><p class="cp-t">${esc(f.t)}</p><p class="cp-x">${esc(f.txt)}</p>`;
    B.querySelectorAll(".cp-seg button").forEach((b, j) => { b.classList.toggle("on", j === CPN.f); b.classList.toggle("vis", j < CPN.f); });
    B.querySelectorAll(".cp-fs button").forEach((b, j) => b.classList.toggle("on", j === CPN.f));
  }
  CPN.t0 = performance.now();
  if (hablarYa && CPN.voz && VOZ){
    const intro = CPN.f === 0 ? [`${c.n}. ${vozTexto(c.y)}.`, c.res] : [];
    const fin = CPN.f === c.f.length - 1 ? ["Por qué importa.", c.lec] : [];
    hablar([...intro, `${vozTexto(f.d)}. ${f.t}.`, vozTexto(f.txt), ...fin], B.querySelector("#cpV") || undefined);
  }
}
const pistaCamp = () => CPN.mus || campDe(CPN.id)?.mus;
// el botón de reproducir también arranca y para la música
function botonPlay(){ const b = $("#panelB").querySelector("#cpP"); if (b) b.innerHTML = CPN.play ? "❚❚ PAUSA" : "▶ REPRODUCIR"; if (CPN.play) musicaPlay(pistaCamp()); else musicaPausa(); }
// avance automático: al acabar la narración o, sin voz, tras el tiempo de lectura
function relojCamp(){
  clearInterval(CPN.tick);
  CPN.tick = setInterval(() => {
    if (!S.camp || !CPN.play) return;
    const c = campDe(CPN.id), f = c.f[CPN.f], dt = performance.now() - CPN.t0;
    const listo = CPN.voz && VOZ ? !hablando && dt > 6000 : dt > Math.max(9000, f.txt.split(" ").length * 330);
    if (!listo) return;
    if (CPN.f + 1 < c.f.length) irFase(CPN.f + 1);
    else { CPN.play = false; botonPlay(); }
  }, 400);
}
// en el móvil, el mapa a pantalla completa con una barra de control flotante
function mapaCamp(on){
  document.body.classList.toggle("cp-mapa", on);
  $("#cpBar")?.remove();
  $("#panel").hidden = on;
  if (on){
    const b = document.createElement("div"); b.id = "cpBar"; b.className = "cp-bar";
    b.innerHTML = `<button class="btn" data-a="-1" aria-label="Fase anterior">←</button><button class="btn pri" data-a="p">${CPN.play ? "❚❚" : "▶"}</button><button class="btn" data-a="1" aria-label="Fase siguiente">→</button><button class="btn" data-a="x">RELATO</button>`;
    b.onclick = e => {
      const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
      if (a === "x") return mapaCamp(false);
      if (a === "p"){ $("#cpP")?.click(); e.target.textContent = CPN.play ? "❚❚" : "▶"; return; }
      irFase(CPN.f + +a);
    };
    document.body.append(b);
  }
  if (S.camp){ const f = campDe(CPN.id).f[CPN.f]; volar(f.cam[0], f.cam[1], Math.min(160, 3.3 * Math.pow(1.72, f.cam[2] - 1.5))); }
}
function salirCamp(){
  if (document.body.classList.contains("cp-mapa")){ document.body.classList.remove("cp-mapa"); $("#cpBar")?.remove(); }
  clearInterval(CPN.tick); CPN.play = false; musicaPausa();
  if (S.camp){ callar(); S.camp = null; hudCamp(); pedir(); }
}
RENDER.campanas = B => {
  const play = CPN.play; salirCamp(); CPN.play = play;
  if (!CPN.id || !campDe(CPN.id)){
    CPN.id = null;
    B.innerHTML = `<p class="lead">Doce campañas que cambiaron la historia, de Alejandro Magno a Ucrania. Cada una se reproduce fase a fase: el mapa dibuja los avances, las retiradas, los desembarcos y los bombardeos, y una voz te cuenta lo que pasó.</p>
    <div class="cp-grid">${CA.c.map(c => `<button class="cp-card" data-c="${c.id}"><small>${esc(c.era.toUpperCase())} · ${esc(c.y)}</small><b>${esc(c.n)}</b><span>${esc(c.res)}</span><i>${c.f.length} fases · ${c.b.map(b => `<em style="background:${b.c}"></em>`).join("")}</i></button>`).join("")}</div>
    <p class="nota">${esc(CA.fuente)}</p>`;
    B.querySelectorAll("[data-c]").forEach(b => b.onclick = () => abrirCamp(b.dataset.c, true));
    return;
  }
  const c = campDe(CPN.id);
  const linea = k => { const [w, d] = ESTILO[k]; return `<svg viewBox="0 0 30 10" aria-hidden="true"><line x1="2" y1="5" x2="22" y2="5" stroke="currentColor" stroke-width="${w}" stroke-dasharray="${d.join(" ")}" stroke-linecap="round"/><path d="M22 1l6 4-6 4z" fill="currentColor"/></svg>`; };
  B.innerHTML = `<button class="btn" id="cpVolver">← TODAS LAS CAMPAÑAS</button>
  <p class="q-n" style="margin-top:16px">${esc(c.era.toUpperCase())} · ${esc(c.y)}</p>
  <h3 class="xp-h" style="margin-top:4px">${esc(c.n.toUpperCase())}</h3>
  <p class="prose">${esc(c.res)}</p>
  <div class="xp-ley">${c.b.map(b => `<span><i style="background:${b.c}"></i>${esc(b.n)}</span>`).join("")}</div>
  <div class="xp-ley cp-tipos">${Object.entries(CA.tipos).map(([k, n]) => `<span>${linea(k)}${esc(n)}</span>`).join("")}<span><b style="color:#f3dfa6">✕</b> Batalla</span><span><b style="color:#f08a7c">✺</b> Desastre o hito trágico</span></div>
  <div class="cp-ctl"><button class="btn" id="cpA" aria-label="Fase anterior">←</button><button class="btn pri" id="cpP"></button><button class="btn" id="cpS" aria-label="Fase siguiente">→</button>${VOZ ? `<button class="btn oir ${CPN.voz ? "on" : ""}" id="cpV" data-t="NARRACIÓN" data-l="Narración en voz alta" aria-pressed="false">${OIR_SVG}<span>NARRACIÓN</span></button>` : ""}<button class="btn mu ${MUS.on ? "on" : ""}" id="cpMu" aria-pressed="${MUS.on}">${NOTA_SVG}<span>MÚSICA</span></button>${MOVIL() ? `<button class="btn" id="cpM">VER EL MAPA</button>` : ""}</div>
  <p class="nota cp-mu"><span id="cpMuC">${creditoMusica(pistaCamp())}</span><label>Cambiar <select id="cpMuS" aria-label="Cambiar la música">${MU.p.map(p => `<option value="${p.id}" ${p.id === pistaCamp() ? "selected" : ""}>${esc(p.n)} (${esc(p.comp)})</option>`).join("")}</select></label></p>
  <div class="cp-seg">${c.f.map((f, i) => `<button data-f="${i}" aria-label="Fase ${i + 1}: ${esc(f.t)}" title="${esc(f.t)}"></button>`).join("")}</div>
  <div id="cpF" class="cp-f" aria-live="polite"></div>
  <h4>LAS FASES</h4>
  <ol class="cp-fs">${c.f.map((f, i) => `<li><button data-f="${i}"><span>${i + 1}</span><div><b>${esc(f.t)}</b><small>${esc(f.d)}</small></div></button></li>`).join("")}</ol>
  <h4>POR QUÉ IMPORTA</h4><p class="prose">${esc(c.lec)}</p>
  <h4>HOY EN EL MAPA</h4><div class="chips">${c.a.filter(i => A[i]).map(i => `<button class="chip" data-go="a:${i}"><i style="background:${AC.bloques[A[i].b].c}"></i>${esc(A[i].n)}</button>`).join("")}</div>
  <h4>PREGUNTA A LA IA</h4><div id="cpIA"><button class="btn pri" id="cpIAgo">CONVERSAR SOBRE ESTA CAMPAÑA</button></div>
  <div class="links"><a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(c.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a><button class="btn" id="cpL">COPIAR ENLACE</button></div>
  <p class="nota">${esc(CA.fuente)}</p>`;
  B.querySelector("#cpVolver").onclick = () => { salirCamp(); CPN.id = null; history.replaceState(null, "", "#ver=campanas"); RENDER.campanas(B); B.scrollTop = 0; encuadre(); };
  B.querySelector("#cpA").onclick = () => irFase(CPN.f - 1);
  B.querySelector("#cpS").onclick = () => irFase(CPN.f + 1);
  B.querySelector("#cpP").onclick = () => {
    CPN.play = !CPN.play; botonPlay();
    if (CPN.play){ if (CPN.f === c.f.length - 1 && !hablando && performance.now() - CPN.t0 > 3000) irFase(0); else irFase(CPN.f); }
    else callar();
  };
  const vb = B.querySelector("#cpV");
  if (vb) vb.onclick = () => { CPN.voz = !CPN.voz; vb.classList.toggle("on", CPN.voz); if (!CPN.voz) callar(); else if (CPN.play) irFase(CPN.f); else { CPN.play = true; botonPlay(); irFase(CPN.f); } };
  B.querySelectorAll("[data-f]").forEach(b => b.onclick = () => irFase(+b.dataset.f));
  B.querySelector("#cpM")?.addEventListener("click", () => mapaCamp(true));
  const mb = B.querySelector("#cpMu");
  mb.onclick = () => { musicaOnOff(!MUS.on); mb.classList.toggle("on", MUS.on); mb.setAttribute("aria-pressed", MUS.on); if (MUS.on && CPN.play) musicaPlay(pistaCamp()); else musicaPausa(); };
  B.querySelector("#cpMuS").onchange = e => { CPN.mus = e.target.value; B.querySelector("#cpMuC").innerHTML = creditoMusica(CPN.mus); if (CPN.play){ if (!MUS.on){ musicaOnOff(true); mb.classList.add("on"); } musicaPlay(CPN.mus); } };
  B.querySelector("#cpL").onclick = async e => {
    const u = location.origin + location.pathname + "#camp=" + c.id;
    try{ await navigator.clipboard.writeText(u); e.target.textContent = "ENLACE COPIADO"; } catch{ prompt("Copia este enlace:", u); }
  };
  B.querySelector("#cpIAgo").onclick = () => chatIA(B.querySelector("#cpIA"), {
    contexto: () => `Campaña histórica abierta en el atlas: ${c.n} (${c.y}). ${c.res} Bandos: ${c.b.map(b => b.n).join(" contra ")}. Fases: ${c.f.map((f, i) => `${i + 1}) ${f.t} (${f.d})`).join("; ")}. Fase que el usuario está viendo: ${c.f[CPN.f].t}: ${c.f[CPN.f].txt} Por qué importa: ${c.lec}`,
    sugerencias: ["¿Por qué ganó el vencedor?", "¿Qué habría pasado si el perdedor hubiera ganado?", "¿Qué lecciones se aplican hoy?", "Cuéntame una anécdota de esta campaña"],
    placeholder: `Pregunta sobre ${c.n}…`});
  botonPlay(); relojCamp();
  irFase(CPN.f, CPN.play);
};
function abrirCamp(id, play){
  if (!campDe(id)) return false;
  CPN.id = id; CPN.f = 0; CPN.play = !!play; CPN.mus = null;
  history.replaceState(null, "", "#camp=" + id);
  if (secAct === "campanas" && !$("#panel").hidden) RENDER.campanas($("#panelB")); else seccion("campanas");
  $("#panelB").scrollTop = 0;
  return true;
}

/* ───────────── simulador de conflictos ───────────── */
// Modelo didáctico: reparte el poder de cada bando por dominios (tierra, aire, mar), lo corrige por
// distancia, calidad y defensa, y lo enfrenta con ecuaciones de desgaste de Lanchester 500 veces con ruido.
const BASES = {diego_garcia: ["eeuu", "reino_unido"], yibuti: ["eeuu", "china", "francia", "japon"], okinawa: ["eeuu", "japon"], guam: ["eeuu"], tartus: ["rusia"], sebastopol: ["rusia"], ramstein: ["eeuu", "alemania"], gwadar: ["china", "pakistan"], hambantota: ["china"], al_udeid: ["eeuu"]};
const TIPOS = {
  limitado: ["Guerra limitada", "frontera terrestre", {t: .5, a: .35, m: .15}, .8],
  aeronaval: ["Aeronaval y anfibia", "islas, estrechos y mares", {t: .15, a: .45, m: .4}, 1.1],
  total: ["Guerra total", "todos los dominios", {t: .4, a: .3, m: .3}, 1]
};
const ESCEN = [
  ["Rusia contra la OTAN en Suwałki", {a: ["rusia"], b: ["polonia", "alemania", "eeuu", "reino_unido", "francia"], lugar: "suwalki", tipo: "limitado", ca: 70, cb: 40}],
  ["China contra Taiwán, EEUU y Japón", {a: ["china"], b: ["taiwan", "eeuu", "japon"], lugar: "taiwan_est", tipo: "aeronaval", ca: 80, cb: 60}],
  ["China contra Taiwán, sola", {a: ["china"], b: ["taiwan"], lugar: "taiwan_est", tipo: "aeronaval", ca: 70, cb: 100}],
  ["Rusia contra Ucrania en el Donbás", {a: ["rusia"], b: ["ucrania"], lugar: "donbas", tipo: "limitado", ca: 70, cb: 90}],
  ["Irán contra Israel y EEUU", {a: ["iran"], b: ["israel", "eeuu"], lugar: "natanz", tipo: "total", ca: 80, cb: 50}],
  ["India contra Pakistán en Cachemira", {a: ["india"], b: ["pakistan"], lugar: "cachemira", tipo: "limitado", ca: 60, cb: 90}],
  ["Corea del Norte contra Corea del Sur y EEUU", {a: ["corea_n"], b: ["corea_s", "eeuu"], lugar: "corea_dmz", tipo: "limitado", ca: 90, cb: 80}],
  ["Argentina contra el Reino Unido en las Malvinas", {a: ["argentina"], b: ["reino_unido"], lugar: "malvinas", tipo: "aeronaval", ca: 90, cb: 40}],
  ["Venezuela contra Colombia", {a: ["venezuela"], b: ["colombia"], lugar: "capB", tipo: "limitado", ca: 70, cb: 80}],
  ["Irán cierra Ormuz frente a EEUU y Arabia", {a: ["iran"], b: ["eeuu", "arabia"], lugar: "ormuz", tipo: "aeronaval", ca: 80, cb: 40}]
];
const SIM = {a: ["china"], b: ["taiwan", "eeuu", "japon"], lugar: "taiwan_est", tipo: "aeronaval", dias: 90, ca: 80, cb: 60, ult: null};
const COALS = ["otan", "ue", "aukus", "quad", "ocs", "brics"];
const miembros = o => V.filter(v => v.t === "miembro" && v.b === o && A[v.a]?.mil).map(v => v.a);
function km(p, q){
  const r = Math.PI / 180, dLa = (q.lat - p.lat) * r, dLo = (q.lon - p.lon) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(p.lat * r) * Math.cos(q.lat * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function aliados(id){
  const s = new Set();
  V.forEach(v => { if (v.t === "alianza"){ if (v.a === id) s.add(v.b); if (v.b === id) s.add(v.a); } });
  ["otan", "aukus"].forEach(o => { const m = miembros(o); if (m.includes(id)) m.forEach(x => s.add(x)); });
  s.delete(id); return [...s].filter(x => A[x].t === "e");
}
// punto de apoyo más cercano al teatro: capital, base propia o territorio de un aliado que no esté en el bando contrario
function apoyo(id, T, contra){
  const c = A[id]; let b = {p: c.cap, d: km(c.cap, T), n: c.cap.n};
  for (const [lid, d] of Object.entries(BASES)) if (d.includes(id) && L[lid]){ const x = km(L[lid], T); if (x < b.d) b = {p: L[lid], d: x, n: "base de " + L[lid].n}; }
  for (const o of aliados(id)) if (!contra.includes(o)){ const x = km(A[o].cap, T); if (x < b.d) b = {p: A[o].cap, d: x, n: "territorio aliado (" + A[o].n + ")"}; }
  return b;
}
const alcance = (d, proy) => Math.max(.05, Math.min(1, 1 - Math.max(0, d - 1000) / (1500 + 12000 * proy)));
function teatro(){ return SIM.lugar === "capB" ? {...A[SIM.b[0]].cap, n: "capital de " + A[SIM.b[0]].n} : {...L[SIM.lugar], n: L[SIM.lugar].n}; }
function fuerzas(ids, compromiso, T, contra, dias){
  const F = {t: 0, a: 0, m: 0, sos: 0, nuc: 0, det: []};
  for (const id of ids){
    const a = A[id], m = a.mil; if (!m) continue;
    const o = apoyo(id, T, contra), r = alcance(o.d, m.proy), k = compromiso / 100 * r * m.cal ** 1.5;
    F.t += (m.act + m.tan * .25 + m.hel * .8 + m.res * .25 * Math.min(1, dias / 180)) * k * r;
    F.a += (m.cmb + m.hel * .2) * k;
    F.m += (m.sup * 12 + m.sub * 10 + m.pa * 80) * k;
    F.sos += (a.ind.gm || 2) * compromiso / 100 + .01 * (a.ind.pib || 50);
    F.nuc += a.ind.nuc || 0;
    F.det.push({id, o, r});
  }
  return F;
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
function combate(a0, b0, k, ga, gb, dias, ruido, ua = .6, ub = .45){
  let A_ = a0, B_ = b0; const serie = [[0, 1, 1]];
  for (let d = 1; d <= dias; d++){
    // ley mixta: las pérdidas crecen con la raíz de la relación de fuerzas (frentes saturados, terreno, dispersión)
    const fr = Math.sqrt(A_ * B_);
    const da = k * fr * (ruido ? Math.exp(gauss() * .15) : 1), db = k * fr * (ruido ? Math.exp(gauss() * .15) : 1);
    A_ = Math.min(a0, Math.max(0, A_ - da + ga * a0)); B_ = Math.min(b0, Math.max(0, B_ - db + gb * b0));
    serie.push([d, A_ / a0, B_ / b0]);
    if (A_ / a0 < ua) return {fin: "b", dia: d, serie, pa: 1 - A_ / a0, pb: 1 - B_ / b0};
    if (B_ / b0 < ub) return {fin: "a", dia: d, serie, pa: 1 - A_ / a0, pb: 1 - B_ / b0};
  }
  return {fin: "x", dia: dias, serie, pa: 1 - A_ / a0, pb: 1 - B_ / b0};
}
function simular(){
  const T = teatro(), [nTipo, , W, inten] = TIPOS[SIM.tipo];
  const FA = fuerzas(SIM.a, SIM.ca, T, SIM.b, SIM.dias), FB = fuerzas(SIM.b, SIM.cb, T, SIM.a, SIM.dias);
  const fx = [];
  // ventaja del defensor: terreno preparado, defensa aérea propia y líneas de suministro cortas
  FB.t *= 1.35; FB.a *= 1.15; FB.m *= 1.1;
  let anfibio = 1;
  if (SIM.tipo === "aeronaval"){ anfibio = Math.max(.15, Math.min(1, (FA.a + FA.m) / (FB.a + FB.m || 1))); FA.t *= anfibio; }
  const dom = {}; let sA = 0, wT = 0;
  for (const d of ["t", "a", "m"]){
    const tot = FA[d] + FB[d]; if (!tot) continue;
    dom[d] = FA[d] / tot;
    // rendimientos decrecientes: en un teatro concreto no cabe toda la fuerza
    const ea = FA[d] ** .6, eb = FB[d] ** .6;
    sA += W[d] * ea / (ea + eb); wT += W[d];
  }
  sA = Math.max(.03, Math.min(.97, wT ? sA / wT : .5)); // un bando sin fuerzas no puede tener cero absoluto
  const sosA = FA.sos / (FA.sos + FB.sos), k = .005 * inten;
  const ga = .0025 * sosA * Math.min(1, SIM.dias / 120), gb = .0025 * (1 - sosA) * Math.min(1, SIM.dias / 120);
  const base = combate(sA, 1 - sA, k, ga, gb, SIM.dias, false);
  const N = 500, cnt = {a: 0, b: 0, x: 0}, diasF = [], pa = [], pb = [];
  for (let i = 0; i < N; i++){
    // niebla de la guerra: mando, moral, sorpresa e inteligencia varían en cada partida
    const a0 = sA * Math.exp(gauss() * .35), b0 = (1 - sA) * Math.exp(gauss() * .35);
    // voluntad política: cada bando aguanta un desgaste distinto antes de ceder (el defensor suele aguantar más)
    const ua = .5 + Math.random() * .25, ub = .3 + Math.random() * .3;
    const r = combate(a0, b0, k * Math.exp(gauss() * .2), ga, gb, SIM.dias, true, ua, ub);
    cnt[r.fin]++; if (r.fin !== "x") diasF.push(r.dia); pa.push(r.pa); pb.push(r.pb);
  }
  const med = arr => { const s = [...arr].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  // factores explicativos
  const nomL = ids => ids.map(i => A[i].n).join(", ");
  const DN = {t: "terrestre", a: "aéreo", m: "naval"};
  for (const d of ["a", "m", "t"]) if (dom[d] != null && W[d] >= .3){
    if (dom[d] > .62) fx.push(`El bando A domina el poder ${DN[d]} en el teatro (${Math.round(dom[d] * 100)} %).`);
    else if (dom[d] < .38) fx.push(`El bando B domina el poder ${DN[d]} en el teatro (${Math.round((1 - dom[d]) * 100)} %).`);
    else fx.push(`El poder ${DN[d]} está equilibrado (${Math.round(dom[d] * 100)} % frente a ${Math.round((1 - dom[d]) * 100)} %).`);
  }
  [...FA.det, ...FB.det].filter(x => x.r < .75).forEach(x => fx.push(`${A[x.id].n} combate a ${fmt(Math.round(x.o.d / 100) * 100)} km de su punto de apoyo más cercano (${x.o.n}): solo llega el ${Math.round(x.r * 100)} % de la fuerza comprometida.`));
  if (anfibio < .9) fx.push(`Sin dominio del aire y del mar, un desembarco se vuelve muy costoso: el poder terrestre del atacante cuenta solo al ${Math.round(anfibio * 100)} %.`);
  fx.push("El bando B defiende: terreno preparado, defensa aérea propia y líneas de suministro cortas multiplican su fuerza.");
  if (SIM.dias >= 180) fx.push(`En una guerra de ${SIM.dias} días pesa la economía: el bando ${sosA > .5 ? "A" : "B"} reúne el ${Math.round(Math.max(sosA, 1 - sosA) * 100)} % de los recursos para reponer pérdidas.`);
  let nuc = "";
  if (FA.nuc && FB.nuc) nuc = `Ambos bandos tienen armas nucleares (${fmt(FA.nuc)} frente a ${fmt(FB.nuc)} ojivas): la disuasión mutua limita la escalada, pero una derrota convencional de cualquiera de los dos crearía un riesgo nuclear real. El modelo no simula el uso de armas nucleares.`;
  else if (FA.nuc || FB.nuc) nuc = `Solo el bando ${FA.nuc ? "A" : "B"} tiene armas nucleares (${fmt(FA.nuc || FB.nuc)} ojivas). Esa asimetría pesa sobre cualquier escalada y no está en el cálculo.`;
  SIM.ult = {T, nTipo, FA, FB, dom, sA, base, p: {a: cnt.a / N, b: cnt.b / N, x: cnt.x / N}, dia: med(diasF), pa: med(pa), pb: med(pb), fx, nuc, nA: nomL(SIM.a), nB: nomL(SIM.b)};
  S.sim = {T, a: FA.det.map(x => x.o.p), b: FB.det.map(x => x.o.p)};
  return SIM.ult;
}
// #sim=a:china,b:taiwan.eeuu,l:taiwan_est,k:aeronaval,d:90,ca:80,cb:60
const simHash = () => `sim=a:${SIM.a.join(".")},b:${SIM.b.join(".")},l:${SIM.lugar},k:${SIM.tipo},d:${SIM.dias},ca:${SIM.ca},cb:${SIM.cb}`;
function leerSim(v){
  const o = Object.fromEntries(v.split(",").map(x => x.split(":")));
  const ok = arr => (arr || "").split(".").filter(i => A[i]?.mil);
  const a = ok(o.a), b = ok(o.b).filter(i => !a.includes(i));
  if (!a.length || !b.length) return false;
  Object.assign(SIM, {a, b, lugar: o.l === "capB" || L[o.l] ? o.l : "capB", tipo: TIPOS[o.k] ? o.k : "limitado",
    dias: [30, 90, 180, 365].includes(+o.d) ? +o.d : 90, ca: Math.min(100, Math.max(10, +o.ca || 70)), cb: Math.min(100, Math.max(10, +o.cb || 70)), ult: true});
  return true;
}
function promptSim(R){
  const fila = id => { const a = A[id]; return `- ${a.n}: ${milTexto(a)}. ${a.mil.txt}${AR.p[id] ? ` Sistemas principales: ${AR.p[id].slice(0, 12).map(i => ARM[i].n).join(", ")}.` : ""} Vulnerabilidades: ${a.vu.slice(0, 2).join("; ")}.`; };
  const cerca = LU.l.filter(l => (l.cat === "paso" || l.cat === "recurso") && km(l, R.T) < 2500).map(l => `${l.n} (${l.dato})`);
  return `Analiza este escenario hipotético del simulador de ORBIS.

Bando A (atacante, compromete el ${SIM.ca} % de sus fuerzas): ${R.nA}.
Bando B (defensor, compromete el ${SIM.cb} %): ${R.nB}.
Teatro: ${R.T.n}. Tipo: ${R.nTipo}. Horizonte: ${SIM.dias} días.

Fuerzas:
${[...SIM.a, ...SIM.b].map(fila).join("\n")}

Resultado del modelo (500 simulaciones de desgaste de Lanchester con ruido):
- El atacante impone sus objetivos: ${Math.round(R.p.a * 100)} %.
- Estancamiento: ${Math.round(R.p.x * 100)} %.
- La defensa resiste y el ataque se agota: ${Math.round(R.p.b * 100)} %.
${R.dia ? `- Día mediano en que un bando se rompe: ${R.dia}.\n` : ""}- Desgaste mediano: A pierde el ${Math.round(R.pa * 100)} % y B el ${Math.round(R.pb * 100)} % de la fuerza comprometida.
Factores: ${R.fx.join(" ")} ${R.nuc}
${cerca.length ? `Pasos y recursos cercanos: ${cerca.join("; ")}.` : ""}

Escribe un análisis breve con estos apartados: 1) Lectura del equilibrio. 2) Cómo podría desarrollarse. 3) Lo que el modelo no capta (alianzas, moral, drones, ciberataques, sanciones, opinión pública). 4) Riesgo de escalada. 5) Impacto mundial (comercio, energía, mercados). Máximo 350 palabras. Recuerda que es un ejercicio de prospectiva, no una predicción.`;
}
function graficaSim(serie, dias){
  const W = 560, H = 150, x = d => 34 + d / dias * (W - 44), y = v => 12 + (1 - v) * (H - 34);
  const linea = i => serie.map(p => `${x(p[0]).toFixed(1)},${y(p[i]).toFixed(1)}`).join(" ");
  const ticks = [0, .25, .5, .75, 1].map(f => Math.round(dias * f));
  return `<svg class="sim-g" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fuerza restante de cada bando a lo largo de la guerra">
    ${[1, .75, .5].map(v => `<line x1="34" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" class="g-l"/><text x="28" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`).join("")}
    <line x1="34" x2="${W - 10}" y1="${y(.6)}" y2="${y(.6)}" class="g-u" stroke="#6fa8dc"/><line x1="34" x2="${W - 10}" y1="${y(.45)}" y2="${y(.45)}" class="g-u" stroke="#e0503f"/>
    ${ticks.map(d => `<text x="${x(d)}" y="${H - 4}" text-anchor="middle">${d === 0 ? "día 0" : d}</text>`).join("")}
    <polyline points="${linea(1)}" fill="none" stroke="#6fa8dc" stroke-width="2"/><polyline points="${linea(2)}" fill="none" stroke="#e0503f" stroke-width="2"/>
  </svg><p class="nota">Fuerza restante en la trayectoria central. Las líneas finas marcan el punto de ruptura medio: el atacante se agota hacia el 60 % y el defensor colapsa hacia el 45 %; en cada partida la voluntad política lo mueve.</p>`;
}
RENDER.simular = B => {
  const est = AC.a.filter(a => a.mil).sort((x, y) => x.n.localeCompare(y.n, "es"));
  const grupos = Object.entries(LU.cats).filter(([k]) => k !== "hito").map(([k, c]) => `<optgroup label="${esc(c.n)}">${LU.l.filter(l => l.cat === k).map(l => `<option value="${l.id}" ${SIM.lugar === l.id ? "selected" : ""}>${esc(l.n)}</option>`).join("")}</optgroup>`).join("");
  B.innerHTML = `<p class="lead" style="font-size:16px">Elige dos bandos, un teatro y un tipo de guerra. El simulador compara su capacidad militar en ese lugar y libra la guerra 500 veces para ver qué resultados son más probables.</p>
  <h4>ESCENARIOS</h4><div class="chips">${ESCEN.map(([n], i) => `<button class="chip" data-e="${i}">${esc(n)}</button>`).join("")}</div>
  <div class="sim-lados">${["a", "b"].map(l => `<div class="sim-lado ${l}"><h4>${l === "a" ? "BANDO A · ATACA" : "BANDO B · DEFIENDE"}</h4><div class="chips" id="sl-${l}"></div>
    <select data-add="${l}" aria-label="Añadir al bando ${l.toUpperCase()}"><option value="">+ Añadir país o coalición…</option><optgroup label="Coaliciones">${COALS.map(o => `<option value="c:${o}">${esc(A[o].n)}</option>`).join("")}</optgroup><optgroup label="Países">${est.map(a => `<option value="${a.id}">${esc(a.n)}</option>`).join("")}</optgroup></select>
    <label class="sim-r">Compromiso de fuerzas <b id="sc-${l}">${SIM["c" + l]} %</b><input type="range" min="10" max="100" step="5" value="${SIM["c" + l]}" data-c="${l}"></label></div>`).join("")}</div>
  <div class="sim-op">
    <label>TEATRO<select id="sT"><option value="capB" ${SIM.lugar === "capB" ? "selected" : ""}>Capital del bando B</option>${grupos}</select></label>
    <label>TIPO DE GUERRA<select id="sK">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${SIM.tipo === k ? "selected" : ""}>${t[0]} (${t[1]})</option>`).join("")}</select></label>
    <label>DURACIÓN<select id="sD">${[30, 90, 180, 365].map(d => `<option value="${d}" ${SIM.dias === d ? "selected" : ""}>${d} días</option>`).join("")}</select></label>
  </div>
  <button class="btn pri sim-go" id="sGo">SIMULAR 500 GUERRAS</button>
  <div id="sRes"></div>
  <p class="nota" style="margin-top:18px">Modelo didáctico y muy simplificado. No predice guerras reales: ignora la moral, el mando, la logística detallada, los drones, el ciberespacio, las sanciones y la política. ${esc(AC.nota_mil)}</p>`;
  const lados = () => ["a", "b"].forEach(l => {
    B.querySelector("#sl-" + l).innerHTML = SIM[l].map(id => `<button class="chip on" data-q="${l}:${id}" aria-label="Quitar ${esc(A[id].n)}"><i style="background:${AC.bloques[A[id].b].c}"></i>${esc(A[id].n)} ✕</button>`).join("") || `<span class="sub" style="margin:0">Añade al menos un país.</span>`;
    B.querySelectorAll(`[data-q^="${l}:"]`).forEach(b => b.onclick = () => { SIM[l] = SIM[l].filter(x => x !== b.dataset.q.slice(2)); cambio(); });
  });
  const cambio = () => { lados(); SIM.ult = null; S.sim = null; pedir(); B.querySelector("#sRes").innerHTML = ""; };
  B.querySelectorAll("[data-add]").forEach(s => s.onchange = () => {
    const l = s.dataset.add, o = l === "a" ? "b" : "a", v = s.value; s.value = ""; if (!v) return;
    const nuevos = v.startsWith("c:") ? miembros(v.slice(2)) : [v];
    nuevos.forEach(id => { if (!SIM[l].includes(id) && !SIM[o].includes(id)) SIM[l].push(id); });
    cambio();
  });
  B.querySelectorAll("[data-c]").forEach(r => r.oninput = () => { SIM["c" + r.dataset.c] = +r.value; B.querySelector("#sc-" + r.dataset.c).textContent = r.value + " %"; });
  B.querySelector("#sT").onchange = e => { SIM.lugar = e.target.value; const c = L[SIM.lugar]?.cat; if (c === "paso") { SIM.tipo = "aeronaval"; B.querySelector("#sK").value = "aeronaval"; } cambio(); };
  B.querySelector("#sK").onchange = e => { SIM.tipo = e.target.value; cambio(); };
  B.querySelector("#sD").onchange = e => { SIM.dias = +e.target.value; cambio(); };
  B.querySelectorAll("[data-e]").forEach(b => b.onclick = () => { Object.assign(SIM, structuredClone(ESCEN[+b.dataset.e][1])); RENDER.simular(B); B.querySelector("#sGo").click(); });
  B.querySelector("#sGo").onclick = () => {
    if (!SIM.a.length || !SIM.b.length){ B.querySelector("#sRes").innerHTML = `<p class="sub" style="margin-top:14px">Cada bando necesita al menos un país.</p>`; return; }
    const R = simular(), res = B.querySelector("#sRes");
    const gana = R.p.a >= R.p.b && R.p.a >= R.p.x ? "a" : R.p.b >= R.p.x ? "b" : "x";
    const tit = {a: "Lo más probable: el atacante impone sus objetivos", b: "Lo más probable: la defensa resiste y el ataque se agota", x: "Lo más probable: estancamiento y guerra de desgaste"}[gana];
    const barra = (n, v, c) => `<div class="sim-p"><span>${n}</span><div class="bar"><i style="width:${v * 100}%;background:${c}"></i></div><b>${Math.round(v * 100)} %</b></div>`;
    const DN = [["t", "TIERRA"], ["a", "AIRE"], ["m", "MAR"]];
    res.innerHTML = `<h3>${tit}</h3>
      <p class="sub">${esc(R.nA)} contra ${esc(R.nB)} · ${esc(R.T.n)} · ${R.nTipo.toLowerCase()} · ${SIM.dias} días</p>
      ${barra("Gana el atacante (A)", R.p.a, "#6fa8dc")}${barra("Estancamiento", R.p.x, "#7f909b")}${barra("Resiste el defensor (B)", R.p.b, "#e0503f")}
      <div class="sim-cifras"><div><b>${R.dia ? R.dia : "—"}</b><span>DÍA MEDIANO DE RUPTURA</span></div><div><b>${Math.round(R.pa * 100)} %</b><span>DESGASTE DE A</span></div><div><b>${Math.round(R.pb * 100)} %</b><span>DESGASTE DE B</span></div></div>
      <h4>PODER EN EL TEATRO</h4><div class="duel">${DN.map(([d, n]) => { const v = R.dom[d]; if (v == null) return ""; return `<div class="duel-r"><div class="l"><b>${Math.round(v * 100)} %</b><div class="bar"><i style="width:${v * 100}%;background:#6fa8dc"></i></div></div><div class="c">${n}</div><div class="r"><div class="bar"><i style="width:${(1 - v) * 100}%;background:#e0503f"></i></div><b>${Math.round((1 - v) * 100)} %</b></div></div>`; }).join("")}</div>
      <h4>EVOLUCIÓN</h4>${graficaSim(R.base.serie, SIM.dias)}
      <h4>FACTORES CLAVE</h4><ul class="lst">${R.fx.map(f => `<li>${esc(f)}</li>`).join("")}</ul>
      ${R.nuc ? `<div class="dato" style="border-color:var(--am);background:rgba(217,164,65,.08)">${esc(R.nuc)}</div>` : ""}
      <h4>DESPLIEGUE</h4>${[...R.FA.det.map(x => [x, "#6fa8dc"]), ...R.FB.det.map(x => [x, "#e0503f"])].map(([x, c]) => `<button class="vin" data-go="a:${x.id}"><i style="background:${c}"></i><div><b>${esc(A[x.id].n)}</b><small>Desde ${esc(x.o.n)} · ${fmt(Math.round(x.o.d / 10) * 10)} km · llega el ${Math.round(x.r * 100)} %</small></div></button>`).join("")}
      <div class="links" style="border:0;padding:0;margin-top:14px"><button class="btn" id="sLink">COPIAR ENLACE A ESTA SIMULACIÓN</button></div>
      <h4>ANÁLISIS CON IA</h4><div id="sIA"><button class="btn pri" id="sIAgo">ANALIZAR EL ESCENARIO CON IA ABIERTA</button><p class="nota">Usa ${esc(iaNombre())}${iaListo() ? "" : IA.motor === "web" ? ", que se descarga la primera vez y funciona en tu navegador" : ""}. <a href="#ver=asistente" data-cfg>Cambiar modelo</a></p></div>`;
    history.replaceState(null, "", "#" + simHash());
    res.querySelector("#sLink").onclick = async e => {
      const u = location.origin + location.pathname + "#" + simHash();
      try{ await navigator.clipboard.writeText(u); e.target.textContent = "ENLACE COPIADO"; }
      catch{ prompt("Copia este enlace:", u); }
      setTimeout(() => e.target.textContent = "COPIAR ENLACE A ESTA SIMULACIÓN", 2200);
    };
    res.querySelector("[data-cfg]").onclick = e => { e.preventDefault(); seccion("asistente"); };
    res.querySelector("#sIAgo").onclick = () => chatIA(res.querySelector("#sIA"), {inicial: {etiqueta: "Analiza este escenario", texto: promptSim(R)}, placeholder: "Pregunta sobre el escenario: ¿y si Japón no interviene?…"});
    res.scrollIntoView({behavior: RM ? "auto" : "smooth", block: "start"});
    if (S.view !== "mapa") vista("mapa");
    volar(R.T.lon, R.T.lat, 3.2);
  };
  lados();
  if (SIM.ult){ B.querySelector("#sGo").click(); }
};

/* ───────────── simulador de bloqueos marítimos ───────────── */
// Modelo didáctico del lado económico: cuánto petróleo, gas, comercio, trigo y chips corta un bloqueo,
// cuánto absorben las rutas alternativas, los oleoductos y las reservas estratégicas, y qué países sufren más.
const BLQ = {p: "ormuz", c: 100, d: 30, ult: null};
const CIERRES = [[100, "Total"], [60, "Grave (ataques constantes)"], [30, "Parcial (amenazas y seguros caros)"]];
const NIVEL = g => g >= 50 ? "muy alto" : g >= 25 ? "alto" : g >= 10 ? "medio" : "bajo";
const ROL = {imp: "Importa", exp: "Exporta", tra: "Vive del tránsito"};
function bloquear(){
  const b = BQ.p[BLQ.p], l = L[BLQ.p], c = BLQ.c / 100, D = BLQ.d, W = BQ.mundo.pet;
  const cort = b.pet * c, nr = cort * (1 - b.abs) / W;
  const serie = []; let dp = 0, sp = 0, sg = 0, sf = 0, pico = 0, picoG = 0, picoF = 0, res = 0, byF = 0;
  for (let t = 0; t <= D; t++){
    const k7 = Math.min(1, t / 7);                                   // una semana para llenar los oleoductos que esquivan el paso
    const desv = cort * b.abs, by = Math.min(b.by * k7, cort - desv), falta = cort - desv - by;
    res = t >= 10 && falta > .5 ? Math.min(4, falta) : 0;           // reservas estratégicas de la AIE desde el día 10
    // la ruta larga retiene barriles en el mar: los primeros días llegan tarde (los inventarios cubren la mayoría)
    const transito = desv * Math.min(1, b.dias / 30) * (t < b.dias ? .25 : .08);
    const resp = W * .04 * (dp / 100) * Math.min(1, t / 60) + (falta > .5 ? Math.min(1.5, 1.5 * t / 120) : 0); // menos demanda, más producción en otros sitios
    const n = Math.max(0, falta - res + transito - resp) / W;
    dp = 600 * n / (1 + 3 * n) + 120 * nr * Math.exp(-t / 25);     // escasez y pánico de los primeros días
    const g = (6 * b.gnl * c * (1 - b.abs) + .06 * b.gnl * c * b.abs * b.dias) * (1 - .3 * Math.min(1, t / 90));
    const f = Math.min(400, (2 * b.com * c * b.abs * b.dias * (.6 + .4 * k7) + 3 * b.com * c * (1 - b.abs)) * (1 - .4 * Math.min(1, t / 120)));
    serie.push([t, dp, g]);
    if (t){ sp += dp; sg += g; sf += f; }
    pico = Math.max(pico, dp); picoG = Math.max(picoG, g); picoF = Math.max(picoF, f); byF = by;
  }
  const mP = sp / D, mG = sg / D, mF = sf / D, fy = D / 365;
  const trigo = 2.5 * b.trigo * c * (1 - b.abs) * (1 - .3 * Math.min(1, D / 180));
  const comCut = b.com * c * (1 - b.abs), comDesv = b.com * c * b.abs, chips = b.chips * c;
  // regla del FMI: un petróleo un 10 % más caro durante un año resta unos 0,15 puntos al crecimiento mundial
  const pib = -((.015 * mP + .004 * mG + .0008 * mF + .01 * trigo) * fy + .1 * comCut * fy + (chips ? 5 * chips / 100 * Math.min(1, fy) ** .7 : 0));
  const dur = .5 + .5 * Math.min(1, D / 60);
  const mit = b.chips ? 0 : b.abs * (1 - Math.min(.7, b.dias / 20));
  const paises = b.imp.map(([id, dep, rol, txt]) => ({id, rol, txt, g: dep * c * (rol === "tra" ? 1 : 1 - mit) * dur})).sort((x, y) => y.g - x.g);
  BLQ.ult = {b, l, D, c, cort, serie, pico, fin: serie[serie.length - 1][1], picoG, picoF, mP, trigo, comCut, comDesv, chips, pib, paises, res, by: byF};
  S.bloq = {l, rutas: b.rutas, imp: Object.fromEntries(paises.map(p => [p.id, p.g])), gana: new Set(b.gana.map(g => g[0]))};
  rangoCoro(); pedir();
  return BLQ.ult;
}
const bloqHash = () => `bloq=${BLQ.p},c:${BLQ.c},d:${BLQ.d}`;
function leerBloq(v){
  const [p, ...r] = v.split(","); if (!BQ.p[p]) return false;
  const o = Object.fromEntries(r.map(x => x.split(":")));
  Object.assign(BLQ, {p, c: CIERRES.some(x => x[0] === +o.c) ? +o.c : 100, d: [7, 30, 90, 180].includes(+o.d) ? +o.d : 30, ult: true});
  return true;
}
const pct = v => (v >= 0 ? "+" : "−") + fmt(Math.abs(Math.round(v))) + " %";
function graficaBloq(serie, D, gas){
  const top = Math.max(20, ...serie.map(p => Math.max(p[1], gas ? p[2] : 0))) * 1.1;
  const W = 560, H = 150, x = d => 40 + d / D * (W - 50), y = v => 12 + (1 - v / top) * (H - 34);
  const linea = i => serie.map(p => `${x(p[0]).toFixed(1)},${y(p[i]).toFixed(1)}`).join(" ");
  const paso = top > 200 ? 100 : top > 80 ? 50 : top > 40 ? 20 : 10;
  const gy = []; for (let v = 0; v <= top; v += paso) gy.push(v);
  const ticks = [0, .25, .5, .75, 1].map(f => Math.round(D * f));
  return `<svg class="sim-g" viewBox="0 0 ${W} ${H}" role="img" aria-label="Subida del precio del petróleo${gas ? " y del gas" : ""} día a día">
    ${gy.map(v => `<line x1="40" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" class="g-l"/><text x="34" y="${y(v) + 4}" text-anchor="end">+${v}%</text>`).join("")}
    ${ticks.map(d => `<text x="${x(d)}" y="${H - 4}" text-anchor="middle">${d === 0 ? "día 0" : d}</text>`).join("")}
    <polyline points="${linea(1)}" fill="none" stroke="#d9a441" stroke-width="2"/>${gas ? `<polyline points="${linea(2)}" fill="none" stroke="#5ec4d6" stroke-width="2"/>` : ""}
  </svg><p class="nota"><span style="color:#d9a441">━</span> petróleo${gas ? ` · <span style="color:#5ec4d6">━</span> gas licuado` : ""}. Subida sobre el precio previo. Los primeros días pesan el pánico y la escasez; después entran los oleoductos, las rutas alternativas, las reservas estratégicas y la caída de la demanda.</p>`;
}
function promptBloq(R){
  const b = R.b, cierre = CIERRES.find(x => x[0] === BLQ.c)[1].toLowerCase();
  return `Analiza este escenario hipotético del simulador de bloqueos de ORBIS.

Paso bloqueado: ${R.l.n}. ${b.res}
Cierre: ${cierre}. Duración: ${R.D} días.

Resultado del modelo:
${b.pet ? `- Petróleo bloqueado: ${fmt(R.cort, 1)} millones de barriles diarios. Precio: ${pct(R.pico)} en el pico y ${pct(R.fin)} al final.\n` : ""}${b.gnl ? `- Gas licuado: ${pct(R.picoG)} en el pico.\n` : ""}${b.com ? `- Comercio marítimo mundial: ${fmt(R.comDesv, 1)} % desviado${b.alt ? ` por ${b.alt} (${b.dias} días más)` : ""} y ${fmt(R.comCut, 1)} % cortado.\n` : ""}${R.trigo ? `- Trigo: ${pct(R.trigo)}.\n` : ""}${R.chips ? `- Chips avanzados cortados: ${fmt(R.chips)} % de la producción mundial.\n` : ""}- Crecimiento mundial a un año: ${Math.abs(R.pib) < .05 ? "efecto casi nulo" : fmt(R.pib, 1) + " puntos"} (orientativo).

Países más afectados:
${R.paises.slice(0, 8).map(p => `- ${A[p.id].n} (impacto ${NIVEL(p.g)}): ${p.txt}.`).join("\n")}
${b.gana.length ? `Ganan: ${b.gana.map(([id, t]) => `${A[id].n} (${t})`).join("; ")}.` : ""}

Escribe un análisis breve con estos apartados: 1) Qué se corta y por qué importa. 2) Quién sufre más y cómo reaccionaría. 3) Respuestas posibles (escoltas navales, reservas, rutas, diplomacia, sanciones). 4) Lo que el modelo no capta. 5) Riesgo de escalada militar. Máximo 350 palabras. Es un ejercicio de prospectiva, no una predicción.`;
}
RENDER.bloqueos = B => {
  B.innerHTML = `<p class="lead" style="font-size:16px">Elige un paso estratégico y ciérralo. El simulador calcula cuánto petróleo, gas, comercio, trigo o chips se corta, cuánto absorben las rutas alternativas y las reservas, y qué países sufren más.</p>
  <h4>PASO QUE SE CIERRA</h4><div class="chips" id="bP">${Object.keys(BQ.p).map(id => `<button class="chip ${BLQ.p === id ? "on" : ""}" data-p="${id}"><i style="background:${LU.cats[L[id].cat].c}"></i>${esc(id === "taiwan_est" ? "Taiwán (bloqueo de la isla)" : L[id].n)}</button>`).join("")}</div>
  <div class="sim-op bq-op">
    <label>CIERRE<select id="bC">${CIERRES.map(([v, n]) => `<option value="${v}" ${BLQ.c === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <label>DURACIÓN<select id="bD">${[7, 30, 90, 180].map(d => `<option value="${d}" ${BLQ.d === d ? "selected" : ""}>${d} días</option>`).join("")}</select></label>
  </div>
  <button class="btn pri sim-go" id="bGo">CERRAR EL PASO</button>
  <div id="bRes"></div>
  <p class="nota" style="margin-top:18px">Modelo didáctico. ${esc(BQ.fuente)} Los precios son subidas orientativas sobre la situación previa, no previsiones; el efecto en el crecimiento usa la regla del FMI (un petróleo un 10 % más caro durante un año resta unos 0,15 puntos).</p>`;
  const limpia = () => { BLQ.ult = null; S.bloq = null; rangoCoro(); pedir(); B.querySelector("#bRes").innerHTML = ""; };
  B.querySelectorAll("[data-p]").forEach(b => b.onclick = () => { BLQ.p = b.dataset.p; B.querySelectorAll("[data-p]").forEach(x => x.classList.toggle("on", x === b)); limpia(); B.querySelector("#bGo").click(); });
  B.querySelector("#bC").onchange = e => { BLQ.c = +e.target.value; limpia(); };
  B.querySelector("#bD").onchange = e => { BLQ.d = +e.target.value; limpia(); };
  B.querySelector("#bGo").onclick = () => {
    const R = bloquear(), b = R.b, res = B.querySelector("#bRes");
    const cif = [
      b.pet && [pct(R.pico), "PETRÓLEO · PICO"], b.pet && [pct(R.fin), `PETRÓLEO · DÍA ${R.D}`],
      b.gnl && [pct(R.picoG), "GAS LICUADO · PICO"], b.com && [pct(R.picoF), "FLETES · PICO"],
      R.trigo && [pct(R.trigo), "TRIGO"], R.chips && ["−" + fmt(R.chips) + " %", "CHIPS AVANZADOS"],
      [Math.abs(R.pib) < .05 ? "≈ 0" : fmt(R.pib, 1), "PUNTOS DE CRECIMIENTO MUNDIAL"]
    ].filter(Boolean);
    const claves = [];
    if (b.pet) claves.push(`Quedan bloqueados ${fmt(R.cort, 1)} millones de barriles diarios de petróleo, el ${fmt(R.cort / BQ.mundo.pet * 100, 1)} % del consumo mundial.${b.by ? ` ${b.byn.charAt(0).toUpperCase() + b.byn.slice(1)} ${b.byn.startsWith("los") ? "pueden" : "puede"} esquivar el paso con hasta ${fmt(b.by, 1)} millones.` : ""}${R.res ? ` Las reservas estratégicas de la AIE aportan ${fmt(R.res, 1)} millones diarios desde el décimo día.` : ""}`);
    if (b.gnl) claves.push(`Afecta al ${fmt(b.gnl * R.c)} % del gas licuado que se comercia en el mundo.`);
    if (b.com) claves.push(b.alt ? `El ${fmt(b.com * R.c, 1)} % del comercio marítimo mundial ${b.abs >= .8 ? "se desvía" : "solo puede salvarse en parte"} por ${b.alt}${b.dias ? `, con ${b.dias} días más de viaje` : ""}.` : `El ${fmt(b.com * R.c, 1)} % del comercio marítimo mundial no tiene ruta alternativa.`);
    if (R.trigo) claves.push(`Sale por aquí cerca del ${b.trigo} % del trigo que se exporta en el mundo.`);
    if (R.chips) claves.push(`Taiwán fabrica cerca del ${b.chips} % de los chips más avanzados. No hay sustituto a corto plazo: los coches, los teléfonos, los centros de datos y la defensa de medio mundo se paran.`);
    const fila = (p, gana) => `<button class="vin bq ${gana ? "gana" : ""}" data-go="a:${p.id}"><i style="background:${gana ? "#7fbf8f" : "#e0503f"}"></i><div><b>${esc(A[p.id].n)} <em>${gana ? "gana" : "impacto " + NIVEL(p.g)}</em></b><small>${gana ? "" : ROL[p.rol] + " · "}${esc(p.txt)}</small>${gana ? "" : `<span class="bar"><i style="width:${Math.min(100, p.g)}%;background:#e0503f"></i></span>`}</div></button>`;
    res.innerHTML = `<h3>${esc(R.l.n)}: ${{100: "cierre total", 60: "cierre grave", 30: "cierre parcial"}[BLQ.c]} durante ${R.D} días</h3>
      <p class="prose">${esc(b.res)}</p>
      <div class="sim-cifras">${cif.map(([v, n]) => `<div><b>${v}</b><span>${n}</span></div>`).join("")}</div>
      <h4>LO ESENCIAL</h4><ul class="lst">${claves.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      ${b.pet || b.gnl ? `<h4>PRECIOS DÍA A DÍA</h4>${graficaBloq(R.serie, R.D, !!b.gnl)}` : ""}
      <h4>QUIÉN SUFRE MÁS</h4>${R.paises.map(p => fila(p)).join("")}
      ${b.gana.length ? `<h4>QUIÉN GANA</h4>${b.gana.map(([id, txt]) => fila({id, txt}, true)).join("")}` : ""}
      <p class="nota">En el mapa, los países afectados se tiñen de rojo, los que ganan de verde y la ruta alternativa aparece en línea discontinua.</p>
      <div class="links" style="border:0;padding:0;margin-top:14px"><button class="btn" id="bLink">COPIAR ENLACE A ESTE BLOQUEO</button><button class="btn" data-go="l:${R.l.id}">FICHA DEL PASO</button></div>
      <h4>ANÁLISIS CON IA</h4><div id="bIA"><button class="btn pri" id="bIAgo">ANALIZAR EL BLOQUEO CON IA ABIERTA</button><p class="nota">Usa ${esc(iaNombre())}${iaListo() ? "" : IA.motor === "web" ? ", que se descarga la primera vez y funciona en tu navegador" : ""}. <a href="#ver=asistente" data-cfg>Cambiar modelo</a></p></div>`;
    history.replaceState(null, "", "#" + bloqHash());
    res.querySelector("#bLink").onclick = async e => {
      const u = location.origin + location.pathname + "#" + bloqHash();
      try{ await navigator.clipboard.writeText(u); e.target.textContent = "ENLACE COPIADO"; }
      catch{ prompt("Copia este enlace:", u); }
      setTimeout(() => e.target.textContent = "COPIAR ENLACE A ESTE BLOQUEO", 2200);
    };
    res.querySelector("[data-cfg]").onclick = e => { e.preventDefault(); seccion("asistente"); };
    res.querySelector("#bIAgo").onclick = () => chatIA(res.querySelector("#bIA"), {inicial: {etiqueta: "Analiza este bloqueo", texto: promptBloq(R)}, placeholder: "Pregunta sobre el bloqueo: ¿qué haría China?…"});
    if (S.view !== "mapa") vista("mapa");
    // encuadre: la ruta alternativa entera si la hay; si no, el paso
    const pts = b.rutas.flat(); let lon = R.l.lon, lat = R.l.lat, s = 3.2;
    if (pts.length){
      const los = pts.map(p => p[1]), las = pts.map(p => p[0]);
      const sp = Math.max(Math.max(...los) - Math.min(...los), (Math.max(...las) - Math.min(...las)) * 1.3);
      if (sp > 15){ lon = (Math.max(...los) + Math.min(...los)) / 2; lat = (Math.max(...las) + Math.min(...las)) / 2; s = Math.max(2.4, Math.min(6, (Wd - $("#panel").offsetWidth - 100) * .55 / sp)); }
    }
    volar(lon, lat, MOVIL() ? Math.min(s, 3) : s);
  };
  if (BLQ.ult) B.querySelector("#bGo").click();
};

/* ───────────── búsqueda ───────────── */
let IDX = [], gsel = -1;
function indexar(){
  IDX = [
    ...AC.a.map(a => ({k: "a", id: a.id, n: a.n, t: a.t === "o" ? "ORGANIZ." : "PAÍS", s: a.t === "o" ? "" : a.cap.n, q: norm(a.n + " " + a.id + " " + a.cap.n)})),
    ...LU.l.map(l => ({k: "l", id: l.id, n: l.n, t: LU.cats[l.cat].n.split(" ")[0].toUpperCase(), s: "", q: norm(l.n + " " + l.dato)})),
    ...TE.p.map(p => ({k: "p", id: p.id, n: p.n, t: "PENSADOR", s: p.y0 > 0 ? p.y0 : "", q: norm(p.n + " " + p.obra)})),
    ...EV.e.map((e, i) => ({k: "e", id: i, n: e.n, t: "HITO", s: e.y, q: norm(e.n + " " + e.y)})),
    ...TE.g.map(g => ({k: "g", id: g.n, n: g.n, t: "CONCEPTO", s: "", q: norm(g.n)})),
    ...AR.s.map(w => ({k: "w", id: w.id, n: w.n, t: "ARMA", s: origen(w), q: norm(w.n + " " + (w.we || ""))})),
    ...SECC.map(([id, t]) => ({k: "s", id, n: t.charAt(0) + t.slice(1).toLowerCase(), t: "SECCIÓN", s: "", q: norm(t)}))
  ];
}
const gq = $("#gq"), gres = $("#gres");
gq.addEventListener("input", () => {
  const q = norm(gq.value.trim()); gsel = -1;
  if (!q){ gres.hidden = true; return; }
  const r = IDX.map(x => [x, x.q.startsWith(q) ? 0 : x.q.includes(" " + q) ? 1 : x.q.includes(q) ? 2 : 9]).filter(x => x[1] < 9).sort((a, b) => a[1] - b[1]).slice(0, 12).map(x => x[0]);
  gres.innerHTML = r.map((x, i) => `<button data-i="${i}"><i>${x.t}</i><b>${esc(x.n)}</b><small>${esc(x.s)}</small></button>`).join("")
    + `<button data-w="1"><i>WIKIPEDIA</i><b>Buscar «${esc(gq.value.trim())}»</b><small>↗</small></button>`;
  gres.hidden = false;
  gres.querySelectorAll("button").forEach(b => b.onclick = () => b.dataset.w ? window.open(`https://es.wikipedia.org/w/index.php?search=${encodeURIComponent(gq.value.trim())}`, "_blank", "noopener") : ir(r[+b.dataset.i]));
});
gq.addEventListener("keydown", e => {
  const bs = [...gres.querySelectorAll("button")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp"){ e.preventDefault(); gsel = (gsel + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length; bs.forEach((b, i) => b.classList.toggle("sel", i === gsel)); }
  if (e.key === "Enter" && bs.length){ (bs[gsel < 0 ? 0 : gsel]).click(); }
  if (e.key === "Escape"){ gq.value = ""; gres.hidden = true; gq.blur(); }
});
document.addEventListener("click", e => { if (!e.target.closest(".gsearch")) gres.hidden = true; });
function ir(x){
  gres.hidden = true; gq.value = ""; gq.blur();
  if (x.k === "s") return seccion(x.id);
  if (x.k === "g"){ seccion("glosario"); setTimeout(() => { const el = document.getElementById("g-" + norm(x.id).replace(/\W+/g, "-")); el?.scrollIntoView({block: "center"}); el && (el.style.background = "rgba(140,200,230,.1)"); }, 30); return; }
  if (S.view === "red" && x.k !== "a") vista("mapa");
  abrir(x.k, x.id, true);
}
document.addEventListener("keydown", e => {
  if (e.key === "/" && document.activeElement !== gq && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)){ e.preventDefault(); gq.focus(); }
  if ((e.key === "l" || e.key === "L") && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !ds.hidden && VOZ){ hablando ? callar() : leerFicha(); }
  if (e.key === "Escape" && document.activeElement !== gq){ if (!ds.hidden) cerrarFicha(); else if (!$("#panel").hidden) cerrarPanel(); }
});
$("#brand").onclick = e => { e.preventDefault(); cerrarFicha(); cerrarPanel(); vista("mapa"); encuadre(); pedir(); };

/* ───────────── mudanza ───────────── */
// ORBIS se mudó a su propia organización. La dirección vieja (compartida con otros proyectos) reenvía a la
// nueva en cuanto esta responde, y retira su service worker y su caché sin tocar las de otros proyectos.
const NUEVA = "https://orbis-atlas.github.io/orbis/";
if (location.hostname === "simonrovi-web.github.io") fetch(NUEVA + "manifest.webmanifest", {cache: "no-store"}).then(async r => {
  if (!r.ok) return;
  try{
    for (const g of await navigator.serviceWorker.getRegistrations()) if (new URL(g.scope).pathname.startsWith("/orbis/")) await g.unregister();
    for (const k of await caches.keys()) if (k.startsWith("orbis-")) await caches.delete(k);
  }catch{}
  location.replace(NUEVA + location.hash);
}).catch(() => {});

/* ───────────── arranque ───────────── */
function contar(el, n){
  if (RM) return el.textContent = n;
  const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
}
function hash(){
  const m = location.hash.match(/^#(a|l|p|e|w|ver|sim|bloq|camp)=([^&]+)/); if (!m) return false;
  const [, k, v] = m, id = decodeURIComponent(v);
  if (k === "sim"){ if (leerSim(id)) seccion("simular"); else return false; }
  else if (k === "bloq"){ if (leerBloq(id)) seccion("bloqueos"); else return false; }
  else if (k === "camp"){ if (!abrirCamp(id, false)) return false; }
  else if (k === "ver") seccion(id); else abrir(k, k === "e" ? +id : id, true);
  return true;
}
(async function(){
  try{ await cargar(); }
  catch(err){ $("#bootLog").textContent = "NO SE PUDIERON CARGAR LOS DATOS. ABRE ORBIS DESDE UN SERVIDOR (python -m http.server)."; return; }
  rangoCoro(); construirMapa(); tam(); encuadre(); indexar(); rail(); leyenda(); vista("mapa");
  contar($("#mAct"), AC.a.length); contar($("#mCon"), LU.l.filter(l => l.cat === "conflicto").length);
  contar($("#mPas"), LU.l.filter(l => l.cat === "paso").length); contar($("#mVin"), V.length); contar($("#mTeo"), TE.p.length);
  addEventListener("resize", () => { tam(); if (!S.toco) encuadre(); });
  document.fonts?.ready.then(pedir);
  addEventListener("hashchange", hash);
  cargarNoticias(); setInterval(cargarNoticias, 15 * 60 * 1000);
  // instalable y sin conexión (solo en https; en local se evita para no servir archivos viejos al desarrollar)
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!hash() && !MOVIL()) seccion("indice");
  setTimeout(() => $("#boot").classList.add("out"), 250);
  setTimeout(() => $("#boot").remove(), 900);
})();
