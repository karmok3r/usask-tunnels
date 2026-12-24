// Live position for use inside the tunnels.
// GPS does not reach underground, so this fuses three sources on the walking graph:
//  1. the phone's location (Wi-Fi based indoors, often 10-40 m off), snapped to the nearest corridor;
//  2. steps counted from the accelerometer, moved along the corridor in the compass direction;
//  3. manual corrections ("I'm here").
import { toLocal } from './geo.js';
import { snap, advance, pointAt } from './network.js';
import { headingToDir } from './geo.js';

const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off */ } };

export class Tracker {
  constructor(net, onUpdate) {
    this.net = net; this.onUpdate = onUpdate;
    this.pos = null; this.raw = null; this.heading = null; this.steps = 0; this.source = '';
    this.stepLen = load('usaskTunnel.stepLen', .7);
    this.running = false; this.error = '';
    this._g = 9.81; this._s = 0; this._above = false; this._last = 0;
    this._onMotion = e => this.motion(e); this._onOrient = e => this.orient(e);
  }
  setStepLen(v) { this.stepLen = v; save('usaskTunnel.stepLen', v); }

  /** Call from a tap: iOS only grants motion and compass access inside a user gesture. */
  async start() {
    if (this.running) return;
    this.running = true; this.error = '';
    for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) {
      if (E && typeof E.requestPermission === 'function') {
        try { await E.requestPermission(); } catch { /* denied: steps or compass stay off */ }
      }
    }
    addEventListener('devicemotion', this._onMotion);
    if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', this._onOrient);
    else addEventListener('deviceorientation', this._onOrient);
    if (navigator.geolocation) {
      this._watch = navigator.geolocation.watchPosition(p => this.fix(p.coords), e => { this.error = e.message || 'Location unavailable'; this.emit(); },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
    } else this.error = 'This browser has no location service';
    try { this._lock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    this.emit();
  }
  stop() {
    this.running = false;
    if (this._watch != null) navigator.geolocation.clearWatch(this._watch);
    removeEventListener('devicemotion', this._onMotion);
    removeEventListener('deviceorientationabsolute', this._onOrient);
    removeEventListener('deviceorientation', this._onOrient);
    clearInterval(this._sim); this._sim = null;
    this._lock?.release?.(); this._lock = null;
    this.emit();
  }

  fix({ latitude, longitude, accuracy }) {
    const { x, z } = toLocal(latitude, longitude), acc = Math.max(accuracy || 50, 3);
    this.raw = { x, z, acc, time: Date.now() };
    const cand = snap(this.net, x, z, this.pos?.edge ?? -1, this.pos ? pointAt(this.net, this.pos).y : null);
    if (!this.pos) {
      if (cand.d < Math.max(60, acc * 2)) { this.pos = { edge: cand.edge, t: cand.t, sgn: 1 }; this.source = 'location'; }
    } else if (acc <= 80) {
      const cur = pointAt(this.net, this.pos), cp = pointAt(this.net, cand), gap = Math.hypot(cur.x - cp.x, cur.z - cp.z);
      if (acc <= 20 && gap > acc * 1.5 + 10) { this.pos = { edge: cand.edge, t: cand.t, sgn: this.pos.sgn }; this.source = 'location'; }
      else {
        const w = Math.min(.5, Math.max(.05, 8 / acc));
        const bx = cur.x + (x - cur.x) * w, bz = cur.z + (z - cur.z) * w;
        const s = snap(this.net, bx, bz, this.pos.edge, cur.y);
        this.pos = { edge: s.edge, t: s.t, sgn: this.pos.sgn };
      }
    }
    this.emit();
  }

  motion(e) {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    const mag = Math.hypot(a.x, a.y, a.z), now = performance.now();
    this._g = this._g * .92 + mag * .08;
    this._s = this._s * .55 + (mag - this._g) * .45;
    if (this._s > 1.15 && !this._above && now - this._last > 280) { this._above = true; this._last = now; this.step(); }
    else if (this._s < .25) this._above = false;
  }
  step() {
    this.steps++;
    if (this.pos) {
      this.pos = advance(this.net, this.pos, this.stepLen, this.heading == null ? null : headingToDir(this.heading));
      this.source = this.source === 'manual' ? 'manual + steps' : this.source.includes('steps') ? this.source : this.source + ' + steps';
    }
    this.emit();
  }
  orient(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
    else if ((e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null) h = (360 - e.alpha) % 360;
    if (h == null) return;
    h = (h + (screen.orientation?.angle || 0)) % 360;
    if (this.heading == null) this.heading = h;
    else { const d = ((h - this.heading + 540) % 360) - 180; this.heading = (this.heading + d * .25 + 360) % 360; }
    this._hEmit = (this._hEmit || 0) + 1; if (this._hEmit % 3 === 0) this.emit();
  }

  /** Put the dot on the corridor nearest to a plan position. */
  setManual(x, z, y = null) {
    const s = snap(this.net, x, z, -1, y);
    this.pos = { edge: s.edge, t: s.t, sgn: 1 }; this.source = 'manual'; this.emit();
  }
  point() { return this.pos ? pointAt(this.net, this.pos) : null; }
  emit() { this.onUpdate?.(this); }

  /** Test mode: walk a path of points at 1.4 m/s, with noisy fixes every second and a step every 0.5 s. */
  simulate(points) {
    this.stop(); this.running = true; this.source = 'simulation';
    const cum = [0]; for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].distanceTo(points[i - 1]));
    let t = 0, tick = 0;
    const at = d => { let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [points[i - 1].clone().lerp(points[i], Math.min(1, Math.max(0, f))), points[i]]; };
    const noise = () => (Math.random() + Math.random() + Math.random() - 1.5) * 14;
    this._sim = setInterval(() => {
      t = Math.min(t + .7, cum[cum.length - 1]); tick++;
      const [p, nxt] = at(t);
      const dx = nxt.x - p.x, dz = nxt.z - p.z;
      if (dx * dx + dz * dz > .01) this.heading = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
      this.step();
      if (tick % 2 === 0) {
        const lat = 52.1310 - (p.z + noise()) / 110574, lon = -106.6330 + (p.x + noise()) / (111320 * Math.cos(52.1310 * Math.PI / 180));
        this.fix({ latitude: lat, longitude: lon, accuracy: 25 });
      }
      if (t >= cum[cum.length - 1]) { clearInterval(this._sim); this._sim = null; }
    }, 500);
  }
}
