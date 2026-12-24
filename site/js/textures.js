// Procedural textures, drawn on canvases so the app needs no image files.
// Palette: USask green and gold, greystone, terrazzo.
import * as THREE from 'three';

export const GREEN = '#0b6b3d', GOLD = '#f5b800', DEEP = '#073d24';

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
