// Procedural textures, drawn on canvases so the app needs no image files.
// Palette: USask green and gold, greystone, terrazzo.
import * as THREE from 'three';

export const GREEN = '#006838', GOLD = '#fcd006', DEEP = '#073d24';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, n, colors, rmax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    g.beginPath(); g.arc(rnd() * w, rnd() * h, .6 + rnd() * rmax, 0, 7); g.fill();
  }
}

/** Terrazzo floor, one texture = 2 m x 2 m, brass divider strips at the edges. */
export function terrazzo() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#d9d1c1'; g.fillRect(0, 0, 512, 512);
  speckle(g, 512, 512, 2600, ['#b9ae99', '#8f8677', '#efe9dc', '#6f7d70', '#c6b48a', '#a59a86'], 2.2);
  g.fillStyle = '#b8964a'; g.fillRect(0, 0, 512, 3); g.fillRect(0, 0, 3, 512);
  return tex(c);
}

/** Square floor tiles for skywalks, one texture = 2 m x 2 m (0.5 m tiles). */
export function tiles() {
  const [c, g] = canvas(512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = 92 + Math.floor(rnd() * 14);
    g.fillStyle = `rgb(${v},${v + 4},${v + 6})`; g.fillRect(i * 128, j * 128, 128, 128);
  }
  speckle(g, 512, 512, 900, ['#6e7479', '#8b9196', '#5c6166'], 1.2);
  g.strokeStyle = '#c4c7c2'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); }
  return tex(c);
}

/**
 * Corridor wall, one texture = 4 m long x 3 m high (canvas top = ceiling).
 * style: plain | mural | utility
 */
export function wall(style = 'plain') {
  const W = 1024, H = 768, px = H / 3; // px per metre
  const [c, g] = canvas(W, H);
  const y = m => H - m * px; // metres above floor -> canvas y
  g.fillStyle = style === 'utility' ? '#f1f0ea' : '#ebe4d2'; g.fillRect(0, 0, W, H);
  // concrete block courses (0.4 x 0.2 m)
  g.strokeStyle = style === 'utility' ? '#dcdad2' : '#d6cdb6'; g.lineWidth = 2;
  for (let r = 0; r * .2 < 3; r++) {
    const yy = y(r * .2); g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke();
    for (let k = (r % 2) * .2; k < 4; k += .4) { g.beginPath(); g.moveTo(k * px, yy); g.lineTo(k * px, y((r + 1) * .2)); g.stroke(); }
  }
  if (style === 'mural') {
    const cols = ['#e8569b', '#3b7fd6', '#f5c400', '#8a5cc7', '#2fb3a5', '#ff7a3d'];
    for (let i = 0; i < 9; i++) {
      g.fillStyle = cols[i % cols.length]; g.globalAlpha = .9;
      const x0 = rnd() * W, y0 = y(1.6 + rnd() * 1.1), s = 90 + rnd() * 190;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + s, y0 - s * .35); g.lineTo(x0 + s * .75, y0 + s * .45); g.lineTo(x0 - s * .2, y0 + s * .3); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }
  if (style === 'utility') {
    g.fillStyle = '#b5c2bd'; g.fillRect(0, y(1.0), W, 1.0 * px);       // painted dado
    g.fillStyle = '#9a6b3c'; g.fillRect(0, y(1.08), W, .1 * px);       // wood rail
    g.fillStyle = GREEN; g.fillRect(0, y(2.35), W, .06 * px);          // thin USask band
  } else {
    g.fillStyle = GREEN; g.fillRect(0, y(1.35), W, .3 * px);           // USask green band
    g.fillStyle = GOLD; g.fillRect(0, y(1.45), W, .05 * px);           // gold pinstripe
  }
  g.fillStyle = '#2d3832'; g.fillRect(0, y(.14), W, .14 * px);          // base
  return tex(c);
}

/** Drop ceiling, one texture = 2.4 m x 2.4 m; returns [map, emissiveMap]. */
export function ceiling() {
  const S = 512, cell = S / 4;
  const [c, g] = canvas(S, S), [e, ge] = canvas(S, S);
  g.fillStyle = '#efeee8'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 1500, ['#dcdad2', '#e5e3dc'], 1);
  g.strokeStyle = '#c7c5bd'; g.lineWidth = 4;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, S); g.moveTo(0, i * cell); g.lineTo(S, i * cell); g.stroke(); }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  for (const [cx, cy] of [[1, 1]]) {
    g.fillStyle = '#fffdf2'; g.fillRect(cx * cell + 8, cy * cell + 8, cell * 2 - 16, cell - 16);
    ge.fillStyle = '#fff7dd'; ge.fillRect(cx * cell + 8, cy * cell + 8, cell * 2 - 16, cell - 16);
  }
  return [tex(c), tex(e)];
}

/** Greystone wall with windows, one texture = 8 m wide x 8 m tall (two storeys). */
export function stone(tint = 0) {
  const S = 512, px = S / 8;
  const [c, g] = canvas(S, S);
  g.fillStyle = tint ? '#ddd6c6' : '#cfc6b3'; g.fillRect(0, 0, S, S);
  for (let r = 0; r < 8 / .5; r++) {          // rough ashlar courses
    let x = -rnd() * 40;
    while (x < S) {
      const w = 30 + rnd() * 55, v = 180 + Math.floor(rnd() * 40);
      g.fillStyle = `rgb(${v},${v - 6},${v - 18})`; g.fillRect(x + 1, r * px * .5 + 1, w - 2, px * .5 - 2); x += w;
    }
  }
  for (let st = 0; st < 2; st++) for (let k = 0; k < 3; k++) { // windows: 1.2 m x 2.1 m, three per 8 m
    const x = (k * 8 / 3 + .7) * px, y = (st * 4 + 1) * px;
    g.fillStyle = '#e8e2d2'; g.fillRect(x - 5, y - 5, 1.2 * px + 10, 2.1 * px + 10);
    const grd = g.createLinearGradient(0, y, 0, y + 2.1 * px); grd.addColorStop(0, '#5d7487'); grd.addColorStop(1, '#2c3a46');
    g.fillStyle = grd; g.fillRect(x, y, 1.2 * px, 2.1 * px);
    g.fillStyle = '#e8e2d2'; g.fillRect(x + .58 * px, y, 4, 2.1 * px); g.fillRect(x, y + 1.3 * px, 1.2 * px, 4);
  }
  return tex(c);
}

/** Flat roof membrane. */
export function roof() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#8d8f8c'; g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 1400, ['#7b7d7a', '#a2a4a0', '#6f716e'], 1.3);
  return tex(c);
}

/** Exterior tunnel shell seen from above in x-ray: green concrete with gold edges. */
export function shell() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = GREEN; g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 700, ['#0e7a47', '#095a33', '#12854f'], 1.5);
  g.fillStyle = GOLD; g.fillRect(0, 0, 256, 14); g.fillRect(0, 242, 256, 14);
  return tex(c);
}

/** Wayfinding sign plate: USask green with white lettering and a gold rule. */
export function sign(text, sub = '') {
  const [c, g] = canvas(1024, 256);
  g.fillStyle = GREEN; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = GOLD; g.fillRect(0, 232, 1024, 24);
  g.fillStyle = '#fff'; g.textBaseline = 'middle';
  let size = 104; g.font = `800 ${size}px Overpass, Arial, sans-serif`;
  while (g.measureText(text).width > 900 && size > 40) { size -= 6; g.font = `800 ${size}px Overpass, Arial, sans-serif`; }
  g.fillText(text, 56, sub ? 92 : 118);
  if (sub) { g.font = '600 52px Overpass, Arial, sans-serif'; g.globalAlpha = .85; g.fillText(sub, 58, 178); g.globalAlpha = 1; }
  return tex(c, false);
}

/* ---------- building interiors (looks taken from the USask tour video, drawn from scratch) ---------- */

/** Interior floor, one texture = 2 m x 2 m.
 *  riel: large cream tiles (Place Riel concourse) · grid: charcoal tiles, pale grout (Thorvaldson)
 *  terracotta: red quarry tile (older Geology/Physics corridor) · diag: taupe tiles laid on the diagonal (Peter MacKinnon)
 *  lino: brown sheet floor (residences) · terrazzo: light terrazzo */
export function ifloor(kind) {
  const S = 512, [c, g] = canvas(S, S);
  const grid = (n, base, vary, grout, gw) => {
    const s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = vary(); g.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v})`; g.fillRect(i * s, j * s, s, s);
    }
    g.strokeStyle = grout; g.lineWidth = gw;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, S); g.moveTo(0, i * s); g.lineTo(S, i * s); g.stroke(); }
  };
  if (kind === 'riel') { grid(4, [226, 216, 196], () => Math.floor(rnd() * 10 - 5), '#cfc4ad', 2); speckle(g, S, S, 700, ['#d8cdb6', '#ece4d2'], 1); }
  else if (kind === 'grid') { grid(8, [62, 66, 70], () => Math.floor(rnd() * 12 - 6), '#cfd0ca', 4); }
  else if (kind === 'terracotta') { grid(8, [150, 72, 52], () => Math.floor(rnd() * 22 - 11), '#8d8a82', 3); speckle(g, S, S, 500, ['#7d3a28', '#b0654c'], 1.2); }
  else if (kind === 'lino') {
    g.fillStyle = '#86542f'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) { g.fillStyle = rnd() < .5 ? 'rgba(60,32,14,.10)' : 'rgba(190,130,80,.10)'; g.fillRect(0, rnd() * S, S, 1 + rnd() * 3); }
  } else if (kind === 'diag') {
    g.fillStyle = '#9a8a77'; g.fillRect(0, 0, S, S);
    g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4);
    const s = S / 2 / Math.SQRT2;            // 0.71 m tiles turned 45°
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
      const v = Math.floor(rnd() * 26 - 13), dark = (i + j) & 1;
      g.fillStyle = dark ? `rgb(${120 + v},${104 + v},${88 + v})` : `rgb(${158 + v},${142 + v},${124 + v})`;
      g.fillRect(i * s, j * s, s, s);
    }
    g.strokeStyle = '#c9c0b2'; g.lineWidth = 3;
    for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * s, -4 * s); g.lineTo(i * s, 4 * s); g.moveTo(-4 * s, i * s); g.lineTo(4 * s, i * s); g.stroke(); }
    g.restore();
  } else {
    g.fillStyle = '#e4ddd0'; g.fillRect(0, 0, S, S);
    speckle(g, S, S, 2400, ['#c9bfae', '#a39a8b', '#f2ede3', '#b7ad9a'], 2);
  }
  return tex(c);
}

/** Interior wall, one texture = 4 m long x 3.2 m high (canvas top = ceiling of a 3.2 m storey). */
export function iwall(kind) {
  const W = 1024, H = 820, px = H / 3.2, [c, g] = canvas(W, H), y = m => H - m * px, X = m => m * px;
  const paint = (col) => { g.fillStyle = col; g.fillRect(0, 0, W, H); speckle(g, W, H, 600, ['rgba(0,0,0,.025)', 'rgba(255,255,255,.05)'], 2); };
  const base = (col) => { g.fillStyle = col; g.fillRect(0, y(.12), W, .12 * px); };
  if (kind === 'riel') {                       // cream paint, cream pilasters, green wayfinding band (Place Riel)
    paint('#efe7d6');
    for (const x of [0, 2]) { g.fillStyle = '#e2d6bd'; g.fillRect(X(x + .15), 0, X(.55), H); g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(X(x + .7), 0, 4, H); }
    g.fillStyle = GREEN; g.fillRect(0, y(2.7), W, .22 * px); g.fillStyle = GOLD; g.fillRect(0, y(2.74), W, .03 * px);
    base('#8b7356');
  } else if (kind === 'display') {             // white wall with lit glass display cases (Thorvaldson)
    paint('#f2f1ec');
    const x0 = X(1.1), w = X(1.8), yt = y(2.15), h = 1.3 * px;
    g.fillStyle = '#6d5a43'; g.fillRect(x0 - 8, yt - 8, w + 16, h + 16);
    const grd = g.createLinearGradient(0, yt, 0, yt + h); grd.addColorStop(0, '#fbf8ef'); grd.addColorStop(1, '#d9d4c6');
    g.fillStyle = grd; g.fillRect(x0, yt, w, h);
    g.fillStyle = '#9c8e76'; for (const k of [.45, .9]) g.fillRect(x0, yt + h * k, w, 4);
    const cols = ['#3b6e8f', '#a2552f', '#5c7d3c', '#7d5a8c', '#c79a2e'];
    for (let i = 0; i < 9; i++) { g.fillStyle = cols[i % 5]; const sx = x0 + 18 + (i % 3) * w / 3, sy = yt + Math.floor(i / 3) * h * .3 + 14; g.fillRect(sx, sy, w / 3 - 40, h * .22); }
    g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(x0, yt); g.lineTo(x0 + w * .35, yt); g.lineTo(x0 + w * .1, yt + h); g.lineTo(x0, yt + h); g.fill();
    base('#3a3f42');
  } else if (kind === 'stone') {               // buff limestone ashlar (Geology atrium)
    g.fillStyle = '#cbbd9f'; g.fillRect(0, 0, W, H);
    for (let r = 0; r * .4 < 3.3; r++) {
      let x = -rnd() * 120;
      while (x < W) { const w = X(.6 + rnd() * .7), v = Math.floor(rnd() * 26); g.fillStyle = `rgb(${200 + v},${186 + v},${156 + v})`; g.fillRect(x + 3, y((r + 1) * .4) + 3, w - 6, .4 * px - 6); x += w; }
    }
    speckle(g, W, H, 2500, ['rgba(120,100,70,.25)', 'rgba(255,250,235,.3)'], 1.5);
    for (let i = 0; i < 260; i++) {           // Tyndall stone: grey-brown burrow mottling
      g.fillStyle = `rgba(${110 + rnd() * 30},${96 + rnd() * 20},${72},${.06 + rnd() * .08})`;
      g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 4 + rnd() * 16, 3 + rnd() * 8, rnd() * 3, 0, 7); g.fill();
    }
  } else if (kind === 'mural') {               // bold yellow-and-black graphic wall (Physics); an original pattern, not a copy
    g.fillStyle = '#f3d21a'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2b2b2b'; g.fillStyle = '#2b2b2b'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, yy = rnd() * H, s = 40 + rnd() * 120, t = Math.floor(rnd() * 4);
      g.lineWidth = 10 + rnd() * 16; g.beginPath();
      if (t === 0) { g.moveTo(x, yy); for (let k = 1; k < 6; k++) g.lineTo(x + k * s * .35, yy + (k & 1 ? -s * .4 : s * .1)); g.stroke(); }
      else if (t === 1) { g.arc(x, yy, s * .45, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x, yy, s * .14, 0, 7); g.fill(); }
      else if (t === 2) { g.moveTo(x, yy); g.lineTo(x + s, yy - s * .6); g.lineTo(x + s * .9, yy + s * .5); g.closePath(); g.fill(); }
      else { g.moveTo(x, yy); g.bezierCurveTo(x + s, yy - s, x + s, yy + s, x + 2 * s, yy); g.stroke(); }
    }
  } else if (kind === 'art') {                 // white corridor with framed abstract art (Peter MacKinnon)
    paint('#f4f3ef');
    const x0 = X(1.3), w = X(1.4), yt = y(2.2), h = .95 * px;
    g.fillStyle = '#2b2622'; g.fillRect(x0 - 10, yt - 10, w + 20, h + 20);
    const cols = ['#c8352b', '#2f5d9b', '#e8a93a', '#3f8a6b', '#7c3f8c', '#d9693a'];
    for (let i = 0; i < 14; i++) { g.fillStyle = cols[Math.floor(rnd() * 6)]; g.globalAlpha = .85; g.fillRect(x0 + rnd() * w * .7, yt + rnd() * h * .7, w * (.15 + rnd() * .3), h * (.15 + rnd() * .3)); }
    g.globalAlpha = 1; base('#5c5650');
  } else if (kind === 'res') {                 // residence corridor: white paint, wood handrail, teal steel door (Voyageur Place)
    paint('#f1f0ec');
    const dx = X(1.5), dw = X(.95), dt = y(2.1);
    g.fillStyle = '#cfd2cf'; g.fillRect(dx - 10, dt - 10, dw + 20, 2.1 * px + 10);
    g.fillStyle = '#1f6f6a'; g.fillRect(dx, dt, dw, 2.1 * px);
    g.fillStyle = '#d8e4e6'; g.fillRect(dx + dw * .3, dt + .25 * px, dw * .2, .7 * px);
    g.fillStyle = '#b9bdbf'; g.fillRect(dx + 10, y(1.0), dw - 20, 10);
    g.fillStyle = '#8a5a33'; g.fillRect(0, y(.92), dx - 14, .06 * px); g.fillRect(dx + dw + 14, y(.92), W, .06 * px);
    base('#6b4a2e');
  } else if (kind === 'old') {                 // older corridor: cream plaster, arched door, dark trim (Geology to Physics)
    paint('#efe5cc');
    const dx = X(1.4), dw = X(1.2), top = y(2.5), r = dw / 2;
    g.fillStyle = '#7a5a3c'; g.beginPath(); g.moveTo(dx - 12, y(0)); g.lineTo(dx - 12, top); g.arc(dx + r, top, r + 12, Math.PI, 0); g.lineTo(dx + dw + 12, y(0)); g.fill();
    g.fillStyle = '#4e3a28'; g.beginPath(); g.moveTo(dx, y(0)); g.lineTo(dx, top); g.arc(dx + r, top, r, Math.PI, 0); g.lineTo(dx + dw, y(0)); g.fill();
    g.fillStyle = '#e9dfc4'; g.fillRect(dx + dw * .3, top - r * .4, dw * .4, .5 * px);
    g.fillStyle = '#6b5a45'; g.fillRect(0, y(2.95), W, .06 * px);
    base('#5e4630');
  } else {                                     // plain light corridor
    paint('#f0efe9'); base('#4a4f4c');
  }
  return tex(c);
}

/** Upper wall above a 3.2 m storey, one texture = 4 m x 1 m. wood: warm oak slats (Place Riel bulkhead) · paint · stone */
export function iupper(kind) {
  const W = 512, H = 128, [c, g] = canvas(W, H);
  if (kind === 'wood') {
    for (let i = 0; i < 8; i++) { const v = Math.floor(rnd() * 18); g.fillStyle = `rgb(${176 + v},${124 + v},${72 + v})`; g.fillRect(0, i * 16, W, 15); }
    g.fillStyle = 'rgba(80,50,20,.35)'; for (let i = 0; i < 8; i++) g.fillRect(0, i * 16 + 15, W, 1);
  } else if (kind === 'stone') {
    g.fillStyle = '#cbbd9f'; g.fillRect(0, 0, W, H);
    for (let r = 0; r < 3; r++) { let x = -rnd() * 60; while (x < W) { const w = 40 + rnd() * 50, v = Math.floor(rnd() * 26); g.fillStyle = `rgb(${200 + v},${186 + v},${156 + v})`; g.fillRect(x + 2, r * 43 + 2, w - 4, 39); x += w; } }
  } else { g.fillStyle = '#efece4'; g.fillRect(0, 0, W, H); }
  return tex(c);
}

/** Atrium skylight, one texture = 2.4 m x 2.4 m; returns [map, emissiveMap]. */
export function skylight() {
  const S = 256, [c, g] = canvas(S, S), [e, ge] = canvas(S, S);
  g.fillStyle = '#dfeef6'; g.fillRect(0, 0, S, S); ge.fillStyle = '#9fb8c4'; ge.fillRect(0, 0, S, S);
  for (const k of [g, ge]) { k.fillStyle = '#5b6468'; k.fillRect(0, 0, S, 10); k.fillRect(0, 0, 10, S); k.fillRect(S / 2 - 3, 0, 6, S); }
  return [tex(c), tex(e)];
}

/* ---------- building facades, one texture = 8 m wide x 8 m tall (two 4 m storeys) ---------- */
// gothic: greystone fieldstone with Tyndall-stone trim and mullioned windows (Bowl buildings, 1910s-20s)
// midcentury: greystone with long ribbon windows · modern: Tyndall/greystone panels with large punched windows
// glass: curtain wall with a stone base band
export function facade(kind) {
  const S = 512, px = S / 8, [c, g] = canvas(S, S);
  const glassG = (x, y, w, h) => { const grd = g.createLinearGradient(0, y, 0, y + h); grd.addColorStop(0, '#6f8798'); grd.addColorStop(1, '#2f3d48'); g.fillStyle = grd; g.fillRect(x, y, w, h); };
  const rubble = (base) => {
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    for (let r = 0; r < 8 / .35; r++) { let x = -rnd() * 30; while (x < S) { const w = 14 + rnd() * 34, v = Math.floor(rnd() * 46);
      g.fillStyle = `rgb(${150 + v},${146 + v},${138 + v})`; g.fillRect(x + 1, r * px * .35 + 1, w - 2, px * .35 - 2); x += w; } }
  };
  const TYN = '#e3d7bd';
  if (kind === 'gothic') {
    rubble('#9b968c');
    for (let st = 0; st < 2; st++) {
      const y0 = (st * 4 + .9) * px, h = 2.3 * px;
      g.fillStyle = TYN; g.fillRect(0, (st * 4 + 3.55) * px, S, .18 * px);           // string course
      for (const x0 of [.8, 4.8]) {                                                 // two windows of three lights per 8 m
        const x = x0 * px, w = 2.4 * px;
        g.fillStyle = TYN; g.fillRect(x - 6, y0 - 8, w + 12, h + 14);
        glassG(x, y0, w, h);
        g.fillStyle = TYN; for (const k of [1, 2]) g.fillRect(x + k * w / 3 - 3, y0, 6, h); g.fillRect(x, y0 + h * .68, w, 5);
        g.strokeStyle = 'rgba(200,200,190,.25)'; g.lineWidth = 1;
        for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo(x, y0 + i * h / 9); g.lineTo(x + w, y0 + i * h / 9); g.stroke(); }
      }
    }
  } else if (kind === 'midcentury') {
    rubble('#a19b90');
    for (let st = 0; st < 2; st++) {
      const y0 = (st * 4 + 1.1) * px, h = 1.6 * px;
      g.fillStyle = TYN; g.fillRect(0, y0 - 10, S, 10); g.fillRect(0, y0 + h, S, 12);
      glassG(0, y0, S, h);
      g.fillStyle = '#d9d4c8'; for (let k = 0; k < 8; k++) g.fillRect(k * px - 2, y0, 4, h);
    }
  } else if (kind === 'modern') {
    g.fillStyle = '#d6cbb2'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(120,105,80,.35)'; g.lineWidth = 2;
    for (let y = 0; y < S; y += px * .8) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
    for (let x = 0; x < S; x += px * 1.6) for (let y = 0; y < S; y += px * .8) { g.beginPath(); g.moveTo(x + (y / (px * .8) % 2) * px * .8, y); g.lineTo(x + (y / (px * .8) % 2) * px * .8, y + px * .8); g.stroke(); }
    for (let st = 0; st < 2; st++) for (const x0 of [.6, 3.3, 6.0]) {
      const x = x0 * px, y = (st * 4 + 1) * px, w = 1.6 * px, h = 2.2 * px;
      glassG(x, y, w, h); g.fillStyle = '#4b5156'; g.fillRect(x, y, w, 5); g.fillRect(x, y + h - 5, w, 5); g.fillRect(x + w / 2 - 2, y, 4, h);
    }
  } else {                                                                          // glass curtain wall
    glassG(0, 0, S, S);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(190,215,230,${rnd() * .12})`; g.fillRect(Math.floor(rnd() * 8) * px, Math.floor(rnd() * 8) * px, px, px); }
    g.fillStyle = '#b9c0c4'; for (let k = 0; k <= 8; k++) g.fillRect(k * px - 2, 0, 4, S);
    for (let st = 0; st < 2; st++) { g.fillRect(0, st * 4 * px, S, 8); g.fillRect(0, (st * 4 + 2) * px, S, 3); }
  }
  return tex(c);
}
