// The city itself: loading, materials, light, shadows, and how much detail is shown where.
// Model space everywhere in the shaders: metres, x east, y north, z up. three.js space is (x, z, -y).
import * as THREE from './lib/three.module.js';
import { MeshoptDecoder as Meshopt } from './lib/meshopt_decoder.mjs';
import { Green } from './green.js';

const RAD = Math.PI / 180, AZ = 78 * RAD, EL = 27 * RAD;
const SUN = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.cos(AZ) * Math.cos(EL), Math.sin(EL));
const BASE_EXPOSURE = 0.55;
export const toThree = ([x, y, z]) => new THREE.Vector3(x, z, -y);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
export const mix = (a, b, t) => a + (b - a) * t;

// Which drawn textures are glazed tile, polished stone or gold: [roughness, reflectance]
const GLOSS = {};
'taza_kari geo_star floral_blue floral_white floral_yellow band band_hammam band_meander band_stars madakhal panel panel_hexagons panel_relief_star plant_blue vase_white vase_yellow tree_orange tree_white cypress amulet flower chevron inscription_white inscription_white_arch inscription_yellow inscription_yellow_v fig_01_elephant_fight fig_28_procession fig_39_camels fig_42_angel_spandrel fig_42_angel_spandrel_m fig_43_tiger_deer'.split(' ').forEach(n => { GLOSS[n] = [0.22, 0.045]; });
Object.assign(GLOSS, { marble: [0.3, 0.04], marble_cartouche: [0.3, 0.04], abri: [0.25, 0.04], dome_gold: [0.4, 0.09] });
const GOLD = new Set(['206,164,74', '214,172,82', '200,160,70']);

// ------------------------------------------------------------------ shaders
const VERT = /* glsl */`
precision highp float; precision highp int;
uniform mat4 modelViewMatrix, projectionMatrix; uniform vec3 O; uniform float Q; uniform vec2 rise;
#ifndef DEPTH
uniform vec4 uvr; in vec4 normal; in vec4 lit; in vec4 extra;
out vec3 vP, vN, vE, vC; out vec2 vU;
#endif
in ivec3 position;
void main() {
  vec3 p = vec3(position) * Q; p.z = rise.x + (p.z + O.z - rise.x) * rise.y - O.z;
#ifndef DEPTH
  vP = p + O; vN = normal.xyz; float r = lit.y * 0.99609, b = lit.z * 0.99609; float l = lit.x + lit.w * 0.00390625; vE = 27.0 * l * l * vec3(r, max(0.0, 1.0 - r - b), b);
  vU = uvr.xy + extra.xy * uvr.zw; vC = extra.rgb;
#endif
  vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
#ifndef DEPTH
  // two surfaces in the same place: the higher rank is drawn in front, back faces behind; the picture itself does not move
  float d = dot(mat3(modelViewMatrix) * normal.xyz, q.xyz), a = max(abs(d), 0.03), s = (d < 0.0 ? floor(normal.w * 7.9375 + 0.5) * 0.004 : -0.002) * (1.0 + a / 40.0); s = min(s / a, 0.5);
  gl_Position.z += projectionMatrix[3][2] * s / (1.0 - s);
#endif
}`;
const LIGHT = /* glsl */`
precision highp float; precision highp sampler2DShadow;
uniform vec3 camP, sunD, sunC; uniform float exposure, fogD; uniform sampler2D skyMap; uniform sampler2DShadow shA, shB; uniform mat4 mA, mB; uniform vec4 shS;
const float PI = 3.14159265;
vec2 skyUV(vec3 d) { return vec2(atan(-d.y, d.x) * 0.15915494 + 0.5, 0.5 - asin(clamp(d.z, -1.0, 1.0)) * 0.31830989); }
vec3 film(vec3 c) { // the same film curve the sky picture was made with
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c * exposure / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(0.41666)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float one(sampler2DShadow s, vec3 c, float x, float y) { return textureLod(s, vec3(c.x + x, c.y + y, c.z), 0.0); }
float nine(sampler2DShadow s, vec3 c, float p) { return (one(s, c, -p, -p) + one(s, c, 0.0, -p) + one(s, c, p, -p) + one(s, c, -p, 0.0) + one(s, c, 0.0, 0.0) + one(s, c, p, 0.0) + one(s, c, -p, p) + one(s, c, 0.0, p) + one(s, c, p, p)) / 9.0; }
float sunlit(vec3 p, vec3 n) { // share of the sun that arrives: a sharp map round the viewer, a wide one for the whole city
  float wide = 1.0; vec3 b = (mB * vec4(p + n * shS.w, 1.0)).xyz; if (all(lessThan(abs(b - 0.5), vec3(0.5)))) wide = nine(shB, b, shS.z);
  vec3 a = (mA * vec4(p + n * shS.y, 1.0)).xyz; float e = max(abs(a.x - 0.5), abs(a.y - 0.5)); if (e >= 0.5 || a.z >= 1.0) return wide;
  return mix(nine(shA, a, shS.x * 0.9), wide, smoothstep(0.44, 0.5, e));
}
vec3 air(vec3 c, vec3 v, float d) { float f = 1.0 - exp(-fogD * fogD * d * d); return f < 0.002 ? c : mix(c, textureLod(skyMap, skyUV(normalize(vec3(v.xy, max(v.z, 0.02)))), 2.5).rgb, f); }
float turf(vec2 p, float D) { float k = 1.0 - smoothstep(4.0, 26.0, D), m = 1.0 - smoothstep(30.0, 190.0, D); return 0.74 + 0.20 * noise(p / 7.0) + m * 0.20 * (noise(p * 1.7) - 0.3) + k * (0.34 * noise(p * vec2(31.0, 17.0)) + 0.30 * noise(p.yx * vec2(67.0, 41.0)) - 0.30); }
vec3 grass(vec2 p, float D, float dry) { float t = turf(p, D); return mix(mix(vec3(0.088, 0.150, 0.028), vec3(0.140, 0.195, 0.046), noise(p / 4.3 + 9.0)), vec3(0.235, 0.205, 0.085), dry) * t; }
vec4 show(vec3 c) { return vec4(encode(film(c)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`;
const FRAG = LIGHT + /* glsl */`
uniform vec3 tint; uniform vec2 gloss;
#ifdef MAP
uniform sampler2D map;
#endif
#ifdef BUMP
uniform sampler2D bump;
#endif
#ifdef HOUSE
uniform sampler2D plaster;
#endif
in vec3 vP, vN, vE, vC; in vec2 vU; out vec4 o;
void main() {
  vec3 V = vP - camP; float D = length(V); V /= D; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 G = N, A = tint;
#ifdef FAR
  A = pow(vC, vec3(2.2));
#endif
#ifdef MAP
  A = texture(map, vU).rgb;
#endif
#ifdef LAWN
  A = grass(vP.xy, D, 0.0);
#endif
#ifdef FAR
  if (N.z > 0.9 && distance(vC, vec3(0.408, 0.518, 0.290)) < 0.03) A = grass(vP.xy, D, 0.0);
#endif
#ifdef HOUSE // plain blocks: a little plaster grain close by, so their size can be read
  vec3 w = abs(N); vec2 q = w.z > 0.7 ? vP.xy : vec2(dot(vP.xy, normalize(vec2(-N.y, N.x) + 1e-5)), vP.z); A *= mix(vec3(1.0), texture(plaster, q / 3.0).rgb / vec3(0.66, 0.56, 0.43), 0.75 * (1.0 - smoothstep(60.0, 260.0, D)));
#endif
#ifdef BUMP
  { vec2 ux = dFdx(vU), uy = dFdy(vU); float h = texture(bump, vU).r; vec2 dH = vec2(texture(bump, vU + ux).r - h, texture(bump, vU + uy).r - h) * 0.011;
    vec3 sx = dFdx(vP), sy = dFdy(vP), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1); N = normalize(abs(det) * N - sign(det) * (dH.x * r1 + dH.y * r2) + 1e-9 * G); }
#endif
  float nl = max(dot(N, sunD), 0.0), s = dot(G, sunD) > 0.0 && nl > 0.0 ? sunlit(vP, G) : 0.0; 
#ifdef HOUSE
  vec3 E = max(vE, vec3(0.42, 0.36, 0.30));
#else
  vec3 E = vE;
#endif
  vec3 L = A / PI * (E + sunC * nl * s);
#ifdef SHINE // glaze, polish, gold
  { vec3 R = reflect(V, N); float nv = max(dot(-V, N), 0.0), F = gloss.y + (1.0 - gloss.y) * pow(1.0 - nv, 5.0) * (1.0 - gloss.x), open = clamp(dot(vE, vec3(0.33)) / 2.3, 0.0, 1.0);
    vec3 around = mix(vE * 0.12, textureLod(skyMap, skyUV(R), gloss.x * 6.0).rgb * 0.6, smoothstep(-0.05, 0.12, R.z) * open * open);
    vec3 H = normalize(sunD - V); float a = gloss.x * gloss.x, nh = max(dot(N, H), 0.0), k = nh * nh * (a * a - 1.0) + 1.0; vec3 spec = around * F + sunC * nl * s * min(a * a / (PI * k * k), 12.0) * F * 0.25;
#ifdef METAL
    L = L * 0.35 + around * tint * 1.6 + sunC * nl * s * tint * min(a * a / (PI * k * k), 6.0) * 0.5;
#else
    L += spec;
#endif
  }
#endif
  o = show(air(L, V, D));
}`;
const GROUND = LIGHT + /* glsl */`
uniform sampler2D groundLight, greenMap; uniform vec4 groundBox, greenBox; uniform vec3 openSky; in vec3 vP, vN, vE, vC; in vec2 vU; out vec4 o;
void main() {
  vec3 V = vP - camP; float D = length(V); V /= D; vec3 N = normalize(vN); if (N.z < 0.0) N = -N; vec2 p = vP.xy, g = (p - groundBox.xy) / groundBox.zw; g.y = 1.0 - g.y;
  vec3 E = openSky; float e = max(abs(g.x - 0.5), abs(g.y - 0.5)); if (e < 0.5) { vec3 t = texture(groundLight, g).rgb; E = mix(t * t * openSky.b * 1.1, openSky, smoothstep(0.47, 0.5, e)); }
  E = max(E, vec3(0.3, 0.26, 0.21)); float near = 1.0 - smoothstep(20.0, 120.0, D), steep = smoothstep(0.25, 0.55, 1.0 - N.z); vec2 b = vec2(dot(p, normalize(vec2(-N.y, N.x) + 1e-5)), vP.z * 1.7);
  float a = 0.82 + 0.16 * noise(p / 90.0) + 0.1 * noise(mix(p / 17.0, b / 9.0, step(0.4, steep))) + 0.07 * noise(mix(p / 3.0, b / 2.1, step(0.4, steep))) + near * (0.09 * noise(mix(p * 2.3, b * 1.9, step(0.4, steep))) + 0.08 * noise(mix(p * 11.0, b * 7.0, step(0.4, steep))) - 0.085);
  vec3 A = vec3(0.503, 0.402, 0.262) * a * mix(vec3(1.0), vec3(0.86, 0.80, 0.74), steep);
  { vec2 h = (p - greenBox.xy) / greenBox.zw; h.y = 1.0 - h.y; float q = smoothstep(0.46, 0.5, max(abs(h.x - 0.5), abs(h.y - 0.5))); vec3 m = texture(greenMap, clamp(h, 0.0, 1.0)).rgb; float wild = clamp(0.1 + 0.9 * noise(p / 210.0) * noise(p / 57.0 + 3.0) + 0.45 * noise(p / 95.0 + 11.0), 0.0, 0.9); m = mix(m, vec3(wild, 1.0, 0.25), q);
    float n = noise(p / 1.9) * 0.5 + noise(p / 0.53 + 5.0) * 0.3 * near + noise(p / 6.1) * 0.35, c = smoothstep(0.0, 0.42, m.r * 1.28 - n * (1.0 - 0.85 * m.b * m.r) + 0.10 * m.b) * (1.0 - 0.7 * steep) * smoothstep(0.02, 0.12, m.r); A = mix(A, grass(p, D, clamp(0.72 - 0.62 * m.b - 0.45 * m.r, 0.0, 0.8)), c * 0.96); E *= m.g; }
  float nl = max(dot(N, sunD), 0.0); vec3 L = A / PI * (E + sunC * nl * sunlit(vP, N)); o = show(air(L, V, D));
}`;
const WATER = LIGHT + /* glsl */`
in vec3 vP, vN, vE, vC; in vec2 vU; out vec4 o;
void main() {
  vec3 V = vP - camP; float D = length(V); V /= D; vec2 p = vP.xy; float k = 1.0 / (1.0 + D / 300.0);
  vec3 N = normalize(vec3((noise(p / 2.3) - 0.5) * 0.16 * k + (noise(p / 19.0) - 0.5) * 0.05, (noise(p / 2.9 + 7.0) - 0.5) * 0.16 * k + (noise(p / 23.0 + 3.0) - 0.5) * 0.05, 1.0)), R = reflect(V, N); R.z = abs(R.z);
  float F = 0.03 + 0.97 * pow(1.0 - max(dot(-V, N), 0.0), 5.0); vec3 deep = vec3(0.055, 0.082, 0.075) * (0.8 + 0.4 * noise(p / 60.0)) * (0.45 + 0.55 * sunlit(vP, vec3(0, 0, 1))), L = mix(deep, textureLod(skyMap, skyUV(normalize(R)), 1.0).rgb, F); o = show(air(L, V, D));
}`;
const SKY_V = /* glsl */`precision highp float; uniform mat4 inv; in vec3 position; out vec3 vD; void main() { vec4 a = inv * vec4(position.xy, 1.0, 1.0); vD = a.xyz; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
const SKY_F = /* glsl */`precision highp float; uniform sampler2D picture; uniform float gain; in vec3 vD; out vec4 o;
void main() { vec3 d = normalize(vD); d = vec3(d.x, -d.z, d.y); vec3 c = textureLod(picture, vec2(atan(-d.y, d.x) * 0.15915494 + 0.5, min(0.998, (0.5 - asin(d.z) * 0.31830989) * 1.777778)), 0.0).rgb; c = c * gain / (1.0 + c * (gain - 1.0)); o = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)), 1.0); }`;

// ------------------------------------------------------------------ loading
const pause = () => new Promise(r => setTimeout(r));
async function unpack(url, onBytes) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  let body = r.body; if (onBytes) body = body.pipeThrough(new TransformStream({ transform(c, out) { onBytes(c.length); out.enqueue(c); } }));
  return new Uint8Array(await new Response(body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
function geometry(bytes, at, part, lo, hi, origin, far) {
  const n = part.v[2], raw = new Uint8Array(n * 24), index = new Uint8Array(part.i[2] * 4);
  Meshopt.decodeVertexBuffer(raw, n, 24, bytes.subarray(at + part.v[0], at + part.v[0] + part.v[1]));
  Meshopt.decodeIndexBuffer(index, part.i[2], 4, bytes.subarray(at + part.i[0], at + part.i[0] + part.i[1]));
  const w = new Uint32Array(raw.buffer), pos = new Int32Array(n * 3), nor = new Uint32Array(n), lit = new Uint32Array(n), ext = new Uint32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 6) { pos[i * 3] = w[k]; pos[i * 3 + 1] = w[k + 1]; pos[i * 3 + 2] = w[k + 2]; nor[i] = w[k + 3]; lit[i] = w[k + 4]; ext[i] = w[k + 5]; }
  const g = new THREE.BufferGeometry(), ix = new Uint32Array(index.buffer);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor.buffer), 4, true)); g.setAttribute('lit', new THREE.BufferAttribute(new Uint8Array(lit.buffer), 4, true));
  g.setAttribute('extra', far ? new THREE.BufferAttribute(new Uint8Array(ext.buffer), 4, true) : new THREE.BufferAttribute(new Uint16Array(ext.buffer), 2, true)); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(ix) : ix, 1));
  const box = new THREE.Box3(new THREE.Vector3(...lo).sub(origin), new THREE.Vector3(...hi).sub(origin)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = null; }); // the graphics card has its own copy
  return g;
}

// ------------------------------------------------------------------ the world
export class World {
  constructor(canvas, { phone = false, shadow } = {}) {
    this.phone = phone; this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || a.z - b.z); r.info.autoReset = false; r.toneMapping = THREE.NoToneMapping;
    this.scene = new THREE.Scene(); this.root = new THREE.Group(); this.root.rotation.x = -Math.PI / 2; this.root.updateMatrixWorld(true); this.scene.add(this.root);
    this.cam = new THREE.PerspectiveCamera(50, 1, 0.5, 16000); this.cam.rotation.order = 'YXZ';
    this.maxSide = r.capabilities.maxTextureSize; const n = Math.min(shadow || (phone ? 2048 : 4096), this.maxSide);
    const target = (w, h) => { const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, depthTexture: d, generateMipmaps: false }); };
    this.sharp = { rt: target(n, n), cam: new THREE.OrthographicCamera(), dirty: true, on: false }; this.wide = { rt: target(n, n), cam: new THREE.OrthographicCamera(), dirty: true };
    this.common = { camP: { value: new THREE.Vector3() }, sunD: { value: SUN }, sunC: { value: new THREE.Vector3(1, 0.6239, 0.3467).multiplyScalar(4.4) }, exposure: { value: BASE_EXPOSURE }, fogD: { value: 0.00022 }, skyMap: { value: null }, shA: { value: this.sharp.rt.depthTexture }, shB: { value: this.wide.rt.depthTexture }, mA: { value: new THREE.Matrix4().makeScale(0, 0, 0).setPosition(9, 9, 9) }, mB: { value: new THREE.Matrix4() }, shS: { value: new THREE.Vector4(1 / n, 0.02, 1 / n, 0.5) } };
    this.depth = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: '#define DEPTH\n' + VERT, fragmentShader: 'precision mediump float; out vec4 o; void main() { o = vec4(1.0); }', uniforms: { O: { value: null }, Q: { value: 1 }, rise: { value: null } }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 });
    this.green = new Green(this.common, LIGHT, phone); this.scene.add(this.green.group); this.chunks = []; this.flat = []; this.tex = new Map(); this.queue = []; this.busy = 0; this.year = 1680; this.reach = phone ? 150 : 420; this.budget = phone ? 1.1e6 : 9e6; this.stale = true; this.wanted = new Set(); this.onDetail = () => {};
  }
  material(frag, defines, uniforms) { return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, defines, uniforms: { ...this.common, ...uniforms }, side: THREE.DoubleSide }); }
  mesh(g, m, chunk, scale) { const o = new THREE.Mesh(g, m), c = chunk; m.uniforms.O = { value: c.O }; m.uniforms.Q = { value: scale }; m.uniforms.rise = c.rise; m.uniforms.uvr ??= { value: new THREE.Vector4(0, 0, 1, 1) }; o.position.copy(c.O); o.matrixAutoUpdate = false; o.updateMatrix(); this.root.add(o); o.updateMatrixWorld(true);
    o.onBeforeRender = (a, b, d, e, mat) => { if (mat === this.depth) { mat.uniforms.O.value = c.O; mat.uniforms.Q.value = scale; mat.uniforms.rise.value = c.rise.value; mat.uniformsNeedUpdate = true; } }; return o; }

  // -------- first load: sky, ground, every building in its light form, plain houses
  async load(onProgress) {
    await Meshopt.ready; const J = await (await fetch('data/city.json')).json(); let got = 0; const all = J.bytes; this.info = J;
    const [bytes] = await Promise.all([unpack('data/city.bin', n => { got += n; onProgress?.(clamp(got / all)); }), this.sky(), this.picture('ground', 'data/ground.jpg', false).then(t => { this.groundTex = t; }), this.texture('plaster_out.jpg').then(t => { this.plaster = t; }), this.picture('green', 'data/green.jpg', false).then(t => { this.greenTex = t; t.minFilter = THREE.LinearMipmapLinearFilter; }), this.green.load(new THREE.Vector3(...J.openSky))]);
    const openSky = new THREE.Vector3(...J.openSky), B = J.groundBox;
    for (const it of J.items) {
      const origin = new THREE.Vector3(...it.o), c = { id: it.id, key: it.key, year: J.years[it.key] || 0, until: it.until || 0, lo: it.lo, hi: it.hi, box: new THREE.Box3(new THREE.Vector3(...it.lo), new THREE.Vector3(...it.hi)), O: origin, rise: { value: new THREE.Vector2(it.lo[2], 1) }, parts: it.near, tri: it.tri || 0, near: null, state: 0 };
      const g = geometry(bytes, it.at, it.far, it.lo, it.hi, origin, true);
      c.far = this.mesh(g, it.kind === 'ground' ? this.material(GROUND, {}, { groundLight: { value: this.groundTex }, greenMap: { value: this.greenTex }, greenBox: { value: new THREE.Vector4(-1400, -1100, 2800, 2600) }, groundBox: { value: new THREE.Vector4(B[0], B[1], B[2] - B[0], B[3] - B[1]) }, openSky: { value: openSky } }) : it.kind === 'water' ? this.material(WATER, {}, {}) : this.material(FRAG, it.kind === 'houses' ? { FAR: 1, HOUSE: 1 } : { FAR: 1 }, { tint: { value: new THREE.Vector3(1, 1, 1) }, gloss: { value: new THREE.Vector2(1, 0) }, plaster: { value: this.plaster } }), c, 1 / 64);
      c.kind = it.kind; c.casts = it.kind === 'building' || it.kind === 'houses'; this.chunks.push(c); await pause();
    }
    this.fitWide(); this.setYear(1680, true); this.renderer.setRenderTarget(this.sharp.rt); this.renderer.clear(); this.renderer.setRenderTarget(null);
  }
  async sky() {
    const h = new Uint16Array(await (await fetch('data/sky.bin')).arrayBuffer()), levels = [{ data: h, width: 256, height: 128 }]; let f = Float32Array.from(h, THREE.DataUtils.fromHalfFloat), w = 256, k = 128;
    while (w > 1) { const W = w >> 1, K = Math.max(1, k >> 1), d = new Float32Array(W * K * 4); for (let y = 0; y < K; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) d[(y * W + x) * 4 + c] = (f[(y * 2 * w + x * 2) * 4 + c] + f[(y * 2 * w + x * 2 + 1) * 4 + c] + f[((Math.min(k - 1, y * 2 + 1)) * w + x * 2) * 4 + c] + f[((Math.min(k - 1, y * 2 + 1)) * w + x * 2 + 1) * 4 + c]) / 4; levels.push({ data: Uint16Array.from(d, THREE.DataUtils.toHalfFloat), width: W, height: K }); f = d; w = W; k = K; }
    const t = new THREE.DataTexture(h, 256, 128, THREE.RGBAFormat, THREE.HalfFloatType); t.mipmaps = levels; t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; this.common.skyMap.value = t;
    const p = await this.picture('sky', 'data/sky.jpg', true); p.wrapS = THREE.RepeatWrapping; p.minFilter = THREE.LinearFilter; p.generateMipmaps = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.dome = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SKY_V, fragmentShader: SKY_F, uniforms: { picture: { value: p }, gain: { value: 1 }, inv: { value: new THREE.Matrix4() } }, depthWrite: false })); this.dome.frustumCulled = false; this.dome.renderOrder = 9; this.scene.add(this.dome);
  }
  async picture(name, url, colour, half = false) {
    const blob = await (await fetch(url)).blob(); let b = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (half && b.width > 600) { const s = await createImageBitmap(b, { resizeWidth: b.width >> 1, resizeHeight: b.height >> 1, resizeQuality: 'high' }); b.close(); b = s; }
    const t = new THREE.Texture(b); t.name = name; t.flipY = false; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t;
  }
  texture(file, colour = true) { // your drawn textures, at their original size (half size on phones)
    if (!this.tex.has(file)) this.tex.set(file, this.picture(file, 'tex/' + file, colour, this.phone).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(this.phone ? 4 : 12, this.renderer.capabilities.getMaxAnisotropy()); t.minFilter = THREE.LinearMipmapLinearFilter; return t; }));
    return this.tex.get(file);
  }

  // -------- full detail, loaded when it is close or next on the tour
  async detail(c) {
    c.state = 1;
    try {
      const textures = [...new Set(c.parts.parts.filter(p => p.m[1] !== ':').flatMap(p => p.b ? [p.m, p.m.replace('.jpg', '_bump.jpg')] : [p.m]))]; const [bytes] = await Promise.all([unpack(`data/${c.id}.near.bin`), ...textures.map(t => this.texture(t, !t.endsWith('_bump.jpg')))]);
      const list = [];
      for (const p of c.parts.parts) {
        const plain = p.m[1] === ':', name = plain ? '' : p.m.slice(0, -4), rgb = plain ? p.m.slice(2) : '', metal = GOLD.has(rgb) || name === 'dome_gold', gl = metal ? [0.35, 0.5] : GLOSS[name], u = { tint: { value: plain || metal ? new THREE.Vector3(...new THREE.Color().setRGB(...(rgb || '206,164,74').split(',').map(v => v / 255), THREE.SRGBColorSpace)) : new THREE.Vector3(1, 1, 1) }, gloss: { value: new THREE.Vector2(...(gl || [1, 0])) }, uvr: { value: new THREE.Vector4(...p.uv) } }, d = {};
        if (!plain) { d.MAP = 1; u.map = { value: await this.texture(p.m) }; } if (p.b) { d.BUMP = 1; u.bump = { value: await this.texture(p.m.replace('.jpg', '_bump.jpg'), false) }; } if (gl) d.SHINE = 1; if (rgb === '104,132,74') d.LAWN = 1; if (metal) d.METAL = 1;
        const o = this.mesh(geometry(bytes, 0, p, c.lo, c.hi, c.O, false), this.material(FRAG, d, u), c, 1 / 2048); o.visible = false; list.push(o); await pause();
      }
      for (const o of list) this.renderer.initTexture && ['map', 'bump'].forEach(k => o.material.uniforms[k] && this.renderer.initTexture(o.material.uniforms[k].value));
      c.near = list; c.state = 2; c.used = performance.now(); this.sharp.dirty = this.stale = true; this.onDetail(c);
    } catch (e) { c.state = 3; console.error(e); }
  }
  drop(c) { for (const o of c.near) { o.geometry.dispose(); o.material.dispose(); this.root.remove(o); } c.near = null; c.state = 0; }
  want(keys) { this.wanted = new Set(keys); }
  manage() { // what to fetch next, what to let go
    const at = this.modelCam(), zoom = Math.tan(28.5 * RAD) / Math.tan(this.cam.fov * RAD / 2), near = c => c.box.distanceToPoint(at); let held = 0; const open = [];
    for (const c of this.chunks) { if (!c.parts) continue; c.d = near(c) / Math.max(0.8, zoom); if (c.state === 2) held += c.tri; if (c.state === 0 && (c.d < this.reach || this.wanted.has(c.key))) open.push(c); }
    open.sort((a, b) => (this.wanted.has(b.key) - this.wanted.has(a.key)) || a.d - b.d); while (this.busy < 3 && open.length) { const c = open.shift(); if (held + c.tri > this.budget && c.d > this.reach * 0.4 && !this.wanted.has(c.key)) continue; this.busy++; this.detail(c).finally(() => { this.busy--; this.stale = true; }); }
    if (held > this.budget) for (const c of this.chunks.filter(c => c.state === 2 && c.d > this.reach && !this.wanted.has(c.key)).sort((a, b) => b.d - a.d)) { if (held < this.budget * 0.8) break; held -= c.tri; this.drop(c); }
  }
  ready(key) { return this.chunks.every(c => c.key !== key || !c.parts || c.state >= 2); }
  modelCam() { const p = this.cam.position; return new THREE.Vector3(p.x, -p.z, p.y); }

  // -------- time: each building rises as its date is reached
  setYear(y, force) {
    if (!force && Math.abs(y - this.year) < 0.01) return; this.year = y; let moved = false;
    for (const c of this.chunks) { const g = c.until ? (y < c.until - 1.5 ? 1 : 0) : c.year ? smooth(c.year - 3, c.year, y) : 1; if (g !== c.g) { c.g = g; c.rise.value.y = Math.max(g, 0.002); if (c.until) c.rise.value.y = 1; moved = true; } }
    if (this.info) { const at = k => this.info.years[k] ? smooth(this.info.years[k] - 1.5, this.info.years[k] + 1, y) : 1; this.green.grown.value.set(at('jahangir'), at('sj_quad'), at('unknown_courts')); }
    if (moved || force) this.wide.dirty = this.sharp.dirty = this.stale = true;
  }

  // -------- shadows
  lightCam(cam, centre, r, h) { const s = toThree([SUN.x, SUN.y, SUN.z]); cam.position.copy(centre).addScaledVector(s, 700); cam.up.set(0, 1, 0); cam.lookAt(centre); cam.left = -r; cam.right = r; cam.top = h; cam.bottom = -h; cam.near = 1; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
  matrix(cam, out) { out.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(this.root.matrixWorld); }
  fitWide() { const c = this.wide.cam; this.lightCam(c, toThree([70, 20, 10]), 1, 1); const v = new THREE.Vector3(); let r = 0, h = 0, f = 0; for (const k of this.chunks) if (k.casts) for (let i = 0; i < 8; i++) { v.copy(toThree([i & 1 ? k.hi[0] : k.lo[0], i & 2 ? k.hi[1] : k.lo[1], i & 4 ? k.hi[2] : k.lo[2]])).applyMatrix4(c.matrixWorldInverse); r = Math.max(r, Math.abs(v.x)); h = Math.max(h, Math.abs(v.y)); f = Math.max(f, Math.abs(v.z + 700)); }
    this.lightCam(c, toThree([70, 20, 10]), r + 5, h + 5); c.near = 700 - f - 20; c.far = 700 + f + 20; c.updateProjectionMatrix(); this.matrix(c, this.common.mB.value); this.common.shS.value.w = 2.2 * (r * 2) / this.wide.rt.width; }
  focus(point, radius) { // the sharp shadow map follows the viewer
    const s = this.sharp, r = radius; if (s.on && s.at.distanceTo(point) < r * 0.02 && s.r === r) return; const n = s.rt.width, px = 2 * r / n; s.on = true; s.at = point.clone(); s.r = r; this.lightCam(s.cam, point, r, r);
    const v = point.clone().applyMatrix4(s.cam.matrixWorldInverse); s.cam.position.add(new THREE.Vector3(v.x % px, v.y % px, 0).transformDirection(s.cam.matrixWorld).multiplyScalar(Math.hypot(v.x % px, v.y % px))); s.cam.updateMatrixWorld(true); this.matrix(s.cam, this.common.mA.value); this.common.shS.value.y = 1.6 * px; s.dirty = this.stale = true;
  }
  show(mode, sharpBox) { const at = this.modelCam(), zoom = Math.tan(28.5 * RAD) / Math.tan(this.cam.fov * RAD / 2); for (const c of this.chunks) { const on = c.g > 0.001 && (mode === 'view' || c.casts), full = on && c.near && mode !== 'wide' && (mode === 'sharp' ? c.box.distanceToPoint(at) < this.reach : c.box.distanceToPoint(at) / Math.max(0.8, zoom) < this.reach); c.far.visible = on && !full; if (c.near) for (const o of c.near) o.visible = !!full; if (mode === 'view') c.full = !!full; } }
  shadow(s, mode) { const r = this.renderer; this.show(mode); this.dome.visible = false; this.scene.overrideMaterial = this.depth; r.setRenderTarget(s.rt); r.clear(); this.green.group.visible = false; r.render(this.scene, s.cam); this.scene.overrideMaterial = null; const g = this.green; g.group.visible = true; this.root.visible = false; if (mode === 'wide') g.all(); g.dark(true); r.autoClear = false; r.render(this.scene, s.cam); r.autoClear = true; g.dark(false); this.root.visible = true; r.setRenderTarget(null); this.dome.visible = true; s.dirty = false; }

  render(exposure = 1) {
    const r = this.renderer; r.info.reset(); this.common.exposure.value = BASE_EXPOSURE * exposure; this.dome.material.uniforms.gain.value = exposure; this.common.camP.value.copy(this.modelCam());
    const zoom = Math.tan(28.5 * RAD) / Math.tan(this.cam.fov * RAD / 2), wide = this.wide.dirty; if (wide) this.shadow(this.wide, 'wide'); if (this.green.sort(this.modelCam(), zoom, wide) && this.sharp.on) this.sharp.dirty = true; if (this.sharp.dirty && this.sharp.on) this.shadow(this.sharp, 'sharp');
    this.show('view'); const c = this.cam, q = this.dome.material.uniforms.inv.value.copy(c.projectionMatrixInverse), m = new THREE.Matrix4().extractRotation(c.matrixWorld); q.premultiply(m);
    if (c.near < 0.4) { // standing close to things: the far part first, then the last few metres, so that thin details far away do not flicker
      const { near, far } = c, split = 7, part = (a, b) => { c.near = a; c.far = b; c.updateProjectionMatrix(); r.render(this.scene, c); }; r.autoClear = false; r.clear(); part(split, far); r.clearDepth(); this.dome.visible = false; part(near, split * 1.02); this.dome.visible = true; r.autoClear = true; c.near = near; c.far = far; c.updateProjectionMatrix();
    } else r.render(this.scene, c);
    this.stale = false;
  }
  size(w, h, ratio) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.stale = true; }
}
