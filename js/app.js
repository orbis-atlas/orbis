"use strict";
/* ORBIS · Atlas de geopolítica. Sin dependencias: canvas para el mapa y la red, HTML para paneles y fichas. */

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fmt = (n, d = 0) => n == null ? "—" : Number(n).toLocaleString("es-ES", {maximumFractionDigits: d, minimumFractionDigits: d});
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOVIL = () => innerWidth <= 820;

/* ───────────── datos ───────────── */
let W0, AC, LU, VI, EV, TE;
const A = {}, L = {}, P = {};
let V = [];

async function cargar(){
  const f = n => fetch(`data/${n}.json`).then(r => { if (!r.ok) throw new Error(n); return r.json(); });
  [W0, AC, LU, VI, EV, TE] = await Promise.all(["world","actores","lugares","vinculos","eventos","teorias"].map(f));
  AC.a.forEach(a => A[a.id] = a);
  LU.l.forEach(l => L[l.id] = l);
  TE.p.forEach(p => P[p.id] = p);
  V = VI.v.map(([a, b, t, d]) => ({a, b, t, d})).filter(v => A[v.a] && A[v.b]);
}

/* ───────────── proyección (Miller) ───────────── */
const R2D = 180 / Math.PI;
const mx = lon => lon;
const my = lat => -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * Math.max(-89, Math.min(89, lat)) / R2D)) * R2D;

const cv = $("#stage"), ctx = cv.getContext("2d");
let Wd = 0, Ht = 0, DPR = 1;
const cam = {x: 20, y: my(22), s: 3};
const camRed = {x: 0, y: 0, s: 1};
let landP, lakeP, bordP, gratP;

function construirMapa(){
  const pth = (polys, close) => { const p = new Path2D(); for (const poly of polys){ poly.forEach(([lo, la], i) => i ? p.lineTo(mx(lo), my(la)) : p.moveTo(mx(lo), my(la))); if (close) p.closePath(); } return p; };
  landP = pth(W0.land, true); lakeP = pth(W0.lakes, true); bordP = pth(W0.borders, false);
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

/* ───────────── dibujo ───────────── */
let pendiente = false;
function pedir(){ if (!pendiente){ pendiente = true; requestAnimationFrame(dibujar); } }

function dibujar(t){
  pendiente = false;
  if (vuelo) vuelo(t);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = "#060a0e"; ctx.fillRect(0, 0, Wd, Ht);
  S.hits = [];
  if (S.view === "red") dibujarRed(t); else dibujarMapa(t);
  if (animando()) pedir();
}
const animando = () => !RM && (S.view !== "red" || simAlpha > 0.01) || vuelo;

function dibujarMapa(t){
  const c = cam;
  ctx.setTransform(DPR * c.s, 0, 0, DPR * c.s, DPR * (Wd / 2 - c.x * c.s), DPR * (Ht / 2 - c.y * c.s));
  ctx.lineWidth = 1 / c.s;
  ctx.strokeStyle = "rgba(140,200,230,.05)"; ctx.stroke(gratP);
  ctx.fillStyle = "#0c141b"; ctx.fill(landP, "evenodd");
  ctx.strokeStyle = "rgba(140,200,230,.26)"; ctx.stroke(landP);
  ctx.fillStyle = "#060a0e"; ctx.fill(lakeP);
  ctx.strokeStyle = "rgba(140,200,230,.11)"; ctx.setLineDash([3 / c.s, 3 / c.s]); ctx.stroke(bordP); ctx.setLineDash([]);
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

  const pulso = ((t - S.t0) / 1800) % 1;
  // lugares
  for (const l of LU.l){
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
    forma(l.cat, x, y, r, col, on);
    if (on || S.hov?.id === l.id || (c.s > 7 && !tenue)) etiqueta(l.n, x + r + 5, y + 3, col, 10);
    ctx.globalAlpha = 1;
    S.hits.push({k: "l", id: l.id, x, y, r: r + 5});
  }
  // actores (Estados)
  if (!S.offBloq.has("_act")) for (const a of AC.a){
    if (a.t !== "e" || S.offBloq.has(a.b)) continue;
    const [x, y] = aPantalla(mx(a.cap.lon), my(a.cap.lat));
    if (x < -40 || y < -20 || x > Wd + 40 || y > Ht + 20) continue;
    const col = AC.bloques[a.b].c, on = sel && (sel.k === "a" && sel.id === a.id || sel.k === "e" && EV.e[sel.id].a === a.id);
    const tenue = foco && !foco.has("a:" + a.id) && !on;
    const r = radioA(a);
    ctx.globalAlpha = tenue ? .22 : 1;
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
    const c = C(); c.x -= dx / c.s; c.y -= dy / c.s; arr = {x: e.clientX, y: e.clientY};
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
      if (h) abrir(h.k, h.id, S.view !== "red"); else if (S.sel){ cerrarFicha(); }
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
  pedir();
}
function golpe(x, y){
  let m = null, md = 1e9;
  for (const h of S.hits){ const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < md){ md = d; m = h; } }
  return m;
}
function hover(x, y){
  const h = golpe(x, y), tip = $("#tip");
  const id = h ? h.k + h.id : null;
  if (id !== (S.hov ? S.hov.k + S.hov.id : null)){ S.hov = h; pedir(); }
  cv.classList.toggle("hov", !!h);
  if (!h){ tip.hidden = true; return; }
  const o = h.k === "a" ? A[h.id] : L[h.id];
  const sub = h.k === "a" ? (o.t === "o" ? "Organización" : AC.bloques[o.b].n) : LU.cats[o.cat].n;
  tip.innerHTML = `<b>${esc(o.n)}</b><small>${esc(sub)}</small>`;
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

function leyenda(){
  const lg = $("#legend"); let h = "";
  if (S.view === "red"){
    for (const [k, t] of Object.entries(VI.tipos)) h += `<button data-t="${k}" class="${S.offTipo.has(k) ? "off" : ""}" aria-pressed="${!S.offTipo.has(k)}"><i class="ln" style="background:${t.c}"></i>${t.n}</button>`;
  } else {
    h += `<button data-b="_act" class="${S.offBloq.has("_act") ? "off" : ""}"><i style="background:transparent;border:1px solid var(--bl)"></i>Potencias</button>`;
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
  if (k === "a" && !A[id] || k === "l" && !L[id] || k === "p" && !P[id] || k === "e" && !EV.e[id]) return;
  S.sel = {k, id};
  if (hablando) callar();
  ({a: fichaActor, l: fichaLugar, p: fichaPensador, e: fichaEvento})[k](id);
  ds.hidden = false; dsB.scrollTop = 0;
  if (MOVIL()) $("#panel").hidden = true;
  history.replaceState(null, "", `#${k}=${k === "e" ? id : id}`);
  if (fly && S.view !== "red"){
    const p = k === "a" ? A[id].cap : k === "l" ? L[id] : k === "e" ? posEvento(EV.e[id]) : P[id].mapa;
    if (p) volar(p.lon, p.lat, k === "l" ? 6.5 : k === "a" && A[id].t === "o" ? 4 : 4.5);
  }
  if (S.view === "red" && k !== "a") vista("mapa");
  marcarCrono(); pedir();
}
function posEvento(e){ return e.l ? L[e.l] : e.a ? A[e.a].cap : e.t && P[e.t].mapa ? P[e.t].mapa : null; }

/* ───────────── escuchar (voz del navegador) ───────────── */
const VOZ = "speechSynthesis" in window ? speechSynthesis : null, oir = $("#dsOir");
let hablando = false;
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
function leerFicha(){
  if (!VOZ || ds.hidden) return;
  VOZ.cancel();
  const t = trozos(textoFicha()); if (!t.length) return;
  const v = vozEs();
  estadoVoz(true);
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
  oir.setAttribute("aria-pressed", on);
  oir.setAttribute("aria-label", on ? "Detener lectura" : "Escuchar ficha");
  oir.querySelector("span").textContent = on ? "DETENER" : "ESCUCHAR";
}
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
function wikiCaja(titulo){
  const id = "w" + Math.random().toString(36).slice(2, 8);
  setTimeout(() => wiki(titulo).then(w => {
    const el = document.getElementById(id); if (!el) return;
    if (!w){ el.innerHTML = `<div><span class="w-k">WIKIPEDIA</span>Sin conexión con Wikipedia en este momento.</div>`; return; }
    el.classList.remove("cargando");
    el.innerHTML = (w.img ? `<img src="${esc(w.img)}" alt="" loading="lazy">` : "") + `<div><span class="w-k">WIKIPEDIA · EN VIVO</span>${esc(w.txt)} <a href="${esc(w.url)}" target="_blank" rel="noopener">Leer más</a></div>`;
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
  h += `<div class="links"><a class="btn pri" href="${noticias(a.n + " geopolítica")}" target="_blank" rel="noopener">NOTICIAS DE HOY ↗</a><a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(a.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a>${a.t === "e" ? `<button class="btn" data-cmp="${id}">COMPARAR</button>` : ""}</div>`;
  dsB.innerHTML = h;
  dsB.querySelector("[data-cmp]")?.addEventListener("click", () => { CMP[0] = id; seccion("comparar"); });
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
  h += `<div class="links">${l.cat !== "hito" ? `<a class="btn pri" href="${noticias(l.n.replace(/\(.*\)/, ""))}" target="_blank" rel="noopener">NOTICIAS DE HOY ↗</a>` : ""}<a class="btn" href="https://es.wikipedia.org/wiki/${encodeURIComponent(l.w)}" target="_blank" rel="noopener">WIKIPEDIA ↗</a></div>`;
  dsB.innerHTML = h;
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
  pensadores: "M4 3h9l3 3v11H4zM7 8h6M7 11h6M7 14h4",
  glosario: "M3 4h6a2 2 0 0 1 2 2v11a2 2 0 0 0-2-2H3zM17 4h-6M17 4v11h-6",
  comparar: "M4 17V9M8 17V4M12 17v-6M16 17V7",
  prueba: "M10 18a8 8 0 1 0 0-16a8 8 0 1 0 0 16M7.5 7.5a2.5 2.5 0 1 1 3 2.4c-.5.2-.5.6-.5 1.1M10 14v.1",
  acerca: "M10 18a8 8 0 1 0 0-16a8 8 0 1 0 0 16M10 9v5M10 6v.1"
};
const SECC = [
  ["indice", "ÍNDICE", "Todas las secciones del atlas"],
  ["actores", "POTENCIAS Y BLOQUES", "Estados y organizaciones: intereses, fortalezas y vulnerabilidades"],
  ["conflictos", "PUNTOS CALIENTES", "Guerras, disputas y tensiones activas"],
  ["pasos", "PASOS ESTRATÉGICOS", "Estrechos y canales por los que pasa el comercio mundial"],
  ["recursos", "RECURSOS CRÍTICOS", "Petróleo, gas, chips, litio, cobre y tierras raras"],
  ["bases", "BASES Y PUERTOS", "La proyección militar sobre el mapa"],
  ["hitos", "TRATADOS Y CUMBRES", "Los acuerdos que dibujaron el orden mundial"],
  ["pensadores", "PENSADORES", "De Tucídides a Mearsheimer: las teorías que explican el tablero"],
  ["glosario", "GLOSARIO", "Conceptos clave de la geopolítica"],
  ["comparar", "COMPARAR POTENCIAS", "Cara a cara y clasificación por indicadores"],
  ["prueba", "PONTE A PRUEBA", "Diez preguntas generadas con los datos del atlas"],
  ["acerca", "ACERCA DE ORBIS", "Qué es, de dónde salen los datos y cómo usarlo"]
];
const CATSEC = {conflictos: "conflicto", pasos: "paso", recursos: "recurso", bases: "base", hitos: "hito"};
const ANCHO = new Set(["comparar", "indice"]);
let secAct = null;

function rail(){
  const r = $("#rail");
  r.innerHTML = SECC.map(([id, t], i) => `${i === 1 || i === 7 || i === 9 ? '<div class="sep"></div>' : ""}<button data-s="${id}" aria-label="${t}"><svg viewBox="0 0 20 20"><path d="${IC[id]}"/></svg><span>${t}</span></button>`).join("");
  r.querySelectorAll("button").forEach(b => b.onclick = () => secAct === b.dataset.s && !$("#panel").hidden ? cerrarPanel() : seccion(b.dataset.s));
}
function seccion(id){
  const s = SECC.find(x => x[0] === id); if (!s) return;
  secAct = id;
  $("#panelT").textContent = s[1];
  $("#panel").classList.toggle("ancho", ANCHO.has(id));
  $("#panel").hidden = false;
  if (MOVIL()) ds.hidden = true;
  document.querySelectorAll("#rail button").forEach(b => b.classList.toggle("on", b.dataset.s === id));
  const B = $("#panelB"); B.scrollTop = 0;
  if (CATSEC[id]){ S.offCat.delete(CATSEC[id]); leyenda(); pedir(); }
  (RENDER[id] || (() => B.innerHTML = ""))(B);
  if (!S.sel) history.replaceState(null, "", `#ver=${id}`);
}
function cerrarPanel(){ $("#panel").hidden = true; secAct = null; document.querySelectorAll("#rail button").forEach(b => b.classList.remove("on")); }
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
  const duel = () => {
    const [a, b] = CMP.map(id => A[id]), xa = ex(a), xb = ex(b);
    B.querySelector("#duel").innerHTML = COLS.map(([k, n, d]) => {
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
  <p class="prose">Es proyecto hermano de ARCANUM y NEREO: el mismo visor a pantalla completa, con mapa, red de relaciones y cronología, aplicado al tablero internacional.</p>
  <h3>Cómo se usa</h3>
  <ul class="lst"><li>En el <b>mapa</b>, el tamaño de cada potencia es proporcional a su PIB y su color indica el bloque. Al tocarla aparecen sus alianzas (líneas continuas) y rivalidades (discontinuas).</li><li>La <b>red</b> dibuja todas las relaciones como un grafo de fuerzas: los aliados se atraen y los rivales se repelen.</li><li>La <b>cronología</b> recorre cinco siglos; cada hito lleva el mapa a su lugar.</li><li>La leyenda inferior activa y desactiva capas. Atajos: <b>/</b> busca, <b>Esc</b> cierra.</li></ul>
  <h3>Datos y actualidad</h3>
  <p class="prose">Los indicadores son aproximados y proceden del FMI (PIB), la ONU (población) y el SIPRI (gasto militar y ojivas nucleares). Los textos están revisados a mediados de 2026. La geopolítica cambia rápido: cada ficha carga en vivo el resumen de Wikipedia y enlaza a las noticias del día para comprobar la situación actual.</p>
  <p class="prose">La clasificación en bloques es una simplificación: muchos países, como India, Turquía o Arabia Saudí, practican un alineamiento múltiple que no encaja en ningún campo.</p>
  <h3>En cifras</h3>
  <p class="sub">${AC.a.length} actores · ${LU.l.length} lugares · ${V.length} vínculos · ${EV.e.length} hitos · ${TE.p.length} pensadores · ${TE.g.length} conceptos</p>`;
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

/* ───────────── arranque ───────────── */
function contar(el, n){
  if (RM) return el.textContent = n;
  const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
}
function hash(){
  const m = location.hash.match(/^#(a|l|p|e|ver)=([^&]+)/); if (!m) return false;
  const [, k, v] = m, id = decodeURIComponent(v);
  if (k === "ver") seccion(id); else abrir(k, k === "e" ? +id : id, true);
  return true;
}
(async function(){
  try{ await cargar(); }
  catch(err){ $("#bootLog").textContent = "NO SE PUDIERON CARGAR LOS DATOS. ABRE ORBIS DESDE UN SERVIDOR (python -m http.server)."; return; }
  construirMapa(); tam(); encuadre(); indexar(); rail(); leyenda(); vista("mapa");
  contar($("#mAct"), AC.a.length); contar($("#mCon"), LU.l.filter(l => l.cat === "conflicto").length);
  contar($("#mPas"), LU.l.filter(l => l.cat === "paso").length); contar($("#mVin"), V.length); contar($("#mTeo"), TE.p.length);
  addEventListener("resize", () => { tam(); if (!S.toco) encuadre(); });
  addEventListener("hashchange", hash);
  if (!hash() && !MOVIL()) seccion("indice");
  setTimeout(() => $("#boot").classList.add("out"), 250);
  setTimeout(() => $("#boot").remove(), 900);
})();
