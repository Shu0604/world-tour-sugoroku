// ゲーム進行。画面は io に任せるので、自動プレイでも検証できる。時間の単位は「時間」。
import { CITIES, CITY, MODES, FROM, AIRLINES, ALLIANCES, FEW, RARE, perSquare, THEMES, THEME_BONUS, CONTINENTS, continentOf, REGIONS, HOME, hopsTo, CARDS, MAX_CARDS, JOBS, SHOPS, LODGE } from './data.js';
import { EVENTS } from './events.js';
import { routePath } from './geo.js';

export const START = { money: 1000000, days: 100, hp: 100 };
export const START_UTC = Date.UTC(2026, 11, 1, 0); // 日本時間 12月1日 9:00
export const FOOD = 7000;      // 1日の食事と安い宿
const COLLAPSE = { hours: 72, money: 60000, hp: 50 };
export const SIGHT = { hours: 48, hp: 10 }, REST = { hours: 24, hp: 50 }, WORK = { hours: 24, hp: 12 }, LANDING = { hours: 144, hp: 12 };
export const DICE2 = { hp: 4, money: 3000 };   // 2個目のサイコロの代金
export const TAX = 5000, MAX_QUESTS = 2, DUEL = 200000, CHARTER = { km: 7000, fare: 60000 };
export const PAYDAY = 20 * 24, RATE = .25, TOLL = .25, HOME_PRIZE = 300000, LAST_DAYS = 12, TIRED = 30;
const r100 = x => Math.round(x / 100) * 100, r1 = x => Math.round(x * 10) / 10, r1k = x => Math.round(x / 1000) * 1000;

/** players: [{name, cpu: 0〜3（0は人間）}] */
export function newGame(players = [{ name: 'あなた', cpu: 0 }], days = START.days) {
  return { v: 4, turn: 0, round: 1, days, first: {}, dest: null, home: 0, dir: Math.random() < .5 ? 1 : -1, ready: false, begun: '', seed: Math.floor(Math.random() * 1e6), players: players.map((p, i) => ({ ...newState(p, i, days), versus: players.length > 1 })) };
}
function newState({ name, cpu }, i, days) {
  return {
    i, name, cpu, limit: days * 24, money: START.money, hours: days * 24, hp: START.hp, city: HOME, wind: 0, fx: 1, visited: [HOME], gold: [], log: [], recent: [], did: {}, trail: [],
    miles: { S: 0, O: 0, T: 0 }, flown: { S: 0, O: 0, T: 0 }, quests: [], offer: null, sale: null, done: 0, flags: {}, air: [], job: '', cards: [], shops: {}, tanuki: 0, paid: 0, skip: 0, half: false, charter: false, ending: false, firsts: 0, dests: 0, result: null,
    stats: { plane: 0, rail: 0, bus: 0, ship: 0, events: 0, collapse: 0, late: 0, longest: 0, earned: 0, lost: 0, win: 0, loss: 0, shop: 0, toll: 0, tanuki: 0 },
  };
}
export const daysLeft = s => Math.max(0, s.hours / 24);
export const elapsed = s => s.limit - s.hours;
export const utcNow = s => START_UTC + elapsed(s) * 3600e3;
/** その街の現地時刻（標準時）。UTCとして読む Date を返す */
export const localTime = (s, id = s.city, plus = 0) => new Date(utcNow(s) + (CITY[id].tz + plus) * 3600e3);
export const sightCost = s => r100((s.city === 'antarctica' ? 0 : 3000 + 4000 * CITY[s.city].price) * s.fx);
export const restCost = (s, k = 1) => s.city === 'antarctica' ? 0 : r100(LODGE[k].cost * CITY[s.city].price * s.fx);
/** 1回の番にできる行動（観光・宿・仕事）は1つ。お金に困っているときだけ、続けて働ける */
export const canAct = s => !s.did.act;
/** この額に届くまでは、1回の番に続けて働ける */
export const poorLine = s => s.ending ? 150000 : 60000;
export const canWork = s => s.city !== 'antarctica' && (canAct(s) || s.money < poorLine(s));
/** 給料はルーレットの目(1〜10)で決まる。10は2倍 */
export const workPay = (s, n) => r1k(n * 9000 * (.6 + .4 * CITY[s.city].price) * (n === 10 ? 2 : 1) * (s.job === 'doctor' ? 2 : 1) * (s.did.act ? .6 : 1));
export const lap = s => Math.min(1, Math.abs(s.wind) / 360);
const lapped = s => Math.abs(s.wind) > 350;
const dayNo = s => Math.floor(elapsed(s) / 24) + 1;
export const isElite = (s, al) => al !== '-' && s.flown[al] >= 10000;

// 同じ路線・会社ならいつも同じ値になる小さなばらつき
const hash = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };
const RUSSIA_OK = new Set(['CA', 'MU', 'FM', 'HO', 'HU', 'CZ', 'MF', '3U', 'JD', 'OM']); // ロシア上空を飛べる会社
/** 飛行時間の目安(h)。偏西風と、ロシア上空を避ける遠回りを含む */
export function flightHours(a, b, km, wind, code) {
  let h = .8 + km / 880;
  h *= 1 - Math.max(-1, Math.min(1, wind / 60)) * .045;
  const A = CITY[a].region, B = CITY[b].region, eu = x => x === 'eu';
  if (km > 5000 && !RUSSIA_OK.has(code)) {
    if ((A === 'ea' && eu(B)) || (B === 'ea' && eu(A))) h *= 1.2;
    else if ((A === 'ea' && b === 'istanbul') || (B === 'ea' && a === 'istanbul')) h *= 1.1;
  }
  return Math.round(h * 12) / 12;
}
export const mileNeed = km => km < 2500 ? 4000 : km < 5500 ? 8000 : km < 9500 ? 13000 : 18000;

const depCache = new WeakMap();
/** 現在地から出る便の一覧。行き先ごとに options をまとめる */
export function departures(s) {
  const key = [s.city, s.ending, s.half, s.charter, s.fx, s.money, s.wind, s.hours, s.visited.length].join();
  if (depCache.get(s)?.key === key) return depCache.get(s).out;
  const map = new Map();
  for (const r of FROM[s.city]) {
    const to = r.a === s.city ? r.b : r.a, path = routePath(r, r.mode, s.city), km = Math.round(path.km);
    if (!map.has(to)) map.set(to, { to, options: [], km, isNew: !s.visited.includes(to), goal: to === HOME && !!s.ending && Math.abs(s.wind + path.wind) > 350, wind: path.wind });
    const add = o => {
      if (!o.free) o.fare = r100(o.fare * (s.half ? .5 : 1) * (s.job === 'backpacker' ? .8 : 1));
      o.per = perSquare(r.mode, o.ride); o.n = Math.max(2, Math.round(o.ride / o.per)); o.par = Math.floor(o.n / 3.5) + 1; o.km = km; o.path = path; o.mode = r.mode;
      o.total = r1(o.ride + o.wait); o.ok = o.fare < s.money; map.get(to).options.push(o);
    };
    if (r.mode === 'plane') {
      const few = FEW.has(to) || FEW.has(s.city);
      for (const code of r.al) {
        const A = AIRLINES[code], L = A.type === 'L', ride = flightHours(s.city, to, km, path.wind, code);
        const rival = r.n >= 5 ? .9 : r.n === 1 ? 1.1 : 1, v = .93 + hash(code + r.a + r.b) * .14;
        const sale = s.sale && s.sale.to === to && s.sale.code === code;
        const full = r100((L ? 4500 + km * 6.2 : 9500 + km * 10.2) * rival * v * (few ? 1.15 : 1) * s.fx);
        const need = mileNeed(km);
        add({
          code, al: A.al, lcc: L, name: A.name, color: A.color, ride,
          wait: (r.n >= 4 ? 36 : r.n === 3 ? 42 : r.n === 2 ? 50 : 60) + (few ? 24 : 0), few, // 街での1泊と、次の便までの待ち
          fare: sale ? r100(full * .55) : full, sale, full, miles: A.al === '-' ? 0 : Math.round(km * .621), need,
          award: A.al !== '-' && s.miles[A.al] >= need && s.money > TAX * s.fx,
        });
      }
    } else {
      const back = s.city === 'antarctica';
      add({ name: r.op, ride: r.h, wait: r.mode === 'ship' ? (back ? 0 : 36) : 30, fare: back ? 0 : r100(r.fare * s.fx), color: MODES[r.mode].color });
    }
  }
  if (s.charter) for (const c of CITIES) {
    if (c.id === s.city || c.id === 'antarctica') continue;
    const path = routePath({ a: s.city, b: c.id }, 'plane', s.city), km = Math.round(path.km); if (km > CHARTER.km) continue;
    if (!map.has(c.id)) map.set(c.id, { to: c.id, options: [], km, isNew: !s.visited.includes(c.id), goal: c.id === HOME && !!s.ending && Math.abs(s.wind + path.wind) > 350, wind: path.wind });
    const ride = flightHours(s.city, c.id, km, path.wind), n = Math.max(2, Math.round(ride));
    map.get(c.id).options.push({ name: 'チャーター機', charter: true, al: '-', miles: 0, color: '#7a4fd0', ride, wait: 12, per: 1, n, par: Math.floor(n / 3.5) + 1, km, path, mode: 'plane', total: r1(ride + 12), fare: CHARTER.fare, ok: s.money > CHARTER.fare });
  }
  const out = [...map.values()];
  for (const d of out) { d.options.sort((a, b) => a.fare - b.fare); d.min = d.options[0].fare; d.fast = Math.min(...d.options.map(o => o.total)); d.ride = Math.min(...d.options.map(o => o.ride)); }
  out.sort((a, b) => b.goal - a.goal || a.km - b.km);
  depCache.set(s, { key, out });
  return out;
}
/** 途中のマス。blue/red はお金が増える/減る */
function makeSquares(n, rnd) {
  const sq = Array.from({ length: n + 1 }, () => { const x = rnd(); return x < .24 ? 'blue' : x < .45 ? 'red' : x < .56 ? 'card' : x < .68 ? 'event' : x < .74 ? 'heart' : x < .80 ? 'boost' : 'plain'; });
  sq[0] = 'start'; sq[n] = 'goal'; return sq;
}
/** 効果を適用する。p は「いまの所持金に対する割合」。-1 でも靴下に隠した3,000円だけは残る */
const cash = (s, e) => e.p ? (e.p < 0 ? -Math.max(0, r1k(Math.min(s.money - 3000, s.money * -e.p))) : Math.min(2000000, r1k(Math.max(0, s.money) * e.p))) : e.m ? (e.m < 0 ? r100(e.m * s.fx) : e.big ? e.m : r100(e.m)) : 0;
function apply(s, e) {
  let m = cash(s, e), ins = 0;
  if (m <= -50000 && s.cards.includes('guard') && !e.bet) { ins = -m; dropCard(s, 'guard'); }
  const h = Math.max(-s.hp, Math.min(START.hp - s.hp, Math.round(e.h || 0))), t = e.t || (e.d || 0) * 24;
  m += ins; s.money += m; s.hours += t; s.hp += h; if (m > 0) s.stats.earned += m; else s.stats.lost -= m;
  if (e.fx) s.fx = Math.round(Math.max(.8, Math.min(1.3, s.fx * e.fx)) * 100) / 100;
  if (e.mi) for (const k in s.miles) s.miles[k] += e.mi;
  return { m, t, h, s: e.s || 0, fx: e.fx ? s.fx : 0, ins, mi: e.mi || 0 };
}
/** 選択肢に表示する効果の見込み。money を渡すと割合の効果も金額に直す */
export const worth = (e, money = 1000000) => ((e.m || 0) + (e.p ? Math.max(0, money) * e.p : 0)) / 1000 + (e.h || 0) * .9 + ((e.d || 0) + (e.t || 0) / 24) * 25 + (e.s || 0) * 2 + (e.mi || 0) / 150 + (e.fx ? (1 - e.fx) * 150 : 0);
export function preview(s, choice) {
  if (choice.outcomes.length > 1) {
    const best = choice.outcomes.reduce((a, b) => worth(b[2], s.money) > worth(a[2], s.money) ? b : a), bad = choice.outcomes.reduce((a, b) => worth(b[2], s.money) < worth(a[2], s.money) ? b : a);
    return { chance: Math.round(best[0] * 100), up: cash(s, best[2]), down: cash(s, bad[2]) };
  }
  const e = choice.outcomes[0][2];
  return { m: cash(s, e), t: e.t || (e.d || 0) * 24, h: e.h || 0, s: e.s || 0, mi: e.mi || 0 };
}

const note = (s, icon, text, d) => s.log.push({ day: Math.min(s.limit / 24, dayNo(s)), icon, text, m: d?.m || 0, h: d?.h || 0, t: d?.t || 0 });
const failed = s => s.hours <= 0 ? 'days' : null;

async function collapseCheck(s, io) {
  if (s.hp > 0) return;
  s.hp = COLLAPSE.hp; s.hours -= COLLAPSE.hours; s.money -= COLLAPSE.money; s.stats.collapse++;
  const d = { m: -COLLAPSE.money, t: -COLLAPSE.hours, h: COLLAPSE.hp, s: 0 };
  note(s, '🛌', '過労で倒れ、強制休養', d);
  await io.collapse(s, d);
}
/** where: 起きる場所の候補。都市限定のイベントは優先する。big: 大勝負のイベント */
async function runEvent(s, io, where, rnd, ctx = {}) {
  const fits = e => !!e.big === !!ctx.big && e.where.some(w => where.includes(w)) && (!e.only || e.only.includes(s.city) || e.only.includes(ctx.to)) && (!e.lcc || ctx.lcc) && !(e.urban && RARE[s.city]) && !(e.rich && s.money < 150000);
  let pool = EVENTS.filter(e => fits(e) && !s.recent.includes(e.id));
  if (!pool.length) pool = EVENTS.filter(fits);
  if (!pool.length) return null;
  const special = pool.filter(e => e.only);
  if (special.length && rnd() < .6) pool = special;
  const ev = pool[Math.floor(rnd() * pool.length)];
  s.recent.push(ev.id); if (s.recent.length > 22) s.recent.shift();
  s.stats.events++;
  const c = CITY[s.city], fill = t => t.replaceAll('{city}', c.name).replaceAll('{card}', c.card);
  const view = { ...ev, title: fill(ev.title), text: fill(ev.text) };
  const choice = ev.choices[await io.event(s, view)];
  let r = rnd(), out = choice.outcomes[choice.outcomes.length - 1];
  for (const o of choice.outcomes) { if (r < o[0]) { out = o; break; } r -= o[0]; }
  const d = apply(s, out[2]);
  note(s, ev.icon, `${view.title}：${fill(out[1])}`, d);
  await io.eventResult(s, view, choice.label, fill(out[1]), d);
  await collapseCheck(s, io);
  return d;
}
const pass = (s, h, food = true) => { s.hours -= h; if (food) s.money -= Math.round(FOOD * h / 24 * s.fx / 10) * 10; };

async function travel(s, dep, opt, award, io, rnd) {
  const M = MODES[opt.mode], from = s.city, ship = opt.mode === 'ship';
  const t = { from, to: dep.to, mode: opt.mode, n: opt.n, per: opt.per, km: opt.km, pos: 0, path: opt.path, goal: dep.goal, squares: makeSquares(opt.n, rnd), name: opt.name, code: opt.code, color: opt.color, lcc: opt.lcc, par: opt.par, ride: opt.ride, rolls: 0, late: 0, award };
  const where = [opt.mode, ...(opt.mode === 'rail' || opt.mode === 'bus' ? ['land'] : [])];
  const fare = award ? r100(TAX * s.fx) : opt.fare;
  s.money -= fare; s.half = s.charter = false;
  if (award) s.miles[opt.al] -= opt.need;
  note(s, '🎫', `${CITY[from].name}から${CITY[dep.to].name}へ、${opt.name}で出発${award ? '（特典航空券）' : ''}`, { m: -fare });
  pass(s, opt.wait);
  await io.depart(s, t);
  if (failed(s)) return failed(s);
  const elite = opt.al && isElite(s, opt.al), hpRate = M.hp * (opt.lcc ? 1.35 : 1) * (elite ? .6 : 1) * (s.job === 'climber' ? .5 : 1);
  let far = 0, acted = false;
  const step = async k => {
    const prev = t.pos; t.pos = Math.max(0, Math.min(t.n, t.pos + k));
    if (t.pos > far) { const h = (t.pos - far) / t.n * opt.ride; far = t.pos; pass(s, h, !ship); s.hp = Math.max(0, r1(s.hp - h * hpRate)); } // 進んだ分だけ時間がたつ
    if (t.pos !== prev) await io.move(s, t, prev, t.pos);
  };
  while (t.pos < t.n) {
    const ask = await io.askRoll(s, t), use = ask.card && s.cards.includes(ask.card) ? ask.card : null, n = use === 'express' ? 3 : use ? 1 : ask.n, dice = use === 'exact' ? [ask.pick] : Array.from({ length: n }, () => 1 + Math.floor(rnd() * 6));
    if (use) dropCard(s, use);
    const tired = s.hp < TIRED && use !== 'exact';
    t.rolls++;
    if (!use && n === 2) { s.money -= r100(DICE2.money * s.fx); s.hp = Math.max(0, s.hp - DICE2.hp); }
    if (t.rolls > t.par) { const h = t.per * 2; t.late += h; pass(s, h, !ship); } // 予定の投数を超えると遅れる
    await io.dice(s, t, dice, tired);
    await step(Math.max(1, dice.reduce((a, b) => a + b) - tired)); // 疲れていると1マス少ない
    s.hp = Math.round(s.hp);
    if (failed(s)) return failed(s);
    if (t.pos >= t.n) break;
    await collapseCheck(s, io);
    if (failed(s)) return failed(s);
    const kind = t.squares[t.pos];
    if (kind !== 'plain') t.squares[t.pos] = 'plain';
    if (kind === 'event' && !acted) {
      acted = true; t.squares = t.squares.map(k => k === 'event' ? 'plain' : k); // 移動中のイベントは1回まで
      const big = rnd() < .14, d = await runEvent(s, io, where, rnd, { to: dep.to, lcc: opt.lcc, big }) || await runEvent(s, io, where, rnd, { to: dep.to, lcc: opt.lcc });
      if (failed(s)) return failed(s);
      if (d.s) await step(d.s);
    } else if (kind === 'boost') { await io.square(s, t, kind); await step(2); }
    else if (kind === 'heart') { apply(s, { h: 10 }); await io.square(s, t, kind); }
    else if (kind === 'blue' || kind === 'red') { const d = apply(s, { m: (kind === 'blue' ? 1 : -1) * 10000 * (1 + Math.floor(rnd() * 6)), big: true }); await io.square(s, t, kind, d.m); }
    else if (kind === 'card') { const c = giveCard(s, rnd); await io.square(s, t, kind, c); }
  }
  s.hp = Math.round(s.hp);
  t.saved = Math.max(0, t.par - t.rolls);
  if (t.saved) s.hp = Math.min(100, s.hp + 2 * t.saved); // 早く着いた分は休めた
  if (t.late) s.stats.late += t.late;
  if (opt.al && opt.al !== '-') {
    if (!award) { s.miles[opt.al] += opt.miles; t.miles = opt.miles; }
    const was = isElite(s, opt.al); s.flown[opt.al] += opt.miles; t.elite = !was && isElite(s, opt.al);
  }
  if (opt.code && !s.air.includes(opt.code)) { s.air.push(opt.code); t.newAir = true; }
  const gap = Math.abs(CITY[from].tz - CITY[dep.to].tz), jet = Math.min(gap, 24 - gap);
  if (opt.mode === 'plane' && jet >= 5) { t.jet = jet; s.hp = Math.max(1, s.hp - (elite ? 3 : 6)); }
  t.dateline = Math.abs(CITY[from].lon - CITY[dep.to].lon) > 180;
  s.city = dep.to; s.did = {};
  s.wind += opt.path.wind; s.stats[opt.mode] += opt.km; s.stats.longest = Math.max(s.stats.longest, opt.km);
  s.trail.push({ a: from, b: dep.to, mode: opt.mode });
  s.last = { mode: opt.mode, name: opt.name, late: r1(t.late), saved: t.saved, miles: t.miles || 0, al: opt.al, jet: t.jet || 0, elite: !!t.elite, dateline: t.dateline, newAir: !!t.newAir };
  return null;
}

const ITEMS = [['💌', '祖母から孫への手紙'], ['💊', '希少な薬'], ['🎼', '幻の楽譜'], ['🌱', '古代種の種'], ['🗺️', '手描きの古地図'], ['💍', '婚約指輪'], ['📷', '現像前のフィルム'], ['🧸', '修理したぬいぐるみ'], ['📜', '博物館への貸出品'], ['🫙', '秘伝の調味料'], ['🎻', '名工のバイオリン'], ['🏆', '忘れ物の優勝カップ']];
const kmOf = (a, b) => routePath({ a, b }, 'plane', a).km;
/** 街に着いたとき、依頼と割引便を用意する */
export function prepareCity(s, rnd) {
  s.offer = s.sale = null;
  if (s.city === 'antarctica') return;
  const deps = departures(s);
  const air = deps.flatMap(d => d.options.filter(o => o.mode === 'plane' && o.km > 1200).map(o => ({ to: d.to, code: o.code })));
  if (air.length && rnd() < .45) { s.sale = air[Math.floor(rnd() * air.length)]; depCache.delete(s); }
  if (s.quests.length < MAX_QUESTS && rnd() < .5) {
    // 直行か1回乗り継ぎで行ける、まだ行っていない街へ届ける
    const mid = deps[Math.floor(rnd() * deps.length)].to, two = FROM[mid].map(r => r.a === mid ? r.b : r.a);
    const pool = [...deps.map(d => d.to), ...two].filter(c => c !== s.city && c !== HOME && c !== 'antarctica' && !s.visited.includes(c) && !s.quests.some(q => q.to === c));
    if (pool.length) {
      const to = pool[Math.floor(rnd() * pool.length)], km = kmOf(s.city, to);
      const [icon, item] = ITEMS[Math.floor(rnd() * ITEMS.length)];
      s.offer = { to, from: s.city, icon, item, pay: r1k(30000 + km * 8 + (RARE[to] ? 30000 : 0)), due: Math.round(elapsed(s) + (10 + km / 900) * 24) };
    }
  }
}
export function takeOffer(s) { if (!s.offer || s.quests.length >= MAX_QUESTS) return; note(s, s.offer.icon, `依頼を引き受けた：「${s.offer.item}」を${CITY[s.offer.to].name}へ`); s.quests.push(s.offer); s.offer = null; }
function settleQuests(s) {
  const done = s.quests.filter(q => q.to === s.city && elapsed(s) <= q.due), gone = s.quests.filter(q => elapsed(s) > q.due);
  s.quests = s.quests.filter(q => !done.includes(q) && !gone.includes(q));
  for (const q of done) { s.money += q.pay; s.stats.earned += q.pay; s.done++; note(s, q.icon, `「${q.item}」を無事に届けた`, { m: q.pay }); }
  for (const q of gone) note(s, '⌛', `「${q.item}」の依頼は期限切れになった`);
  return { done, gone };
}

// ── カード ──
export const dropCard = (s, k) => { const i = s.cards.indexOf(k); if (i >= 0) s.cards.splice(i, 1); };
/** 1枚引く。手持ちがいっぱいなら null */
export function giveCard(s, rnd, sure) {
  if (s.cards.length >= MAX_CARDS) return null;
  const pool = Object.entries(CARDS).filter(([, c]) => !c.versus || s.versus); let x = rnd() * pool.reduce((a, [, c]) => a + c.w, 0), k = sure;
  if (!k) for (const [id, c] of pool) { if ((x -= c.w) <= 0) { k = id; break; } }
  s.cards.push(k ||= 'half'); return k;
}
/** 街でカードを使う。使えないときは ok:false */
export function useCard(G, s, k, rnd = Math.random) {
  const no = text => ({ ok: false, text }), rival = G.players.find(p => p !== s && !p.result);
  if (!s.cards.includes(k)) return no('そのカードは持っていない。');
  let text, m = 0;
  if (k === 'charter') { if (s.charter) return no('もう手配してある。'); s.charter = true; text = 'チャーター機を手配した。7,000km以内なら、どの街へも飛べる。'; }
  else if (k === 'half') { if (s.half) return no('もう使ってある。'); s.half = true; text = '次の運賃が半額になった。'; }
  else if (k === 'hold') { if (!rival) return no('相手はもう旅を終えている。'); if (rival.skip) return no('相手はもう1回休みになっている。'); rival.skip = 1; text = `${rival.name}の手続きを止めた。次の番は1回休み！`; }
  else if (k === 'steal') { if (!rival?.cards.length) return no('相手はカードを持っていない。'); dropCard(s, k); const c = rival.cards.splice(Math.floor(rnd() * rival.cards.length), 1)[0]; s.cards.push(c); text = `${rival.name}から「${CARDS[c].name}」をいただいた！`; note(s, CARDS[k].icon, text); return { ok: true, text, m }; }
  else if (k === 'expel') { if (!s.tanuki) return no('いまは散財ダヌキにつかれていない。'); s.tanuki = 0; if (rival) rival.tanuki = 1; text = rival ? `散財ダヌキを${rival.name}に押しつけた！` : '散財ダヌキは山へ帰っていった。'; }
  else if (k === 'spa') { if (s.hp >= 100) return no('体力は満タン。'); s.hp = 100; text = 'いい湯だった。体力が全回復！'; }
  else if (k === 'lucky') { m = [20000, 50000, 80000, 120000, 200000, 500000][Math.min(5, Math.floor(rnd() * 5.4))]; s.money += m; s.stats.earned += m; text = `福袋から${m.toLocaleString()}円！`; }
  else return no('サイコロを振るときに使うカード。');
  dropCard(s, k); note(s, CARDS[k].icon, text, { m }); return { ok: true, text, m };
}

// ── 店 ── 1つの街に店主は1人。決算のたびに収入が入り、相手が来たら名物代を受け取る
export const ownerOf = (G, id) => G.players.find(p => p.shops[id]);
export function shopOffer(G, s, id = s.city) {
  const own = ownerOf(G, id); if (id === 'antarctica' || (own && own !== s)) return null;
  const lv = own ? own.shops[id].lv : 0; if (lv >= SHOPS.length) return null;
  const value = r1k(SHOPS[lv].cost * (.7 + .3 * CITY[id].price)), cost = r1k(value * (s.job === 'trader' ? .8 : 1));
  return { lv, value, cost, name: `${CITY[id].card}の${SHOPS[lv].name}`, income: r1k(value * RATE) };
}
export function buyShop(G, s) {
  const o = shopOffer(G, s); if (!o || s.money <= o.cost) return null;
  s.money -= o.cost; const x = s.shops[s.city] ||= { lv: 0, v: 0 }; x.lv++; x.v += o.value;
  note(s, '🏪', `${CITY[s.city].name}に「${o.name}」を開いた`, { m: -o.cost }); return o;
}
export const shopValue = s => Object.values(s.shops).reduce((a, x) => a + x.v, 0);
/** 店のある大陸が増えるほど、収入が1割ずつ増える */
export const chain = s => 1 + .1 * Math.max(0, new Set(Object.keys(s.shops).map(continentOf)).size - 1);
export const income = s => r1k(shopValue(s) * RATE * chain(s));
export const nextPay = s => Math.ceil(((s.paid + 1) * PAYDAY - elapsed(s)) / 24);

// ── カジノ ── 色当て(約2分の1で2倍)と、一点賭け(6分の1で5.5倍)
export const BETS = { color: { name: '赤に賭ける', p: 18 / 37, x: 2 }, number: { name: '一点に賭ける', p: 1 / 6, x: 5.5 } };
export const MAX_PLAYS = 3;
export function gamble(s, kind, bet, rnd = Math.random) {
  bet = Math.min(bet, s.money); if (bet < 1000 || (s.did.casino || 0) >= MAX_PLAYS) return null;
  const B = BETS[kind], win = rnd() < B.p * (s.job === 'gambler' ? 1.2 : 1), m = win ? r1k(bet * (B.x - 1)) : -bet;
  s.did.casino = (s.did.casino || 0) + 1; s.money += m; s.stats[win ? 'win' : 'loss'] += Math.abs(m); if (win) s.stats.earned += m; else s.stats.lost -= m;
  note(s, '🎰', `カジノで${bet.toLocaleString()}円を賭け、${win ? '勝った！' : '負けた……'}`, { m }); return { win, bet, m, left: MAX_PLAYS - s.did.casino };
}

// ── 目的地 ── 全員共通。だれも直行便では行けない街を選び、世界をひと回りする順に出していく
/** 残りがこの日数を切ったら、最後の目的地が東京になる。一周のゴールはそれから */
export const finalDays = G => G.days <= 60 ? 15 : 20;
const shift = (a, b, dir) => (((CITY[b].lon - CITY[a].lon) * dir) % 360 + 360) % 360;
function finale(G) { G.dest = { to: HOME, prize: G.home ? 0 : HOME_PRIZE, final: true, hops: 0 }; for (const p of G.players) p.ending = true; }
export function newDest(G, rnd, by) {
  const act = G.players.filter(p => !p.result), short = G.days <= 60, me = by || act[0];
  if (!act.length) { G.dest = null; return; }
  const left = Math.min(...act.map(daysLeft)), seen = new Set(G.players.flatMap(p => [p.city, ...p.visited]));
  if (by && left < finalDays(G)) { finale(G); return; }
  const all = CITIES.filter(c => c.id !== 'antarctica' && c.id !== HOME && !seen.has(c.id)).map(c => { const h = hopsTo(c.id); return { id: c.id, min: Math.min(...act.map(p => h[p.city])), mine: h[me.city], far: shift(me.city, c.id, G.dir) }; }).filter(c => c.min >= 2);
  // 全員が2つ以上の街を経由する所を最優先。なければ条件を1段ずつゆるめる（直行できる街は選ばない）
  const front = c => c.far > 15 && c.far < (short ? 170 : 150), deep = c => c.min >= 3;
  const pool = [c => deep(c) && front(c), deep, c => c.mine >= 3 && front(c), c => c.mine >= 3, front, () => true].map(f => all.filter(f)).find(l => l.length) || [];
  if (!pool.length) { G.dest = null; return; }
  const c = pool[Math.floor(rnd() * pool.length)];
  G.dest = { to: c.id, prize: 100000 + 40000 * c.mine, hops: c.mine, due: elapsed(me) + (c.mine * 5 + 5) * 24 };
}
const TRICKS = [
  [.34, '高い土産を「ツケ」で山ほど買ってきた。', s => ({ m: -10000 * (3 + Math.floor(s * 6)) })],
  [.18, '一晩中、腹つづみを打ってうるさい。眠れなかった。', () => ({ h: -18 })],
  [.16, '切符を葉っぱに変えてしまった。買い直しで半日つぶれた。', () => ({ t: -12, m: -20000 })],
  [.14, '知らない人たちに、ごちそうをふるまっていた。', () => ({ m: -80000 })],
  [.10, '巨大な「大散財ダヌキ」に化けた！ 財布ごと宴会に使われた。', () => ({ p: -.25 })],
  [.08, '珍しく反省して、拾ったお金をくれた。', () => ({ m: 30000, big: true })],
];
async function tanukiTurn(G, s, io, rnd) {
  if (!s.versus && !s.tanuki && G.dest && !G.dest.final && elapsed(s) > G.dest.due) { s.tanuki = 1; s.stats.tanuki++; await io.tanukiCome(G, s, 'late'); return; }
  if (!s.tanuki) return;
  let x = rnd(), T = TRICKS[0]; for (const q of TRICKS) { T = q; if ((x -= q[0]) <= 0) break; }
  const d = apply(s, T[2](rnd())); s.tanuki = s.tanuki >= 3 ? 0 : s.tanuki + 1; d.gone = !s.tanuki; note(s, '🦝', `散財ダヌキ：${T[1]}`, d); await io.tanuki(s, T[1], d, T[0] === .1); await collapseCheck(s, io);
}
/** 決算。20日ごとに店の収入が入る。負けている人はカードを1枚もらう */
async function payday(G, s, io, rnd) {
  while (elapsed(s) >= (s.paid + 1) * PAYDAY && s.hours > 0) {
    s.paid++; const m = income(s), o = G.players.find(p => p !== s), behind = o && score(s).total < score(o).total, card = behind || !o ? giveCard(s, rnd) : null;
    s.money += m; s.stats.earned += m; s.stats.shop += m; note(s, '📈', `第${s.paid}回の決算。店の収入`, { m }); await io.payday(s, { m, n: s.paid, card, behind, shops: Object.keys(s.shops).length, chain: chain(s) });
  }
}

/** 1ゲームを最後まで進める。全員の旅が終わると戻る */
export async function run(G, io, rnd = Math.random) {
  if (!G.ready) {
    for (const s of G.players) {
      const ids = Object.keys(JOBS).map(k => [rnd(), k]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]);
      s.job = await io.job(G, s, ids); s.cards = []; for (let i = 0; i < (s.job === 'gambler' ? 4 : 2); i++) giveCard(s, rnd);
      prepareCity(s, rnd);
    }
    newDest(G, rnd); G.ready = true; await io.dest(G, null);
  }
  while (G.players.some(s => !s.result)) {
    const s = G.players[G.turn], key = `${G.round}-${G.turn}`;
    if (!s.result && s.skip) { s.skip = 0; note(s, '⛔', '足止めされて1回休み'); await io.skip(G, s); }
    else if (!s.result) {
      io.save(G); await io.turn(G, s);
      if (G.begun !== key) { G.begun = key; await tanukiTurn(G, s, io, rnd); }
      const end = failed(s) ? { type: 'over', reason: 'days' } : await playTurn(G, s, io, rnd);
      if (end) {
        s.result = end; s.tanuki = 0;
        if (end.type === 'goal') {
          s.home = ++G.home;
          if (s.home === 1) { s.money += HOME_PRIZE; s.stats.earned += HOME_PRIZE; note(s, '🏆', '一番乗りで帰国', { m: HOME_PRIZE }); for (const p of G.players) if (!p.result && p.hours > LAST_DAYS * 24) { p.limit -= p.hours - LAST_DAYS * 24; p.hours = LAST_DAYS * 24; p.cut = true; } }
        }
        if (G.players.some(p => !p.result)) finale(G);
        await io.finish(G, s);
      }
    }
    G.turn = (G.turn + 1) % G.players.length;
    if (!G.turn) { G.round++; if (G.dest && !G.dest.final) G.dest.prize = Math.max(100000, G.dest.prize - 10000); }
    const act = G.players.filter(p => !p.result);
    if (act.length && G.dest && !G.dest.final && Math.min(...act.map(daysLeft)) < finalDays(G)) { finale(G); await io.dest(G, null); }
  }
  return G;
}
/** 1人の番。街での行動を終え、次の街に着くまで */
async function playTurn(G, s, io, rnd) {
  const over = reason => ({ type: 'over', reason });
  while (true) {
    const act = await io.city(s, G);
    if (act.type === 'depart') {
      const bad = await travel(s, act.dep, act.opt, act.award, io, rnd);
      if (bad) return over(bad);
      // ゴール判定は期限ぴったりの到着も認める
      if (s.city === HOME && G.dest?.final && lapped(s) && s.hours >= 0) { note(s, '🏁', `世界一周を達成し、${CITY[HOME].name}に帰ってきた！`); return { type: 'goal' }; }
      if (failed(s)) return over(failed(s));
      const isNew = !s.visited.includes(s.city), c = CITY[s.city], more = {};
      if (isNew) { s.visited.push(s.city); note(s, c.icon, `${c.name}に到着。「${c.card}」を獲得`); } else note(s, '📍', `${c.name}に再び到着`);
      if (G.players.length > 1 && G.first[s.city] === undefined) { G.first[s.city] = s.i; s.firsts++; more.first = true; }
      const own = ownerOf(G, s.city);
      if (own && own !== s) { const m = r1k(own.shops[s.city].v * TOLL); s.money -= m; own.money += m; own.stats.earned += m; own.stats.toll += m; more.toll = { m, to: own.name }; note(s, '🏪', `${own.name}の店で名物代を払った`, { m: -m }); note(own, '🏪', `${s.name}が店に来た。名物代を受け取った`, { m }); }
      const hit = G.dest && !G.dest.final && G.dest.to === s.city, old = G.dest?.to;
      if (hit) {
        more.prize = G.dest.prize; s.money += more.prize; s.stats.earned += more.prize; s.dests++; note(s, '🎯', `目的地の${c.name}に一番乗り！`, { m: more.prize });
        const others = G.players.filter(p => p !== s && !p.result); for (const p of G.players) p.tanuki = 0;
        if (others.length) { const h = hopsTo(old), far = others.reduce((a, b) => h[b.city] > h[a.city] ? b : a); far.tanuki = 1; far.stats.tanuki++; more.tanuki = far.name; }
        newDest(G, rnd, s);
      }
      const met = G.players.find(p => p !== s && !p.result && p.city === s.city);
      if (met && !hit && (s.tanuki || met.tanuki)) { [s.tanuki, met.tanuki] = [met.tanuki, s.tanuki]; more.swap = s.tanuki ? s.name : met.name; }
      await io.arrive(s, isNew, settleQuests(s), more, G);
      if (hit) await io.dest(G, s);
      await payday(G, s, io, rnd);
      await collapseCheck(s, io);
      if (failed(s)) return over(failed(s));
      const rival = G.players.find(p => p !== s && !p.result && p.city === s.city && s.city !== HOME), stake = rival ? r1k(Math.min(DUEL, s.money, rival.money)) : 0;
      if (stake >= 10000 && await io.duel(s, rival, stake)) {
        let a, b; do { a = [0, 0].map(() => 1 + Math.floor(rnd() * 6)); b = [0, 0].map(() => 1 + Math.floor(rnd() * 6)); } while (a[0] + a[1] === b[0] + b[1]);
        const win = a[0] + a[1] > b[0] + b[1], m = win ? stake : -stake; s.money += m; rival.money -= m;
        note(s, '⚔️', `${rival.name}とサイコロ勝負。${win ? '勝った！' : '負けた……'}`, { m }); note(rival, '⚔️', `${s.name}とサイコロ勝負。${win ? '負けた……' : '勝った！'}`, { m: -m });
        await io.duelResult(s, rival, a, b, m);
      }
      const ice = s.city === 'antarctica', x = rnd();
      if (ice) await runEvent(s, io, ['antarctic'], rnd);
      else if (x < .12) await runEvent(s, io, ['city'], rnd, { big: true });
      else if (x < (isNew ? .40 : .30)) await runEvent(s, io, ['city'], rnd);
      if (failed(s)) return over(failed(s));
      prepareCity(s, rnd);
      return null;
    }
    let d, extra = {}; const ice = s.city === 'antarctica', c = CITY[s.city], H = act.type === 'sight' ? (ice ? LANDING : SIGHT) : act.type === 'rest' ? REST : WORK, food = ice ? 0 : -Math.round(FOOD * H.hours / 24);
    if (act.type === 'sight') {
      const cost = sightCost(s), fee = s.job === 'photo' ? 60000 : 0;
      d = apply(s, { t: -H.hours, h: -H.hp }); d.m = food - cost + fee; s.money += d.m; s.stats.earned += fee; extra.fee = fee;
      if (!s.gold.includes(s.city)) s.gold.push(s.city);
      note(s, '🌟', ice ? '南極大陸に上陸。「南極大陸」が金のカードに' : `${c.name}を観光。「${c.card}」が金のカードに`, d);
    } else if (act.type === 'rest') {
      const k = ice ? 1 : act.grade ?? 1, cost = restCost(s, k), bad = k === 0 && rnd() < .3;
      d = apply(s, { t: -H.hours, h: bad ? 8 : LODGE[k].hp }); s.money -= cost; d.m = -cost; extra = { grade: k, bad, card: k === 2 ? giveCard(s, rnd) : null };
      note(s, '🛏️', ice ? '探検船の船室で休んだ' : `${c.name}の${LODGE[k].name}に泊まった`, d);
    } else {
      const n = 1 + Math.floor(rnd() * 10); extra.n = n;
      d = apply(s, { m: workPay(s, n), big: true, t: -H.hours, h: -H.hp });
      note(s, '💪', `${c.name}で働いた（ルーレット${n}）`, d);
    }
    s.did.act = true;
    await io.cityResult(s, act.type, d, extra);
    await collapseCheck(s, io);
    if (act.type === 'sight' && !failed(s) && (ice || rnd() < .35)) await runEvent(s, io, ice ? ['antarctic'] : ['sight'], rnd);
    if (failed(s)) return over(failed(s));
  }
}

export const themeProgress = s => THEMES.map(t => { const n = t.cities.filter(c => s.gold.includes(c)).length, lv = t.steps.filter(x => n >= x).length; return { ...t, n, lv, bonus: lv ? THEME_BONUS[lv - 1] : 0 }; });
export const continentsOf = s => CONTINENTS.filter(k => s.visited.some(v => continentOf(v) === k));
/** 得点。お金・アイテム・都市・経験の4部門に分ける */
export function score(s) {
  const lands = continentsOf(s), th = themeProgress(s), won = th.filter(t => t.lv), rare = s.visited.filter(v => RARE[v]), goal = s.result?.type === 'goal';
  const days = Math.floor(daysLeft(s)), n = x => x.toLocaleString();
  const rows = [
    ['お金', '現金', '手元のお金', Math.round(s.money / 1000)],
    ['お金', '店', `${Object.keys(s.shops).length}都市`, Math.round(shopValue(s) / 1000)],
    ['アイテム', '名物カード', `${s.visited.length}枚`, s.visited.length * 40],
    ['アイテム', '金のカード', `${s.gold.length}枚`, s.gold.length * 80],
    ['アイテム', 'テーマ旅', won.length ? won.map(t => `${t.name}${'★'.repeat(t.lv)}`).join('、') : 'なし', th.reduce((a, t) => a + t.bonus, 0)],
    ['都市', '回った都市', `${s.visited.length}都市`, s.visited.length * 60],
    ['都市', '大陸', lands.length === 7 ? '七大陸制覇！' : `${lands.length}大陸`, lands.length * 120 + (lands.length === 7 ? 1500 : 0)],
    ['都市', '秘境', rare.length ? rare.map(v => CITY[v].name).join('、') : 'なし', rare.reduce((a, v) => a + RARE[v], 0)],
    ...(s.firsts ? [['都市', '一番乗り', `${s.firsts}都市`, s.firsts * 30]] : []),
    ['経験', '目的地の賞', `${s.dests}回`, s.dests * 150],
    ['経験', '届けた依頼', `${s.done}件`, s.done * 120],
    ['経験', '乗った航空会社', `${s.air.length}社`, s.air.length * 20],
    ['経験', '世界一周', goal ? `達成（残り${days}日）` : '未達成', goal ? 1000 : 0],
    ...(s.home === 1 && s.versus ? [['経験', '先に帰国', '1番', 300]] : []),
  ];
  const cats = {}; for (const r of rows) cats[r[0]] = (cats[r[0]] || 0) + r[3];
  const total = rows.reduce((a, r) => a + r[3], 0), rank = TITLES.find(t => total >= t[0] * s.limit / 2400);
  const { plane, rail, bus, ship } = s.stats, km = plane + rail + bus + ship, badges = [];
  if (lands.length === 7) badges.push('七大陸踏破');
  if (s.visited.includes('antarctica')) badges.push('南極到達');
  if (!plane) badges.push('空を飛ばない旅人');
  if (ship > km * .4) badges.push('海の申し子');
  if (rail + bus > km * .35) badges.push('大地を行く者');
  for (const k of ['S', 'O', 'T']) if (isElite(s, k)) badges.push(`${ALLIANCES[k].name}上級会員`);
  if (s.air.length >= 15) badges.push('翼の収集家');
  if (elapsed(s) <= 30 * 24) badges.push('韋駄天');
  if (!s.stats.collapse) badges.push('健康優良児');
  if (s.money >= 2000000) badges.push('大富豪');
  if (s.stats.win > 500000) badges.push('勝負師');
  if (s.dests >= 3) badges.push('目的地ハンター');
  if (Object.keys(s.shops).length >= 5) badges.push('世界の大店主');
  if (s.stats.tanuki >= 3) badges.push('タヌキの親友');
  badges.push(s.wind < 0 ? '西回り' : '東回り');
  return { rows, cats, total, title: rank[1], comment: rank[2], badges, km };
}
export const TITLES = [
  [13500, '伝説の旅人', 'あなたの旅は、世界中の酒場で語り継がれるだろう。'],
  [11000, '世界の達人', '地球はもう、あなたの庭のようなもの。'],
  [8500, '一流の冒険家', '計画も度胸も一級品。次は伝説を狙える。'],
  [5500, '一人前の旅人', '旅の楽しさも厳しさも、しっかり味わった。'],
  [-9999, '駆け足の旅人', '次はもっと寄り道してみよう。'],
];
export { CITIES, REGIONS };
