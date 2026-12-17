// コンピューターの旅人。画面を持たないので、対戦相手にも自動検証にも使う
import { CITY, FROM, RARE, THEMES, CASINO, CARDS, HOME, hopsTo, LODGE } from './data.js';
import { departures, daysLeft, restCost, sightCost, takeOffer, worth, gamble, canAct, canWork, shopOffer, buyShop, useCard, CHARTER } from './game.js';
import { routePath } from './geo.js';

// shop: 店を買う積極さ  keep: 手元に残すお金  work: これより貧しければ働く  dest: 目的地をめざす強さ
export const LEVELS = [null,
  { name: 'よわい', note: '気まぐれに旅する', noise: 110, sight: .5, work: 120000, pace: 26, fare: .5, hour: .3, quest: .4, rare: 0, dest: .45, theme: 0, smart: .35, shop: .25, keep: 250000, casino: .3, card: .4 },
  { name: 'ふつう', note: '計画を立てて進む', noise: 65, sight: .65, work: 150000, pace: 30, fare: .9, hour: .5, quest: .8, rare: 15, dest: .75, theme: 12, smart: .75, shop: .45, keep: 250000, casino: .12, card: .65 },
  { name: 'つよい', note: '店もカードも使いこなす', noise: 10, sight: .95, work: 160000, pace: 31, fare: .8, hour: .6, quest: 1, rare: 30, dest: 1, theme: 35, smart: 1, shop: 1, keep: 190000, casino: 0, card: 1 },
];
const km = (a, b) => a === b ? 0 : routePath({ a, b }, 'plane', a).km;
export const expect = (c, s) => c.outcomes.reduce((a, o) => a + o[0] * (worth(o[2], s.money) + (o[2].p === -1 ? -80 : 0)), 0);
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
  return { n: s.hp > 50 && s.money > 150000 && left > 6 && L.smart > .5 ? 2 : 1 };
}
export const cpuDuel = (s, rival, L, rnd = Math.random) => rnd() < .5 && s.money > 250000;
const JOB_LIKE = { trader: 5, backpacker: 4, climber: 3, photo: 3, doctor: 2, gambler: 2 };
export const cpuJob = (ids, L, rnd = Math.random) => rnd() < L.smart ? ids.reduce((a, b) => JOB_LIKE[b] > JOB_LIKE[a] ? b : a) : ids[Math.floor(rnd() * ids.length)];

/** 街での行動を1つ決める。時間のかからないことは、その場で済ませて notes に残す */
export function cpuCity(s, G, L, rnd = Math.random, notes = []) {
  const days = daysLeft(s), D = G.dest, dir = Math.abs(s.wind) > 40 ? Math.sign(s.wind) : G.dir, left = 360 - s.wind * dir, hurry = !!D?.final || days < 5 + left / 360 * L.pace;
  const rival = G.players.find(p => p !== s && !p.result), use = k => { if (!s.cards.includes(k) || rnd() > L.card) return false; const r = useCard(G, s, k, rnd); if (r.ok) notes.push(`${CARDS[k].icon}${CARDS[k].name}：${r.text}`); return r.ok; };
  if (s.offer && rnd() < L.quest) { takeOffer(s); notes.push('依頼を引き受けた'); }
  use('lucky'); if (s.tanuki) use('expel'); if (rival?.cards.length) use('steal');
  if (rival && !rival.skip && D && (D.final || hopsTo(D.to)[rival.city] <= 2)) use('hold');
  if (s.hp < 40) use('spa');
  if (CASINO.has(s.city) && rnd() < L.casino && s.money > 250000) { const r = gamble(s, rnd() < .6 ? 'color' : 'number', 50000, rnd); if (r) notes.push(`カジノで${Math.abs(r.m).toLocaleString()}円${r.win ? '勝った' : '負けた'}`); }
  for (let i = 0; i < 3 && days > 14; i++) { const o = shopOffer(G, s); if (!o || s.money < o.cost + L.keep || rnd() > L.shop) break; buyShop(G, s); notes.push(`🏪「${o.name}」を${o.cost.toLocaleString()}円で開いた`); }
  const free = canAct(s);
  if (s.city === 'antarctica' && !s.gold.includes('antarctica') && free) return { type: 'sight' };
  if (free && s.hp < 42 && days > 3) return { type: 'rest', grade: s.money > 500000 && L.smart > .7 && s.cards.length < 4 ? 2 : s.money > 60000 ? 1 : 0 };
  if (canWork(s) && s.money < (hurry ? 110000 : L.work) && days > 3 && s.hp > 14) return { type: 'work' };
  const theme = THEMES.some(t => t.cities.includes(s.city));
  if (free && !s.gold.includes(s.city) && s.hp > 45 && (!hurry || days > 10 + left / 360 * L.pace) && s.money > sightCost(s) + 80000 && rnd() < L.sight * (theme ? 1 : .8)) return { type: 'sight' };
  if (free && s.hp < 62 && !hurry && rnd() < .5) return { type: 'rest', grade: 1 };

  if (D && !hurry && s.cards.includes('charter') && hopsTo(D.to)[s.city] >= 2 && km(s.city, D.to) < CHARTER.km && s.money > 120000) use('charter');
  let deps = departures(s);
  if (s.cards.includes('half') && Math.min(...deps.map(d => d.min)) < s.money && s.money < 600000 && use('half')) deps = departures(s);
  let best = null, bv = -1e9; const hd = hopsTo(hurry || !D ? HOME : D.to), now = hd[s.city];
  for (const d of deps) {
    if (d.to === 'antarctica') continue;
    const hub = FROM[d.to].length, toll = rival?.shops[d.to]?.v || 0;
    for (const o of d.options) {
      if (!o.ok && !o.award) continue;
      const fare = o.award ? 5000 : o.fare, adv = o.path.wind * dir;
      let x = d.goal ? 1e6 : 0;
      if (d.to === HOME && !d.goal) x -= 400;
      x -= fare / 1000 * (hurry ? .4 : L.fare) + o.total * L.hour + toll * .25 / 1000; x += rnd() * L.noise;
      if (hurry) { x += adv * 2.4 + Math.min(60, hub); if (left - adv < 200) x += (now - hd[d.to]) * 90; }
      else {
        x += (d.isNew ? 45 : -50) + Math.max(-60, Math.min(60, adv)) * .4 + Math.min(60, hub) * .25;
        x += (now - hd[d.to]) * 190 * L.dest + (D ? (km(s.city, D.to) - km(d.to, D.to)) / 300 * L.dest : 0);
        if (s.quests.some(q => q.to === d.to)) x += 90;
        if (d.isNew && RARE[d.to]) x += L.rare * Math.min(2, RARE[d.to] / 250);
        if (d.isNew && THEMES.some(t => t.cities.includes(d.to))) x += L.theme;
      }
      if (x > bv) { bv = x; best = { type: 'depart', dep: d, opt: o, award: o.award }; }
    }
  }
  return best || { type: 'work' };
}
