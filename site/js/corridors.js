// Corridor, skywalk, ramp and stair geometry with USask-themed materials.
import * as THREE from 'three';
import * as TX from './textures.js';
import { STEP_RUN, short } from './network.js';

const UP = new THREE.Vector3(0, 1, 0);
const H_TUNNEL = 3.0, H_SKY = 3.2;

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

  for (const id in net.links) {
    const l = net.links[id], pts = l.pts, w = l.w, s = cum(pts);
    const { L, R, dirs } = offsets(pts, w);
    const sky = l.type !== 'tunnel', H = sky ? H_SKY : H_TUNNEL;
    const floor = new Geo(), ceil = new Geo(), wall = new Geo(), shell = new Geo(), glass = new Geo(), frame = new Geo(), roof = new Geo();
    for (let i = 0; i + 1 < pts.length; i++) {
      const [l0, l1, r0, r1, s0, s1] = [L[i], L[i + 1], R[i], R[i + 1], s[i], s[i + 1]];
      const nIn = new THREE.Vector3(-dirs[i].z, 0, dirs[i].x); // points from right to left
      // floor and ceiling
      floor.quad(r0, r1, l1, l0, [[s0 / 2, 0], [s1 / 2, 0], [s1 / 2, w / 2], [s0 / 2, w / 2]], UP);
      ceil.quad(up(r0, H), up(r1, H), up(l1, H), up(l0, H), [[s0 / 2.4, 0], [s1 / 2.4, 0], [s1 / 2.4, w / 2.4], [s0 / 2.4, w / 2.4]], UP.clone().negate());
      if (!sky) {
        wall.quad(l0, l1, up(l1, H), up(l0, H), [[s0 / 4, 0], [s1 / 4, 0], [s1 / 4, 1], [s0 / 4, 1]], nIn.clone().negate());
        wall.quad(r0, r1, up(r1, H), up(r0, H), [[s0 / 4, 0], [s1 / 4, 0], [s1 / 4, 1], [s0 / 4, 1]], nIn);
        // outer shell, seen from above in x-ray
        const o = .35, L0 = l0.clone().addScaledVector(nIn, o), L1 = l1.clone().addScaledVector(nIn, o);
        const R0 = r0.clone().addScaledVector(nIn, -o), R1 = r1.clone().addScaledVector(nIn, -o);
        shell.quad(up(R0, H + .3), up(R1, H + .3), up(L1, H + .3), up(L0, H + .3), [[s0 / 6, 0], [s1 / 6, 0], [s1 / 6, 1], [s0 / 6, 1]], UP);
        shell.quad(up(L0, -.3), up(L1, -.3), up(L1, H + .3), up(L0, H + .3), [[s0 / 6, 0], [s1 / 6, 0], [s1 / 6, 1], [s0 / 6, 1]], nIn);
        shell.quad(up(R0, -.3), up(R1, -.3), up(R1, H + .3), up(R0, H + .3), [[s0 / 6, 0], [s1 / 6, 0], [s1 / 6, 1], [s0 / 6, 1]], nIn.clone().negate());
      } else {
        for (const [a, b, n] of [[l0, l1, nIn], [r0, r1, nIn.clone().negate()]]) {
          frame.quad(a, b, up(b, .5), up(a, .5), [[0, 0], [1, 0], [1, 1], [0, 1]], n);              // sill
          glass.quad(up(a, .5), up(b, .5), up(b, H - .25), up(a, H - .25), [[0, 0], [1, 0], [1, 1], [0, 1]], n);
          frame.quad(up(a, H - .25), up(b, H - .25), up(b, H + .35), up(a, H + .35), [[0, 0], [1, 0], [1, 1], [0, 1]], n); // header
        }
        roof.quad(up(r0, H + .35), up(r1, H + .35), up(l1, H + .35), up(l0, H + .35), [[0, 0], [1, 0], [1, 1], [0, 1]], UP);
        roof.quad(up(r0, -.45), up(r1, -.45), up(l1, -.45), up(l0, -.45), [[0, 0], [1, 0], [1, 1], [0, 1]], UP.clone().negate());
        // mullions every 1.6 m on both sides
        const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z), k = Math.max(1, Math.round(seg / 1.6));
        for (let j = 0; j <= k; j++) for (const [a, b] of [[l0, l1], [r0, r1]]) {
          const p = a.clone().lerp(b, j / k), q = p.clone().addScaledVector(dirs[i], .06), off = p.clone().addScaledVector(dirs[i], -.06);
          frame.quad(up(off, .5), up(q, .5), up(q, H - .25), up(off, H - .25), [[0, 0], [1, 0], [1, 1], [0, 1]], nIn);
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

  // map bands: a wide flat strip over each tunnel, like the official map, shown in Map and 3D views
  const bands = new THREE.Group(), bandM = new THREE.MeshBasicMaterial({ color: TX.GREEN, transparent: true, opacity: .62, depthTest: false }),
    edgeM = new THREE.MeshBasicMaterial({ color: TX.GOLD, transparent: true, opacity: .9, depthTest: false });
  for (const id in net.links) {
    const l = net.links[id]; if (l.type === 'skywalk') continue;
    const flat = l.pts.map(p => p.clone().setY(.35));
    for (const [w, m, o] of [[10, edgeM, 3], [8, bandM, 3]]) {
      const { L, R } = offsets(flat, w), g = new Geo();
      for (let i = 0; i + 1 < flat.length; i++) g.quad(R[i], R[i + 1], L[i + 1], L[i], [[0, 0], [1, 0], [1, 1], [0, 1]], UP);
      const mesh = new THREE.Mesh(g.build(), m); mesh.renderOrder = o; mesh.userData = { kind: 'l', id }; bands.add(mesh); pick.push(mesh);
    }
  }
  group.add(bands);
  return { group, pick, byLink, bands };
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
    g.quad(p0, p1, up(p1, rise + 3), up(p0, rise + 3), [[0, 0], [run / 4, 0], [run / 4, (rise + 3) / 3], [0, (rise + 3) / 3]], side.clone().multiplyScalar(-sgn));
    add(id, new THREE.Mesh(g.build(), mats.wall.plain), false);
  }
  // landing at the top and a sign facing people walking out of the corridor
  const land = new Geo(), lw = w / 2, lp = top.clone(), lq = top.clone().addScaledVector(dir, 1.6);
  land.quad(lp.clone().addScaledVector(side, -lw), lq.clone().addScaledVector(side, -lw), lq.clone().addScaledVector(side, lw), lp.clone().addScaledVector(side, lw),
    [[0, 0], [.8, 0], [.8, w / 2], [0, w / 2]], UP);
  add(id, new THREE.Mesh(land.build(), mats.floor), false);
  const l = net.links[id], tunnelEnd = l.type === 'tunnel', at = tunnelEnd ? bottom : top;
  const facing = tunnelEnd ? dir.clone().negate() : dir.clone();   // face back down the corridor
  const signPos = at.clone().addScaledVector(facing, 1.2).setY(at.y + (tunnelEnd ? H_TUNNEL : H_SKY) - .42);
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .55), new THREE.MeshBasicMaterial({ map: TX.sign(short(net.B[st.owner].name), `Stairs ${tunnelEnd ? 'up' : 'down'} · ${l.name}`), side: THREE.DoubleSide }));
  sg.position.copy(signPos); sg.rotation.y = Math.atan2(facing.x, facing.z); add(id, sg, false);
}
