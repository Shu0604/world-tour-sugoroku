// 自動プレイによる検証:  jsc -m test/sim.js  または  node test/sim.js
import { CITIES, CITY, ROUTES, FROM, AIRLINES, THEMES, RARE, FEW, CASINO, findRoute, HOME, hopsTo } from '../src/data.js';
import { EVENTS } from '../src/events.js';
import { newGame, run, score, winner, flightHours, daysLeft, departures, spot } from '../src/game.js';
import { LEVELS, cpuCity, cpuEvent, cpuRoll, cpuPick, cpuJob } from '../src/cpu.js';
import { SIGHTS } from '../src/sights.js';
import { routePath } from '../src/geo.js';
const out = globalThis.print || console.log;
let bad = 0; const ok = (c, m) => { if (!c) { bad++; out('NG: ' + m); } };

ok(CITIES.length >= 150, '都市数'); ok(new Set(CITIES.map(c => c.id)).size === CITIES.length, '都市ID重複');
ok(new Set(EVENTS.map(e => e.id)).size === EVENTS.length, 'イベントID重複');
for (const e of EVENTS) {
  ok(e.choices.length >= 2, e.id + ' 選択肢'); ok(e.where.length, e.id + ' 場所');
  for (const c of e.choices) ok(Math.abs(c.outcomes.reduce((a, o) => a + o[0], 0) - 1) < 1e-9, e.id + ' 確率');
  for (const c of e.only || []) ok(CITY[c], e.id + ' 都市 ' + c);
}
const seen = new Set();
for (const r of ROUTES) {
  ok(CITY[r.a] && CITY[r.b], r.a + r.b); const k = [r.a, r.b].sort().join() + r.mode; ok(!seen.has(k), '路線重複 ' + k); seen.add(k);
  if (r.mode === 'plane') for (const a of r.al) ok(AIRLINES[a], '航空会社 ' + a); else ok(r.h > 0 && r.fare > 0 && r.op, '陸路・船 ' + k);
}
for (const c of CITIES) ok(SIGHTS[c.id]?.length === (c.id === 'antarctica' ? 1 : 3) && SIGHTS[c.id].every(Boolean), '見どころ ' + c.id);
ok(Object.keys(SIGHTS).length === CITIES.length, '見どころの数');
for (const t of THEMES) for (const c of t.cities) ok(CITY[c], t.id + c);
for (const c of [...Object.keys(RARE), ...FEW, ...CASINO]) ok(CITY[c], '秘境 ' + c);
for (const c of CITIES) ok(FROM[c.id].length >= 1, c.id + ' 路線なし');
const reach = new Set([HOME]); for (const a of reach) for (const r of FROM[a]) reach.add(r.a === a ? r.b : r.a);
ok(reach.size === CITIES.length, '到達できない都市がある');
out(`都市${CITIES.length} 直行便${ROUTES.filter(r => r.mode === 'plane').length} 陸路と船${ROUTES.filter(r => r.mode !== 'plane').length} 航空会社${Object.keys(AIRLINES).length} イベント${EVENTS.length}`);
// FlightConnections の表示(時間)と飛行時間の式を見くらべる
for (const [a, b, code, h] of [['sydney', 'tokyo', 'NH', 9.58], ['osaka', 'sydney', 'JQ', 9.75], ['osaka', 'toronto', 'AC', 12.75], ['osaka', 'vancouver', 'AC', 9.08], ['osaka', 'bangkok', 'TG', 6.25], ['osaka', 'honolulu', 'HA', 7.58], ['osaka', 'losangeles', 'JL', 10.25], ['osaka', 'seoul', 'KE', 2.08], ['osaka', 'amsterdam', 'KL', 14], ['osaka', 'istanbul', 'TK', 13]]) {
  const r = findRoute(a, b, 'plane'), p = routePath(r, 'plane', a), f = flightHours(a, b, p.km, p.wind, code);
  out(`  ${CITY[a].name}→${CITY[b].name} 計算${f.toFixed(1)}h 参考${h.toFixed(1)}h`); ok(Math.abs(f - h) / h < .2, '飛行時間のずれ ' + a + b);
}


// 「なにも工夫しない人」: 目的地にいちばん近づく安い便に乗るだけ。観光もせず、宿にも泊まらない。お金がなくなったときだけ働く
const LAZY = { name: '工夫なし' };
function lazyCity(s, G) {
  const h = hopsTo(G.dest?.to || HOME), v = d => (d.goal ? -1e9 : 0) + h[d.to] * 1e6 + d.min + (d.to === HOME && !d.goal ? 5e6 : 0);
  const d = departures(s).filter(d => d.to !== 'antarctica' && d.options.some(o => o.ok)).sort((a, b) => v(a) - v(b))[0];
  return d ? { type: 'depart', dep: d, opt: d.options.find(o => o.ok), award: false } : { type: 'work', gig: 'day' };
}
const io = G => {
  const L = s => LEVELS[s.cpu], nop = async () => {}, cnt = k => async () => { G.n[k]++; };
  return {
    save: nop, turn: async (G, s) => { G.low[s.i] = Math.min(G.low[s.i], s.money); }, finish: nop, depart: nop, dice: cnt('roll'), move: nop, square: cnt('square'), eventResult: nop, collapse: cnt('collapse'), cityResult: async (s, t) => { G.n[t]++; }, meet: cnt('meet'), fine: cnt('fine'), arrive: nop,
    dest: async () => { G.n.dest++; if (!G.dest || G.dest.final) return; const act = G.players.filter(p => !p.result), m = Math.min(...act.map(p => hopsTo(G.dest.to)[p.city])); ok(m >= 2, '直行で行ける目的地 ' + G.dest.to); hist[G.dest.hops] = (hist[G.dest.hops] || 0) + 1; },
    job: async (G, s, ids) => s.cpu ? cpuJob(ids, L(s)) : ids[0],
    pick: async (s, t, d) => s.cpu ? cpuPick(s, t, d, L(s)) : d[0] > d[1] ? 0 : 1,
    askRoll: async (s, t) => s.cpu ? cpuRoll(s, t, L(s)) : {}, event: async (s, e) => { G.n.event++; if (e.big) G.n.big++; return s.cpu ? cpuEvent(s, e, L(s)) : Math.floor(Math.random() * e.choices.length); }, city: async s => s.cpu ? cpuCity(s, G, L(s)) : lazyCity(s, G),
  };
};
const hist = {};
// 1回の操作にかかる時間の見積もり(秒)。人が読んで選ぶ時間と、画面の動きを足したもの
const SEC = { leg: 32, roll: 5, event: 14, sight: 9, rest: 8, work: 9, meet: 5, square: 2, dest: 6 };
async function trial(label, players, days, N = 200) {
  const st = players.map(() => ({ goal: 0, sc: [], money: [], vis: 0, gold: 0, left: 0, legs: 0, win: 0, sum: {}, rank: {}, ice: 0, low: [] })); const tot = {}; let sec = 0, ev = 0, big = 0;
  for (let i = 0; i < N; i++) {
    const G = newGame(players.map((c, k) => ({ name: 'P' + k, cpu: c })), days); G.n = { roll: 0, event: 0, big: 0, sight: 0, rest: 0, work: 0, meet: 0, square: 0, collapse: 0, fine: 0, dest: 0 }; G.low = players.map(() => 1e9);
    await run(G, io(G)); const q = G.players.map(score);
    G.players.forEach((s, k) => {
      const a = st[k]; ok(Number.isFinite(s.money + s.hours + s.hp + q[k].total), '数値異常'); ok(s.hp <= 100 && s.hp >= 0, '体力の範囲 ' + s.hp);
      a.goal += s.result.type === 'goal'; a.sc.push(q[k].total); a.money.push(s.money); a.low.push(G.low[k]); a.vis += s.visited.length; a.gold += s.gold.length; a.left += daysLeft(s); a.legs += s.trail.length; a.win += G.players.length > 1 && winner(G) === k; a.ice += s.visited.includes('antarctica'); a.rank[q[k].title] = (a.rank[q[k].title] || 0) + 1;
      for (const r of q[k].rows) a.sum[r[1]] = (a.sum[r[1]] || 0) + r[3] / N;
    });
    const legs = G.players.reduce((a, s) => a + s.trail.length, 0); sec += legs * SEC.leg + Object.keys(SEC).reduce((a, k) => a + (k === 'leg' ? 0 : G.n[k] * SEC[k]), 0); ev += G.n.event; big += G.n.big; for (const k in G.n) tot[k] = (tot[k] || 0) + G.n[k] / N;
  }
  out(`■ ${label}　1回 約${Math.round(sec / N / 60)}分（人が操作した場合の見積もり） イベント${(ev / N).toFixed(1)} 大きな出来事${(big / N).toFixed(1)}　` + Object.entries(tot).map(([k, v]) => k + v.toFixed(1)).join(' '));
  const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
  st.forEach((a, k) => { out(`  ${(LEVELS[players[k]] || LAZY).name}: 帰国${Math.round(a.goal / N * 100)}% 思い出(中央)${mid(a.sc)} 最高${a.sc.at(-1)} 残高(下位1割/中央/上位1割)${[.1, .5, .9].map((p, i) => Math.round(a.money.sort((x, y) => x - y)[Math.floor(N * p)] / 1e4)).join('/')}万円 途中の最低(中央)${Math.round(mid(a.low) / 1e4)}万 区間${(a.legs / N).toFixed(1)} 都市${(a.vis / N).toFixed(1)} 金${(a.gold / N).toFixed(1)} 残${(a.left / N).toFixed(0)}日 南極${a.ice}${players.length > 1 ? ` 勝率${Math.round(a.win / N * 100)}%` : ''} ${JSON.stringify(a.rank)}`); out('    ' + Object.entries(a.sum).map(([k, v]) => k + Math.round(v)).join(' ')); });
}
await trial('1人旅 100日 工夫なし', [0], 100); await trial('1人旅 60日 工夫なし', [0], 60);
for (const d of [100, 60]) for (const k of [1, 2, 3]) await trial(`1人旅 ${d}日 ${LEVELS[k].name}`, [k], d);
for (const d of [100, 60]) { await trial(`対戦 ${d}日 ふつう 対 ふつう`, [2, 2], d); await trial(`対戦 ${d}日 ふつう 対 つよい`, [2, 3], d); await trial(`対戦 ${d}日 ふつう 対 よわい`, [2, 1], d); await trial(`対戦 ${d}日 工夫なし 対 よわい`, [0, 1], d); }
out('目的地までの最短の乗車回数 ' + JSON.stringify(hist));
out(bad ? `失敗 ${bad}件` : 'データ検証OK');
