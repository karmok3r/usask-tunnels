// Corridor, skywalk, ramp and stair geometry with USask-themed materials.
import * as THREE from 'three';
import * as TX from './textures.js';
import { STEP_RUN, HALL_W, short } from './network.js';

const UP = new THREE.Vector3(0, 1, 0);
const H_TUNNEL = 3.0, H_SKY = 3.2, ROOM_H = 3.2;

class Geo {   // flat-shaded quads into a BufferGeometry
  constructor() { this.p = []; this.n = []; this.u = []; }
  quad(a, b, c, d, uv, want) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    let tri = [[a, b, c, uv[0], uv[1], uv[2]], [a, c, d, uv[0], uv[2], uv[3]]];
    if (n.dot(want) < 0) tri = [[a, c, b, uv[0], uv[2], uv[1]], [a, d, c, uv[0], uv[3], uv[2]]];
    const wn = want.clone().normalize();
    for (const [p, q, r, s, t, w] of tri) {
      for (const v of [p, q, r]) this.p.push(v.x, v.y, v.z), this.n.push(wn.x, wn.y, wn.z);
      this.u.push(...s, ...t, ...w);
    }
  }
  tri(a, b, c, uv, want) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const t = n.dot(want) < 0 ? [[a, uv[0]], [c, uv[2]], [b, uv[1]]] : [[a, uv[0]], [b, uv[1]], [c, uv[2]]], wn = want.clone().normalize();
    for (const [v, w] of t) { this.p.push(v.x, v.y, v.z); this.n.push(wn.x, wn.y, wn.z); this.u.push(...w); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}

/** Mitred left/right offsets of a 3D polyline in plan. */
function offsets(pts, w) {
  const L = [], R = [], dirs = [];
  for (let i = 1; i < pts.length; i++) dirs.push(new THREE.Vector3(pts[i].x - pts[i - 1].x, 0, pts[i].z - pts[i - 1].z).normalize());
  for (let i = 0; i < pts.length; i++) {
    const d0 = dirs[Math.max(i - 1, 0)], d1 = dirs[Math.min(i, dirs.length - 1)];
    const n0 = new THREE.Vector3(-d0.z, 0, d0.x), n1 = new THREE.Vector3(-d1.z, 0, d1.x);
    const m = n0.clone().add(n1).normalize(), k = (w / 2) / Math.max(m.dot(n1), .35);
    L.push(pts[i].clone().addScaledVector(m, k)); R.push(pts[i].clone().addScaledVector(m, -k));
  }
  return { L, R, dirs };
}
const cum = pts => pts.map((p, i) => i ? Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0).map((s => d => s += d)(0));
const up = (v, h) => v.clone().setY(v.y + h);


const cross2 = (a, b) => a.x * b.z - a.z * b.x;
const outward = (pts, k) => { const n = pts.length, a = k ? pts[n - 1] : pts[0], b = k ? pts[n - 2] : pts[1]; return new THREE.Vector3(a.x - b.x, 0, a.z - b.z).normalize(); };

/** Where corridors meet: trims for the walls of the corridor that ends, doorways cut into the one it meets, and gate frames. */
function junctions(net) {
  const J = {}, gates = [];
  for (const id in net.links) J[id] = { trim: [[0, 0], [0, 0]], cut: { 1: [], '-1': [] }, lift: false };
  const seen = [];
  for (const id in net.links) {
    const l = net.links[id];
    for (const k of [0, 1]) {
      if (!l.junction[k]) continue;
      const E = k ? l.pts[l.pts.length - 1] : l.pts[0], u = outward(l.pts, k);
      for (const mid in net.links) {
        if (mid === id) continue;
        const m = net.links[mid], s = cum(m.pts);
        let hit = -1;
        for (let i = 1; i < m.pts.length && hit < 0; i++) {
          const a = m.pts[i - 1], b = m.pts[i], d = new THREE.Vector3().subVectors(b, a).setY(0), L2 = d.lengthSq();
          const t = Math.max(0, Math.min(1, ((E.x - a.x) * d.x + (E.z - a.z) * d.z) / L2));
          if (Math.hypot(a.x + d.x * t - E.x, a.z + d.z * t - E.z) < .8 && Math.abs(a.y + (b.y - a.y) * t - E.y) < 1.5) hit = i;
        }
        if (hit < 0) continue;
        const first = m.pts[0], last = m.pts[m.pts.length - 1];
        const atEnd = Math.hypot(E.x - first.x, E.z - first.z) < .8 ? 0 : Math.hypot(E.x - last.x, E.z - last.z) < .8 ? 1 : -1;
        if (atEnd >= 0) {                         // one corridor carries straight on into the next: a gate frame at the join
          if (seen.some(p => Math.hypot(p.x - E.x, p.z - E.z) < 1)) break;
          seen.push(E);
          const axis = u.clone().sub(outward(m.pts, atEnd)).normalize();
          gates.push({ at: E.clone(), axis, open: Math.min(l.w, m.w) - .3, span: Math.max(l.w, m.w) / 2 + .6,
            H: Math.max(l.type === 'tunnel' ? H_TUNNEL : H_SKY, m.type === 'tunnel' ? H_TUNNEL : H_SKY) });
          break;
        }
        // T junction: the corridor ends on the side of m
        const a = m.pts[hit - 1], v = new THREE.Vector3().subVectors(m.pts[hit], a).setY(0).normalize();
        const nm = new THREE.Vector3(-v.z, 0, v.x), side = nm.dot(u) < 0 ? 1 : -1;
        const sQ = s[hit - 1] + Math.hypot(E.x - a.x, E.z - a.z);
        const W0 = E.clone().addScaledVector(nm, side * m.w / 2), dl = k ? u : u.clone().negate(), nl = new THREE.Vector3(-dl.z, 0, dl.x);
        const den = cross2(u, v) || 1e-6, sig = [];
        for (const sl of [1, -1]) {
          const P0 = E.clone().addScaledVector(nl, sl * l.w / 2), q = new THREE.Vector3().subVectors(W0, P0);
          const tau = cross2(q, v) / den, sg = cross2(q, u) / den;
          J[id].trim[k][sl > 0 ? 0 : 1] = Math.max(0, -tau); sig.push(sg);
        }
        const lo = Math.min(...sig), hi = Math.max(...sig);
        J[mid].cut[side].push([sQ + lo, sQ + hi]); J[id].lift = true;
        const H = l.type === 'tunnel' ? H_TUNNEL : H_SKY;
        gates.push({ post: [W0.clone().addScaledVector(v, lo), W0.clone().addScaledVector(v, hi)], v, nm: nm.clone().multiplyScalar(side), H, y: E.y });
        break;
      }
    }
  }
  return { J, gates };
}

/** Parts of [s0, s1] that are kept, given the kept intervals. */
function keepParts(s0, s1, keep) {
  const out = [];
  for (const [a, b] of keep) { const p = Math.max(s0, a), q = Math.min(s1, b); if (q - p > 1e-3) out.push([p, q]); }
  return out;
}
function keepList(total, trim0, trim1, cuts) {
  let iv = [[trim0, total - trim1]];
  for (const [a, b] of cuts) iv = iv.flatMap(([p, q]) => [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([x, y]) => y - x > 1e-3));
  return iv;
}

export function makeMaterials() {
  const [ceil, ceilE] = TX.ceiling();
  const m = {
    floor: new THREE.MeshStandardMaterial({ map: TX.terrazzo(), roughness: .45, metalness: .05 }),
    tiles: new THREE.MeshStandardMaterial({ map: TX.tiles(), roughness: .5 }),
    wall: Object.fromEntries(['plain', 'mural', 'utility'].map(s => [s, new THREE.MeshStandardMaterial({ map: TX.wall(s), roughness: .85, side: THREE.DoubleSide })])),
    ceil: new THREE.MeshStandardMaterial({ map: ceil, emissiveMap: ceilE, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: .9 }),
    shell: new THREE.MeshStandardMaterial({ map: TX.shell(), roughness: .8 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xa9d2e3, transparent: true, opacity: .26, roughness: .05, metalness: .1, side: THREE.DoubleSide, depthWrite: false }),
    frame: new THREE.MeshStandardMaterial({ color: TX.GREEN, roughness: .45, metalness: .35, side: THREE.DoubleSide }),
    roof: new THREE.MeshStandardMaterial({ color: 0xe3e6e2, roughness: .7 }),
    gold: new THREE.MeshStandardMaterial({ color: TX.GOLD, roughness: .35, metalness: .55, emissive: TX.GOLD, emissiveIntensity: .15 }),
    pipe: [0xc9ced1, 0xf3f2ee, 0xc8352b].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .4, metalness: .5 })),
    slab: new THREE.MeshStandardMaterial({ color: 0xb9b5aa, roughness: .9 }),
  };
  return m;
}

/** Builds every corridor, ramp, skywalk and staircase. Returns {group, pick, byLink}. */
export function buildCorridors(net, mats) {
  const group = new THREE.Group(), pick = [], byLink = {};
  const add = (id, mesh, pickable = true) => {
    mesh.userData = { kind: 'l', id }; group.add(mesh); (byLink[id] ||= []).push(mesh);
    if (pickable) pick.push(mesh);
    return mesh;
  };

  const { J, gates } = junctions(net);
  for (const id in net.links) {
    const l = net.links[id], pts = l.pts, w = l.w, s = cum(pts), tot = s[s.length - 1], j = J[id];
    const { L, R, dirs } = offsets(pts, w);
    const sky = l.type !== 'tunnel', H = sky ? H_SKY : H_TUNNEL, lift = j.lift ? .006 : 0;
    const keep = { 1: keepList(tot, j.trim[0][0], j.trim[1][0], j.cut[1]), '-1': keepList(tot, j.trim[0][1], j.trim[1][1], j.cut[-1]) };
    const inKeep = (sd, x) => keep[sd].some(([a, b]) => x >= a - 1e-3 && x <= b + 1e-3);
    const floor = new Geo(), ceil = new Geo(), wall = new Geo(), shell = new Geo(), glass = new Geo(), frame = new Geo(), roof = new Geo();
    for (let i = 0; i + 1 < pts.length; i++) {
      const [l0, l1, r0, r1, s0, s1] = [L[i], L[i + 1], R[i], R[i + 1], s[i], s[i + 1]];
      const nIn = new THREE.Vector3(-dirs[i].z, 0, dirs[i].x); // points from right to left
      // floor and ceiling (a corridor that ends on another sits a few mm proud so the two never flicker)
      floor.quad(up(r0, lift), up(r1, lift), up(l1, lift), up(l0, lift), [[s0 / 2, 0], [s1 / 2, 0], [s1 / 2, w / 2], [s0 / 2, w / 2]], UP);
      ceil.quad(up(r0, H - lift), up(r1, H - lift), up(l1, H - lift), up(l0, H - lift), [[s0 / 2.4, 0], [s1 / 2.4, 0], [s1 / 2.4, w / 2.4], [s0 / 2.4, w / 2.4]], UP.clone().negate());
      // side walls, only where they are kept (doorways and trimmed ends removed)
      for (const [sd, a0, a1, n] of [[1, l0, l1, nIn], [-1, r0, r1, nIn.clone().negate()]]) {
        for (const [p, q] of keepParts(s0, s1, keep[sd])) {
          const f0 = (p - s0) / ((s1 - s0) || 1), f1 = (q - s0) / ((s1 - s0) || 1);
          const a = a0.clone().lerp(a1, f0), b = a0.clone().lerp(a1, f1);
          if (!sky) {
            wall.quad(a, b, up(b, H), up(a, H), [[p / 4, 0], [q / 4, 0], [q / 4, 1], [p / 4, 1]], n.clone().negate());
            const A = a.clone().addScaledVector(n, .35), Bv = b.clone().addScaledVector(n, .35);   // outer shell, seen in x-ray
            shell.quad(up(A, -.3), up(Bv, -.3), up(Bv, H + .3), up(A, H + .3), [[p / 6, 0], [q / 6, 0], [q / 6, 1], [p / 6, 1]], n);
          } else {
            frame.quad(a, b, up(b, .5), up(a, .5), [[0, 0], [1, 0], [1, 1], [0, 1]], n);              // sill
            glass.quad(up(a, .5), up(b, .5), up(b, H - .25), up(a, H - .25), [[0, 0], [1, 0], [1, 1], [0, 1]], n);
            frame.quad(up(a, H - .25), up(b, H - .25), up(b, H + .35), up(a, H + .35), [[0, 0], [1, 0], [1, 1], [0, 1]], n); // header
          }
        }
      }
      if (!sky) {
        const o = .35, L0 = l0.clone().addScaledVector(nIn, o), L1 = l1.clone().addScaledVector(nIn, o);
        const R0 = r0.clone().addScaledVector(nIn, -o), R1 = r1.clone().addScaledVector(nIn, -o);
        shell.quad(up(R0, H + .3), up(R1, H + .3), up(L1, H + .3), up(L0, H + .3), [[s0 / 6, 0], [s1 / 6, 0], [s1 / 6, 1], [s0 / 6, 1]], UP);
      } else {
        roof.quad(up(r0, H + .35), up(r1, H + .35), up(l1, H + .35), up(l0, H + .35), [[0, 0], [1, 0], [1, 1], [0, 1]], UP);
        roof.quad(up(r0, -.45), up(r1, -.45), up(l1, -.45), up(l0, -.45), [[0, 0], [1, 0], [1, 1], [0, 1]], UP.clone().negate());
        // mullions every 1.6 m on both sides
        const seg = s1 - s0, k = Math.max(1, Math.round(seg / 1.6));
        for (let q = 0; q <= k; q++) for (const [sd, a, b] of [[1, l0, l1], [-1, r0, r1]]) {
          if (!inKeep(sd, s0 + seg * q / k)) continue;
          const p = a.clone().lerp(b, q / k), qq = p.clone().addScaledVector(dirs[i], .06), off = p.clone().addScaledVector(dirs[i], -.06);
          frame.quad(up(off, .5), up(qq, .5), up(qq, H - .25), up(off, H - .25), [[0, 0], [1, 0], [1, 1], [0, 1]], nIn);
        }
      }
    }
    const mk = (g, m, pk = true) => add(id, new THREE.Mesh(g.build(), m), pk);
    mk(floor, sky ? mats.tiles : mats.floor, false);
    mk(ceil, mats.ceil, false);
    if (!sky) {
      mk(wall, mats.wall[l.style] || mats.wall.plain, false);
      const sm = mats.shell.clone(); l.mat = sm; mk(shell, sm);
    } else {
      const fm = mats.frame.clone(); l.mat = fm; mk(frame, fm); mk(glass, mats.glass); mk(roof, mats.roof);
    }
    if (l.style === 'utility') pipes(id, pts, w, H, mats, add);
  }

  for (const st of net.stairs) stair(st, net, mats, add);
  for (const g of gates) gate(g, mats, add);
  const interior = buildInterior(net, mats);
  group.add(interior);

  // map bands: a wide flat strip over each tunnel, like the official map, shown in Map and 3D views
  // dark casing underneath, fill on top (explicit render order so the casing never covers the fill);
  // gold is kept for the user's route only
  const flatM = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .92, depthTest: false }),
    bands = new THREE.Group(), edgeM = flatM(TX.DEEP), fillM = { tunnel: flatM(TX.GREEN), skywalk: flatM('#8fc3dc'), ramp: flatM('#8fc3dc') };
  for (const id in net.links) {
    const l = net.links[id], tun = l.type === 'tunnel';
    const flat = l.pts.map(p => p.clone().setY(.35));
    for (const [w, m, o] of [[tun ? 9 : 7.5, edgeM, 2], [tun ? 6.5 : 5, fillM[l.type] || fillM.tunnel, 3]]) {
      const { L, R } = offsets(flat, w), g = new Geo();
      for (let i = 0; i + 1 < flat.length; i++) g.quad(R[i], R[i + 1], L[i + 1], L[i], [[0, 0], [1, 0], [1, 1], [0, 1]], UP);
      const mesh = new THREE.Mesh(g.build(), m); mesh.renderOrder = o; mesh.userData = { kind: 'l', id }; bands.add(mesh); pick.push(mesh);
    }
  }
  group.add(bands);
  return { group, pick, byLink, bands, interior };
}

function pipes(id, pts, w, H, mats, add) {
  const spec = [[-.25 * w, .26, .07, 0], [-.12 * w, .3, .11, 1], [.2 * w, .24, .05, 2]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = new THREE.Vector3().subVectors(b, a), len = d.length(); d.normalize();
    const n = new THREE.Vector3(-d.z, 0, d.x).normalize();
    for (const [off, drop, r, mi] of spec) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len + .3, 10), mats.pipe[mi]);
      m.position.copy(a).lerp(b, .5).addScaledVector(n, off).setY(a.y + (b.y - a.y) / 2 + H - drop);
      m.quaternion.setFromUnitVectors(UP, d);
      add(id, m, false);
    }
  }
}

function stair(st, net, mats, add) {
  const { bottom, dir, rise, steps, w } = st, id = st.linkId, sr = rise / steps, run = steps * STEP_RUN;
  const rotY = Math.atan2(dir.x, dir.z), side = new THREE.Vector3(dir.z, 0, -dir.x);
  const box = new THREE.BoxGeometry(w, 1, STEP_RUN), nose = new THREE.BoxGeometry(w, .025, .06);
  const treads = new THREE.InstancedMesh(box, mats.floor, steps), golds = new THREE.InstancedMesh(nose, mats.gold, steps);
  const o = new THREE.Object3D();
  for (let i = 0; i < steps; i++) {
    const h = (i + 1) * sr;
    o.position.copy(bottom).addScaledVector(dir, STEP_RUN * (i + .5)).setY(bottom.y + h / 2);
    o.rotation.set(0, rotY, 0); o.scale.set(1, h, 1); o.updateMatrix(); treads.setMatrixAt(i, o.matrix);
    o.position.copy(bottom).addScaledVector(dir, STEP_RUN * i + .03).setY(bottom.y + h + .012);
    o.scale.set(1, 1, 1); o.updateMatrix(); golds.setMatrixAt(i, o.matrix);
  }
  add(id, treads, false); add(id, golds, false);
  const top = bottom.clone().addScaledVector(dir, run).setY(bottom.y + rise);
  for (const sgn of [1, -1]) {
    const a = bottom.clone().addScaledVector(side, sgn * (w / 2 - .06)).setY(bottom.y + .9);
    const b = top.clone().addScaledVector(side, sgn * (w / 2 - .06)).setY(top.y + .9);
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, len, 8), mats.gold);
    rail.position.copy(a).lerp(b, .5); rail.quaternion.setFromUnitVectors(UP, d.normalize()); add(id, rail, false);
    // stairwell side wall
    const g = new Geo(), p0 = bottom.clone().addScaledVector(side, sgn * w / 2), p1 = top.clone().addScaledVector(side, sgn * w / 2).setY(bottom.y);
    g.quad(p0, p1, up(p1, rise + 3.5), up(p0, rise + 3.5), [[0, 0], [run / 4, 0], [run / 4, (rise + 3.5) / 3], [0, (rise + 3.5) / 3]], side.clone().multiplyScalar(-sgn));
    add(id, new THREE.Mesh(g.build(), mats.wall.plain), false);
  }
  // flat ceiling over the flight at the higher of the two ceilings, and a header wall where it meets the ground-floor room
  const l = net.links[id], tunnelEnd = l.type === 'tunnel', H = tunnelEnd ? H_TUNNEL : H_SKY;
  const E = st.end, u = st.endDir, sv = new THREE.Vector3(u.z, 0, -u.x), hw = w / 2, G = st.g, yC = Math.max(E.y + H, ROOM_H);
  const cg = new Geo(), cE = E.clone().setY(yC), cG = G.clone().setY(yC);
  cg.quad(cE.clone().addScaledVector(sv, -hw), cG.clone().addScaledVector(sv, -hw), cG.clone().addScaledVector(sv, hw), cE.clone().addScaledVector(sv, hw),
    [[0, 0], [run / 2.4, 0], [run / 2.4, w / 2.4], [0, w / 2.4]], UP.clone().negate());
  add(id, new THREE.Mesh(cg.build(), mats.ceil), false);
  if (yC > ROOM_H + .05) {
    const hg = new Geo(), a = G.clone().addScaledVector(sv, -hw - .1), b = G.clone().addScaledVector(sv, hw + .1);
    hg.quad(a.clone().setY(ROOM_H), b.clone().setY(ROOM_H), b.clone().setY(yC), a.clone().setY(yC), [[0, 0], [w / 4, 0], [w / 4, (yC - ROOM_H) / 3], [0, (yC - ROOM_H) / 3]], u.clone().negate());
    add(id, new THREE.Mesh(hg.build(), mats.wall.plain), false);
  }
  // the corridor ends in a wall with a doorway onto the stairs: the gate into the building
  doorway(E, u, l.w, w, H, mats, add, id, net.B[st.owner], `Stairs ${tunnelEnd ? 'up' : 'down'} · ground floor`, yC);
}

/** End wall across a corridor with an open doorway, green frame, glass doors swung open and a sign on the lintel. */
function doorway(E, u, cw, ow, H, mats, add, id, bld, sub, yTop = E.y + H + .3) {
  const sv = new THREE.Vector3(u.z, 0, -u.x), back = u.clone().negate(), y0 = E.y, DH = Math.min(2.55, H - .35);
  const g = new Geo(), span = cw / 2 + .4, oh = ow / 2;
  const P = (lat, h, d = 0) => E.clone().addScaledVector(sv, lat).addScaledVector(u, d).setY(y0 + h);
  for (const sg of [1, -1]) if (span - oh > .02)
    g.quad(P(sg * oh, -.1), P(sg * span, -.1), P(sg * span, H + .3), P(sg * oh, H + .3), [[0, 0], [(span - oh) / 4, 0], [(span - oh) / 4, 1], [0, 1]], back);
  const top = Math.max(H + .3, yTop - y0 + .05);
  g.quad(P(-oh, DH), P(oh, DH), P(oh, top), P(-oh, top), [[0, 0], [ow / 4, 0], [ow / 4, .3], [0, .3]], back);   // over the door
  add(id, new THREE.Mesh(g.build(), mats.wall.plain), false);
  // frame: two posts and a head, green with a gold edge
  const rot = Math.atan2(u.x, u.z);
  for (const sg of [1, -1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(.16, DH + .16, .3), mats.frame);
    post.position.copy(P(sg * (oh + .02), (DH + .16) / 2, -.05)); post.rotation.y = rot; add(id, post, false);
    // glass leaf swung open against the corridor wall, hinged at the frame
    const leaf = new THREE.Group(), lw = Math.min(oh, 1.1);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(.04, DH - .1, lw), mats.glass), rim = new THREE.Mesh(new THREE.BoxGeometry(.06, DH - .1, .07), mats.frame);
    pane.position.set(0, 0, -lw / 2); rim.position.set(0, 0, -lw + .03);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.1, .05, lw * .7), mats.gold); bar.position.set(.05, -.1, -lw / 2);
    leaf.add(pane, rim, bar);
    leaf.position.copy(P(sg * (oh - .06), (DH - .1) / 2 + .02, -.12)); leaf.rotation.y = rot;
    add(id, leaf, false);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(ow + .36, .18, .3), mats.frame);
  head.position.copy(P(0, DH + .09, -.05)); head.rotation.y = rot; add(id, head, false);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(ow + .36, .04, .31), mats.gold);
  strip.position.copy(P(0, DH + .2, -.05)); strip.rotation.y = rot; add(id, strip, false);
  if (bld) {
    const sh = Math.max(.3, Math.min(.5, H - DH - .25)), swd = Math.min(2.4, Math.max(1.4, ow + .2));
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(swd, sh), new THREE.MeshBasicMaterial({ map: TX.sign(short(bld.name), sub), side: THREE.DoubleSide }));
    sg.position.copy(P(0, DH + .25 + sh / 2, -.08)); sg.rotation.y = Math.atan2(back.x, back.z); add(id, sg, false);
  }
}

/** Frame at a corridor join or a T junction. */
function gate(g, mats, add) {
  if (g.post) {          // T junction: two posts and a head across the doorway in the wall
    const rot = Math.atan2(g.v.x, g.v.z), DH = g.H - .3, len = g.post[0].distanceTo(g.post[1]);
    for (const p of g.post) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(.4, g.H, .2), mats.frame);
      m.position.copy(p).setY(g.y + g.H / 2); m.rotation.y = rot; add('_gate', m, false);
    }
    const mid = g.post[0].clone().lerp(g.post[1], .5);
    const head = new THREE.Mesh(new THREE.BoxGeometry(.4, .3, len + .2), mats.frame); head.position.copy(mid).setY(g.y + DH + .15); head.rotation.y = rot; add('_gate', head, false);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(.42, .05, len + .2), mats.gold); strip.position.copy(mid).setY(g.y + DH); strip.rotation.y = rot; add('_gate', strip, false);
    return;
  }
  // straight join (tunnel into ramp, ramp into skywalk): a bulkhead wall with a wide framed opening
  const u = g.axis, sv = new THREE.Vector3(u.z, 0, -u.x), y0 = g.at.y, DH = Math.min(2.7, g.H - .2), oh = g.open / 2;
  const P = (lat, h) => g.at.clone().addScaledVector(sv, lat).setY(y0 + h);
  const w = new Geo();
  for (const sg of [1, -1]) w.quad(P(sg * oh, -.5), P(sg * g.span, -.5), P(sg * g.span, g.H + .45), P(sg * oh, g.H + .45), [[0, 0], [1, 0], [1, 1], [0, 1]], u);
  w.quad(P(-oh, DH), P(oh, DH), P(oh, g.H + .45), P(-oh, g.H + .45), [[0, 0], [1, 0], [1, 1], [0, 1]], u);
  add('_gate', new THREE.Mesh(w.build(), mats.frame), false);
  const rot = Math.atan2(u.x, u.z);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(g.open, .06, .08), mats.gold); strip.position.copy(P(0, DH - .03)); strip.rotation.y = rot; add('_gate', strip, false);
  for (const sg of [1, -1]) { const s = new THREE.Mesh(new THREE.BoxGeometry(.08, DH, .08), mats.gold); s.position.copy(P(sg * oh, DH / 2)); s.rotation.y = rot; add('_gate', s, false); }
}

/** Ground-floor rooms (stair landings, lobbies) and the hallways between them. Shown in the Inside view. */
function buildInterior(net, mats) {
  const grp = new THREE.Group(), floor = new Geo(), ceil = new Geo(), wall = new Geo(), Y = .03;
  const frames = [];
  for (const rm of net.rooms) {
    const N = rm.lobby ? 32 : 20, r = rm.r, c = rm.p;
    const at = a => new THREE.Vector3(c.x + Math.cos(a) * r, Y, c.z + Math.sin(a) * r);
    for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2, p = at(a0), q = at(a1), cc = c.clone().setY(Y);
      floor.tri(cc, q, p, [[c.x / 2, c.z / 2], [q.x / 2, q.z / 2], [p.x / 2, p.z / 2]], UP);
      ceil.tri(up(cc, ROOM_H), up(q, ROOM_H), up(p, ROOM_H), [[c.x / 2.4, c.z / 2.4], [q.x / 2.4, q.z / 2.4], [p.x / 2.4, p.z / 2.4]], UP.clone().negate());
      // skip wall segments inside an opening (stairs or hallway)
      const blocked = rm.open.some(o => [p, q, p.clone().lerp(q, .5)].some(v => {
        const dx = v.x - c.x, dz = v.z - c.z, fwd = dx * o.dir.x + dz * o.dir.z, lat = Math.abs(dx * o.dir.z - dz * o.dir.x);
        return fwd > 0 && lat < o.hw + .05;
      }));
      if (!blocked) wall.quad(p, q, up(q, ROOM_H), up(p, ROOM_H), [[i * r * .2 / 4, 0], [(i + 1) * r * .2 / 4, 0], [(i + 1) * r * .2 / 4, 1], [i * r * .2 / 4, 1]], new THREE.Vector3(c.x - p.x, 0, c.z - p.z));
    }
    for (const o of rm.open) frames.push({ c, r, o });
    if (rm.lobby) {   // hanging name sign, readable from both sides
      const b = net.B[rm.bid], sg = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .65), new THREE.MeshBasicMaterial({ map: TX.sign(short(b.name), 'Ground floor'), side: THREE.DoubleSide }));
      sg.position.set(c.x, ROOM_H - .55, c.z); sg.userData.face = true; grp.add(sg);
    }
  }
  for (const [a, b] of net.halls) {
    const A = net.rooms[a], Bq = net.rooms[b], u = new THREE.Vector3(Bq.p.x - A.p.x, 0, Bq.p.z - A.p.z), D = u.length(); u.normalize();
    const hw = HALL_W / 2, sa = Math.sqrt(Math.max(0, A.r * A.r - hw * hw)), sb = Math.sqrt(Math.max(0, Bq.r * Bq.r - hw * hw));
    if (D - sa - sb < .2) continue;
    const n = new THREE.Vector3(-u.z, 0, u.x), P = (d, lat, h = Y) => A.p.clone().addScaledVector(u, d).addScaledVector(n, lat).setY(h);
    const f0 = sa - .35, f1 = D - sb + .35;
    floor.quad(P(f0, -hw, Y + .004), P(f1, -hw, Y + .004), P(f1, hw, Y + .004), P(f0, hw, Y + .004), [[f0 / 2, 0], [f1 / 2, 0], [f1 / 2, hw], [f0 / 2, hw]], UP);
    ceil.quad(P(f0, -hw, ROOM_H - .004), P(f1, -hw, ROOM_H - .004), P(f1, hw, ROOM_H - .004), P(f0, hw, ROOM_H - .004), [[f0 / 2.4, 0], [f1 / 2.4, 0], [f1 / 2.4, HALL_W / 2.4], [f0 / 2.4, HALL_W / 2.4]], UP.clone().negate());
    for (const sg of [1, -1]) wall.quad(P(sa, sg * hw), P(D - sb, sg * hw), P(D - sb, sg * hw, ROOM_H), P(sa, sg * hw, ROOM_H),
      [[sa / 4, 0], [(D - sb) / 4, 0], [(D - sb) / 4, 1], [sa / 4, 1]], n.clone().multiplyScalar(-sg));
  }
  grp.add(new THREE.Mesh(floor.build(), mats.tiles), new THREE.Mesh(ceil.build(), mats.ceil), new THREE.Mesh(wall.build(), mats.wall.plain));
  // door frames at every room opening
  for (const { c, r, o } of frames) {
    const lat = o.hw, fwd = Math.sqrt(Math.max(0, r * r - lat * lat)), rot = Math.atan2(o.dir.x, o.dir.z), sv = new THREE.Vector3(o.dir.z, 0, -o.dir.x);
    for (const sg of [1, -1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(.18, ROOM_H - .02, .32), mats.frame);
      m.position.copy(c).addScaledVector(o.dir, fwd).addScaledVector(sv, sg * (lat + .05)).setY(Y + ROOM_H / 2); m.rotation.y = rot; grp.add(m);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(2 * lat + .3, .22, .32), mats.frame);
    head.position.copy(c).addScaledVector(o.dir, fwd).setY(ROOM_H - .1); head.rotation.y = rot; grp.add(head);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2 * lat + .3, .04, .33), mats.gold);
    strip.position.copy(head.position).setY(ROOM_H - .22); strip.rotation.y = rot; grp.add(strip);
  }
  grp.traverse(o => { if (o.isMesh) o.renderOrder = 2; });
  grp.visible = false;
  return grp;
}
