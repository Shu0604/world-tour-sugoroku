// 絵文字の代わりに使う立体アイコン。models.js の形を、撮影用の照明で1つずつ描いて画像にする。
// 画面に出た絵文字は自動で差し替わる。描けない環境では絵文字のまま残る。
import * as THREE from 'three';
import { MODELS, NAMES } from './models.js';

const SIZE = 160, strip = s => s.replaceAll('️', '');
const BY = new Map(Object.entries(NAMES).flatMap(([id, list]) => list.split(' ').map(e => [strip(e), id])));
const PATTERN = new RegExp([...BY.keys()].sort((a, b) => b.length - a.length).map(k => [...k].join('️?') + '️?').join('|'), 'gu');
const cache = new Map();
let studio;

// ── 質感 ── 立体の位置から細かなむらと凹凸を作る
const NOISE = `varying vec3 vW; uniform float uGrain, uMottle, uScale;
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+1.),f.x),f.y),f.z);}
float fb(vec3 p){return n3(p)*.6+n3(p*2.3)*.28+n3(p*5.1)*.12;}`;
function texture(m, { grain = .25, mottle = .22, scale = 9 } = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uGrain: { value: grain }, uMottle: { value: mottle }, uScale: { value: scale } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.+uMottle*(fb(vW*uScale)*2.-1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{vec3 q=vW*uScale*2.2;float a=fb(q);vec3 g=vec3(fb(q+vec3(.1,0,0))-a,fb(q+vec3(0,.1,0))-a,fb(q+vec3(0,0,.1))-a);normal=normalize(normal-uGrain*4.*(mat3(viewMatrix)*g));}');
  };
  m.customProgramCacheKey = () => 'icon';
  return m;
}
const mats = new Map();
/** 色と質感。r: ざらつき m: 金属 c: つや e: 発光 o: 不透明度 */
function mat(color, o = {}) {
  if (color?.isMaterial) return color;
  const { r = .55, m = 0, c = 0, e = 0, o: op = 1, vc = false, flat = false, map = null, ...tx } = o, key = map ? null : JSON.stringify([color, o]);
  if (key && mats.has(key)) return mats.get(key);
  const x = texture(new THREE.MeshPhysicalMaterial({ color, roughness: r, metalness: m, clearcoat: c, clearcoatRoughness: .12, transparent: op < 1, opacity: op, depthWrite: op >= 1, vertexColors: vc, flatShading: flat, side: THREE.DoubleSide, map, ...(e ? { emissive: color, emissiveIntensity: e } : {}) }), map ? { grain: .06, mottle: .05, ...tx } : m ? { grain: .05, mottle: .1, ...tx } : c ? { grain: .07, ...tx } : tx);
  if (key) mats.set(key, x);
  return x;
}

// ── なめらかにつながる形 ── 球とカプセルを溶かし合わせ、表面を網目にする
/** prims: [色, x,y,z, 半径(数か[x,y,z]), (x2,y2,z2, 半径2)]。k: 溶け合う幅 paint: 場所ごとの塗り分け */
function blob(prims, k = .08, paint, N = 44) {
  const P = prims.map(([c, x, y, z, r, x2, y2, z2, r2]) => ({ c: new THREE.Color(c), x, y, z, r, e: Array.isArray(r) ? r : null, dx: (x2 ?? x) - x, dy: (y2 ?? y) - y, dz: (z2 ?? z) - z, r2: r2 ?? r }));
  for (const p of P) p.l = p.dx * p.dx + p.dy * p.dy + p.dz * p.dz || 1;
  const one = (p, x, y, z) => {
    x -= p.x; y -= p.y; z -= p.z;
    if (p.e) { const [a, b, c] = p.e, k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / a / a, y / b / b, z / c / c); return k1 ? k0 * (k0 - 1) / k1 : -Math.min(a, b, c); }
    const t = Math.max(0, Math.min(1, (x * p.dx + y * p.dy + z * p.dz) / p.l));
    return Math.sqrt((x - p.dx * t) ** 2 + (y - p.dy * t) ** 2 + (z - p.dz * t) ** 2) - p.r - (p.r2 - p.r) * t;
  };
  const f = (x, y, z) => { let d = 9; for (const p of P) { const a = one(p, x, y, z), h = Math.max(k - Math.abs(a - d), 0) / k; d = Math.min(a, d) - h * h * k / 4; } return d; };
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of P) [[p.x, p.dx], [p.y, p.dy], [p.z, p.dz]].forEach(([a, d], i) => { const r = p.e ? p.e[i] : Math.max(p.r, p.r2); lo[i] = Math.min(lo[i], a - r, a + d - r); hi[i] = Math.max(hi[i], a + r, a + d + r); });
  const s = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / N, n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i] + k * .6) / s) + 4), o = lo.map(v => v - s * 2 - k * .3), [X, Y, Z] = n;
  const F = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), at = (i, j, l) => i + X * (j + Y * l), pos = [], nor = [], col = [], idx = [];
  for (let l = 0, q = 0; l < Z; l++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) F[q++] = f(o[0] + i * s, o[1] + j * s, o[2] + l * s);
  const tmp = new THREE.Color();
  for (let l = 0; l < Z - 1; l++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let m = 0, cx = 0, cy = 0, cz = 0, cnt = 0; const v = [];
    for (let c = 0; c < 8; c++) { v[c] = F[at(i + (c & 1), j + (c >> 1 & 1), l + (c >> 2))]; if (v[c] < 0) m++; }
    if (!m || m === 8) continue;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b) && (v[a] < 0) !== (v[a | b] < 0)) { const t = v[a] / (v[a] - v[a | b]); cx += (a & 1) + (b === 1 ? t : 0); cy += (a >> 1 & 1) + (b === 2 ? t : 0); cz += (a >> 2) + (b === 4 ? t : 0); cnt++; }
    const x = o[0] + (i + cx / cnt) * s, y = o[1] + (j + cy / cnt) * s, z = o[2] + (l + cz / cnt) * s, h = s * .5, gx = f(x + h, y, z) - f(x - h, y, z), gy = f(x, y + h, z) - f(x, y - h, z), gz = f(x, y, z + h) - f(x, y, z - h), g = Math.hypot(gx, gy, gz) || 1;
    id[at(i, j, l)] = pos.length / 3; pos.push(x, y, z); nor.push(gx / g, gy / g, gz / g);
    let r = 0, gr = 0, bl = 0, w = 0; for (const p of P) { const u = Math.exp(-Math.max(-.05, one(p, x, y, z)) * 60); r += p.c.r * u; gr += p.c.g * u; bl += p.c.b * u; w += u; }
    const pc = paint?.(x, y, z); if (pc) { tmp.set(pc); col.push(tmp.r, tmp.g, tmp.b); } else col.push(r / w, gr / w, bl / w);
  }
  for (let l = 1; l < Z - 1; l++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const a = F[at(i, j, l)] < 0;
    for (const [e, u, w] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (a === F[at(i + e[0], j + e[1], l + e[2])] < 0) continue;
      const A = id[at(i, j, l)], B = id[at(i - u[0], j - u[1], l - u[2])], C = id[at(i - u[0] - w[0], j - u[1] - w[1], l - u[2] - w[2])], D = id[at(i - w[0], j - w[1], l - w[2])];
      if (A < 0 || B < 0 || C < 0 || D < 0) continue;
      a ? idx.push(A, B, C, A, C, D) : idx.push(A, C, B, A, D, C);
    }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); G.setIndex(idx);
  return G;
}

// ── 組み立ての道具 ──
function kit(root) {
  let into = root; const r2 = Math.PI / 180;
  const add = (g, m, x = 0, y = 0, z = 0, rot, sc) => { const e = new THREE.Mesh(g, mat(...(Array.isArray(m) ? m : [m]))); e.position.set(x, y, z); if (rot) e.rotation.set(rot[0] * r2, (rot[1] || 0) * r2, (rot[2] || 0) * r2); if (sc) e.scale.set(...sc); e.castShadow = e.receiveShadow = !(e.material.opacity < 1); into.add(e); return e; };
  const curve = (p, closed) => new THREE.CatmullRomCurve3(p.map(a => new THREE.Vector3(...a)), closed, 'catmullrom', .5);
  const K = {
    /** 球・だ円球 */ S: (m, x, y, z, a, b = a, c = a, rot) => add(new THREE.SphereGeometry(1, 36, 24), m, x, y, z, rot, [a, b, c]),
    /** 円柱・円すい */ C: (m, x, y, z, a, b, h, rot, n = 40) => add(new THREE.CylinderGeometry(a, b, h, n, 1), m, x, y, z, rot),
    /** 角の丸い箱 */ B: (m, x, y, z, w, h, d, r = .03, rot) => {
      const g = new THREE.BoxGeometry(w, h, d, 8, 8, 8), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), H = new THREE.Vector3(w, h, d).multiplyScalar(.5); r = Math.min(r, H.x, H.y, H.z);
      const snap = (a, q) => { const t = Math.round((a / q + 1) * 4); return t === 0 ? -q : t === 8 ? q : t === 1 ? -q + r * .4 : t === 7 ? q - r * .4 : t === 2 ? -q + r : t === 6 ? q - r : a * .5; };
      for (let i = 0; i < p.count; i++) { v.set(snap(p.getX(i), H.x), snap(p.getY(i), H.y), snap(p.getZ(i), H.z)); c.set(Math.max(-H.x + r, Math.min(H.x - r, v.x)), Math.max(-H.y + r, Math.min(H.y - r, v.y)), Math.max(-H.z + r, Math.min(H.z - r, v.z))); v.sub(c).normalize(); if (v.lengthSq() < .5) v.set(n.getX(i), n.getY(i), n.getZ(i)); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); }
      return add(g, m, x, y, z, rot);
    },
    /** 輪 */ T: (m, x, y, z, R, r, rot, arc = 360) => add(new THREE.TorusGeometry(R, r, 16, 48, arc * r2), m, x, y, z, rot),
    /** ろくろの形。pts は [半径, 高さ] */ L: (m, pts, x, y, z, rot, smooth = true, n = 48) => add(new THREE.LatheGeometry(smooth ? new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(pts.length * 7) : pts.map(p => new THREE.Vector2(...p)), n), m, x, y, z, rot),
    /** 板の切り抜き。curve: 点をなめらかに結ぶ */ E: (m, pts, d, bev, x, y, z, rot, smooth) => {
      const q = pts.map(p => new THREE.Vector2(...p)), s = new THREE.Shape(smooth ? new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), true).getPoints(pts.length * 8).slice(0, -1).map(p => new THREE.Vector2(p.x, p.y)) : q);
      const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 4, steps: 1 }); g.translate(0, 0, -d / 2); return add(g, m, x, y, z, rot);
    },
    /** 管 */ P: (m, pts, r, closed = false) => add(new THREE.TubeGeometry(curve(pts, closed), pts.length * 10, r, 12, closed), m),
    /** 溶け合う形 */ O: (prims, k, o = {}) => add(blob(prims, k, o.paint, o.N), ['#ffffff', { r: .75, vc: true, ...o.mat }]),
    /** 絵を描いた面 */ Q: (w, h, draw, x, y, z, rot, res = 160, o = {}) => {
      const c = document.createElement('canvas'); c.width = Math.round(w * res); c.height = Math.round(h * res); draw(c.getContext('2d'), c.width, c.height);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return add(new THREE.PlaneGeometry(w, h), ['#ffffff', { r: .6, map: t, ...o }], x, y, z, rot);
    },
    /** まとめて動かす */ G: (x, y, z, rot, s, fn) => { const g = new THREE.Group(), was = into; g.position.set(x, y, z); if (rot) g.rotation.set(rot[0] * r2, (rot[1] || 0) * r2, (rot[2] || 0) * r2); g.scale.setScalar(s); into.add(g); into = g; fn(); into = was; return g; },
  };
  return K;
}

// ── 撮影 ──
function setup() {
  const cv = document.createElement('canvas'), R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(SIZE, SIZE, false); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.12; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  const env = new THREE.Scene(), panel = (c, i, x, y, z, w, h) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p); };
  env.background = new THREE.Color('#66707c');
  panel('#ffffff', 9, -1, 6, 2, 6, 5); panel('#dfeaff', 6, -6, 2, 2, 2.5, 6); panel('#fff0dc', 5, 6, 1.5, 3, 1.5, 6); panel('#c8a888', 1.3, 0, -5, 0, 12, 12);
  const P = new THREE.PMREMGenerator(R), scene = new THREE.Scene(); scene.environment = P.fromScene(env, .03).texture; scene.environmentIntensity = .62;
  const key = new THREE.DirectionalLight('#fff4e4', 2.7), rim = new THREE.DirectionalLight('#bcd8ff', 1.3); key.position.set(-2.4, 4, 3); rim.position.set(3, 2, -3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 4; key.shadow.normalBias = .02; key.shadow.bias = -.0006;
  Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: .1, far: 12 }); scene.add(key, rim);
  return { R, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 20) };
}
/** 1つ描いて画像のURLを返す。描けなければ空文字 */
export function render(id) {
  if (cache.has(id)) return cache.get(id);
  let url = '';
  try {
    studio ||= setup(); const { R, scene, cam } = studio, g = new THREE.Group(), M = MODELS[id], view = M(kit(g)) || [.5, .42, 1];
    const box = new THREE.Box3().setFromObject(g, true), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), s = 2 / Math.max(sz.x, sz.y, sz.z), H = new THREE.Group();
    g.position.sub(c); H.add(g); H.scale.setScalar(s); scene.add(H); H.updateMatrixWorld(true);
    cam.position.set(...view).normalize().multiplyScalar(8); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
    const v = new THREE.Vector3(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    g.traverse(e => { const p = e.geometry?.attributes.position; if (p) for (let i = 0, d = Math.max(1, p.count >> 11); i < p.count; i += d) { v.fromBufferAttribute(p, i).applyMatrix4(e.matrixWorld).applyMatrix4(cam.matrixWorldInverse); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } });
    const h = Math.max(x1 - x0, y1 - y0) * .52, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; Object.assign(cam, { left: cx - h, right: cx + h, top: cy + h, bottom: cy - h }); cam.updateProjectionMatrix();
    R.render(scene, cam); url = R.domElement.toDataURL('image/png');
    scene.remove(H); g.traverse(e => { e.geometry?.dispose(); if (e.material?.map) { e.material.map.dispose(); e.material.dispose(); } });
  } catch (e) { console.warn('アイコンを描けません', id, e); }
  cache.set(id, url); return url;
}

function swap(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), hit = [];
  while (w.nextNode()) { PATTERN.lastIndex = 0; if (PATTERN.test(w.currentNode.data) && !/^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(w.currentNode.parentNode?.nodeName)) hit.push(w.currentNode); }
  for (const t of hit) {
    const f = document.createDocumentFragment(); let at = 0;
    PATTERN.lastIndex = 0; // test() の検索位置が残ると、最初の1つを読み飛ばす
    for (const m of t.data.matchAll(PATTERN)) {
      const url = render(BY.get(strip(m[0]))); if (!url) continue;
      const img = new Image(); img.className = 'em'; img.alt = ''; img.draggable = false; img.src = url;
      f.append(t.data.slice(at, m.index), img); at = m.index + m[0].length;
    }
    if (at) { f.append(t.data.slice(at)); t.replaceWith(f); }
  }
}
/** 以後、画面に出る絵文字をすべて立体アイコンにする */
export function startIcons() {
  for (const id of ['camera', 'takoyaki', 'icecube', 'passport', 'onigiri']) render(id); // 質感の準備は読み込み中に済ませる
  swap(document.body);
  new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 3 ? n.parentNode : n.nodeType === 1 && n.nodeName !== 'IMG') swap(n.nodeType === 3 ? n.parentNode : n); }).observe(document.body, { childList: true, subtree: true });
}
