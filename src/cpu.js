// コンピューターの旅人。画面を持たないので、対戦相手にも自動検証にも使う
import { CITY, FROM, RARE, THEMES, CASINO, CARDS, HOME, hopsTo } from './data.js';
import { departures, daysLeft, spot, takeOffer, worth, gamble, canAct, canWork, canRest, useCard, buyInsurance, CHARTER, purse, canBiz, canUp, bizFee, tireOf } from './game.js';
import { routePath } from './geo.js';

// sight: 目的地が出ているあいだの、寄り道の観光への熱心さ  keep: 観光しても手元に残すお金  work: これより貧しければ働く  dest: 目的地をめざす強さ  read: 相手に先を越されそうな目的地への熱心さ  rush: 帰国を急ぐときの時間の重み  fresh: 初めての街への興味  ahead: 進む向きへの熱心さ
export const LEVELS = [null,
  { name: 'よわい', note: '気まぐれに旅する', noise: 170, sight: .45, work: 90000, pace: 26, fare: .5, hour: .3, quest: .4, rare: 0, dest: .5, theme: 0, smart: .35, keep: 60000, casino: .25, card: .4, safe: .2 },
  { name: 'ふつう', note: '計画を立てて進む', noise: 90, sight: .35, work: 120000, pace: 30, fare: .9, hour: .5, quest: .8, rare: 15, dest: .8, theme: 12, smart: .75, keep: 110000, casino: .08, card: .65, safe: .5 },
  { name: 'つよい', note: 'やりくり上手の旅慣れた人', noise: 10, sight: .05, work: 130000, pace: 30, fare: .65, hour: .9, fresh: 60, ahead: .5, quest: 1, rare: 30, dest: .95, theme: 35, smart: 1, keep: 100000, read: .4, rush: 2.1, casino: 0, card: 1, safe: .9 },
];
const km = (a, b) => a === b ? 0 : routePath({ a, b }, 'plane', a).km;
// いまの状態で大事なものほど重く見る。疲れていれば体力、乏しければお金、帰国が近ければ時間
export const expect = (c, s) => c.outcomes.reduce((a, o) => { const e = o[2], weak = s.hp < 40 ? 1.4 : 0, poor = s.money < 120000 ? 1.2 : 0, late = s.ending || daysLeft(s) < 18 ? 25 : 0; return a + o[0] * (worth(e, s.money) + (e.p === -1 ? -80 : 0) + (e.h || 0) * weak + (e.ill && weak ? -25 : 0) + (e.m || 0) / 1000 * poor + ((e.d || 0) + (e.t || 0) / 24) * late); }, 0);
export function cpuEvent(s, ev, L, rnd = Math.random) {
  if (rnd() > L.smart) return Math.floor(rnd() * ev.choices.length);
  const v = ev.choices.map(c => expect(c, s)); return v.indexOf(Math.max(...v));
}
export function cpuRoll(s, t, L, rnd = Math.random) {
  const left = t.n - t.pos;
  if (rnd() < L.card) {
    if (s.cards.includes('exact') && left <= 6 && left > 2) return { card: 'exact', pick: left };
    if (s.cards.includes('express') && left > 7) return { card: 'express' };
  }
  return {};
}
const JOB_LIKE = { backpacker: 5, photo: 4, saver: 3.5, climber: 3, talker: 3, sleeper: 2.5, miler: 2.5, gourmet: 2, explorer: 2, busker: 2 };
export const cpuJob = (ids, L, rnd = Math.random) => rnd() < L.smart ? ids.reduce((a, b) => JOB_LIKE[b] > JOB_LIKE[a] ? b : a) : ids[Math.floor(rnd() * ids.length)];

/** 街での行動を1つ決める。時間のかからないことは、その場で済ませて notes に残す */
export function cpuCity(s, G, L, rnd = Math.random, notes = []) {
  const days = daysLeft(s), D = G.dest, dir = Math.abs(s.wind) > 40 ? Math.sign(s.wind) : G.dir, left = 360 - s.wind * dir, pace = L.pace * Math.min(1, G.days / 45), hurry = !!D?.final || days < 5 + left / 360 * pace;
  const use = k => { if (!s.cards.includes(k) || rnd() > L.card) return false; const r = useCard(G, s, k, rnd); if (r.ok) notes.push(`${CARDS[k].icon}${CARDS[k].name}：${r.text}`); return r.ok; };
  if (s.offer && rnd() < L.quest) { takeOffer(s); notes.push('たのまれごとを引き受けた'); }
  if (s.hp < 40 || s.ill) use('spa');
  if (!s.trail.length && rnd() < L.safe && buyInsurance(s)) notes.push('📄 海外旅行保険に入った');
  if (CASINO.has(s.city) && rnd() < L.casino && s.money > 200000) { const r = gamble(s, rnd() < .6 ? 'color' : 'number', 30000, rnd); if (r) notes.push(`カジノで${Math.abs(r.m).toLocaleString()}円${r.win ? '勝った' : '負けた'}`); }
  const free = canAct(s);
  if (s.city === 'antarctica' && !s.seen.antarctica && free && days > 13) return { type: 'sight', spot: 0 };
  if (canRest(s) && (s.hp < 38 || s.ill) && days > 3) return { type: 'rest', grade: s.money > 60000 ? 1 : 0 };
  const want = s.quests.find(q => q.kind === 'see' && q.to === s.city);
  if (free && want && s.money > spot(s, want.spot).cost + 20000 && days > 4) return { type: 'sight', spot: want.spot };
  if (canWork(s) && s.money < (s.ending ? 150000 : L.work) && days > 3 && s.hp > 16) return { type: 'work', gig: L.smart > .9 ? (s.job === 'busker' || s.money < 40000 ? 'live' : 'sell') : ['day', 'live', 'sell'][Math.floor(rnd() * 3)] };
  if (free && s.hp > 34 && (!hurry || days > 7 + left / 360 * pace)) for (const k of [2, 1, 0]) { const S = spot(s, k); if (!S.done && s.money > S.cost + L.keep && rnd() < (D ? L.sight : 1) * (k === 2 && s.money < 250000 ? .7 : 1)) return { type: 'sight', spot: k }; }

  if (D && !hurry && s.cards.includes('charter') && hopsTo(D.to)[s.city] >= 2 && km(s.city, D.to) < CHARTER.km && s.money > 120000) use('charter');
  let deps = departures(s);
  if (s.cards.includes('half') && Math.min(...deps.map(d => d.min)) < s.money && s.money < 600000 && use('half')) deps = departures(s);
  let best = null, bv = -1e9; const hd = hopsTo(hurry || !D ? HOME : D.to), now = hd[s.city];
  // 相手のほうがずっと近い目的地は、深追いしない
  const gap = !hurry && D && L.read ? Math.min(...G.players.filter(p => p !== s && !p.result).map(p => hd[p.city] - now)) : 0, aim = L.dest * (gap < 0 ? L.read : 1);
  for (const d of deps) {
    if (d.to === 'antarctica') continue;
    const hub = FROM[d.to].length;
    for (const o of d.options) {
      if (!o.ok && !o.award) continue;
      const fare = o.award ? 5000 : o.fare, adv = o.path.wind * dir;
      let x = d.goal ? 1e6 : 0;
      if (d.to === HOME && !d.goal) x -= 400;
      if (fare > s.money) x -= (hurry ? 20 : 140) + (fare - s.money) / 1000; // 借金はなるべく避ける
      x -= fare / 1000 * (hurry ? .4 : L.fare) + o.total * (hurry ? L.rush || L.hour : L.hour); x += rnd() * L.noise;
      if (hurry) { x += adv * 2.4 + Math.min(60, hub); if (left - adv < 200) x += (now - hd[d.to]) * 90; }
      else {
        x += (d.isNew ? L.fresh ?? 45 : -50) + Math.max(-60, Math.min(60, adv)) * (adv < 0 ? 1.4 : L.ahead ?? .4) + Math.min(60, hub) * .25;
        if (D) x += (now - hd[d.to]) * 190 * aim + (km(s.city, D.to) - km(d.to, D.to)) / 300 * aim;
        if (s.quests.some(q => q.to === d.to)) x += 110;
        if (d.isNew && RARE[d.to]) x += L.rare * Math.min(2, RARE[d.to] / 25);
        if (d.isNew && THEMES.some(t => t.cities.includes(d.to))) x += L.theme;
      }
      if (x > bv) { bv = x; best = { type: 'depart', dep: d, opt: o, award: o.award }; }
    }
  }
  // 長い便で、お金に余裕があるか、着くころに倒れそうなら、ビジネスクラスにする
  if (best && canBiz(best.opt)) { const o = best.opt, fee = bizFee(s, o), rest = s.money - (best.award ? 5000 : o.fare) - fee; const low = s.hp - tireOf(s, o) < 60; if (o.ride >= 5 && low && canUp(s, o, best.award) && rnd() < L.smart) best.biz = 'mile'; else if (rest > L.keep * .6 && (o.ride >= 6 || s.hp - tireOf(s, o) < 15) && (s.hp - tireOf(s, o) < 45 || rest > 350000) && rnd() < L.smart) best.biz = 'yen'; }
  return best || { type: 'work', gig: 'day' };
}
