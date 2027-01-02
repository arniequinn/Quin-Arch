// Trees, shrubs and flowers. Leaves and shapes are drawn here in code; nothing is taken from elsewhere.
// Model space: metres, x east, y north, z up. One buffer of copies per kind and per level of detail.
import * as THREE from './lib/three.module.js';
export const CYPRESS = 0, ROUND = 1, PLANE = 2, FRUIT = 3, PALM = 4, BUSH = 5, REED = 6, SMALL = 7;
const KINDS = 8, TAU = Math.PI * 2;
// two leaf greens for each kind (light as measured, not as seen), and how bright its flowers are
const GREEN = [[[0.032, 0.062, 0.020], [0.052, 0.088, 0.026]], [[0.078, 0.130, 0.026], [0.130, 0.180, 0.042]], [[0.100, 0.155, 0.030], [0.150, 0.190, 0.045]], [[0.048, 0.098, 0.018], [0.080, 0.135, 0.026]], [[0.085, 0.120, 0.038], [0.120, 0.150, 0.050]], [[0.060, 0.115, 0.024], [0.095, 0.150, 0.034]], [[0.150, 0.170, 0.060], [0.220, 0.210, 0.095]], [[0.100, 0.150, 0.040], [0.155, 0.195, 0.060]]];
const dice = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ------------------------------------------------------------------ leaves: red = brightness, green = shape, blue = flower or fruit
function leaves(side) {
  const c = document.createElement('canvas'); c.width = c.height = side; const g = c.getContext('2d', { willReadFrequently: true }), h = side / 2, r = dice(5); g.fillStyle = '#000'; g.fillRect(0, 0, side, side);
  const leaf = (x, y, a, l, w, b, f = 0) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${b * 255 | 0},255,${f * 255 | 0})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.35, -w, l, 0); g.quadraticCurveTo(l * 0.35, w, 0, 0); g.fill(); g.strokeStyle = `rgba(${b * 330 | 0},255,${f * 255 | 0},.55)`; g.lineWidth = side / 900; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore(); };
  const cell = (i, draw) => { g.save(); g.beginPath(); g.rect((i & 1) * h + 2, (i >> 1) * h + 2, h - 4, h - 4); g.clip(); g.translate((i & 1) * h + h / 2, (i >> 1) * h + h / 2); draw(h / 2); g.restore(); };
  cell(0, R => { for (let k = 0; k < 250; k++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.80, t = k / 250; leaf(Math.cos(a) * d, Math.sin(a) * d, a + (r() - 0.5) * 2.2, R * (0.17 + r() * 0.11), R * (0.045 + r() * 0.025), 0.34 + 0.42 * t + r() * 0.24); } }); // a spray of broad leaves
  cell(1, R => { for (let k = 0; k < 520; k++) { const t = k / 520, y = (r() * 2 - 1) * R * 0.92, w = R * 0.62 * Math.sqrt(Math.max(0, 1 - (y / R) ** 2)), x = (r() * 2 - 1) * w; leaf(x, y, -Math.PI / 2 + x / R * 0.9 + (r() - 0.5) * 0.7, R * (0.10 + r() * 0.13), R * 0.018, 0.35 + 0.4 * t + r() * 0.25); } }); // cypress
  cell(2, R => { for (let k = 0; k < 64; k++) { const t = k / 63, x = -R * 0.97 + t * R * 1.86, l = R * 0.86 * Math.sin(Math.PI * (0.13 + 0.80 * t)) + R * 0.06; for (const s of [-1, 1]) leaf(x, 0, s * (1.02 - 0.5 * t) + (r() - 0.5) * 0.14, l, R * 0.026, 0.5 + r() * 0.45); } g.fillStyle = 'rgb(225,255,0)'; g.fillRect(-R, -R * 0.014, R * 1.95, R * 0.028); }); // a palm frond, its stem along x
  cell(3, R => { for (let k = 0; k < 120; k++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.76; leaf(Math.cos(a) * d, Math.sin(a) * d, a + (r() - 0.5) * 2, R * (0.16 + r() * 0.12), R * 0.045, 0.35 + r() * 0.5); } for (let k = 0; k < 20; k++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.74, x = Math.cos(a) * d, y = Math.sin(a) * d, s = R * (0.085 + r() * 0.035); for (let j = 0; j < 7; j++) leaf(x, y, j / 7 * TAU + a, s * 1.25, s * 0.42, 0.62 + r() * 0.38, 1); g.fillStyle = 'rgb(255,255,140)'; g.beginPath(); g.arc(x, y, s * 0.22, 0, TAU); g.fill(); } }); // a bush in flower
  // smaller and smaller copies, keeping as much leaf as the first has, so that trees do not go bald with distance
  const first = g.getImageData(0, 0, side, side).data, levels = [{ data: new Uint8Array(first.buffer.slice(0)), width: side, height: side }]; let f = levels[0].data, n = side;
  while (n > 1) { const m = n >> 1, d = new Uint8Array(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let q = 0; q < 4; q++) d[(y * m + x) * 4 + q] = (f[(2 * y * n + 2 * x) * 4 + q] + f[(2 * y * n + 2 * x + 1) * 4 + q] + f[((2 * y + 1) * n + 2 * x) * 4 + q] + f[((2 * y + 1) * n + 2 * x + 1) * 4 + q]) / 4; levels.push({ data: d, width: m, height: m }); f = d; n = m; }
  const t = new THREE.DataTexture(levels[0].data, side, side, THREE.RGBAFormat); t.mipmaps = levels; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------ shapes, one metre high; each corner: place, direction, leaf picture, [shade, 1 = leaf]
function shape(kind, level) { // level 0 near, 1 middle, 2 far
  const r = dice(kind * 17 + 3), P = [], N = [], U = [], S = [], I = [];
  const card = (c, x, y, n, cell, shade, whole = true) => { const k = P.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(c[0] + x[0] * a + y[0] * b, c[1] + x[1] * a + y[1] * b, c[2] + x[2] * a + y[2] * b); N.push(...n); U.push(((cell & 1) + 0.5 + a * 0.49) / 2, ((cell >> 1) + 0.5 - b * 0.49) / 2); S.push(shade, 1); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const limb = (a, b, ra, rb, sides) => { const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), x = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), y = cross(d, x), k = P.length / 3; for (const [c, q, v] of [[a, ra, 0], [b, rb, 1]]) for (let i = 0; i <= sides; i++) { const t = i / sides * TAU, n = [0, 1, 2].map(j => x[j] * Math.cos(t) + y[j] * Math.sin(t)); P.push(c[0] + n[0] * q, c[1] + n[1] * q, c[2] + n[2] * q); N.push(...n); U.push(i / sides, v); S.push(0.75, 0); } for (let i = 0; i < sides; i++) I.push(k + i, k + i + 1, k + sides + 2 + i, k + i, k + sides + 2 + i, k + sides + 1 + i); };
  const ball = () => { let v; do v = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; while (Math.hypot(...v) > 1 || Math.hypot(...v) < 0.1); return unit(v); }, sides = [9, 6, 4][level];
  const facing = (c, out, size, cell, shade, lean = 0.55) => { const n = unit(out.map(q => q + (r() - 0.5) * 2 * lean)), x0 = unit(cross(n, Math.abs(n[2]) > 0.95 ? [1, 0, 0] : [0, 0, 1])), y0 = cross(n, x0), t = r() * TAU, s = size * (0.85 + r() * 0.3); card(c, x0.map((q, j) => (q * Math.cos(t) + y0[j] * Math.sin(t)) * s), x0.map((q, j) => (-q * Math.sin(t) + y0[j] * Math.cos(t)) * s), out, cell, shade); };
  if (kind === CYPRESS) {
    limb([0, 0, -0.01], [0, 0, 0.12], 0.014, 0.012, sides); { const k = S.length; limb([0, 0, 0.09], [0, 0, 0.40], 0.018, 0.040, sides); limb([0, 0, 0.40], [0, 0, 0.90], 0.040, 0.008, sides); for (let j = k; j < S.length; j += 2) { S[j] = 0.6; S[j + 1] = 0.3; } } const n = [330, 104, 22][level], s = [0.046, 0.080, 0.16][level];
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, z = 0.055 + 0.93 * t ** 0.93, w = 0.086 * Math.min(1, (t + 0.05) / 0.26) ** 0.55 * (1 - t) ** 0.42, a = k * 2.39996, q = [Math.cos(a), Math.sin(a), 0.25], c = [Math.cos(a) * w * 0.8, Math.sin(a) * w * 0.8, z], e = (1 - 0.45 * t) * (0.85 + r() * 0.3); card(c, [-Math.sin(a) * s * 0.62 * e, Math.cos(a) * s * 0.62 * e, 0], [Math.cos(a) * s * -0.16 * e, Math.sin(a) * s * -0.16 * e, s * 1.15 * e], unit(q), 1, 0.62 + 0.38 * t); }
  } else if (kind === PALM) {
    let p = [0, 0, -0.01]; for (let k = 1; k <= (level === 2 ? 2 : 5); k++) { const t = k / (level === 2 ? 2 : 5), q = [0.05 * t * t, 0.02 * t, 0.74 * t]; limb(p, q, 0.022 - 0.004 * t, 0.021 - 0.004 * t, sides); p = q; }
    const n = [34, 24, 11][level], parts = [4, 3, 2][level]; for (let k = 0; k < n; k++) { const a = k * 2.39996, up = 1.15 - 1.75 * (k / n), l = 0.34 * (0.9 + r() * 0.2), d = [Math.cos(a), Math.sin(a)], sd = [-d[1], d[0]]; let c = [p[0], p[1], p[2]], e = up; const b = P.length / 3, w = 0.082;
      for (let j = 0; j <= parts; j++) { const t = j / parts; for (const s of [-1, 1]) { P.push(c[0] + sd[0] * w * s, c[1] + sd[1] * w * s, c[2] - Math.abs(s) * 0.012); N.push(...unit([d[0] * 0.5, d[1] * 0.5, 0.8])); U.push((0.01 + 0.98 * t) / 2, (1 + 0.5 + s * 0.48) / 2); S.push(0.55 + 0.45 * Math.max(0, 1 - k / n), 1); } c = [c[0] + d[0] * Math.cos(e) * l / parts, c[1] + d[1] * Math.cos(e) * l / parts, c[2] + Math.sin(e) * l / parts]; e -= 1.15 / parts; if (j) I.push(b + j * 2 - 2, b + j * 2 - 1, b + j * 2 + 1, b + j * 2 - 2, b + j * 2 + 1, b + j * 2); } }
  } else if (kind === BUSH) { const n = [14, 8, 4][level]; for (let k = 0; k < n; k++) { const d = ball(); d[2] = Math.abs(d[2]); const c = [d[0] * 0.38, d[1] * 0.38, 0.30 + d[2] * 0.36]; facing(c, unit([d[0], d[1], d[2] + 0.5]), [0.36, 0.44, 0.58][level], 3, 0.6 + 0.4 * d[2], 0.5); } }
  else if (kind === REED) { const n = [16, 9, 4][level]; for (let k = 0; k < n; k++) { const a = r() * TAU, b = r() * TAU, d = r() * 0.35, s = [0.5, 0.6, 0.85][level]; card([Math.cos(a) * d, Math.sin(a) * d, 0.48], [Math.cos(b) * s * 0.6, Math.sin(b) * s * 0.6, 0], [Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.56], unit([Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.8]), 1, 0.85); } }
  else { // trees with a round head: several balls of leaves on a few limbs
    const F = kind === FRUIT, PL = kind === PLANE, heads = F ? 4 : PL ? 9 : 7, mid = F ? 0.62 : PL ? 0.60 : 0.63, wide = F ? 0.34 : PL ? 0.34 : 0.45, tall = F ? 0.33 : PL ? 0.38 : 0.34, fork = F ? 0.26 : 0.24, thick = F ? 0.018 : PL ? 0.024 : 0.027;
    limb([0, 0, -0.01], [0.01, 0, fork], thick * 1.25, thick * 0.85, sides); const H = []; for (let k = 0; k < heads; k++) { const a = k * 2.39996 + 0.4, t = heads > 1 ? k / (heads - 1) : 0, q = Math.sqrt(1 - (2 * t - 1) ** 2 * 0.8) * 0.56; H.push([Math.cos(a) * wide * q, Math.sin(a) * wide * q, mid + (2 * t - 1) * tall * 0.52, (F ? 0.24 : PL ? 0.22 : 0.25) * (0.85 + r() * 0.3)]); if (level < 2) limb([0.01, 0, fork], [H[k][0] * 0.8, H[k][1] * 0.8, H[k][2] - 0.02], thick * 0.5, thick * 0.16, Math.max(3, sides - 4)); }
    const n = (F ? [90, 34, 12] : PL ? [420, 130, 32] : [400, 125, 30])[level], s = (F ? [0.115, 0.165, 0.25] : [0.076, 0.128, 0.225])[level];
    for (let k = 0; k < n; k++) { const h = H[k % heads], d = ball(); if (d[2] < -0.55) d[2] *= -1; const e = 0.72 + 0.3 * r(), c = [h[0] + d[0] * h[3] * e, h[1] + d[1] * h[3] * e, h[2] + d[2] * h[3] * e * 0.85], o = unit([c[0] / wide, c[1] / wide, (c[2] - mid) / tall]), rim = Math.min(1, Math.hypot(c[0] / wide, c[1] / wide, (c[2] - mid) / tall)), low = (c[2] - mid) / tall; facing(c, unit([o[0] * 0.55 + d[0] * 0.6, o[1] * 0.55 + d[1] * 0.6, o[2] * 0.55 + d[2] * 0.6 + 0.18]), s, F && r() < 0.4 ? 3 : 0, Math.max(0.34, (0.42 + 0.58 * rim * rim) * (0.80 + 0.22 * low)), 0.7); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('shade', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I); return g;
}

const TREE_V = /* glsl */`
precision highp float; uniform mat4 modelViewMatrix, projectionMatrix; uniform vec3 grown;
in vec3 position, normal; in vec2 uv, shade; in vec4 at, how; out vec3 vP, vN; out vec2 vU; out vec4 vS;
void main() {
  float g = how.w < 0.5 ? 1.0 : how.w < 1.5 ? grown.x : how.w < 2.5 ? grown.y : grown.z, c = cos(how.x), s = sin(how.x), w = at.w * (0.88 + 0.24 * fract(how.y * 7.0)); vec3 p = position * vec3(w, w, at.w) * g; mat2 R = mat2(c, s, -s, c);
  vP = vec3(R * p.xy, p.z) + at.xyz; vN = vec3(R * normal.xy, normal.z); vU = uv; vS = vec4(shade, how.yz); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`;
const TREE_CUT = /* glsl */`
uniform sampler2D leaf; in vec3 vP, vN; in vec2 vU; in vec4 vS; out vec4 o;
float cover(out vec4 t) { t = texture(leaf, vU); vec2 d = fwidth(vU) * float(textureSize(leaf, 0).x); float lod = max(0.0, log2(max(d.x, d.y))); return t.g * (1.0 + lod * 0.16); }`;
const TREE_F = TREE_CUT + /* glsl */`
uniform vec3 green1, green2, openSky;
void main() {
  vec3 V = vP - camP; float D = length(V); V /= D; vec3 N = normalize(vN), A; float a = 1.0, trans = 0.0, rim = vS.x;
  if (vS.y > 0.5) { vec4 t; a = cover(t); a = clamp((a - 0.5) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0); if (a < 0.02) discard; float b = t.r / max(t.g, 0.05), f = smoothstep(0.35, 0.65, t.b / max(t.g, 0.05));
    A = mix(green1, green2, clamp(vS.z + (noise(vP.xy * 0.9 + vP.z) - 0.5) * 0.6, 0.0, 1.0)) * (0.35 + 1.1 * b); vec3 F = vS.w < 0.3 ? vec3(0.62, 0.05, 0.07) : vS.w < 0.55 ? vec3(0.72, 0.30, 0.03) : vS.w < 0.75 ? vec3(0.70, 0.22, 0.30) : vec3(0.75, 0.68, 0.52);
#ifdef ORCHARD
    F = vS.w < 0.6 ? vec3(0.75, 0.24, 0.02) : vec3(0.55, 0.06, 0.03);
#endif
    A = mix(A, F * (0.45 + 0.6 * b), f); trans = 1.0 - f; }
  else if (vS.y > 0.1) A = green1 * 0.7; // the dense inside of a cypress
  else { float n = noise(vec2(vU.x * 14.0, vP.z * 3.0)) * 0.6 + noise(vP.xy * 9.0 + vP.z * 7.0) * 0.4; A = mix(vec3(0.085, 0.062, 0.042), vec3(0.21, 0.165, 0.12), n); }
  float sun = sunlit(vP, N * 0.6 + sunD * 0.6), nl = dot(N, sunD), front = clamp(nl * 0.8 + 0.2, 0.0, 1.0), through = trans * (0.28 * clamp(-nl * 0.6 + 0.5, 0.0, 1.0) + 0.5 * pow(max(dot(V, sunD), 0.0), 4.0));
  vec3 E = openSky * (0.62 + 0.38 * N.z) * (0.2 + 0.8 * rim) * (0.72 + 0.28 * sun), L = A / PI * (E + sunC * sun * front * (0.45 + 0.55 * rim)) + A * vec3(1.5, 1.35, 0.45) / PI * sunC * sun * through * rim;
  o = show(air(L, V, D)); o.a = a;
}`;
const TREE_D = 'precision highp float; precision highp int;' + TREE_CUT + 'void main() { vec4 t; if (vS.y > 0.5 && cover(t) < 0.5) discard; o = vec4(1.0); }';

export class Green {
  constructor(common, light, phone) { this.common = common; this.light = light; this.phone = phone; this.group = new THREE.Group(); this.group.rotation.x = -Math.PI / 2; this.group.updateMatrixWorld(true); this.grown = { value: new THREE.Vector3(1, 1, 1) }; this.from = null; this.count = 0; }
  async load(openSky) {
    const b = await (await fetch('data/trees.bin')).arrayBuffer(), n = this.count = b.byteLength / 12, s = new Int16Array(b), u = new Uint8Array(b), leaf = { value: leaves(this.phone ? 512 : 1024) }; this.T = { at: new Float32Array(n * 4), how: new Float32Array(n * 4), kind: new Uint8Array(n) }; this.trunks = new Map();
    for (let i = 0; i < n; i++) { const a = i * 6, q = i * 12, x = s[a] / 8, y = s[a + 1] / 8, k = u[q + 6], h = u[q + 7] / 10; this.T.at.set([x, y, s[a + 2] / 64, h], i * 4); this.T.how.set([u[q + 8] / 255 * TAU, u[q + 9] / 255, (i * 0.618034) % 1, u[q + 10]], i * 4); this.T.kind[i] = k; if (k !== BUSH && k !== REED) { const c = (Math.floor(x / 4) + 2000) * 4096 + Math.floor(y / 4) + 2000; (this.trunks.get(c) ?? this.trunks.set(c, []).get(c)).push(x, y, h * 0.03 + 0.22); } }
    this.sets = []; const total = new Array(KINDS).fill(0); for (const k of this.T.kind) total[k]++;
    for (let k = 0; k < KINDS; k++) { const u = { ...this.common, leaf, grown: this.grown, openSky: { value: openSky }, green1: { value: new THREE.Vector3(...GREEN[k][0]) }, green2: { value: new THREE.Vector3(...GREEN[k][1]) } }, look = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TREE_V, fragmentShader: this.light + TREE_F, uniforms: u, defines: k === FRUIT ? { ORCHARD: 1 } : {}, side: THREE.DoubleSide, alphaToCoverage: true }), dark = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TREE_V, fragmentShader: TREE_D, uniforms: u, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 });
      for (let l = 0; l < 3; l++) { if (!total[k]) continue; const g = shape(k, l), at = new THREE.InstancedBufferAttribute(new Float32Array(total[k] * 4), 4), how = new THREE.InstancedBufferAttribute(new Float32Array(total[k] * 4), 4); at.setUsage(THREE.DynamicDrawUsage); how.setUsage(THREE.DynamicDrawUsage); g.setAttribute('at', at); g.setAttribute('how', how); g.instanceCount = 0; const m = new THREE.Mesh(g, look); m.frustumCulled = false; m.renderOrder = 2; this.group.add(m); this.sets.push({ k, l, g, at, how, m, look, dark, n: 0 }); } }
    this.by = []; for (const s of this.sets) (this.by[s.k] ??= [])[s.l] = s;
  }
  all() { if (!this.sets) return; this.from = null; for (const s of this.sets) s.n = 0; const { at: A, how: B, kind: K } = this.T; for (let i = 0; i < this.count; i++) { const q = i * 4, k = K[i]; if (k === BUSH || k === REED || Math.abs(A[q]) > 1600 || Math.abs(A[q + 1]) > 1600) continue; const s = this.by[k][2], n = s.n++ * 4; s.at.array.set(A.subarray(q, q + 4), n); s.how.array.set(B.subarray(q, q + 4), n); } this.send(); }
  sort(at, zoom, force) { // which copies are drawn how finely from here; only after a few steps
    if (!this.sets) return false; const d0 = this.from; if (!force && d0 && Math.abs(d0.x - at.x) + Math.abs(d0.y - at.y) + Math.abs(d0.z - at.z) < 2.5 && Math.abs(d0.zoom - zoom) < 0.08) return false; this.from = { x: at.x, y: at.y, z: at.z, zoom };
    const { at: A, how: B, kind: K } = this.T, scale = (this.phone ? 0.5 : 1) * zoom; for (const s of this.sets) s.n = 0;
    for (let i = 0; i < this.count; i++) { const q = i * 4, d = Math.hypot(A[q] - at.x, A[q + 1] - at.y, A[q + 2] + A[q + 3] * 0.5 - at.z), size = A[q + 3] * scale / d, k = K[i]; if (size < (k === BUSH || k === REED ? 0.0045 : 0.002)) continue; const s = this.by[k][size > 0.16 ? 0 : size > 0.045 ? 1 : 2], n = s.n++ * 4; s.at.array.set(A.subarray(q, q + 4), n); s.how.array.set(B.subarray(q, q + 4), n); }
    this.send(); return true;
  }
  send() { for (const s of this.sets) { s.g.instanceCount = s.n; s.m.visible = s.n > 0; if (s.n) for (const a of [s.at, s.how]) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * 4); a.needsUpdate = true; } } }
  dark(on) { for (const s of this.sets || []) s.m.material = on ? s.dark : s.look; }
  tris() { return (this.sets || []).reduce((a, s) => a + s.n * s.g.index.count / 3, 0); }
  push(p) { // keep a walker out of the trunks
    if (!this.trunks) return; const a = Math.floor(p[0] / 4) + 2000, b = Math.floor(p[1] / 4) + 2000; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = this.trunks.get((a + i) * 4096 + b + j); if (c) for (let k = 0; k < c.length; k += 3) { const x = p[0] - c[k], y = p[1] - c[k + 1], d = Math.hypot(x, y); if (d < c[k + 2]) { const s = c[k + 2] / (d || 1e-3); p[0] = c[k] + (d ? x * s : c[k + 2]); p[1] = c[k + 1] + y * s; } } }
  }
}
