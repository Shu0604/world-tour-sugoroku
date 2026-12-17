// 球面の計算（Three.js に依存しない）
import { CITY } from './cities.js';
export const R_EARTH = 6371;
const D = Math.PI / 180;
export function ll2v(lon, lat) {
  const c = Math.cos(lat * D);
  return [c * Math.cos(lon * D), Math.sin(lat * D), -c * Math.sin(lon * D)];
}
export const v2lon = v => Math.atan2(-v[2], v[0]) / D;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
export const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
export function slerp(a, b, t) {
  const w = angle(a, b);
  if (w < 1e-6) return a.slice();
  const s = Math.sin(w), p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
}
const N = 128, cache = new Map();
/** 航路を単位ベクトル129点・距離km・経度の進み(度)として返す */
export function routePath(route, mode, from) {
  const key = route.a + route.b + mode + from;
  if (cache.has(key)) return cache.get(key);
  const A = CITY[route.a], B = CITY[route.b];
  const stops = [[A.lon, A.lat], ...(route.via || []), [B.lon, B.lat]].map(p => ll2v(...p));
  if (from === route.b) stops.reverse();
  let pts = [stops[0]];
  for (let i = 1; i < stops.length; i++) {
    const k = Math.max(2, Math.ceil(angle(stops[i - 1], stops[i]) / 0.015));
    for (let j = 1; j <= k; j++) pts.push(slerp(stops[i - 1], stops[i], j / k));
  }
  if (stops.length > 2) for (let it = 0; it < 6; it++) // 角を丸める
    pts = pts.map((p, i) => i && i < pts.length - 1 ? norm(p.map((x, k) => (pts[i - 1][k] + 2 * x + pts[i + 1][k]) / 4)) : p);
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + angle(pts[i - 1], pts[i]));
  const total = acc[acc.length - 1], out = [];
  for (let i = 0, j = 0; i <= N; i++) {
    const s = total * i / N;
    while (j < pts.length - 2 && acc[j + 1] < s) j++;
    out.push(slerp(pts[j], pts[j + 1], Math.min(1, (s - acc[j]) / (acc[j + 1] - acc[j] || 1))));
  }
  let wind = 0;
  for (let i = 1; i <= N; i++) {
    let d = v2lon(out[i]) - v2lon(out[i - 1]);
    if (d > 180) d -= 360; if (d < -180) d += 360;
    wind += d;
  }
  const r = { pts: out, km: total * R_EARTH, wind, angle: total };
  cache.set(key, r);
  return r;
}
export function samplePath(path, t) {
  const x = Math.max(0, Math.min(1, t)) * N, i = Math.min(N - 1, Math.floor(x));
  return slerp(path.pts[i], path.pts[i + 1], x - i);
}
