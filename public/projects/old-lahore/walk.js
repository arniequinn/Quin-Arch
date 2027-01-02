// Walking: a worked-out map says where the floor is, how high, how much room there is around each spot, and how bright it is.
import { toThree, clamp } from './world.js';

const RAD = Math.PI / 180, EYE = 1.65, ROOM = 0.24; // the eye keeps this far from every wall, pillar and edge
export const GATES = [
  { name: 'Delhi Gate', at: [967, -103], to: [940, -89] },
  { name: 'Lohari Gate', at: [-299, -672], to: [-296, -630] },
  { name: 'Wazir Khan Mosque', at: [729, 20], to: [700, 21] },
  { name: 'Hazuri Bagh', at: [-428, 560], to: [-470, 562] },
];

export class Walk {
  constructor(world) { this.world = world; this.stick = [0, 0]; this.p = [0, 0, 0]; this.v = [0, 0]; this.yaw = this.pitch = this.ty = this.tp = 0; this.ev = 1; this.room = 1; }
  async load() {
    const J = await (await fetch('data/walk.json')).json(), r = await fetch('data/walk.bin'); if (!r.ok) throw new Error('walk map ' + r.status);
    const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), { nx, ny } = J, n = nx * ny, half = nx >> 1, lo = ny * 2, hi = lo + n, near = hi + n, li = near + half * ny, h = new Uint16Array(n), c = new Uint8Array(n);
    for (let y = 0; y < ny; y++) { let v = b[y * 2] | b[y * 2 + 1] << 8; for (let x = 0, k = y * nx; x < nx; x++, k++) { const z = b[lo + k] | b[hi + k] << 8; v += (z >> 1) ^ -(z & 1); c[k] = b[near + y * half + (x >> 1)] >> (x & 1) * 4 & 15; h[k] = c[k] ? v : 0; } if (y % 400 === 399) await new Promise(r => setTimeout(r)); }
    const lx = nx >> 2, ly = ny >> 2, l = b.slice(li, li + lx * ly); for (let y = 0; y < ly; y++) for (let x = 1, k = y * lx + 1; x < lx; x++, k++) l[k] = l[k] + l[k - 1] & 255; // running sums, as they were packed
    Object.assign(this, { J, h, c, l, lx, ly }); return this;
  }
  // the four spots around a point that belong to the same floor: [index, weight, height]
  around(x, y, z) {
    const { J } = this, u = (x - J.x) / J.c - 0.5, v = (y - J.y) / J.c - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, out = []; if (i < 1 || j < 1 || i >= J.nx - 2 || j >= J.ny - 2) return out;
    for (const [p, q, w] of [[0, 0, (1 - a) * (1 - b)], [1, 0, a * (1 - b)], [0, 1, (1 - a) * b], [1, 1, a * b]]) { const k = (j + q) * J.nx + i + p, g = this.h[k]; if (!g) continue; const f = (g - 1) * 0.05 - 10; if (z === undefined || Math.abs(f - z) < 0.55) out.push([k, w, f]); } return out;
  }
  floor(x, y, z) { // floor height here, or null where one cannot stand
    const q = this.around(x, y, z); if (!q.length) return null; if (z === undefined) { const m = q.reduce((a, b) => b[1] > a[1] ? b : a)[2]; return this.floor(x, y, m); } let s = 0, w = 0; for (const e of q) { s += e[2] * e[1]; w += e[1]; } return w > 1e-6 ? s / w : q[0][2];
  }
  space(x, y, z) { let s = 0; for (const e of this.around(x, y, z)) s += e[1] * (this.c[e[0]] + 0.5) * 0.1; return s; } // room to the nearest wall or edge, in metres
  away(x, y, z) { const e = 0.14, gx = this.space(x + e, y, z) - this.space(x - e, y, z), gy = this.space(x, y + e, z) - this.space(x, y - e, z), l = Math.hypot(gx, gy); return l > 1e-4 ? [gx / l, gy / l] : null; }
  bright(x, y) { const { J } = this, u = (x - J.x) / (J.c * 4) - 0.5, v = (y - J.y) / (J.c * 4) - 0.5, i = clamp(Math.floor(u), 0, this.lx - 2), j = clamp(Math.floor(v), 0, this.ly - 2), a = clamp(u - i), b = clamp(v - j), g = (p, q) => this.l[(j + q) * this.lx + i + p] / 20 - 9; return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b; }
  target() { const k = 2 ** this.bright(this.p[0], this.p[1]); return clamp((0.27 / k) ** 0.8, 0.85, 14); }
  place(x, y, to) { // stand as close to this point as there is room
    const ok = (X, Y) => { const f = this.floor(X, Y); return f !== null && this.space(X, Y, f) >= ROOM + 0.1; }; if (!ok(x, y)) out: for (let r = 1; r < 60; r++) for (let a = 0; a < 32; a++) { const X = x + Math.cos(a / 16 * Math.PI) * r * 0.25, Y = y + Math.sin(a / 16 * Math.PI) * r * 0.25; if (ok(X, Y)) { x = X; y = Y; break out; } }
    this.p = [x, y, this.floor(x, y) ?? 12]; this.z = this.p[2]; if (to) this.yaw = this.ty = Math.atan2(-(to[0] - x), to[1] - y); this.pitch = this.tp = 0.03; this.v = [0, 0]; this.ev = this.target(); this.room = this.space(...this.p); if (this.world) this.world.stale = true;
  }
  start(i) { this.place(...GATES[i].at, GATES[i].to); }
  turn(a, b) { this.ty += a; this.tp = clamp(this.tp + b, -1.2, 1.45); }
  move(dx, dy) { // one small step: straight on, else along the wall, never into it
    let [x, y, z] = this.p; const open = (X, Y) => { const f = this.floor(X, Y, z); return f !== null && this.space(X, Y, f) >= ROOM ? f : null; };
    let f = open(x + dx, y + dy); if (f === null && this.door(dx, dy)) return true; if (f === null) { const n = this.away(x, y, z); if (n) { const k = Math.min(0, dx * n[0] + dy * n[1]), sx = dx - k * n[0] + n[0] * 0.004, sy = dy - k * n[1] + n[1] * 0.004; f = open(x + sx, y + sy); if (f !== null) { dx = sx; dy = sy; } } }
    if (f === null) { const a = Math.abs(dx) > 1e-4 ? open(x + dx, y) : null, b = Math.abs(dy) > 1e-4 ? open(x, y + dy) : null; if (a !== null && (b === null || Math.abs(dx) >= Math.abs(dy))) { f = a; dy = 0; } else if (b !== null) { f = b; dx = 0; } else return false; }
    this.p = [x + dx, y + dy, f]; return true;
  }
  door(dx, dy) { // a narrow doorway: be led through along its middle
    const { J } = this, [x, y, z] = this.p, i = Math.floor((x - J.x) / J.c), j = Math.floor((y - J.y) / J.c), l = Math.hypot(dx, dy), at = (a, b) => { const k = b * J.nx + a, f = (this.h[k] - 1) * 0.05 - 10; return this.h[k] && Math.abs(f - z) < 0.55 ? [J.x + (a + 0.5) * J.c, J.y + (b + 0.5) * J.c, this.c[k]] : null; }, here = at(i, j); if (!here || l < 1e-5) return false;
    let best = null, top = 0.35; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = a || b ? at(i + a, j + b) : here; if (!q || (here[2] > 2 && q[2] > 2)) continue; const vx = q[0] - x, vy = q[1] - y, d = Math.hypot(vx, vy); if (d < 0.01) continue; const s = (vx * dx + vy * dy) / (d * l); if (s > top) { top = s; best = [vx / d, vy / d, d]; } }
    if (!best) return false; const g = Math.min(l, best[2]), X = x + best[0] * g, Y = y + best[1] * g, f = this.floor(X, Y, z); if (f === null || this.space(X, Y, f) < 0.12) return false; this.p = [X, Y, f]; return true;
  }
  step(dt, held) {
    const on = (...k) => k.some(c => held.has(c)), f = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) + this.stick[1], s = (on('KeyD') ? 1 : 0) - (on('KeyA') ? 1 : 0) + this.stick[0], q = (on('ArrowLeft', 'KeyQ') ? 1 : 0) - (on('ArrowRight', 'KeyE') ? 1 : 0); this.ty += q * dt * 1.7;
    const l = Math.max(1, Math.hypot(f, s)), v = (on('ShiftLeft', 'ShiftRight') ? 7.5 : 3.1) / l, fx = -Math.sin(this.yaw), fy = Math.cos(this.yaw), wx = (fx * f + fy * s) * v, wy = (fy * f - fx * s) * v, k = 1 - Math.exp(-dt * 9), t = 1 - Math.exp(-dt * 16); this.v[0] += (wx - this.v[0]) * k; this.v[1] += (wy - this.v[1]) * k;
    const dy = this.ty - this.yaw, dp = this.tp - this.pitch; this.yaw += dy * t; this.pitch += dp * t; const [x0, y0] = this.p, gone = Math.hypot(...this.v) * dt; if (gone > 1e-4) for (let i = 0, n = Math.max(1, Math.ceil(gone / 0.08)); i < n; i++) if (!this.move(this.v[0] * dt / n, this.v[1] * dt / n)) { this.v[0] *= 0.5; this.v[1] *= 0.5; break; }
    const g = this.world?.green; if (g && gone > 1e-4) { const q = [this.p[0], this.p[1]]; g.push(q); const ax = q[0] - this.p[0], ay = q[1] - this.p[1]; if (ax || ay) this.move(ax, ay); } // round the trees
    const went = Math.hypot(this.p[0] - x0, this.p[1] - y0), dz = this.p[2] - this.z; this.z += dz * (1 - Math.exp(-dt * 11)); this.room = this.space(...this.p); const e = this.target(), de = Math.log(e / this.ev); this.ev *= Math.exp(de * (1 - Math.exp(-dt * 1.8)));
    return went > 1e-4 || Math.abs(dy) + Math.abs(dp) > 2e-4 || Math.abs(dz) > 0.002 || Math.abs(de) > 0.01;
  }
  camera(c, wide) { c.position.copy(toThree([this.p[0], this.p[1], this.z + EYE])); c.rotation.set(this.pitch, this.yaw, 0); const fov = wide >= 1 ? 60 : Math.min(80, 2 * Math.atan(Math.tan(30 * RAD) / wide) / RAD), near = clamp(Math.round(this.room * 8 - 0.6) / 20, 0.06, 0.2); if (Math.abs(c.fov - fov) > 1e-3 || c.near !== near) { c.fov = fov; c.near = near; c.updateProjectionMatrix(); } c.updateMatrixWorld(true); }
  ahead() { const g = 12, x = Math.round((this.p[0] - Math.sin(this.yaw) * 30) / g) * g, y = Math.round((this.p[1] + Math.cos(this.yaw) * 30) / g) * g; return toThree([x, y, Math.round(this.p[2] / 4) * 4 + 4]); }
}
