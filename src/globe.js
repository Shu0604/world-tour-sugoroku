// 3D表示：地球儀・都市・航路・乗り物・カメラ
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { createEarth, createStars, createSun } from './earth.js';
import { CITIES, CITY, MODES, findRoute } from './data.js';
import { ll2v, routePath, samplePath } from './geo.js';

const V = a => new THREE.Vector3(...a);
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const SQUARE_COLOR = { plain: '#ffffff', event: '#ffc93c', boost: '#5fe0ff', heart: '#ff7fa5', blue: '#7dff9a', red: '#ff6b5e', card: '#c79bff', goal: '#ff5a36', start: '#ffffff' };

function glowTexture() {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(.2, 'rgba(255,255,255,.9)'); r.addColorStop(.35, 'rgba(255,255,255,.3)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function box(w, h, d, m, x = 0, y = 0, z = 0) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; }
// 乗り物はすべて基本図形の組み立て。前方 = +Z、上 = +Y
function makeVehicles() {
  const M = (color, rough = .35, metal = .1) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: color, emissiveIntensity: .1 });
  const white = M('#f3f6f9'), grey = M('#aeb9c4', .3, .6), dark = M('#141c26', .25, .4), livery = M('#1b3f94'), hullM = M('#16263c'), red = M('#8f2b1e', .6), deck = M('#c9b18a', .7);
  const glass = new THREE.MeshStandardMaterial({ color: '#0b1520', roughness: .1, metalness: .7, emissive: '#ffd9a0', emissiveIntensity: .35 });
  const lathe = (pts, m, seg = 20) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), m);
  const prism = (pts, d, m) => new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 1 }), m);
  const lamp = (c, x, y, z) => { const l = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), new THREE.MeshBasicMaterial({ color: c })); l.position.set(x, y, z); return l; };
  const plane = new THREE.Group();
  const body = lathe([[0, -.60], [.022, -.585], [.05, -.46], [.072, -.28], [.076, .30], [.07, .40], [.052, .49], [.028, .54], [0, .56]], white); body.rotation.x = Math.PI / 2;
  plane.add(body);
  const belly = box(.1, .05, .34, grey, 0, -.052, 0); plane.add(belly);
  const tail = prism([[-.60, 0], [-.43, 0], [-.55, .22], [-.645, .22]], .014, livery); tail.rotation.y = -Math.PI / 2; tail.position.set(.007, .05, 0); plane.add(tail);
  for (const s of [1, -1]) {
    const w = prism([[.05 * s, .14], [.60 * s, -.16], [.66 * s, -.24], [.60 * s, -.235], [.22 * s, -.10], [.05 * s, -.10]], .012, grey); w.rotation.x = Math.PI / 2; w.position.y = -.022; plane.add(w);
    const st = prism([[.02 * s, -.44], [.23 * s, -.55], [.23 * s, -.59], [.02 * s, -.555]], .008, grey); st.rotation.x = Math.PI / 2; st.position.y = .03; plane.add(st);
    const e = lathe([[0, -.09], [.026, -.08], [.036, 0], [.034, .07], [.026, .075]], livery, 14); e.rotation.x = Math.PI / 2; e.position.set(s * .235, -.066, .055); plane.add(e);
    plane.add(box(.003, .012, .62, glass, s * .075, .02, .02), lamp(s > 0 ? '#ff3b30' : '#37e06a', s * .64, -.012, -.2));
  }
  plane.add(box(.07, .02, .03, dark, 0, .045, .445), lamp('#ffffff', 0, .28, -.6));
  plane.userData.livery = livery;
  const ship = new THREE.Group();
  const hull = [[-.09, -.56], [.09, -.56], [.105, -.2], [.1, .25], [.05, .48], [0, .62], [-.05, .48], [-.1, .25], [-.105, -.2]];
  const h1 = prism(hull, .10, hullM), h0 = prism(hull.map(([x, y]) => [x * .96, y * .985]), .03, red); for (const [m, y] of [[h1, .13], [h0, .03]]) { m.rotation.x = Math.PI / 2; m.position.y = y; ship.add(m); }
  for (const [w, l, y, z] of [[.19, .86, .15, -.06], [.175, .76, .185, -.08], [.165, .70, .22, -.09], [.14, .58, .255, -.12]]) { ship.add(box(w, .022, l, white, 0, y, z), box(w + .002, .012, l - .02, glass, 0, y + .016, z)); }
  ship.add(box(.15, .03, .06, white, 0, .285, .16), box(.152, .014, .062, glass, 0, .288, .161), box(.1, .006, .2, deck, 0, .27, -.3));
  const f = lathe([[0, 0], [.032, 0], [.026, .1], [0, .1]], red, 14); f.scale.z = 1.7; f.position.set(0, .265, -.14); ship.add(f, lamp('#ffffff', 0, .36, .16));
  const rail = new THREE.Group();
  const nose = lathe([[0, .3], [.02, .285], [.05, .2], [.07, .08], [.074, 0]], white, 18); nose.rotation.x = Math.PI / 2; nose.scale.set(1, 1, .95); nose.position.set(0, .08, .3); rail.add(nose, box(.07, .014, .08, glass, 0, .125, .385));
  for (const z of [.12, -.26, -.64]) { const c = new THREE.Mesh(new THREE.CapsuleGeometry(.072, .24, 4, 14), white); c.rotation.x = Math.PI / 2; c.scale.set(1, 1, .95); c.position.set(0, .08, z); rail.add(c, box(.147, .022, .3, glass, 0, .1, z), box(.149, .012, .34, livery, 0, .066, z), box(.1, .03, .3, dark, 0, .012, z)); }
  const bus = new THREE.Group();
  bus.add(box(.16, .17, .62, white, 0, .125, 0), box(.164, .06, .56, glass, 0, .155, -.01), box(.13, .085, .006, glass, 0, .14, .312), box(.162, .022, .6, livery, 0, .085, 0), box(.1, .02, .22, grey, 0, .22, -.08), lamp('#fff3c8', .05, .065, .315), lamp('#fff3c8', -.05, .065, .315));
  for (const s of [1, -1]) for (const z of [.2, -.2]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.042, .042, .03, 16), dark); w.rotation.z = Math.PI / 2; w.position.set(s * .072, .042, z); bus.add(w); }
  return { plane, ship, rail, bus };
}

export async function createGlobe(canvas, labelRoot) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor('#02050b');
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .05, 200);
  const earth = await createEarth(renderer), stars = createStars(), sunSprite = createSun();
  scene.add(earth.group, stars, sunSprite);
  const light = new THREE.DirectionalLight('#fff4e0', 3); scene.add(light, new THREE.HemisphereLight('#b9d2ff', '#5a6472', 1.5));
  const sunTarget = new THREE.Vector3(...ll2v(100, -21));
  earth.sun.copy(sunTarget);

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, rotateSpeed: .45, minDistance: 1.16, maxDistance: 7 });

  // ── 都市 ──
  const glow = glowTexture(), dotGeo = new THREE.SphereGeometry(.0042, 10, 8), markers = {};
  for (const c of CITIES) {
    const p = V(ll2v(c.lon, c.lat));
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.copy(p).multiplyScalar(1.016); s.renderOrder = 3;
    const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial()); dot.position.copy(p).multiplyScalar(1.004);
    const el = document.createElement('div'); el.className = 'label'; el.textContent = c.name; labelRoot.append(el);
    markers[c.id] = { c, p, s, dot, el, w: 0, vis: false };
    scene.add(s, dot);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 48), new THREE.MeshBasicMaterial({ color: '#ff8a5c', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  ring.renderOrder = 2; scene.add(ring);
  let mine = '#ff8a4d';
  let status = { city: 'tokyo', visited: new Set(['tokyo']), targets: new Set(), pick: null };
  function setStatus(o) {
    Object.assign(status, o);
    for (const m of Object.values(markers)) {
      const id = m.c.id, cur = id === status.city, dst = id === status.dest, vis = status.visited.has(id), tgt = status.targets.has(id);
      const col = cur ? mine : dst ? '#ff5a5a' : vis ? '#4fe3bd' : tgt ? '#ffd978' : '#b9cbe0';
      m.s.material.color.set(col); m.dot.material.color.set(col);
      m.size = cur ? .07 : id === status.pick ? .085 : dst ? .075 : tgt ? .038 : .019;
      m.pri = cur ? 4 : id === status.pick ? 5 : dst ? 3.5 : tgt ? 3 : vis ? 2 : 1;
      m.el.className = `label${cur ? ' cur' : ''}${vis ? ' vis' : ''}${tgt ? ' tgt' : ''}${dst ? ' dst' : ''}${id === status.pick ? ' pick' : ''}`;
      const shop = status.shops?.[id]; m.el.style.boxShadow = shop ? `inset 0 -2px ${shop}` : ''; m.pri += shop ? .5 : 0;
      m.w = 0;
    }
    ring.position.copy(markers[status.city].p).multiplyScalar(1.006); ring.lookAt(markers[status.city].p.clone().multiplyScalar(2));
  }

  // 相手のいる街：色つきの輪と名札
  const rivals = new THREE.Group(); scene.add(rivals); let rivalTags = [];
  function setRivals(list, color) {
    mine = color; ring.material.color.set(color); clear(rivals); for (const t of rivalTags) t.el.remove();
    rivalTags = list.map(r => {
      const p = markers[r.city].p, m = new THREE.Mesh(new THREE.RingGeometry(.013, .018, 40), new THREE.MeshBasicMaterial({ color: r.color, side: THREE.DoubleSide, depthWrite: false, transparent: true }));
      m.position.copy(p).multiplyScalar(1.007); m.lookAt(p.clone().multiplyScalar(2)); m.renderOrder = 2; rivals.add(m);
      const el = document.createElement('div'); el.className = 'label rival'; el.style.background = r.color; el.textContent = r.name; labelRoot.append(el); return { el, p, city: r.city };
    });
    setStatus({});
  }

  // ── 航路 ──
  const height = (path, mode) => mode === 'plane' ? .035 + path.angle * .13 : mode === 'ship' ? .004 : .006;
  function pointAt(path, mode, t) {
    const h = height(path, mode) * Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, t))), .75);
    return V(samplePath(path, t)).multiplyScalar(1.005 + h);
  }
  const tube = (path, mode, color, r, opacity, seg = 64) => {
    const pts = Array.from({ length: seg + 1 }, (_, i) => pointAt(path, mode, i / seg));
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg + 8, r, seg > 40 ? 6 : 4), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.renderOrder = 2; return m;
  };
  const clear = g => { for (const m of [...g.children]) { g.remove(m); if (!m.isSprite) m.geometry?.dispose(); m.material?.dispose(); } };
  const options = new THREE.Group(), active = new THREE.Group(), trail = new THREE.Group(), pieces = new THREE.Group();
  scene.add(options, active, trail, pieces);
  const vehicles = makeVehicles(), light2 = new THREE.PointLight('#cfe0ff', .25, 2); scene.add(light2);
  for (const v of Object.values(vehicles)) { v.visible = false; pieces.add(v); }
  const vehicleSize = { plane: .1, ship: .1, rail: .1, bus: .1 };

  function showOptions(deps) {
    clear(options); clear(active);
    const thin = Math.max(.0006, .0013 - deps.length * .00001);
    for (const d of deps) { const o = d.options[0]; if (deps.length > 110 && !d.isNew) continue; options.add(tube(o.path, o.mode, d.goal ? '#ff6a3c' : d.isNew ? '#ffe3a1' : '#7fa7c9', d.goal ? .0024 : thin, d.goal ? .95 : d.isNew ? .42 : .25, 32)); }
    setStatus({ targets: new Set(deps.map(d => d.to)), pick: null });
    for (const v of Object.values(vehicles)) v.visible = false;
  }
  function showRoute(path, mode, n, squares) {
    clear(active); options.visible = !squares;
    active.add(tube(path, mode, MODES[mode].color, .0013, .9));
    for (let i = 1; i < n; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry((squares ? .0085 : .0045) * Math.min(1, .35 + path.angle * 12 / n), 12, 10), new THREE.MeshBasicMaterial({ color: SQUARE_COLOR[squares ? squares[i] : 'plain'] }));
      b.position.copy(pointAt(path, mode, i / n)); active.add(b);
    }
  }
  /** 全員の足あと。[{list, color}] */
  function setTrails(all) {
    clear(trail);
    for (const { list, color } of all) for (const t of list) addTrail(t, color);
  }
  function addTrail({ a, b, mode }, color = '#ff9a63') {
    const r = findRoute(a, b, mode) || { a, b };
    trail.add(tube(routePath(r, mode, a), mode, color, .0010, .7, 40));
  }
  function place(path, mode, t) {
    const v = vehicles[mode], p = pointAt(path, mode, t), q = pointAt(path, mode, t < .995 ? t + .005 : t), o = t < .995 ? p : pointAt(path, mode, t - .005);
    const up = p.clone().normalize(), fwd = (t < .995 ? q.sub(p) : q.sub(o)).normalize();
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize(), u = new THREE.Vector3().crossVectors(fwd, right);
    v.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, u, fwd));
    v.position.copy(p).addScaledVector(u, mode === 'plane' ? .008 : .001);
    const s = vehicleSize[mode] * Math.max(.16, Math.min(1.1, (camera.position.length() - .9) / 1.7)); v.scale.setScalar(s);
    if (mode === 'plane') light2.position.copy(p).multiplyScalar(1.4);
    return up;
  }
  function beginTravel(t) {
    showRoute(t.path, t.mode, t.n, t.squares);
    for (const k in vehicles) vehicles[k].visible = k === t.mode;
    vehicles.plane.userData.livery.color.set(t.color || '#1b3f94');
    place(t.path, t.mode, t.pos / t.n);
    setStatus({ targets: new Set([t.to]), pick: t.to });
  }
  function endTravel() { clear(active); options.visible = true; for (const v of Object.values(vehicles)) v.visible = false; }

  // ── 時間とカメラ ──
  const tweens = new Set();
  const tween = (dur, fn) => new Promise(res => tweens.add({ t: 0, dur, fn, res }));
  let cam = null, follow = null, spin = 0;
  const portrait = () => camera.aspect < 1 ? 1 + (1 - camera.aspect) * .75 : 1;
  function focus(dir, dist = 2.9, dur = 1.1) {
    follow = null; spin = 0;
    const from = camera.position.clone(), d0 = from.length(), a = from.normalize(), b = dir.clone().normalize();
    b.y = Math.max(-.9, Math.min(.9, b.y)); b.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(a, b), id = new THREE.Quaternion(), w = new THREE.Quaternion(), d1 = dist * portrait();
    const me = cam = {};
    const lift = a.angleTo(b) * .25;
    return tween(dur, k => {
      if (cam !== me) return;
      const e = ease(k); w.slerpQuaternions(id, q, e);
      camera.position.copy(a).applyQuaternion(w).multiplyScalar(d0 + (d1 - d0) * e + Math.sin(Math.PI * e) * lift);
      if (k >= 1) cam = null;
    });
  }
  const focusCity = (id, dist) => { return focus(markers[id].p.clone().add(new THREE.Vector3(0, -.12, 0)), dist); };
  function focusRoute(path) { return focus(V(samplePath(path, .5)), Math.min(4.6, 1.5 + path.angle * 1.5), .8); }
  /** 太陽の真下の地点を、ゲーム内の日時（UTC, ms）から求める */
  function setClock(ms, snap) {
    const d = new Date(ms), h = d.getUTCHours() + d.getUTCMinutes() / 60, n = (ms - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    sunTarget.set(...ll2v(180 - h * 15, -23.44 * Math.cos((n + 10) / 365.25 * 2 * Math.PI)));
    if (snap) earth.sun.copy(sunTarget);
  }
  let pace = 1;
  async function move(t, a, b, onStep) {
    const steps = Math.abs(b - a), dur = Math.min(2.6, .45 + steps * .26) / pace;
    let last = a; cam = null; controls.enabled = false;
    follow = { dist: (1.42 + Math.min(1.5, t.path.angle * .95)) * portrait() };
    await tween(dur, k => {
      const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, x = a + (b - a) * e;
      follow && (follow.dir = place(t.path, t.mode, x / t.n));
      const r = Math.round(x); if (r !== last) { last = r; onStep?.(r); }
    });
    follow = null; controls.enabled = true;
  }
  canvas.addEventListener('pointerdown', () => { if (!follow) cam = null; spin = 0; });
  canvas.addEventListener('wheel', () => { if (!follow) cam = null; }, { passive: true });

  // 都市をタップで選ぶ
  let down = null, onPick = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    let best = null, bd = 34;
    for (const m of Object.values(markers)) if (m.vis && status.targets.has(m.c.id)) {
      const d = Math.min(Math.hypot(m.x - e.clientX, m.y - e.clientY), m.shown && Math.abs(m.y + 17 - e.clientY) < 13 && Math.abs(m.x - e.clientX) < m.w / 2 ? 5 : 99);
      if (d < bd) { bd = d; best = m.c.id; }
    }
    if (best) onPick?.(best);
  });

  // ── 描画 ──
  let W = 0, H = 0; const off = { x: 0, y: 0, tx: 0, ty: 0 };
  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix(); stars.material.uniforms.dpr.value = renderer.getPixelRatio();
  }
  addEventListener('resize', resize); resize();
  camera.position.copy(V(ll2v(120, 22))).multiplyScalar(3.4 * portrait());

  const tmp = new THREE.Vector3();
  function labels() {
    const used = [], cp = camera.position;
    const list = Object.values(markers).sort((a, b) => b.pri - a.pri);
    for (const m of list) {
      m.vis = tmp.copy(m.p).multiplyScalar(1.01).sub(cp).dot(m.p) < -.06; // 裏側を除く
      let show = m.vis;
      if (show) {
        tmp.copy(m.p).multiplyScalar(1.008).project(camera); m.x = (tmp.x + 1) / 2 * W; m.y = (1 - tmp.y) / 2 * H;
        if (!m.w) m.w = m.el.offsetWidth || m.c.name.length * 13;
        const r = [m.x - m.w / 2, m.y + 6, m.x + m.w / 2, m.y + 27];
        show = r[2] > 0 && r[0] < W && r[3] > 0 && r[1] < H && !used.some(u => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1]);
        if (show) { used.push(r); m.el.style.transform = `translate(${m.x.toFixed(1)}px,${(m.y + 7).toFixed(1)}px) translateX(-50%)`; }
      }
      if (m.shown !== show) { m.shown = show; m.el.style.opacity = show ? 1 : 0; }
    }
  }
  function rivalLabels() {
    for (const t of rivalTags) {
      const vis = tmp.copy(t.p).multiplyScalar(1.01).sub(camera.position).dot(t.p) < -.06; t.el.style.opacity = vis ? 1 : 0;
      if (vis) { tmp.copy(t.p).multiplyScalar(1.008).project(camera); t.el.style.transform = `translate(${((tmp.x + 1) / 2 * W).toFixed(1)}px,${((1 - tmp.y) / 2 * H - 27).toFixed(1)}px) translateX(-50%)`; }
    }
  }
  let prev = performance.now(), time = 0;
  function frame(now) {
    const dt = Math.min(.05, (now - prev) / 1000); prev = now; time += dt;
    for (const t of [...tweens]) { t.t += dt; const k = Math.min(1, t.t / t.dur); t.fn(k); if (k >= 1) { tweens.delete(t); t.res(); } }
    if (follow?.dir) {
      const d = camera.position.length(), k = 1 - Math.exp(-3.2 * dt);
      const a = camera.position.clone().normalize().lerp(follow.dir, k).normalize(); a.y = Math.max(-.93, Math.min(.93, a.y));
      camera.position.copy(a.normalize()).multiplyScalar(d + (follow.dist - d) * k);
    }
    if (spin) camera.position.applyAxisAngle(camera.up, spin * dt);
    controls.update();
    const k = 1 - Math.exp(-5 * dt); off.x += (off.tx - off.x) * k; off.y += (off.ty - off.y) * k;
    camera.setViewOffset(W, H, off.x, off.y, W, H);
    { // 太陽は地軸まわりに回す（夜を突っ切らない）
      const a = Math.atan2(earth.sun.z, earth.sun.x), b = Math.atan2(sunTarget.z, sunTarget.x); let da = b - a; da = Math.atan2(Math.sin(da), Math.cos(da)); const q = 1 - Math.exp(-1.6 * dt);
      const y = earth.sun.y + (sunTarget.y - earth.sun.y) * q, rr = Math.sqrt(1 - y * y); earth.sun.set(Math.cos(a + da * q) * rr, y, Math.sin(a + da * q) * rr);
    }
    sunSprite.position.copy(earth.sun).multiplyScalar(55); earth.time.value = time; light.position.copy(earth.sun).multiplyScalar(10);
    earth.drift.value = (time * .0003) % 1; stars.material.uniforms.time.value = time;
    const z = Math.max(.2, Math.min(1.5, (camera.position.length() - 1.02) * .85));
    for (const m of Object.values(markers)) { m.s.scale.setScalar(m.size * z * (m.pri >= 3 ? 1 + .18 * Math.sin(time * 4) : 1)); m.dot.scale.setScalar(z); }
    const r = (time * .7) % 1; ring.scale.setScalar((.012 + r * .05) * z); ring.material.opacity = 1 - r;
    camera.updateMatrixWorld(); labels(); rivalLabels(); for (const m of rivals.children) m.scale.setScalar(Math.max(.4, z * 1.6));
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  setStatus({}); requestAnimationFrame(frame);

  return {
    setStatus, setClock, showOptions, showRoute, focusCity, focusRoute, beginTravel, endTravel, move, setTrails, addTrail, setRivals, setSpeed(v) { pace = v; },
    setOffset(x, y) { off.tx = x; off.ty = y; }, setSpin(v) { spin = v; },
    set onPick(f) { onPick = f; }, hideOptions() { clear(options); clear(active); setStatus({ targets: new Set(), pick: null }); },
    pickCity(id) { setStatus({ pick: id }); },
  };
}
