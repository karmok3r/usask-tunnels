import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as TX from './textures.js';
import { satelliteGround } from './imagery.js';
import { buildNetwork, route, steps as routeSteps, walkPoints, pointAt, advance, snap, levelName, short } from './network.js';
import { makeMaterials, buildCorridors } from './corridors.js';
import { Tracker } from './locate.js';
import { headingToDir } from './geo.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const mmss = t => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
const pref = (k, d) => { try { const v = localStorage.getItem('usaskTunnel.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem('usaskTunnel.' + k, JSON.stringify(v)); } catch { /* off */ } };
const TYPE = { tunnel: 'Tunnel', skywalk: 'Skywalk', ramp: 'Ramp', stairs: 'Stairs', inside: 'Inside the building' };
const TOUR = ['place_riel', 'arts', 'thorvaldson', 'geology', 'wpt', 'physics', 'pmb', 'sask_hall', 'quappelle_add', 'place_riel'];

let D, net, scene, camera, renderer, controls, sun, ground, corr, mats, tracker;
const B = {}, labels = [], pickables = [];
let mode = pref('mode', 'map'), xray = pref('xray2', false), showLabels = pref('labels', true);
let selected = null, routeWalk = [], routeMesh = null, anim = null, tween = null, follow = true, placing = false;
let fp = { yaw: 0, pitch: -.05, pos: null };   // first-person state
const me = {};

/* ---------------- boot ---------------- */
async function boot() {
  const res = await fetch('data.json');
  if (!res.ok) throw new Error('data.json ' + res.status);
  D = await res.json();
  await document.fonts.ready.catch(() => {});
  net = buildNetwork(D);
  build();
  ui();
  $('loading').remove();
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // URL options: ?mode=map|3d|inside  ?view=<corridor id> (open that corridor)  ?sim (simulate the tour walk)
  const q = new URLSearchParams(location.search);
  if (q.get('view') && net.links[q.get('view')]) { select('l', q.get('view'), q.get('mode') !== 'inside'); if (q.get('mode') === 'inside') $('goIn').click(); }
  else if (['map', '3d', 'inside'].includes(q.get('mode'))) setMode(q.get('mode'), true);
  if (q.has('sim')) simulateTour();
}

function build() {
  const cv = $('c');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.75 : 2));
  renderer.shadowMap.enabled = !coarse; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#cfdde4');
  camera = new THREE.PerspectiveCamera(45, 1, .15, 8000);
  controls = new OrbitControls(camera, cv);
  controls.enableDamping = !reduced; controls.dampingFactor = .09; controls.screenSpacePanning = false;
  controls.minDistance = 12; controls.maxDistance = 2200;
  controls.addEventListener('start', () => { if (mode !== 'inside') follow = false; syncFollow(); });

  scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x8f9384, 1.1), new THREE.AmbientLight(0xfff8ee, .55));
  sun = new THREE.DirectionalLight(0xfff3df, 1.6); sun.position.set(-320, 380, 420);
  sun.castShadow = !coarse; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -700, right: 700, top: 500, bottom: -500, near: 10, far: 1600 });
  sun.target.position.set(-100, 0, -50); scene.add(sun, sun.target);

  ground = satelliteGround(D.meta.bounds, 220, (n, t, f) => { if (me.roofTex) me.roofTex.needsUpdate = true; $('imgStatus').textContent = f && n + f === t ? `Satellite: ${f} tiles failed to load` : n < t ? `Satellite ${n}/${t}` : ''; });
  ground.renderOrder = 0; scene.add(ground);

  // buildings
  // roofs show the real rooftop: the satellite canvas, mapped by world x/z (cap UVs are shape coords = x, -z)
  const gW = ground.geometry.parameters.width, gH = ground.geometry.parameters.height;
  const roofTex = ground.material.map.clone();
  roofTex.repeat.set(1 / gW, 1 / gH); roofTex.offset.set(-(ground.position.x - gW / 2) / gW, (ground.position.z + gH / 2) / gH);
  me.roofTex = roofTex;
  const roof = new THREE.MeshStandardMaterial({ map: roofTex, roughness: .95, color: 0xf2f2f2 });
  const wallTex = TX.stone(0); wallTex.repeat.set(1 / 8, -1 / 8);
  const ctxTex = TX.stone(1); ctxTex.repeat.set(1 / 8, -1 / 8);
  me.roof = roof; me.ctxMat = new THREE.MeshStandardMaterial({ map: ctxTex, roughness: .95, transparent: true });
  me.ctxRoof = roof.clone(); me.ctxRoof.transparent = true;
  const prism = (fp, base, h) => {
    const pts = fp.slice(); const a = pts[0], z = pts[pts.length - 1]; if (a[0] === z[0] && a[1] === z[1]) pts.pop();
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, base, 0); return dropBottom(g);
  };
  me.ctx = new THREE.Group();
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xf4efe2, transparent: true, opacity: .75 }); me.edgeMat = edgeMat;
  const outline = (m, g) => { const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 35), edgeMat); e.renderOrder = 1; e.raycast = () => {}; m.add(e); };
  for (const b of D.ctx) { const g = prism(b.fp, 0, b.h), m = new THREE.Mesh(g, [me.ctxRoof, me.ctxMat]); m.castShadow = m.receiveShadow = true; m.renderOrder = 1; outline(m, g); me.ctx.add(m); }
  scene.add(me.ctx);
  for (const b of D.buildings) {
    const h = b.storeys * D.meta.storey, base = 0;
    let hsh = 0; for (const ch of b.id) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;   // stable per-building stone tint
    const tint = new THREE.Color().setHSL(.1 + (hsh % 7) * .006, .12 + (hsh % 5) * .03, .9 + (hsh % 3) * .035);
    const wall = new THREE.MeshStandardMaterial({ map: wallTex, color: tint, roughness: .9, transparent: true, emissive: TX.GREEN, emissiveIntensity: 0 });
    const roofM = roof.clone(); roofM.transparent = true;
    const grp = new THREE.Group();
    for (const f of b.fp) {
      const g = prism(f, base, h - base), m = new THREE.Mesh(g, [roofM, wall]); outline(m, g);
      m.castShadow = m.receiveShadow = true; m.renderOrder = 1; m.userData = { kind: 'b', id: b.id }; pickables.push(m); grp.add(m);
    }
    scene.add(grp);
    B[b.id] = { ...b, h, wall, roofM, pos: new THREE.Vector3(b.c[0], 0, b.c[1]) };
    const el = document.createElement('button'); el.type = 'button'; el.className = 'lab'; el.textContent = short(b.name);
    el.addEventListener('click', () => select('b', b.id, true));
    $('labels').appendChild(el); labels.push({ el, id: b.id, p: new THREE.Vector3(b.c[0], h + 3, b.c[1]) });
  }

  // corridors
  mats = makeMaterials();
  corr = buildCorridors(net, mats);
  corr.group.traverse(o => { if (o.isMesh && !o.renderOrder) o.renderOrder = 2; });
  pickables.push(...corr.pick); scene.add(corr.group);

  // "you are here"
  const blue = 0x1a73e8;
  me.dot = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, .6, 28), new THREE.MeshBasicMaterial({ color: blue, depthTest: false }));
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, .5, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6, 3), new THREE.MeshBasicMaterial({ color: blue, transparent: true, opacity: .85, depthTest: false }));
  cone.rotation.x = -Math.PI / 2; cone.position.z = -5.5; me.cone = cone;
  for (const [o, r] of [[ring, 6], [disc, 7], [cone, 7]]) { o.renderOrder = r; me.dot.add(o); }
  me.acc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: blue, transparent: true, opacity: .16, depthTest: false }));
  me.acc.rotation.x = -Math.PI / 2; me.acc.renderOrder = 5;
  me.dot.visible = me.acc.visible = false; scene.add(me.dot, me.acc);

  resize(); new ResizeObserver(resize).observe($('stage'));
  applyXray(); setMode(mode, true);
}

function dropBottom(g) {   // remove downward-facing cap triangles so stairwells can see up into buildings
  const pos = g.attributes.position, keepTris = [], n = pos.count / 3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const grp = g.groups.map(x => ({ ...x, tris: [] }));
  for (const gr of grp) for (let t = gr.start / 3; t < (gr.start + gr.count) / 3; t++) {
    a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
    const ny = b.clone().sub(a).cross(c.clone().sub(a)).y;
    if (!(gr.materialIndex === 0 && ny < 0)) gr.tris.push(t);
  }
  const out = new THREE.BufferGeometry(), names = Object.keys(g.attributes), arrs = Object.fromEntries(names.map(k => [k, []]));
  let start = 0;
  for (const gr of grp) {
    for (const t of gr.tris) for (const k of names) { const at = g.attributes[k], s = at.itemSize; for (let v = 0; v < 3; v++) for (let j = 0; j < s; j++) arrs[k].push(at.array[(t * 3 + v) * s + j]); }
    out.addGroup(start, gr.tris.length * 3, gr.materialIndex); start += gr.tris.length * 3;
  }
  for (const k of names) out.setAttribute(k, new THREE.Float32BufferAttribute(arrs[k], g.attributes[k].itemSize));
  void n; g.dispose(); return out;
}
function routeLook() {
  const inside = mode === 'inside';
  if (routeMesh) { routeMesh.visible = !inside; routeMesh.userData.floor.visible = inside; }
  if (corr?.bands) corr.bands.visible = !inside;
}

function resize() {
  const s = $('stage'), w = s.clientWidth, h = s.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}

/* ---------------- view state ---------------- */
function applyXray() {
  const x = xray && mode !== 'inside';
  ground.material.opacity = x ? .62 : 1; ground.material.depthWrite = !x; ground.material.transparent = x; ground.material.needsUpdate = true;
  for (const id in B) for (const m of [B[id].wall, B[id].roofM]) { m.opacity = x ? .42 : 1; m.depthWrite = !x; m.needsUpdate = true; }
  for (const m of [me.ctxMat, me.ctxRoof]) { m.opacity = x ? .3 : 1; m.depthWrite = !x; m.needsUpdate = true; }
  me.edgeMat.opacity = x ? .3 : .75;
  const all = [mats.floor, mats.tiles, mats.ceil, mats.shell, mats.frame, mats.roof, mats.gold, mats.slab, ...mats.pipe, ...Object.values(mats.wall)];
  for (const id in net.links) if (net.links[id].mat) all.push(net.links[id].mat);
  for (const m of all) { m.transparent = x; m.needsUpdate = true; }
  sun.castShadow = !coarse && !x;
  $('xray').checked = xray;
}

function setMode(m, now) {
  const was = mode; mode = m; keep('mode', m);
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
  document.body.dataset.mode = m;
  applyXray(); routeLook();
  controls.enabled = m !== 'inside';
  if (m === 'inside') {
    const p = tracker?.point();
    if (p) placeFP(tracker.pos);
    else if (!fp.pos) placeFP(startPos());
    return;
  }
  if (m === 'map') { controls.maxPolarAngle = .95; controls.minPolarAngle = 0; }
  else { controls.maxPolarAngle = Math.PI * .62; controls.minPolarAngle = 0; }
  if (was === 'inside' || now || m !== was) overview(now, m === 'map');
}

function overview(now, top = mode === 'map') {
  const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(22.5)) * Math.min(camera.aspect, 1.6));
  const dist = (camera.aspect < 1 ? 330 : 440) / Math.tan(hf / 2);
  const p = tracker?.point(), t = p && follow ? new THREE.Vector3(p.x, 0, p.z) : new THREE.Vector3(-110, 0, -30);
  const dir = top ? new THREE.Vector3(-.08, .97, .24) : new THREE.Vector3(-.3, .72, .62);
  flyTo(t.clone().addScaledVector(dir.normalize(), top && p && follow ? 260 : dist), t, now ? 0 : 900);
}

function flyTo(pos, target, dur = 900) {
  if (reduced || !dur) { camera.position.copy(pos); controls.target.copy(target); controls.update(); tween = null; return; }
  tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, s: performance.now(), dur };
}
function focusOn(p, dist = 160) {
  if (mode === 'inside') return;
  const dir = camera.position.clone().sub(controls.target).setY(0);
  if (dir.lengthSq() < 1) dir.set(-.3, 0, 1);
  dir.normalize();
  const k = mode === 'map' ? [.35, 1] : [1, .7];
  flyTo(p.clone().addScaledVector(dir, dist * k[0]).setY(p.y + dist * k[1]), p.clone());
}

/* ---------------- first person ---------------- */
function startPos() {
  const s = snap(net, B.place_riel.c[0], B.place_riel.c[1]); return { edge: s.edge, t: s.t, sgn: 1 };
}
function placeFP(pos, yaw) {
  fp.pos = { ...pos };
  if (yaw == null) {
    const e = net.edges[pos.edge], a = net.nodes[e.a], b = net.nodes[e.b];
    const d = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).multiplyScalar(pos.sgn || 1);
    if (d.lengthSq() > .01) fp.yaw = Math.atan2(-d.x, -d.z);
  } else fp.yaw = yaw;
}
function fpDir() { return new THREE.Vector3(-Math.sin(fp.yaw), 0, -Math.cos(fp.yaw)); }
function updateFP(dt) {
  if (tracker?.running && tracker.pos && follow) {
    fp.pos = { ...tracker.pos };
    if (tracker.heading != null) { const d = headingToDir(tracker.heading); fp.yaw = Math.atan2(-d.x, -d.z); }
  }
  if (!fp.pos) return;
  if (keys.fwd || keys.back) {
    const d = fpDir(); if (keys.back) d.negate();
    fp.pos = advance(net, fp.pos, 2.2 * dt * (keys.run ? 2.2 : 1), { x: d.x, z: d.z });
    follow = false; syncFollow();
  }
  const p = pointAt(net, fp.pos);
  camera.position.set(p.x, p.y + 1.65, p.z);
  camera.rotation.set(fp.pitch, fp.yaw, 0, 'YXZ');
  $('where').textContent = whereText(fp.pos);
}
const keys = {};
function whereText(pos) {
  const e = net.edges[pos.edge], p = pointAt(net, pos);
  const nm = e.kind === 'link' ? net.links[e.linkId].name : e.name;
  return `${nm} · ${levelName(p.y)}`;
}

/* ---------------- routes ---------------- */
function nodeFor(v) {
  if (v === 'me') {
    const pos = tracker?.pos || (mode === 'inside' && fp.pos);
    if (!pos) return null;
    const e = net.edges[pos.edge]; return pos.t < .5 ? e.a : e.b;
  }
  return net.centre[v];
}
function computeRoute() {
  const f = $('from').value, t = $('to').value; keep('from', f); keep('to', t);
  const a = nodeFor(f), b = nodeFor(t);
  if (a == null || b == null) return showRoute(null, f === 'me' || t === 'me' ? 'Turn on location (or tap "I\'m here") to route from where you are.' : 'No route.');
  if (a === b) return showRoute([], 'Pick two different places.');
  showRoute(route(net, a, b));
}
function tourRoute() {
  const w = [];
  for (let i = 1; i < TOUR.length; i++) w.push(...(route(net, net.centre[TOUR[i - 1]], net.centre[TOUR[i]]) || []));
  showRoute(w, 'The route of the official USask tour video, from Place Riel around the Bowl and back. USask gives the loop as 1.5 km, about 12 minutes.');
}
function showRoute(w, msg) {
  routeWalk = w || [];
  if (routeMesh) { scene.remove(routeMesh, routeMesh.userData.floor); routeMesh.geometry.dispose(); routeMesh.userData.floor.geometry.dispose(); routeMesh = null; }
  const box = $('route');
  if (!w || !w.length) { box.innerHTML = `<p class="mute">${esc(msg || 'No indoor route between these places.')}</p>`; $('rsum').textContent = ''; return; }
  const pts = walkPoints(net, w).map(p => p.clone().setY(p.y + 1.2));
  const curve = new THREE.CurvePath(); for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
  routeMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 8, .55, 8, false),
    new THREE.MeshBasicMaterial({ color: TX.GOLD, transparent: true, opacity: .9, depthTest: false }));
  const fl = walkPoints(net, w).map(p => p.clone().setY(p.y + .04)), fc = new THREE.CurvePath();
  for (let i = 1; i < fl.length; i++) fc.add(new THREE.LineCurve3(fl[i - 1], fl[i]));
  const floor = new THREE.Mesh(new THREE.TubeGeometry(fc, fl.length * 8, .09, 6, false), new THREE.MeshBasicMaterial({ color: TX.GOLD }));
  routeMesh.userData.floor = floor; floor.renderOrder = 4;
  routeMesh.renderOrder = 4; scene.add(routeMesh, floor); routeLook();
  const st = routeSteps(net, w), total = st.reduce((s, x) => s + x.len, 0);
  const count = k => st.filter(s => s.type === k).length;
  $('rsum').textContent = `${Math.round(total / 10) * 10} m · about ${Math.max(1, Math.round(total / 80))} min`;
  box.innerHTML = `${msg ? `<p class="mute">${esc(msg)}</p>` : ''}
    <div class="figs"><div><b>${Math.round(total / 10) * 10} m</b>straight-line estimate</div><div><b>${Math.max(1, Math.round(total / 80))} min</b>at a steady walk</div><div><b>${count('tunnel')} + ${count('skywalk')}</b>tunnels + skywalks</div></div>
    <ol class="steps">${st.map(s => {
      const lk = s.linkId ? net.links[s.linkId] : null, t = lk?.t;
      return `<li><i class="dot t-${s.type}"></i><div><button type="button" class="link" data-k="${lk ? 'l' : 'b'}" data-id="${esc(lk ? s.linkId : s.bid)}">${esc(s.name)}</button><small>${esc(TYPE[s.type] || '')} · ${Math.max(1, Math.round(s.len))} m${t != null ? ` · <a href="${D.meta.video}?t=${t}" target="_blank" rel="noopener">video ${mmss(t)}</a>` : ''}</small></div></li>`;
    }).join('')}</ol>`;
  box.querySelectorAll('button.link').forEach(b => b.addEventListener('click', () => b.dataset.id && select(b.dataset.k, b.dataset.id, true)));
}

/* ---------------- route animation ---------------- */
function startAnim() {
  if (!routeWalk.length) computeRoute();
  if (!routeWalk.length) return;
  const pts = walkPoints(net, routeWalk), names = routeWalk.map(w => w.e.kind === 'link' ? net.links[w.e.linkId].name : w.e.name);
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  anim = { pts, names, cum, d: 0, last: performance.now(), speed: mode === 'inside' ? 6 : 38 };
  tween = null; follow = false; controls.enabled = false; $('hud').hidden = false; syncFollow();
}
function stopAnim() { if (!anim) return; anim = null; controls.enabled = mode !== 'inside'; $('hud').hidden = true; }
function animTick(now) {
  const a = anim, dt = Math.min((now - a.last) / 1000, .1); a.last = now;
  a.d = Math.min(a.d + a.speed * dt * (reduced ? 4 : 1), a.cum[a.cum.length - 1]);
  let i = 1; while (i < a.cum.length - 1 && a.cum[i] < a.d) i++;
  const p0 = a.pts[i - 1], p1 = a.pts[i], f = (a.d - a.cum[i - 1]) / ((a.cum[i] - a.cum[i - 1]) || 1);
  const p = p0.clone().lerp(p1, Math.min(1, Math.max(0, f)));
  const dir = new THREE.Vector3(p1.x - p0.x, 0, p1.z - p0.z); if (dir.lengthSq() < 1e-4) dir.copy(fpDir()); dir.normalize();
  if (mode === 'inside') {
    const want = Math.atan2(-dir.x, -dir.z), dy = ((want - fp.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    fp.yaw += dy * Math.min(1, dt * 4);
    camera.position.set(p.x, p.y + 1.65, p.z); camera.rotation.set(fp.pitch, fp.yaw, 0, 'YXZ');
    const s = snap(net, p.x, p.z, fp.pos?.edge ?? -1, p.y); fp.pos = { edge: s.edge, t: s.t, sgn: 1 };
  } else {
    const back = mode === 'map' ? 30 : 60, h = mode === 'map' ? 120 : 45;
    const want = p.clone().addScaledVector(dir, -back).setY(p.y + h), k = reduced ? 1 : 1 - Math.pow(.03, dt);
    camera.position.lerp(want, k); controls.target.lerp(p.clone().addScaledVector(dir, 10), k); camera.lookAt(controls.target);
  }
  $('hudTxt').textContent = a.names[Math.min(i - 1, a.names.length - 1)];
  $('hudBar').style.width = (100 * a.d / a.cum[a.cum.length - 1]).toFixed(1) + '%';
  if (a.d >= a.cum[a.cum.length - 1]) stopAnim();
}

/* ---------------- selection ---------------- */
function select(kind, id, fly) {
  if (selected?.kind === 'b') B[selected.id].wall.emissiveIntensity = 0;
  if (selected?.kind === 'l' && net.links[selected.id].mat) net.links[selected.id].mat.emissive?.setHex(0x000000);
  labels.forEach(l => l.el.classList.toggle('sel', kind === 'b' && l.id === id));
  selected = { kind, id };
  const box = $('sel');
  if (kind === 'b') {
    const b = B[id]; b.wall.emissiveIntensity = .45;
    const conns = new Set(), ci = net.centre[id];
    if (ci != null) for (const ei of net.adj[ci]) {
      const e = net.edges[ei];
      if (e.via) conns.add(e.via); else { const ob = net.centreOf[e.a === ci ? e.b : e.a]; if (ob) conns.add('b:' + ob); }
    }
    const chips = [...conns].map(c => c.startsWith('b:') ? `<button type="button" data-k="b" data-id="${esc(c.slice(2))}"><i class="dot t-inside"></i>${esc(short(B[c.slice(2)].name))}</button>` : `<button type="button" data-k="l" data-id="${esc(c)}"><i class="dot t-${net.links[c].type}"></i>${esc(net.links[c].name)}</button>`).join('');
    box.innerHTML = `<h2>${esc(b.name)}</h2><p class="mute">${b.storeys} storeys${b.storeysSrc === 'OSM' ? ' (OpenStreetMap)' : ' (estimated)'}${b.net ? '' : ' · not on the mapped network'}</p>
      ${b.notes ? `<p>${esc(b.notes)}</p>` : ''}${chips ? `<div class="chips">${chips}</div>` : ''}
      ${b.t != null ? `<p><a href="${D.meta.video}?t=${b.t}" target="_blank" rel="noopener">See it in the tour video at ${mmss(b.t)}</a></p>` : ''}
      ${b.net ? `<div class="btns"><button type="button" id="rFrom">Route from here</button><button type="button" id="rTo">Route to here</button></div>` : ''}`;
    if (b.net) { $('rFrom').onclick = () => { $('from').value = id; computeRoute(); }; $('rTo').onclick = () => { $('to').value = id; computeRoute(); }; }
    if (fly) focusOn(b.pos.clone().setY(b.h / 2), 170);
  } else {
    const l = net.links[id]; l.mat?.emissive?.set(TX.GOLD); if (l.mat) l.mat.emissiveIntensity = .2;
    const ends = [...new Set(l.edges.flat())].map(x => B[x] && short(B[x].name)).filter(Boolean);
    const len = l.pts.reduce((s, p, i) => i ? s + p.distanceTo(l.pts[i - 1]) : 0, 0);
    const lvl = l.type === 'skywalk' ? 'Above ground (assumed level 2)' : l.type === 'ramp' ? 'Climbs from tunnel level to skywalk level' : 'Below ground (assumed about 4.5 m down)';
    box.innerHTML = `<h2><i class="dot t-${l.type}"></i>${esc(l.name)}</h2><p class="mute">${esc(TYPE[l.type])} · about ${Math.round(len)} m · ${esc(lvl)}</p>
      ${ends.length ? `<p>Joins ${esc(ends.join(', '))}.</p>` : ''}<p>${esc(l.notes)}</p>
      ${l.t != null ? `<p><a href="${D.meta.video}?t=${l.t}" target="_blank" rel="noopener">See it in the tour video at ${mmss(l.t)}</a></p>` : ''}
      <div class="btns"><button type="button" id="goIn">View inside</button></div>`;
    $('goIn').onclick = () => { const fr = +(new URLSearchParams(location.search).get('pos') ?? .5), mid = Math.min(l.nodes.length - 1, Math.round(fr * (l.nodes.length - 1))); const s = snap(net, net.nodes[l.nodes[mid]].x, net.nodes[l.nodes[mid]].z, -1, net.nodes[l.nodes[mid]].y); follow = false; syncFollow(); placeFP({ edge: s.edge, t: s.t, sgn: 1 }); setMode('inside'); };
    if (fly) { const c = net.nodes[l.nodes[Math.floor(l.nodes.length / 2)]]; focusOn(c.clone(), 120); }
  }
  box.querySelectorAll('.chips button').forEach(x => x.addEventListener('click', () => select(x.dataset.k, x.dataset.id, true)));
  if (coarse) openSheet(true);
}

/* ---------------- picking and gestures ---------------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function hitAt(e) {
  const r = $('c').getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(pickables, false).filter(h => h.object.visible && h.object.parent?.visible !== false);
}
function pick(e) {
  const hits = hitAt(e);
  const link = hits.find(h => h.object.userData.kind === 'l' && (xray || h.distance <= hits[0].distance + 1));
  return (link || hits[0])?.object.userData;
}
function placeHere(e) {
  const hits = hitAt(e), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p = new THREE.Vector3();
  const corrHit = hits.find(h => h.object.userData.kind === 'l');
  const y = corrHit && corrHit.object.parent !== corr.bands ? corrHit.point.y : null;
  if (corrHit) p.copy(corrHit.point); else if (!ray.ray.intersectPlane(plane, p)) return;
  ensureTracker().setManual(p.x, p.z, y);
  placing = false; document.body.classList.remove('placing'); follow = true; syncFollow();
}
let down = null, lastTap = 0;
function gestures() {
  const cv = $('c');
  cv.addEventListener('pointerdown', e => {
    down = { x: e.clientX, y: e.clientY, yaw: fp.yaw, pitch: fp.pitch, id: e.pointerId };
    if (mode === 'inside') cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (mode === 'inside' && down && down.id === e.pointerId) {
      fp.yaw = down.yaw + (e.clientX - down.x) * .005; fp.pitch = Math.max(-1.2, Math.min(1.2, down.pitch + (e.clientY - down.y) * .004));
      if (Math.abs(e.clientX - down.x) > 4 && tracker?.running) { follow = false; syncFollow(); }
      return;
    }
    if (e.pointerType !== 'mouse' || e.buttons) { $('tip').hidden = true; return; }
    const u = pick(e), tip = $('tip');
    if (!u) { tip.hidden = true; cv.style.cursor = ''; return; }
    const r = $('stage').getBoundingClientRect();
    tip.textContent = u.kind === 'b' ? B[u.id].name : `${net.links[u.id].name} · ${TYPE[net.links[u.id].type].toLowerCase()}`;
    tip.hidden = false; tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px';
    cv.style.cursor = 'pointer';
  });
  cv.addEventListener('pointerup', e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6; down = null;
    if (moved || anim) return;
    if (placing) return placeHere(e);
    if (mode === 'inside') return;
    const now = performance.now(); if (now - lastTap < 280) return; lastTap = now;
    const u = pick(e); if (u) select(u.kind, u.id, true);
  });
  cv.addEventListener('pointerleave', () => { $('tip').hidden = true; });
  const map = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', ShiftLeft: 'run', ShiftRight: 'run' };
  addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea')) return;
    if (e.key === 'Escape') { stopAnim(); placing = false; document.body.classList.remove('placing'); }
    if (mode === 'inside') {
      if (map[e.code]) { keys[map[e.code]] = true; e.preventDefault(); }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') fp.yaw += .12;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') fp.yaw -= .12;
    }
  });
  addEventListener('keyup', e => { if (map[e.code]) keys[map[e.code]] = false; });
  for (const [id, k] of [['mvF', 'fwd'], ['mvB', 'back']]) {
    const b = $(id);
    b.addEventListener('pointerdown', e => { keys[k] = true; b.setPointerCapture(e.pointerId); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { keys[k] = false; });
  }
}

/* ---------------- tracking ---------------- */
function ensureTracker() {
  if (!tracker) tracker = new Tracker(net, onTrack);
  return tracker;
}
function onTrack(t) {
  const p = t.point();
  me.dot.visible = !!p && mode !== 'inside';
  if (p) me.dot.position.set(p.x, p.y + 1.2, p.z);
  if (t.heading != null) { me.cone.visible = true; me.dot.rotation.y = -t.heading * Math.PI / 180; } else me.cone.visible = false;
  me.acc.visible = !!t.raw && t.running && mode !== 'inside';
  if (t.raw) { me.acc.position.set(t.raw.x, .4, t.raw.z); me.acc.scale.setScalar(t.raw.acc); }
  const st = $('status');
  if (!t.running && !p) { st.hidden = true; return; }
  st.hidden = false;
  const parts = [];
  if (p) parts.push(whereText(t.pos));
  else parts.push(t.error || 'Waiting for your location…');
  if (t.raw) parts.push(`±${Math.round(t.raw.acc)} m`);
  if (t.steps) parts.push(`${t.steps} steps`);
  st.textContent = parts.join(' · ');
  $('trackInfo').textContent = t.running ? `Using ${t.source || 'location'}${t.heading == null ? ' · no compass yet' : ` · heading ${Math.round(t.heading)}°`}` : 'Location is off.';
  $('locBtn').setAttribute('aria-pressed', String(t.running && follow));
  if (!$('from').querySelector('option[value=me]') && p) { $('from').insertAdjacentHTML('afterbegin', '<option value="me">My location</option>'); }
}
function syncFollow() { $('locBtn').setAttribute('aria-pressed', String(!!tracker?.running && follow)); }
async function locate() {
  const t = ensureTracker();
  if (!t.running) await t.start();
  follow = true; syncFollow();
  const p = t.point(); if (p && mode !== 'inside') focusOn(new THREE.Vector3(p.x, p.y, p.z), 140);
  onTrack(t);
}
function simulateTour() {
  const w = [];
  for (let i = 1; i < TOUR.length; i++) w.push(...(route(net, net.centre[TOUR[i - 1]], net.centre[TOUR[i]]) || []));
  ensureTracker().simulate(walkPoints(net, w));
  follow = true; syncFollow();
}

/* ---------------- labels ---------------- */
const tmp = new THREE.Vector3();
function placeLabels() {
  const show = showLabels && mode !== 'inside';
  $('labels').hidden = !show; if (!show) return;
  const w = $('stage').clientWidth, h = $('stage').clientHeight, placed = [];
  const order = labels.map(l => ({ l, d: l.p.distanceTo(camera.position) })).sort((a, b) => a.d - b.d);
  for (const { l } of order) {
    tmp.copy(l.p).project(camera);
    const x = (tmp.x + 1) / 2 * w, y = (1 - tmp.y) / 2 * h, bw = l.el.offsetWidth || 80, bh = 24;
    const box = [x - bw / 2, y - bh, x + bw / 2, y];
    const off = tmp.z > 1 || x < -40 || x > w + 40 || y < 0 || y > h + 20;
    const hit = placed.some(p => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1]);
    const vis = !off && (!hit || l.el.classList.contains('sel'));
    l.el.style.visibility = vis ? 'visible' : 'hidden';
    if (vis) { placed.push(box); l.el.style.transform = `translate(${x - bw / 2}px,${y - bh}px)`; }
  }
}

/* ---------------- loop ---------------- */
let lastT = performance.now();
function frame(now) {
  const dt = Math.min((now - lastT) / 1000, .1); lastT = now;
  if (tween) {
    const t = Math.min((now - tween.s) / tween.dur, 1), e = t < .5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
    camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
    if (t === 1) tween = null;
  }
  if (anim) animTick(now);
  else if (mode === 'inside') updateFP(dt);
  else {
    const p = tracker?.running && follow && !tween ? tracker.point() : null;
    if (p) {
      const tgt = new THREE.Vector3(p.x, p.y, p.z), d = tgt.clone().sub(controls.target), k = 1 - Math.pow(.05, dt);
      controls.target.addScaledVector(d, k); camera.position.addScaledVector(d, k);
    }
    controls.update();
  }
  if (tracker) {
    me.dot.visible = !!tracker.point() && mode !== 'inside'; me.acc.visible = me.acc.visible && mode !== 'inside';
    if (me.dot.visible) me.dot.scale.setScalar(Math.max(1, camera.position.distanceTo(me.dot.position) / 110));
  }
  renderer.render(scene, camera); placeLabels();
  requestAnimationFrame(frame);
}

/* ---------------- panel ---------------- */
function openSheet(open) { document.body.classList.toggle('open', open); $('sheetBtn').setAttribute('aria-expanded', String(open)); }
function ui() {
  const opts = D.buildings.filter(b => b.net).sort((a, b) => a.name.localeCompare(b.name)).map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
  $('from').innerHTML = opts; $('to').innerHTML = opts;
  $('from').value = pref('from', 'place_riel') === 'me' ? 'place_riel' : pref('from', 'place_riel'); $('to').value = pref('to', 'engineering');
  if (!$('from').value) $('from').value = 'place_riel'; if (!$('to').value) $('to').value = 'engineering';
  computeRoute();
  select('l', 'arts-tunnel', false); if (coarse) openSheet(false);
  $('from').addEventListener('change', computeRoute); $('to').addEventListener('change', computeRoute);
  $('swap').addEventListener('click', () => { const f = $('from').value; $('from').value = $('to').value; $('to').value = f; computeRoute(); });
  $('walk').addEventListener('click', () => { computeRoute(); startAnim(); if (coarse) openSheet(false); });
  $('tour').addEventListener('click', () => { tourRoute(); startAnim(); if (coarse) openSheet(false); });
  $('hudStop').addEventListener('click', stopAnim);
  document.querySelectorAll('#modes button').forEach(b => b.addEventListener('click', () => { stopAnim(); setMode(b.dataset.m); }));
  $('xray').addEventListener('change', e => { xray = e.target.checked; keep('xray2', xray); applyXray(); });
  $('labs').checked = showLabels; $('labs').addEventListener('change', e => { showLabels = e.target.checked; keep('labels', showLabels); });
  $('ctx').addEventListener('change', e => { me.ctx.visible = e.target.checked; });
  $('locBtn').addEventListener('click', locate);
  $('hereBtn').addEventListener('click', () => { placing = !placing; document.body.classList.toggle('placing', placing); if (placing && coarse) openSheet(false); });
  $('stopLoc').addEventListener('click', () => { tracker?.stop(); follow = false; me.dot.visible = me.acc.visible = false; $('status').hidden = true; onTrack(ensureTracker()); });
  $('sim').addEventListener('click', () => { simulateTour(); if (coarse) openSheet(false); });
  const sl = $('stepLen'); sl.value = ensureTracker().stepLen; $('stepOut').textContent = `${(+sl.value).toFixed(2)} m`;
  sl.addEventListener('input', () => { tracker.setStepLen(+sl.value); $('stepOut').textContent = `${(+sl.value).toFixed(2)} m`; });
  $('sheetBtn').addEventListener('click', () => openSheet(!document.body.classList.contains('open')));
  gestures();
}

boot().catch(err => { console.error(err); $('loading').textContent = 'The campus model could not load: ' + err.message; });
