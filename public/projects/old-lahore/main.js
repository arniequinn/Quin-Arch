// The tour: fixed views in date order, a flight over the plan between them, text boxes, timeline, lists, walking.
import { World, toThree, clamp, smooth, mix } from './world.js';
import { Walk, GATES } from './walk.js';
import * as THREE from './lib/three.module.js';

const $ = (s, e = document) => e.querySelector(s), RAD = Math.PI / 180, query = new URLSearchParams(location.search), TEST = query.has('test');
const touch = matchMedia('(pointer: coarse)').matches, phone = query.has('phone') || (touch && Math.min(screen.width, screen.height) < 600), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const REIGNS = [['Before Akbar', 'to 1556', 1526], ['Akbar', '1556–1605', 1605.5], ['Jahangir', '1605–1627', 1627.5], ['Shah Jahan', '1628–1658', 1658.5], ['Aurangzeb', '1658–1680', 9999]], reignOf = y => REIGNS.findIndex(r => y <= r[2]);
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k !== null && k !== undefined)); return e; };
const link = ([text, url]) => url ? make('a', { href: url, target: '_blank', rel: 'noopener', textContent: text }) : document.createTextNode(text);

let world, walk = null, stops = [], lost = {}, gates = [], signs = [], signsAt = 0, at = 0, flight = null, mode = 'tour', year = 1680, arrived = 0, open = -1, reading = !phone && innerWidth > 1100, hovering = false;
const look = [0, 0], hover = [0, 0], turned = [0, 0], held = new Set(), pinEls = [];

// ------------------------------------------------------------------ stops
function pose(v) { const p = toThree(v.at), t = toThree(v.to), d = t.clone().sub(p), far = d.length(); d.normalize(); return { p, t, d, far, yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y), fov: 2 * Math.atan(12 / v.lens), ev: v.ev || 1, near: v.near || 0.5 }; }
function build(places) {
  lost = places.lost; gates = places.gates || [];
  const cover = { at: [1180, -1010, 560], to: [34, -165, 0], lens: 25.5, near: 20 }, last = { at: [-1120, 1290, 520], to: [-137, 393, 0], lens: 25, near: 20 };
  stops.push({ ...pose(cover), kind: 'cover', key: '', year: 1680, name: 'Old Lahore', line: 'How the emperors shaped the city, up to about 1680.', pins: [] });
  for (const w of places.works) w.views.forEach((v, j) => stops.push({ ...pose(v), kind: v.inside ? 'inside' : 'outside', key: w.key, year: w.year, work: w, view: j, name: w.name, line: v.inside ? v.name : [w.sub, w.views[0].pins[0].d].filter(Boolean).join('. '), pins: v.pins, path: v.path }));
  stops.push({ ...pose(last), kind: 'cover', key: '', year: 1680, name: 'Lahore, 1680', line: 'The city as far as the sources go. The plain houses are inferred.', pins: [] });
}
const outside = n => { while (stops[n].kind === 'inside') n--; return n; };

// ------------------------------------------------------------------ moving between stops
function go(n, quick) {
  if (mode !== 'tour' || n < 0 || n >= stops.length || (flight && !quick)) return; if (n === at && !flight) return;
  const A = stops[at], B = stops[n], same = A.work && A.work === B.work; closeSheet(); setOpen(-1);
  if (calm) flight = { type: 'cut', n, u: 0, d: 0.9 };
  else if (same) { const fwd = Math.abs(n - at) === 1 && (n > at ? B : A), path = fwd && fwd.path; flight = path ? { type: 'path', n, u: 0, ...track(A, B, n > at ? path : [...path].reverse()) } : { type: 'cut', n, u: 0, d: 0.9 }; }
  else { const a = stops[outside(at)], b = stops[outside(n)], far = Math.hypot(a.t.x - b.t.x, a.t.z - b.t.z); flight = { type: 'fly', n, u: 0, a, b, far, d: 3.3 + Math.min(1.7, far / 800), h: clamp(far * 1.75, 430, 1750), turn: wrap(b.yaw - a.yaw), from: A !== a, to: B !== b }; }
  world.want([B.key, stops[Math.min(n + 1, stops.length - 1)].key]); turned[0] = wrap(turned[0]); flight.turned = [...turned]; paint();
}
const wrap = a => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
function track(A, B, pts) { // an indoor walk along the path through the door
  const curve = new THREE.CatmullRomCurve3([A.p, ...pts.map(toThree), B.p], false, 'centripetal'), len = curve.getLength(); curve.arcLengthDivisions = Math.min(400, Math.ceil(len * 4)); curve.updateArcLengths(); return { curve, len, d: clamp(len / 7, 2.4, 6.5), A, B };
}
const now = { P: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 1, ev: 1, near: 0.5, plan: 0, fade: 0, loose: 1 };
function place() { // where the camera is at this moment
  const S = stops[at]; Object.assign(now, { yaw: S.yaw, pitch: S.pitch, fov: S.fov, ev: S.ev, near: S.near, plan: 0, fade: 0, loose: 1 }); now.P.copy(S.p); let y = S.year;
  if (flight) {
    const { u, type, n } = flight, B = stops[n];
    if (type === 'cut') { const s = u < 0.5 ? S : B; Object.assign(now, { yaw: s.yaw, pitch: s.pitch, fov: s.fov, ev: s.ev, near: s.near, fade: smooth(0, 0.42, u) * (1 - smooth(0.58, 1, u)), loose: 0 }); now.P.copy(s.p); y = s.year; }
    else if (type === 'path') {
      const { curve, len, A } = flight, k = smooth(0, 1, u), e = 0.5 * u + 0.5 * k; curve.getPointAt(clamp(e), now.P); const ahead = curve.getPointAt(clamp(e + 3 / len)), d = ahead.sub(now.P), run = Math.hypot(d.x, d.z), ty = run > 0.05 ? Math.atan2(-d.x, -d.z) : B.yaw, tp = run > 0.05 ? clamp(Math.atan2(d.y, run), -0.5, 0.35) * 0.6 : 0, out = smooth(0, 0.28, u), into = smooth(0.66, 1, u);
      let yaw = A.yaw + wrap(ty - A.yaw) * out; yaw += wrap(B.yaw - yaw) * into; Object.assign(now, { yaw, pitch: mix(mix(A.pitch, tp, out), B.pitch, into), fov: mix(A.fov, B.fov, smooth(0.1, 0.9, u)), ev: Math.exp(mix(Math.log(A.ev), Math.log(B.ev), smooth(0.25, 0.85, u))), near: 0.08, loose: 1 - out * (1 - into) });
    } else {
      const { a, b, h, turn } = flight, up = smooth(0, 0.44, u), dn = smooth(0.56, 1, u), sl = smooth(0.16, 0.84, u), mx = mix(a.t.x, b.t.x, sl), mz = mix(a.t.z, b.t.z, sl); now.plan = up * (1 - dn);
      now.P.set(mix(mix(a.p.x, mx, up ** 1.5), b.p.x, 1 - (1 - dn) ** 1.5), mix(mix(a.p.y, h, up), b.p.y, dn), mix(mix(a.p.z, mz, up ** 1.5), b.p.z, 1 - (1 - dn) ** 1.5));
      now.yaw = a.yaw + turn * smooth(0.08, 0.92, u); now.pitch = mix(mix(a.pitch, -Math.PI / 2, smooth(0, 0.27, u)), b.pitch, smooth(0.74, 1, u)); now.fov = mix(mix(a.fov, 44 * RAD, up), b.fov, dn); now.ev = mix(mix(a.ev, 1, up), b.ev, dn); now.near = Math.max(mix(a.near, b.near, dn), (now.P.y - 30) * 0.05);
      y = mix(a.year, b.year, smooth(0.3, 0.95, u)); now.loose = 1 - now.plan; if (flight.from) now.fade = 1 - smooth(0.02, 0.16, u); if (flight.to) now.fade = Math.max(now.fade, smooth(0.86, 0.98, u));
    }
  }
  year = y; world.setYear(y);
}
function aim() {
  const c = world.cam, wide = innerWidth / innerHeight, side = Math.tan(now.fov / 2), v = wide >= 1 ? 2 * Math.atan(side) : Math.min(84 * RAD, 2 * Math.atan(side / wide)), fov = v / RAD; if (Math.abs(c.fov - fov) > 1e-4 || c.near !== now.near) { c.fov = fov; c.near = now.near; c.updateProjectionMatrix(); }
  c.position.copy(now.P); c.rotation.set(clamp(now.pitch + look[1] * now.loose, -Math.PI / 2, 1.45), now.yaw + look[0] * now.loose, 0); c.updateMatrixWorld(true);
  const S = flight && flight.u > 0.5 ? stops[flight.n] : stops[at]; if (S.kind !== 'cover' && !(flight && flight.type === 'fly' && now.plan > 0.5)) { const r = S.kind === 'inside' ? 34 : clamp(S.far * 1.15, 42, 170); world.focus(S.p.clone().addScaledVector(S.d, S.kind === 'inside' ? 6 : Math.min(S.far, r * 0.75)), r); }
}

// ------------------------------------------------------------------ words
const title = $('#title'), pinBox = $('#pins'), time = $('#time'), hint = $('#hint'), sheet = $('#sheet'), fade = $('#fade'); let painted = '';
function paint() { // title, timeline, buttons for the current stop
  const n = flight ? flight.n : at, S = stops[n], key = n + mode; if (painted === key) return; painted = key; document.body.classList.toggle('cover', S.kind === 'cover' && mode === 'tour');
  if (mode === 'tour') { $('h1', title).textContent = S.name; $('p', title).textContent = S.line; }
  const r = S.kind === 'cover' ? -1 : reignOf(S.year); [...time.children].forEach((e, i) => { e.classList.toggle('on', i === r); e.style.setProperty('--done', S.kind === 'cover' ? (n ? 1 : 0) : i < r ? 1 : i > r ? 0 : 1); e.querySelectorAll('ol button').forEach(b => { const k = +b.dataset.stop; b.className = k === outside(n) ? 'now' : k < n ? 'past' : ''; }); });
  $('#b-prev').disabled = n === 0; $('#b-next').disabled = n === stops.length - 1; hint.textContent = n === 0 ? (touch ? 'Swipe up to begin' : 'Scroll to begin') : n === 1 ? (touch ? 'Drag to look around. Swipe up to go on' : 'Move the mouse or drag to look around. Scroll to go on') : S.kind === 'inside' && n < 4 ? 'Drag to look up at the ceiling' : ''; try { history.replaceState(null, '', '#' + (S.key ? S.key + (S.view ? '-' + S.view : '') : '')); } catch { /* not allowed in some frames */ }
}
function counter() { const r = reignOf(year), t = flight && stops[at].year !== stops[flight.n].year; if (!t) { [...time.children].forEach((c, i) => { $('.who span', c).textContent = REIGNS[i][1]; }); return; } [...time.children].forEach((c, i) => { c.classList.toggle('on', i === r); $('.who span', c).textContent = i === r ? Math.round(year) : REIGNS[i][1]; }); }
function box(p) {
  const e = make('section', { className: 'box' }); e.setAttribute('aria-label', p.t); const shut = make('button', { type: 'button', className: 'shut', innerHTML: CROSS, onclick: () => { reading = false; setOpen(-1); } }); shut.setAttribute('aria-label', 'Close'); e.append(shut, make('h2', { textContent: p.t }));
  if (p.d) { e.append(make('p', { className: 'when', textContent: p.d })); const row = (k, v, none) => [make('dt', { textContent: k }), make('dd', v ? { textContent: v } : { className: 'gap', textContent: none })]; e.append(make('dl', {}, ...row('How certain', p.sure, 'Not known'), ...row('Built by', p.by, 'Not recorded'), ...row('Why', p.why, 'Not recorded in the sources read'), ...row('This model', p.m, ''))); } else e.append(make('p', { className: 'plain', textContent: p.x }));
  if (p.s && p.s.length) e.append(make('h3', { textContent: p.s.length > 1 ? 'Sources' : 'Source' }), make('ul', {}, ...p.s.map(s => make('li', {}, link(s))))); return e;
}
function setPins(list) { pinBox.replaceChildren(); pinEls.length = 0; list.forEach((p, i) => { const b = make('button', { type: 'button', textContent: p.t, onclick: () => { reading = true; setOpen(open === i ? -1 : i); } }), e = make('div', { className: 'pin' }, b); b.setAttribute('aria-expanded', 'false'); pinBox.append(e); pinEls.push({ e, b, v: toThree(p.at), p, box: null }); }); }
function setOpen(i) { open = i; for (const [k, q] of pinEls.entries()) { q.b.setAttribute('aria-expanded', String(k === i)); if (k === i && !q.box) { q.box = box(q.p); pinBox.append(q.box); } else if (k !== i && q.box) { q.box.remove(); q.box = null; } } if (i >= 0) placePins(); hovering = false; }
const Q = new THREE.Vector3();
function placePins() {
  const W = innerWidth, H = innerHeight, show = !flight, low = title.getBoundingClientRect().top; if (mode === 'walk') readSigns();
  for (const [i, q] of pinEls.entries()) { Q.copy(q.v).project(world.cam); const ok = show && Q.z < 1 && Math.abs(Q.x) < 1 && Math.abs(Q.y) < 1 && (mode === 'tour' || q.on || i === open), x = (Q.x + 1) * W / 2, y = (1 - Q.y) * H / 2; q.e.style.opacity = ok ? mode === 'walk' ? q.fade ?? 1 : smooth(0, 0.4, arrived) : 0; q.b.style.visibility = ok && i !== open ? '' : 'hidden'; if (ok) { q.e.style.transform = `translate(${x}px,${y}px)`; q.e.classList.toggle('left', x > W * 0.62); }
    if (q.box && W > 760) { const w = q.box.offsetWidth, h = q.box.offsetHeight, right = (ok ? x : q.x ?? W / 2) < W * 0.5, X = clamp((ok ? x : q.x ?? W / 2) + (right ? 26 : -26 - w), 20, W - w - 20), Y = clamp((ok ? y : q.y ?? H / 3) - 40, 74, Math.max(74, (X < title.getBoundingClientRect().right ? low : H - 130) - h - 14)); q.box.style.left = X + 'px'; q.box.style.top = Y + 'px'; q.box.style.opacity = show ? 1 : 0; if (ok) { q.x = x; q.y = y; } } }
}
function readSigns() { // which names to show while walking: the nearest few, with their distance
  const t = performance.now(); if (t - signsAt < 250) return; signsAt = t; const at3 = world.modelCam(), near = pinEls.map(q => { const a = q.p.at; return { q, d: Math.hypot(a[0] - at3.x, a[1] - at3.y) - (q.p.size || 0) }; }).sort((a, b) => a.d - b.d), taken = []; let n = 0;
  for (const { q, d } of near) { Q.copy(q.v).project(world.cam); q.on = d > 14 && d < 420 && Q.z < 1 && Math.abs(Q.x) < 0.98 && n < 5; const sx = Q.x * innerWidth / 2, sy = Q.y * innerHeight / 2; if (q.on && taken.some(([a, b]) => Math.abs(a - sx) < 210 && Math.abs(b - sy) < 26)) q.on = false; /* the nearer name wins */ if (q.on) { n++; taken.push([sx, sy]); q.fade = 1 - 0.55 * smooth(120, 420, d); const m = `${q.p.t}, ${d < 95 ? Math.round(d / 5) * 5 : Math.round(d / 10) * 10} m`; if (q.b.textContent !== m) q.b.textContent = m; } }
}
function timeline() {
  const tip = make('div', { id: 'tip' }); document.body.append(tip);
  REIGNS.forEach(([name, years], r) => { const mine = stops.map((s, i) => [s, i]).filter(([s]) => s.kind === 'outside' && reignOf(s.year) === r), who = make('button', { type: 'button', className: 'who', onclick: () => go(mine[0][1]) }, name, make('span', { textContent: years })), ol = make('ol', {}, ...mine.map(([s, i]) => { const b = make('button', { type: 'button', onclick: () => go(i) }); b.dataset.stop = i; b.setAttribute('aria-label', s.name); b.onpointerenter = () => { const a = b.getBoundingClientRect(); tip.textContent = s.name; tip.style.left = Math.min(a.left, innerWidth - tip.offsetWidth - 12) + 'px'; tip.style.top = a.top + 'px'; tip.style.opacity = 1; }; b.onpointerleave = () => { tip.style.opacity = 0; }; return make('li', {}, b); })); who.setAttribute('aria-label', `${name}, ${years}`); time.append(make('div', {}, who, ol)); });
}

// ------------------------------------------------------------------ lists
function closeSheet() { if (sheet.hidden) return; sheet.hidden = true; for (const b of ['#b-places', '#b-about']) $(b).setAttribute('aria-expanded', 'false'); }
function openSheet(id, fill) { const was = $(id).getAttribute('aria-expanded') === 'true'; closeSheet(); if (was) return; const body = $('div', sheet); body.replaceChildren(); fill(body); sheet.hidden = false; sheet.scrollTop = 0; $(id).setAttribute('aria-expanded', 'true'); sheet.focus({ preventScroll: true }); }
function placesList(e) {
  e.append(make('h2', { textContent: 'Places' }));
  REIGNS.forEach(([name, years], r) => { e.append(make('h3', {}, name, make('span', { textContent: years }))); const ul = make('ul'); stops.forEach((s, i) => { if (s.kind !== 'outside' || reignOf(s.year) !== r) return; const jump = k => () => { if (mode === 'walk') leaveWalk(); closeSheet(); go(k); }, li = make('li', {}, make('button', { type: 'button', onclick: jump(i) }, s.name, make('span', { textContent: s.pins[0].d }))), rooms = make('div', { className: 'rooms' }); for (let k = i + 1; stops[k].kind === 'inside'; k++) rooms.append(make('button', { type: 'button', textContent: 'Inside: ' + stops[k].line, onclick: jump(k) })); if (rooms.children.length) li.append(rooms); ul.append(li); }); e.append(ul);
    const gone = lost[name]; if (gone && gone.length) { const p = make('p', { className: 'lost' }, 'Also built, not in this model: '); gone.forEach(([t, u], i) => p.append(link([t, u]), i < gone.length - 1 ? '; ' : '.')); e.append(p); } });
}
function aboutText(e) {
  const P = (...k) => make('p', {}, ...k), A = (t, u) => link([t, u]);
  e.append(make('h2', { textContent: 'About this model' }), P('A passion project by Arslan Qaiser, ', make('a', { href: '/projects/#passion-projects', textContent: 'Quintessential Architecture' }), '.'), P('The walled city of Lahore up to about 1680, built in Rhino from survey plans, old photographs and books. Each building rises in the year it is dated.'), P('Every text box says who built it, why, which source says so and how certain that is. Where nothing is recorded, it says so.'),
    make('h3', { textContent: 'What is inferred' }), P('Most footprints are mapped. Many heights, openings and painted patterns are inferred. So are all the plain houses and the house fronts on the street from Delhi Gate. The river follows an inferred course. The ground is today’s, cut for the finished Fort.'), P('Gardens and trees: the beds in the two Fort quadrangles are on old survey plans. Jahangir wrote in 1620 of green gardens with flowers and herbs there. In about 1611 William Finch saw a pleasure garden between the palace and the river, ', A('cypress walks', 'https://archive.org/details/earlytravelsinin00fostuoft'), ' outside the Fort’s east wall and a royal orchard beside them. Gardens also lined both banks. Whether these still stood in 1680 is not recorded. Their outlines, every single tree, and all grass, groves and fields are inferred, with trees known from the region. No trees are recorded for the forecourt between Fort and mosque, so it is left open.'), P('The light is morning sun. The sky is a modern photograph, not Lahore.'),
    make('h3', { textContent: 'Credits' }), P('Plots, lanes and footprints: ', A('© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'), ', available under the Open Database Licence.'), P('Ground levels: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.'), P('Picture Wall tiles after J. Ph. Vogel, Tile-Mosaics of the Lahore Fort, Archaeological Survey of India, 1920. Fort plan after the Survey’s Annual Report 1902–03.'), P('Shahi Hammam plan after T. M. Ciccone, after K. K. Mumtaz, ', A('Asian Historical Architecture', 'https://www.orientalarchitecture.com/sid/836/pakistan/lahore/shahi-hammam-bathhouse'), '.'), P('Sky: ', A('Citrus Orchard Road (Pure Sky)', 'https://polyhaven.com/a/citrus_orchard_road_puresky'), ' by Dimitrios Savva and Jarod Guest, Poly Haven, CC0.'), P('Drawn with three.js and meshoptimizer, both under the MIT licence. Typefaces: Cormorant Garamond, DM Sans and JetBrains Mono, under the SIL Open Font License.'));
}

// ------------------------------------------------------------------ walking
function makeSigns() { const up = (p, z) => [p[0], p[1], p[2] + z]; for (const s of stops) if (s.kind === 'outside' && !/city_wall|fort_wall|west_wall|city_gates|unknown_courts/.test(s.key)) { const b = s.work.box; signs.push({ ...s.pins[0], at: b ? [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, b[5] * 0.75 + b[2] * 0.25] : up(s.pins[0].at, 4), size: b ? Math.min(b[3] - b[0], b[4] - b[1]) / 2 : 0, key: s.key }); } const g = stops.find(s => s.key === 'city_gates'); for (const [name, at] of gates) signs.push({ ...(g ? g.pins[0] : {}), t: name, at, size: 8, key: 'city_gates' }); }
function read() { const s = nearest(), i = s ? signs.findIndex(q => q.key === s.key) : -1; if (i >= 0) setOpen(open === i ? -1 : i); }
async function enterWalk(k = 0) {
  if (flight) return; closeSheet(); setOpen(-1); fade.style.transition = 'opacity .5s'; fade.style.opacity = 1; hint.textContent = ''; try { walk ??= await new Walk(world).load(); } catch (e) { console.error(e); fade.style.opacity = 0; hint.textContent = 'The walk could not be loaded. Please try again.'; return; }
  await new Promise(r => setTimeout(r, TEST ? 0 : 520)); mode = 'walk'; painted = ''; paint(); setPins(signs); document.body.classList.add('walk'); document.body.classList.remove('cover'); $('#b-walk').textContent = 'Back to the tour'; $('#stick').hidden = !touch && !phone; const g = $('#gates'); g.hidden = false; g.replaceChildren('Start from', ...GATES.map((q, i) => { const b = make('button', { type: 'button', textContent: q.name, onclick: () => { walk.start(i); mark(i); canvas.focus(); } }); return b; }));
  const mark = i => [...g.querySelectorAll('button')].forEach((b, j) => b.classList.toggle('now', i === j)); year = 1680; world.setYear(1680); world.want([]); walk.start(k); mark(k); hint.textContent = touch ? 'Drag the left side to look. Use the stick to walk' : 'W A S D or arrow keys to walk, Shift to run. Drag to look'; $('#b-walk').blur(); fade.style.opacity = 0;
}
function leaveWalk() { mode = 'tour'; held.clear(); document.body.classList.remove('walk'); $('#b-walk').textContent = 'Walk the streets'; $('#stick').hidden = $('#gates').hidden = true; painted = ''; look.fill(0); turned.fill(0); paint(); setPins(stops[at].pins); arrived = 0; world.stale = true; if (document.pointerLockElement) document.exitPointerLock(); }
function nearest() { const at3 = world.modelCam(); let best = null, d = 30; for (const s of stops) if (s.kind === 'outside') for (const c of world.chunks) if (c.key === s.key && !/city_wall|fort_wall|west_wall/.test(c.key)) { const k = c.box.distanceToPoint(at3); if (k < d) { d = k; best = s; } } return best; }

// ------------------------------------------------------------------ hands and keys
const canvas = $('#view'); let drag = null, wheel = 0, wheelAt = 0;
function input() {
  canvas.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, moved: false }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag'); canvas.focus({ preventScroll: true }); });
  canvas.addEventListener('pointermove', e => {
    const k = 1.5 * Math.tan(world.cam.fov * RAD / 2) / innerHeight * 1.35;
    if (document.pointerLockElement === canvas) { walk.turn(-e.movementX * 0.0021, -e.movementY * 0.0021); return; }
    if (drag && drag.id === e.pointerId) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) drag.moved = true; if (mode === 'walk') walk.turn(dx * k, dy * k); else if (!flight) { const inside = stops[at].kind === 'inside'; turned[0] = inside ? turned[0] + dx * k : clamp(turned[0] + dx * k, -1.25, 1.25); turned[1] = clamp(turned[1] + dy * k, -0.9 - stops[at].pitch, 1.4 - stops[at].pitch); } return; }
    if (e.pointerType === 'mouse' && mode === 'tour' && !calm && e.target === canvas) { hover[0] = -(e.clientX / innerWidth - 0.5) * 0.5; hover[1] = -(e.clientY / innerHeight - 0.5) * 0.3; }
  });
  const up = e => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0, ms = e.timeStamp - drag.t; if (e.pointerType === 'touch' && mode === 'tour' && ms < 420 && Math.abs(dy) > 55 && Math.abs(dy) > Math.abs(dx) * 1.5) { turned.fill(0); go(at + (dy < 0 ? 1 : -1)); } else if (!drag.moved && mode === 'walk' && e.pointerType === 'mouse') { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* dragging still works */ } } drag = null; canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; canvas.classList.remove('drag'); });
  addEventListener('wheel', e => { if (!sheet.hidden && sheet.contains(e.target) || e.target.closest?.('.box') && e.target.closest('.box').scrollHeight > e.target.closest('.box').clientHeight + 2 || mode !== 'tour') return; const t = performance.now(); if (t - wheelAt > 220) wheel = 0; wheelAt = t; wheel += e.deltaY * (e.deltaMode === 1 ? 30 : 1); if (flight) { if (Math.abs(wheel) > 260 && flight.u > 0.12) flight.fast = 2.4; return; } if (t < restUntil) return; if (Math.abs(wheel) > 30) { const s = Math.sign(wheel); wheel = 0; go(at + s); } }, { passive: true });
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'Escape') { if (!sheet.hidden) closeSheet(); else if (open >= 0) { reading = false; setOpen(-1); } else if (mode === 'walk' && !document.pointerLockElement) leaveWalk(); return; } if (mode === 'walk') { if (e.code === 'KeyR' && !e.repeat) read(); held.add(e.code); if (/Arrow|Space/.test(e.code)) e.preventDefault(); return; } const typing = e.target.closest?.('button, a') && /Enter| /.test(e.key); if (typing || !sheet.hidden) return; if (/^(ArrowDown|ArrowRight|PageDown| )$/.test(e.key)) { e.preventDefault(); go(at + 1); } else if (/^(ArrowUp|ArrowLeft|PageUp)$/.test(e.key)) { e.preventDefault(); go(at - 1); } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(stops.length - 1); });
  addEventListener('keyup', e => held.delete(e.code)); addEventListener('blur', () => held.clear());
  pinBox.addEventListener('pointerover', () => { hovering = true; }); pinBox.addEventListener('pointerout', () => { hovering = false; });
  $('#b-home').onclick = () => { if (mode === 'walk') leaveWalk(); go(0); }; $('#b-prev').onclick = () => go(at - 1); $('#b-next').onclick = () => go(at + 1); $('#b-places').onclick = () => openSheet('#b-places', placesList); $('#b-about').onclick = () => openSheet('#b-about', aboutText); $('#b-close').onclick = closeSheet; $('#b-read').onclick = read; $('#b-walk').onclick = () => mode === 'walk' ? leaveWalk() : enterWalk();
  const s = $('#stick'), knob = $('i', s); let id = null; const move = e => { const r = s.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); walk.stick = [x / l, -y / l]; knob.style.transform = `translate(${x / l * 38}px,${y / l * 38}px)`; }; s.addEventListener('pointerdown', e => { id = e.pointerId; s.setPointerCapture(id); move(e); }); s.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); }); for (const t of ['pointerup', 'pointercancel']) s.addEventListener(t, () => { id = null; walk.stick = [0, 0]; knob.style.transform = ''; });
  addEventListener('resize', fit);
}

// ------------------------------------------------------------------ one picture after another
let ratio = 1, best = 1, shown = 0, restUntil = 0, slow = 0, quickRun = 0, lastDraw = 0, idle = 0, place3 = null;
const apply = r => { if (Math.abs(r - shown) > 1e-3) { shown = r; world.size(innerWidth, innerHeight, r); } };
function fit() { best = Math.min(devicePixelRatio || 1, phone ? 1.75 : 2, Math.sqrt((phone ? 2.4e6 : 8.3e6) / (innerWidth * innerHeight))); ratio = Math.min(ratio, best); shown = 0; apply(best); }
function pace(ms) { // softer pictures while moving on a slow machine, full sharpness as soon as it stands still
  if (ms > 400) return; if (ms > 30) { slow++; quickRun = 0; } else { slow = Math.max(0, slow - 1); quickRun = ms < 15 ? quickRun + 1 : 0; }
  if (slow > 10 && ratio > best * 0.45) { ratio = Math.max(best * 0.45, ratio * 0.82); slow = 0; } else if (quickRun > 120 && ratio < best) { ratio = Math.min(best, ratio * 1.15); quickRun = 0; }
}
function tick(dt) {
  let moving = false;
  if (mode === 'walk') { moving = walk.step(dt, held); const c = world.cam; walk.camera(c, innerWidth / innerHeight); now.ev = walk.ev; now.fade = 0; world.focus(walk.ahead(), 62); const s = nearest(); if (s !== place3 || title.dataset.w !== 'walk') { place3 = s; title.dataset.w = 'walk'; $('h1', title).textContent = s ? s.name : 'The streets of Lahore'; $('p', title).textContent = s ? s.pins[0].d : 'About 1680. Most houses here are plain blocks, because no record shows them.'; $('#b-read').hidden = !s; } }
  else {
    if (title.dataset.w) { title.dataset.w = ''; $('#b-read').hidden = true; } if (flight) { moving = true; flight.u += dt / flight.d * (flight.fast || 1); if (flight.u >= 1) { at = flight.n; flight = null; arrived = 0; turned.fill(0); look.fill(0); restUntil = performance.now() + 250; wheel = 0; setPins(stops[at].pins); paint(); if (reading && stops[at].pins.length) setOpen(0); world.stale = true; world.want([stops[at].key, stops[Math.min(at + 1, stops.length - 1)].key]); } else { turned[0] = flight.turned[0] * (1 - smooth(0, 0.3, flight.u)); turned[1] = flight.turned[1] * (1 - smooth(0, 0.3, flight.u)); } }
    if (!flight && arrived < 1) { arrived = Math.min(1, arrived + dt); moving = true; }
    if (!hovering) { const k = 1 - Math.exp(-dt * 5), up = stops[at].kind === 'inside' ? 2.1 : 1, a = (flight ? 0 : hover[0]) + turned[0] - look[0], b = (flight ? 0 : hover[1] * up) + turned[1] - look[1]; if (Math.abs(a) + Math.abs(b) > 2e-4) { look[0] += a * k; look[1] += b * k; moving = true; } }
    place(); aim(); counter();
  }
  fade.style.transition = mode === 'walk' ? 'opacity .5s' : 'none'; if (mode === 'tour') fade.style.opacity = now.fade; hint.style.opacity = flight ? 0 : 1; return moving;
}
function loop(t) {
  requestAnimationFrame(loop); const ms = t - lastDraw, moving = tick(lastDraw ? Math.min(0.1, ms / 1000) : 0.016); if (moving && idle === 0) pace(ms); lastDraw = t; world.manage();
  if (moving) { apply(ratio); idle = 0; } else if (++idle === 12) apply(best);
  if (moving || world.stale) { world.render(now.ev); placePins(); }
}

// ------------------------------------------------------------------ start
async function start() {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser cannot draw 3D (WebGL 2 is missing).');
  world = new World(canvas, { phone, shadow: +query.get('shadow') || 0 }); const bar = $('#load b'); const [places] = await Promise.all([fetch('data/places.json').then(r => r.json()), world.load(k => { bar.style.transform = `scaleX(${k})`; })]);
  build(places); makeSigns(); timeline(); ratio = 9; fit(); const want = location.hash.slice(1), [key, v] = want.split('-'), n = stops.findIndex(s => s.key && s.key === key && (s.view || 0) === (+v || 0)); if (n > 0) at = n; world.want([stops[at].key, stops[Math.min(at + 1, stops.length - 1)].key]); input(); paint(); setPins(stops[at].pins); place(); aim(); world.render(now.ev); if (reading && stops[at].pins.length) setOpen(0);
  if (TEST) $('#load').remove(); else { $('#load').classList.add('gone'); setTimeout(() => $('#load').remove(), 900); } if (!TEST) requestAnimationFrame(loop);
  // hooks for taking test pictures, one at a time
  const settle = async () => { for (let i = 0; i < 600; i++) { world.manage(); const c = world.chunks.filter(c => c.parts && (c.state === 1 || (c.state === 0 && c.d < world.reach && world.budget > 2e6))); if (!c.length && !world.busy) break; await new Promise(r => setTimeout(r, 50)); } };
  window.lahore = { world, stops, get at() { return at; }, get flight() { return flight; }, go, tick, settle, draw() { world.render(now.ev); placePins(); }, walk: enterWalk, leave: leaveWalk, held, walker: () => walk, look(a, b) { turned[0] = look[0] = a; turned[1] = look[1] = b; },
    async jump(n, box = true) { if (mode === 'walk') leaveWalk(); flight = null; at = n; arrived = 1; look.fill(0); turned.fill(0); hover.fill(0); painted = ''; paint(); setPins(stops[n].pins); world.want([stops[n].key]); tick(0); await settle(); arrived = 1; tick(0); this.draw(); setOpen(box && stops[n].pins.length ? 0 : -1); placePins(); return this.info(); },
    async stand(x, y, tx, ty, up = 0.03) { if (mode !== 'walk') await enterWalk(0); walk.place(x, y, [tx, ty]); walk.pitch = walk.tp = up; tick(0.016); await settle(); walk.ev = walk.target(); signsAt = 0; tick(0); this.draw(); return { at: walk.p.map(v => +v.toFixed(1)), room: +walk.room.toFixed(2), ev: +walk.ev.toFixed(1), ...this.info() }; },
    async cam(from, to, lens, ev = 1, y = 1680, inside = true) { const S = { ...pose({ at: from, to, lens, ev, near: inside ? 0.1 : 1 }), kind: inside ? 'inside' : 'outside', key: '', year: y, name: '', line: '', pins: [] }; stops.push(S); const r = await this.jump(stops.length - 1, false); stops.pop(); at = 0; return r; },
    async mid(a, b, u) { flight = null; at = a; painted = ''; go(b); flight.u = u; tick(0); await settle(); this.draw(); return this.info(); }, info: () => ({ tri: world.renderer.info.render.triangles, calls: world.renderer.info.render.calls, near: world.chunks.filter(c => c.full).length, year: Math.round(year), tex: world.tex.size }) };
  window.ready = true;
}
start().catch(e => { console.error(e); const l = $('#load'); if (!l) return; l.classList.add('bad'); $('span', l).textContent = e.message.startsWith('This browser') ? e.message : 'The model could not be loaded. Please reload the page.'; window.ready = true; });
