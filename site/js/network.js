// Walking graph: corridors, stairs, building interiors and joined buildings, as nodes and edges in metres.
// Used for routing, for snapping a phone location onto a corridor and for step-by-step tracking.
import * as THREE from 'three';

export const BIG_LOBBY = new Set(['place_riel', 'geology', 'physics', 'thorvaldson', 'pmb']);
export const STEP_RISE = .17, STEP_RUN = .29, HALL_W = 3, RS = 2.4;  // RS: landing room radius

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const xzDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function projXZ(p, a, b) {           // projection of p onto segment ab in plan
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2));
  const q = V(a.x + dx * t, a.y + (b.y - a.y) * t, a.z + dz * t);
  return { t, q, d: xzDist(p, q) };
}
function inPoly(x, z, fp) {
  let c = false;
  for (let i = 0, j = fp.length - 1; i < fp.length; j = i++) {
    const [xi, zi] = fp[i], [xj, zj] = fp[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function buildNetwork(D) {
  const { tunnelY, skyY } = D.meta;
  const B = Object.fromEntries(D.buildings.map(b => [b.id, b]));
  const nodes = [], edges = [], adj = [];
  const node = p => {
    for (let i = 0; i < nodes.length; i++) if (nodes[i].distanceTo(p) < .6) return i;
    nodes.push(p.clone()); adj.push([]); return nodes.length - 1;
  };
  const edge = (a, b, info) => {
    if (a === b) return;
    const e = { a, b, len: nodes[a].distanceTo(nodes[b]), ...info };
    edges.push(e); adj[a].push(edges.length - 1); adj[b].push(edges.length - 1);
  };

  // 1. corridor points in 3D (ramp floors slope between its two levels)
  const L = {};
  for (const l of D.links) {
    const base = l.type === 'skywalk' ? skyY : tunnelY;
    let pts = l.line.map(([x, z]) => V(x, base, z));
    if (l.y) {
      const cum = pts.map((p, i) => i ? xzDist(p, pts[i - 1]) : 0).map((s => d => s += d)(0)), tot = cum[cum.length - 1];
      pts.forEach((p, i) => { p.y = l.y[0] + (l.y[1] - l.y[0]) * cum[i] / tot; });
    }
    L[l.id] = { ...l, pts, junction: [false, false] };
  }
  // 2. corridor ends that touch another corridor become junctions (no stairs there)
  const ids = Object.keys(L);
  for (const id of ids) for (const k of [0, 1]) {
    const l = L[id], end = k ? l.pts[l.pts.length - 1] : l.pts[0];
    for (const id2 of ids) {
      if (id2 === id) continue;
      const m = L[id2];
      for (let i = 1; i < m.pts.length; i++) {
        const pr = projXZ(end, m.pts[i - 1], m.pts[i]);
        if (pr.d > 3 || Math.abs(pr.q.y - end.y) > 1.5) continue;
        l.junction[k] = true;
        const near = [m.pts[i - 1], m.pts[i]].find(v => v.distanceTo(pr.q) < 1.2);
        if (near) end.copy(near); else { m.pts.splice(i, 0, pr.q.clone()); end.copy(pr.q); }
        break;
      }
      if (l.junction[k]) break;
    }
  }
  // 3. building centres
  const centre = {};
  for (const b of D.buildings) if (b.net) centre[b.id] = node(V(b.c[0], 0, b.c[1]));
  // 4. corridor chains, then stairs and an inside walk at every non-junction end
  const stairs = [];
  for (const id of ids) {
    const l = L[id];
    l.nodes = l.pts.map(node);
    for (let i = 1; i < l.nodes.length; i++) edge(l.nodes[i - 1], l.nodes[i], { kind: 'link', linkId: id, name: l.name });
    const owners = [...new Set(l.edges.flat())].filter(x => B[x]);
    for (const k of [0, 1]) {
      if (l.junction[k] || !owners.length) continue;
      const n = l.pts.length, end = k ? l.pts[n - 1] : l.pts[0], prev = k ? l.pts[n - 2] : l.pts[1];
      const owner = owners.find(o => B[o].fp.some(fp => inPoly(end.x, end.z, fp)))
        || owners.reduce((a, o) => xzDist(end, V(B[o].c[0], 0, B[o].c[1])) < xzDist(end, V(B[a].c[0], 0, B[a].c[1])) ? o : a);
      const d = V(end.x - prev.x, 0, end.z - prev.z).normalize();
      const steps = Math.round(Math.abs(end.y) / STEP_RISE), run = steps * STEP_RUN;
      const g = V(end.x + d.x * run, 0, end.z + d.z * run);
      const up = end.y < 0;
      stairs.push({ bottom: up ? end.clone() : g.clone(), dir: up ? d.clone() : d.clone().negate(), rise: Math.abs(end.y), steps,
        w: Math.min(l.w, 2.6), owner, linkId: id, top: up ? g.clone() : end.clone() });
      const gi = node(g);
      edge(k ? l.nodes[n - 1] : l.nodes[0], gi, { kind: 'stairs', bid: owner, via: id, name: `Stairs in ${short(B[owner].name)}` });
      const st = stairs[stairs.length - 1]; st.g = g.clone(); st.d = d.clone(); st.gi = gi; st.end = end.clone(); st.endDir = d.clone();
    }
  }
  // 5. ground-floor interiors: a landing room at the top of every stair, a hallway, and a lobby inside the building
  const rooms = [], halls = [], lobby = {};
  const inside = (a, b, bid, via, name) => edge(a, b, { kind: 'inside', bid, via, name });
  const obst = [];                                   // things a ground-floor room must not overlap: stair flights and the ramp
  for (const st of stairs) { st.c = st.g.clone().addScaledVector(st.d, RS); obst.push([st.end, st.g, st.w / 2 + .3]); }
  for (const id of ids) if (L[id].type === 'ramp') for (let i = 1; i < L[id].pts.length; i++) obst.push([L[id].pts[i - 1], L[id].pts[i], L[id].w / 2 + .3]);
  const segD = (p, a, b) => projXZ(p, a, b).d;
  for (const id in centre) {
    const b = B[id], mine = stairs.filter(st => st.owner === id), c0 = V(b.c[0], 0, b.c[1]);
    // buildings whose real ground floor is a large open space (concourse, atrium) get a bigger lobby when there is room
    const big = BIG_LOBBY.has(id), want = big ? 8.3 : 3.5, cap = big ? 9 : 6;
    const clear = p => Math.min(...obst.map(([a, q, hw]) => segD(p, a, q) - hw), ...mine.map(st => xzDist(p, st.c) - RS - 3), 99);
    let best = null;
    for (let dx = -30; dx <= 30; dx += 1.5) for (let dz = -30; dz <= 30; dz += 1.5) {
      const p = V(c0.x + dx, 0, c0.z + dz);
      if (!b.fp.some(f => inPoly(p.x, p.z, f))) continue;
      const cl = clear(p), d = Math.hypot(dx, dz), score = cl >= want ? d : 1000 - cl;
      if (!best || score < best.score) best = { p, cl, score };
    }
    const p = best ? best.p : c0, r = Math.max(2.4, Math.min(cap, (best ? best.cl : 3) - .3));
    nodes[centre[id]].copy(p);
    lobby[id] = rooms.push({ p: p.clone(), r, bid: id, lobby: true, open: [] }) - 1;
  }
  for (const st of stairs) {
    st.open = { dir: st.d.clone().negate(), hw: st.w / 2 + .05 };
    const ri = rooms.push({ p: st.c, r: RS, bid: st.owner, open: [st.open] }) - 1, ci = node(st.c);
    inside(st.gi, ci, st.owner, st.linkId, short(B[st.owner].name));
    inside(ci, centre[st.owner], st.owner, st.linkId, short(B[st.owner].name));
    halls.push([ri, lobby[st.owner]]);
  }
  // 6. buildings that join each other
  for (const [a, b] of D.conjoined) if (centre[a] != null && centre[b] != null) {
    edge(centre[a], centre[b], { kind: 'inside', bid: b, name: `${short(B[a].name)} into ${short(B[b].name)}` });
    halls.push([lobby[a], lobby[b]]);
  }
  for (const [a, b] of halls) {      // hallway openings in both rooms
    const A = rooms[a], Bq = rooms[b], u = V(Bq.p.x - A.p.x, 0, Bq.p.z - A.p.z).normalize();
    A.open.push({ dir: u.clone(), hw: HALL_W / 2 }); Bq.open.push({ dir: u.clone().negate(), hw: HALL_W / 2 });
  }

  const centreOf = Object.fromEntries(Object.entries(centre).map(([k, v]) => [v, k]));
  return { nodes, edges, adj, centre, centreOf, stairs, rooms, halls, links: L, B };
}

export const short = n => n.replace(/ \(.*\)/, '');

/** Shortest walk between two graph nodes: list of {e, from, to}. */
export function route(net, s, t) {
  const n = net.nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[s] = 0;
  for (;;) {
    let u = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) return null; if (u === t) break; done[u] = 1;
    for (const ei of net.adj[u]) {
      const e = net.edges[ei], v = e.a === u ? e.b : e.a, d = dist[u] + e.len;
      if (d < dist[v]) { dist[v] = d; prev[v] = ei; }
    }
  }
  const out = [];
  for (let v = t; v !== s;) { const e = net.edges[prev[v]], u = e.a === v ? e.b : e.a; out.unshift({ e, from: u, to: v }); v = u; }
  return out;
}

/** Merge a walk into readable steps. */
export function steps(net, walk) {
  const out = [];
  for (const w of walk) {
    const e = w.e, key = e.kind === 'link' ? 'l:' + e.linkId : e.kind + ':' + e.bid + ':' + e.name;
    const last = out[out.length - 1];
    if (last && last.key === key) { last.len += e.len; continue; }
    const type = e.kind === 'link' ? net.links[e.linkId].type : e.kind;
    const up = net.nodes[w.to].y > net.nodes[w.from].y;
    out.push({ key, type, name: e.kind === 'stairs' ? `${e.name}, ${up ? 'up' : 'down'}` : e.name, len: e.len,
      linkId: e.linkId, bid: e.bid, to: w.to });
  }
  return out;
}

export const walkPoints = (net, walk) => walk.length ? [net.nodes[walk[0].from], ...walk.map(w => net.nodes[w.to])] : [];

/** Nearest place on the graph to a plan position; keeps the current edge unless another is clearly closer. */
export function snap(net, x, z, pref = -1, levelHint = null) {
  const p = V(x, 0, z); let best = null;
  net.edges.forEach((e, i) => {
    const pr = projXZ(p, net.nodes[e.a], net.nodes[e.b]);
    let score = pr.d - (i === pref ? 6 : 0);
    if (levelHint != null && Math.abs(pr.q.y - levelHint) > 2) score += 4;
    if (!best || score < best.score) best = { score, edge: i, t: pr.t, d: pr.d };
  });
  return best;
}

export const pointAt = (net, pos) => {
  const e = net.edges[pos.edge];
  return net.nodes[e.a].clone().lerp(net.nodes[e.b], pos.t);
};

/** Move dist metres along the graph, preferring the branch that best matches dir (x/z unit vector or null). */
export function advance(net, pos, dist, dir) {
  let { edge, t, sgn = 1 } = pos, rem = Math.max(0, dist);
  for (let guard = 0; guard < 40 && rem > 1e-6; guard++) {
    const e = net.edges[edge], a = net.nodes[e.a], b = net.nodes[e.b];
    const u = V(b.x - a.x, 0, b.z - a.z); const ul = u.length(); if (ul > 1e-6) u.divideScalar(ul);
    if (dir && ul > 1e-6) sgn = (u.x * dir.x + u.z * dir.z) >= 0 ? 1 : -1;
    const s = sgn, left = (s > 0 ? 1 - t : t) * e.len;
    if (rem <= left) { t += s * rem / (e.len || 1); rem = 0; break; }
    rem -= left;
    const at = s > 0 ? e.b : e.a, heading = dir || V(u.x * s, 0, u.z * s);
    let next = -1, bestDot = -2;
    for (const ei of net.adj[at]) {
      if (ei === edge) continue;
      const f = net.edges[ei], o = f.a === at ? net.nodes[f.b] : net.nodes[f.a], n0 = net.nodes[at];
      const v = V(o.x - n0.x, 0, o.z - n0.z); if (v.lengthSq() < 1e-6) v.set(heading.x, 0, heading.z); v.normalize();
      const dt = v.x * heading.x + v.z * heading.z;
      if (dt > bestDot) { bestDot = dt; next = ei; }
    }
    if (next < 0 || (dir && bestDot < -.3)) { t = s > 0 ? 1 : 0; break; }
    const f = net.edges[next]; edge = next; t = f.a === at ? 0 : 1; sgn = f.a === at ? 1 : -1;
  }
  return { edge, t: Math.max(0, Math.min(1, t)), sgn };
}

export function levelName(y) { return y < -1 ? 'Tunnel level' : y > 1.5 ? 'Skywalk level' : 'Ground floor'; }
