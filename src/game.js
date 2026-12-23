// ゲーム進行。画面は io に任せるので、自動プレイでも検証できる。時間の単位は「時間」。
import { CITIES, CITY, MODES, FROM, AIRLINES, ALLIANCES, FEW, RARE, RARE_STEPS, POLES, POLES_K, DEAR, perSquare, THEMES, THEME_BONUS, CONTINENTS, continentOf, REGIONS, HOME, hopsTo, CARDS, MAX_CARDS, INSURANCE, JOBS, LODGE, SPOTS, GIGS } from './data.js';
import { SIGHTS } from './sights.js';
import { EVENTS } from './events.js';
import { routePath } from './geo.js';

export const START = { days: 100, hp: 100 };
/** 旅の予算。1日あたり2万円（50日で100万円、100日で200万円） */
export const budget = days => days <= 35 ? 800000 : days * 20000; // 30日の旅は、一周ぶんの運賃が重いので多め
export const START_UTC = Date.UTC(2026, 11, 1, 0); // 日本時間 12月1日 9:00
export const FOOD = 10000;      // 1日の食費と雑費（ふつうの宿代こみ）
const COLLAPSE = { hours: 72, money: 40000, hp: 50 };
export const REST = { hours: 24 }, LANDING = { hours: 120, hp: 16, k: 450 };
export const TAX = 5000, MAX_QUESTS = 2, CHARTER = { km: 7000, fare: 60000 };
export const JET = 10; // 時差ぼけで減る体力
/** 着いた街で出来事が起きる割合。初めての街 / 来たことのある街 / そのうち大きな出来事 */
export const ARRIVE = { fresh: .24, again: .14, big: .04 };
/** 疲れている（体力が TIRED 未満）と、観光の思い出がこの倍率になる */
export const WEARY = .8;
export const FINE = 10000, MAX_ACTS = 3, TIRED = 30, DEST_K = 130, QUEST_K = 45, MEET_K = 20, LAP_K = 600;
/** 七つの大陸すべてに立った人への特別な思い出 */
export const grandK = () => 1800;
// 借金。LIMIT まで借りられ、1日1%の利息がつく。旅の終わりに残っていると、1万円ごとに思い出が減る
export const DEBT = { limit: 200000, rate: .01, k: 12 };
const r100 = x => Math.round(x / 100) * 100, r1 = x => Math.round(x * 10) / 10, r1k = x => Math.round(x / 1000) * 1000;

/** players: [{name, cpu: 0〜3（0は人間）}] */
export function newGame(players = [{ name: 'あなた', cpu: 0 }], days = START.days, dir = Math.random() < .5 ? 1 : -1) {
  return { v: 5, turn: Math.floor(Math.random() * players.length), round: 1, moves: 0, streak: 1, days, dest: null, home: 0, met: {}, dir, ready: false, begun: '', seed: Math.floor(Math.random() * 1e6), players: players.map((p, i) => ({ ...newState(p, i, days), versus: players.length > 1 })) };
}
function newState({ name, cpu }, i, days) {
  return {
    i, name, cpu, limit: days * 24, money: budget(days), hours: days * 24, hp: START.hp, city: HOME, wind: 0, fx: 1, visited: [HOME], gold: [], log: [], recent: [], did: {}, trail: [],
    miles: { S: 0, O: 0, T: 0 }, flown: { S: 0, O: 0, T: 0 }, quests: [], offer: null, sale: null, done: 0, flags: {}, air: [], job: '', cards: [], half: false, charter: false, ill: false, ending: false, dests: 0, result: null,
    seen: {}, pts: { sight: 0, hap: 0, view: 0, meet: 0, dest: 0, quest: 0 }, mem: [],
    stats: { plane: 0, rail: 0, bus: 0, ship: 0, events: 0, collapse: 0, late: 0, longest: 0, earned: 0, lost: 0, win: 0, loss: 0, gigs: 0, fine: 0 },
  };
}
export const daysLeft = s => Math.max(0, s.hours / 24);
/** いま払える額。所持金と、まだ借りられる額 */
export const purse = s => s.money + DEBT.limit + (s.tab || 0);
export const elapsed = s => s.limit - s.hours;
export const utcNow = s => START_UTC + elapsed(s) * 3600e3;
/** その街の現地時刻（標準時）。UTCとして読む Date を返す */
export const localTime = (s, id = s.city, plus = 0) => new Date(utcNow(s) + (CITY[id].tz + plus) * 3600e3);
const ICE = s => s.city === 'antarctica';
export const spotsOf = id => SIGHTS[id];
/** 観光 k(0〜2) の費用・時間・体力・思い出。もう見た所なら done */
export function spot(s, k) {
  if (ICE(s)) return { ...LANDING, name: SIGHTS.antarctica[0], kind: '上陸探検', cost: 0, done: !!s.seen.antarctica };
  // 入場料や案内料は、その街の物価にそのまま比例する。ゴリラの森や環礁のように、世界のどこでも高くつく体験は別に上乗せする
  const T = SPOTS[k], dear = k === 2 && DEAR[s.city] || 1, weary = s.hp < TIRED && !s.ill, food = Math.round(FOOD * T.hours / 24 * living(s) * s.fx / 100) * 100;
  return { ...T, kind: T.name, name: SIGHTS[s.city][k], dear: dear > 1, cost: r100(T.cost * CITY[s.city].price * dear * thrift(s) * s.fx) + food, hp: s.job === 'climber' ? Math.ceil(T.hp / 2) : T.hp, k: Math.round(T.k * (1 + (dear - 1) * .3) * (s.job === 'photo' ? 1.2 : 1) * (s.ill ? .6 : weary ? WEARY : 1)), weary, done: !!s.seen[s.city]?.includes(k) };
}
/** その街での1日の食費と雑費の重さ。物価の安い街では半分ほど、高い街では1.5倍ほど */
export const living = s => ICE(s) ? 1 : .3 + .7 * CITY[s.city].price;
const thrift = s => s.job === 'saver' ? .7 : 1;
export const restCost = (s, k = 1) => ICE(s) ? 0 : r100(LODGE[k].cost * CITY[s.city].price * thrift(s) * s.fx);
/** 秘境に着いたときの思い出 */
export const rareK = (s, id) => Math.round((RARE[id] || 0) * (s.job === 'explorer' ? 1.5 : 1));
const rares = s => s.visited.filter(v => RARE[v]);
/** 秘境めぐり。訪れた数が増えるほど、まとめて思い出になる。{n: 訪れた数, k: 思い出, next: 次の段階} */
export const rareTour = s => { const n = rares(s).length, st = RARE_STEPS.filter(x => n >= x[0]).at(-1); return { n, k: st ? st[1] : 0, next: RARE_STEPS.find(x => n < x[0]) || null }; };
export const poles = s => POLES.every(c => s.visited.includes(c));
/** 1つの街にいるあいだにできる行動（観光・宿・資金かせぎ）は3つまで */
export const actsLeft = s => MAX_ACTS - (s.did.n || 0);
export const canAct = s => actsLeft(s) > 0;
/** 宿は1つの街で1回。疲れきっているときと体調不良のときは、何度でも泊まれる */
export const canRest = s => (!s.did.rest || s.hp < TIRED || s.ill) && (s.hp < 100 || s.ill);
/** 観光のあとで出来事が起きる割合（街歩き・名所・特別な体験） */
const SIGHT_EVENT = [.08, .15, .28];
/** 滞在の見積もり。観光 spots をこなし、最後に宿 grade（null なら泊まらない）に泊まったときの合計。faint: 途中で体力が尽きる */
export function planStay(s, spots, grade = null) {
  const v = { ...s }, out = { hours: 0, cost: 0, k: 0, down: 0, up: 0, n: 0 };
  for (const k of [...spots].sort()) { const S = spot(v, k); if (S.done) continue; out.n++; out.hours += S.hours; out.cost += S.cost; out.k += S.k; out.down += S.hp; v.hp -= S.hp; }
  out.faint = v.hp <= 0; v.hp = Math.max(0, v.hp);
  if (grade !== null) { const g = ICE(s) ? 1 : grade; out.hours += REST.hours; out.cost += restCost(s, g); out.k += LODGE[g].k || 0; out.up = Math.min(START.hp - v.hp, LODGE[g].hp); v.hp += out.up; }
  out.hp = v.hp; return out;
}
/** この額に届くまでは、行動の数に関係なく働ける */
export const poorLine = s => s.ending ? 150000 : 60000;
export const canWork = s => !ICE(s) && (canAct(s) || s.money < poorLine(s));
export const gigPay = (s, g, n) => { const x = GIGS[g].pay(n); return x <= 0 ? x : r1k(x * (.6 + .4 * CITY[s.city].price) * (g === 'live' && s.job === 'busker' ? 2 : 1)); };
/** 思い出を増やす。大きなものはアルバムに残す */
function remember(s, cat, k, icon, text) {
  if (cat === 'hap' && s.job === 'talker') k = Math.round(k * 1.3);
  s.pts[cat] += k; if (k >= 14) s.mem.push({ icon, text, k, city: s.city, day: Math.min(s.limit / 24, dayNo(s)) });
  return k;
}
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
export const mileNeed = km => km < 2500 ? 6000 : km < 5500 ? 12000 : km < 9500 ? 20000 : 28000;
/** ビジネスクラスへの変更に要るマイル */
export const upNeed = km => km < 2500 ? 3000 : km < 5500 ? 6000 : km < 9500 ? 10000 : 15000;

/** 週に何便あるかの推定。会社が多い路線、大きな空港どうしほど多く、遠いほど少ない。会社ごとにも差がある */
const STEPS = [2, 3, 4, 5, 7, 14, 21, 28];
export function weekly(r, code, km) {
  const a = FROM[r.a].length, b = FROM[r.b].length;
  if (r.mode === 'ship') return r.h <= 3 ? 28 : r.h <= 24 ? 7 : r.h <= 60 ? 3 : 2;
  if (r.mode !== 'plane') return r.h <= 8.5 ? 28 : r.h <= 14 ? 14 : r.h <= 48 ? 7 : 3;
  if (FEW.has(r.a) || FEW.has(r.b)) return hash(code + r.a + r.b + 'w') < .5 ? 3 : 4;
  const x = (r.n >= 5 ? 16 : r.n === 4 ? 12 : r.n === 3 ? 9 : r.n === 2 ? 7 : 5) * (Math.min(a, b) >= 30 ? 1.25 : Math.min(a, b) < 12 ? .75 : 1) * (km > 9000 ? .75 : km < 2000 ? 1.4 : 1) * (.55 + hash(code + r.a + r.b + 'w'));
  return STEPS.reduce((p, c) => Math.abs(c - x) < Math.abs(p - x) ? c : p);
}
const READY = 6; // 荷物をまとめて空港へ行き、搭乗手続きをするまでの時間
/** 次の便。days: 運航する曜日（毎日なら null） at: 出発の現地時刻 wait: 出発までの時間 */
export function nextFlight(s, id, f) {
  const now = localTime(s).getTime() / 3600e3, h = hash(id), per = Math.max(1, f / 7), first = 6 + Math.floor(h * 17 / per * 12) / 12;
  const days = f < 7 ? Array.from({ length: f }, (_, k) => (Math.floor(k * 7 / f) + Math.floor(h * 97)) % 7).sort((a, b) => a - b) : null;
  for (let d = Math.floor(now / 24); ; d++) {
    if (days && !days.includes((d + 4) % 7)) continue; // 1970年1月1日は木曜日
    for (let k = 0; k < per; k++) { const at = d * 24 + first + Math.floor(k * 17 / per * 12) / 12; if (at >= now + READY) return { f, days, at: Math.round(at * 3600e3), wait: at - now }; }
  }
}

/** ビジネスクラスへの変更料金。12,000円＋飛行1時間あたり4,000円。長距離ではエコノミーの運賃の半分ほどが上乗せになる。格安航空と小型機にはない */
export const canBiz = o => o.mode === 'plane' && !o.lcc && !o.charter;
export const bizFee = (s, o) => r100((12000 + 4000 * o.ride) * s.fx);
/** マイルでビジネスクラスに変えられるか。特典航空券と合わせるときは、両方の分が要る */
export const canUp = (s, o, award) => canBiz(o) && o.al !== '-' && s.miles[o.al] >= upNeed(o.km) + (award ? o.need : 0);
/** 乗っているあいだの疲れやすさ。ビジネスクラスは半分 */
const tiring = (s, o, biz) => (o.lcc ? 1.35 : 1) * (biz ? .5 : 1) * (o.al && isElite(s, o.al) ? .6 : 1) * (s.job === 'climber' ? .5 : 1);
/** 到着までに減る体力の目安 */
export const tireOf = (s, o, biz) => { const k = o.n / (biz ? 7 : 3.5) + .5; return Math.round((o.ride * MODES[o.mode].hp + (MODES[o.mode].roll || 0) * k * (k + 1) / 2) * tiring(s, o, biz)); };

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
      o.total = r1(o.ride + o.wait); o.later = to === 'antarctica' && !s.tab; o.ok = !o.fare || o.later || o.fare <= purse(s); map.get(to).options.push(o);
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
          ...nextFlight(s, code + s.city + to, weekly(r, code, km)), few,
          fare: sale ? r100(full * .55) : full, sale, full, miles: A.al === '-' ? 0 : Math.round(km * .621 * (s.job === 'miler' ? 1.5 : 1)), need,
          award: A.al !== '-' && s.miles[A.al] >= need && purse(s) >= TAX * s.fx,
        });
      }
    } else {
      const back = s.city === 'antarctica';
      add({ name: r.op, ride: r.h, ...(back ? { wait: 0 } : nextFlight(s, r.op + s.city + to, weekly(r))), fare: back ? 0 : r100(r.fare * s.fx), color: MODES[r.mode].color });
    }
  }
  if (s.charter) for (const c of CITIES) {
    if (c.id === s.city || c.id === 'antarctica') continue;
    const path = routePath({ a: s.city, b: c.id }, 'plane', s.city), km = Math.round(path.km); if (km > CHARTER.km) continue;
    if (!map.has(c.id)) map.set(c.id, { to: c.id, options: [], km, isNew: !s.visited.includes(c.id), goal: c.id === HOME && !!s.ending && Math.abs(s.wind + path.wind) > 350, wind: path.wind });
    const ride = flightHours(s.city, c.id, km, path.wind), n = Math.max(2, Math.round(ride));
    map.get(c.id).options.push({ name: '小型機の相乗り便', charter: true, al: '-', miles: 0, color: '#7a4fd0', ride, wait: 12, per: 1, n, par: Math.floor(n / 3.5) + 1, km, path, mode: 'plane', total: r1(ride + 12), fare: CHARTER.fare, ok: purse(s) >= CHARTER.fare });
  }
  const out = [...map.values()];
  for (const d of out) { d.options.sort((a, b) => a.fare - b.fare); d.min = d.options[0].fare; d.fast = Math.min(...d.options.map(o => o.total)); d.ride = Math.min(...d.options.map(o => o.ride)); }
  out.sort((a, b) => b.goal - a.goal || a.km - b.km);
  depCache.set(s, { key, out });
  return out;
}
/** 途中のマス。photo=車窓の一枚 delay=足止め card=持ち物 event=出来事 */
function makeSquares(n, rnd) {
  const sq = Array.from({ length: n + 1 }, () => { const x = rnd(); return x < .09 ? 'event' : x < .27 ? 'photo' : x < .38 ? 'delay' : x < .46 ? 'card' : x < .54 ? 'heart' : x < .62 ? 'boost' : 'plain'; });
  sq[0] = 'start'; sq[n] = 'goal'; return sq;
}
const VIEWS = {
  plane: ['雲の切れ間に、知らない国の灯り', '翼の先にかかった、まるい虹', '朝焼けに染まる雲の海', '眼下をゆっくり流れる大河', '雪をかぶった山脈の行列', '窓の霜がつくった花もよう'],
  rail: ['線路ぎわで手をふる子どもたち', '鉄橋から見下ろした谷', 'どこまでも続くひまわり畑', '無人駅のベンチで眠る猫', '車窓をならんで走る馬の群れ'],
  bus: ['峠の茶屋で飲んだ一杯', '屋根に羊を乗せた前の車', '道ばたの果物売りの笑顔', '地平線へまっすぐ伸びる道', '夕立のあとの土の匂い'],
  ship: ['船と競走するイルカ', '水平線に沈む夕日', '甲板で聞いた知らない歌', '港の灯が遠ざかる夜', '海に落ちてくる流れ星'],
};
const DELAYS = { plane: ['手荷物検査に長い列', '搭乗口が直前に変更', '機体の点検で出発待ち', '混雑で着陸の順番待ち'], rail: ['信号の故障で停車', '線路に牛が入りこんだ', '乗りかえの列車が遅れている'], bus: ['道路工事で大渋滞', '検問所で荷物を全部あけた', 'エンジンの水を足して休憩'], ship: ['霧で速度を落とした', '港が混んで沖で待機', '高波で進路を変更'] };
/** 効果を適用する。p は「いまの所持金に対する割合」。-1 でも靴下に隠した3,000円だけは残る */
const cash = (s, e) => e.p ? (e.p < 0 ? -Math.max(0, r1k(Math.min(s.money - 3000, s.money * -e.p))) : Math.min(2000000, r1k(Math.max(0, s.money) * e.p))) : e.m ? (e.m < 0 ? r100(e.m * s.fx) : e.big ? e.m : r100(e.m)) : 0;
function apply(s, e, insured) {
  let m = cash(s, e), ins = 0;
  if (insured && m <= -10000 && s.cards.includes('guard') && !e.bet) { ins = -m; dropCard(s, 'guard'); }
  const h = Math.max(-s.hp, Math.min(START.hp - s.hp, Math.round(e.h || 0))), t = e.t || (e.d || 0) * 24;
  m += ins; s.money += m; s.hours += t; s.hp += h; if (m > 0) s.stats.earned += m; else s.stats.lost -= m;
  if (e.fx) s.fx = Math.round(Math.max(.8, Math.min(1.3, s.fx * e.fx)) * 100) / 100;
  if (e.mi) for (const k in s.miles) s.miles[k] += e.mi;
  if (e.ill) s.ill = true;
  return { m, t, h, s: e.s || 0, fx: e.fx ? s.fx : 0, ins, mi: e.mi || 0, ill: !!e.ill };
}
/** 選択肢に表示する効果の見込み。money を渡すと割合の効果も金額に直す */
export const worth = (e, money = 1000000) => ((e.m || 0) + (e.p ? Math.max(0, money) * e.p : 0)) / 1000 + (e.h || 0) * .9 + ((e.d || 0) + (e.t || 0) / 24) * 25 + (e.s || 0) * 2 + (e.mi || 0) / 150 + (e.k || 0) * 1.2 - (e.ill ? 25 : 0) + (e.fx ? (1 - e.fx) * 150 : 0);
export function preview(s, choice) {
  if (choice.outcomes.length > 1) {
    const best = choice.outcomes.reduce((a, b) => worth(b[2], s.money) > worth(a[2], s.money) ? b : a), bad = choice.outcomes.reduce((a, b) => worth(b[2], s.money) < worth(a[2], s.money) ? b : a);
    return { chance: Math.round(best[0] * 100), k: best[2].k || 0, up: cash(s, best[2]), down: cash(s, bad[2]), dh: bad[2].h < 0 ? bad[2].h : 0, dt: Math.min(0, bad[2].t || (bad[2].d || 0) * 24), ill: !!bad[2].ill };
  }
  const e = choice.outcomes[0][2];
  return { m: cash(s, e), t: e.t || (e.d || 0) * 24, h: e.h || 0, s: e.s || 0, mi: e.mi || 0, k: e.k || 0 };
}

const note = (s, icon, text, d) => s.log.push({ day: Math.min(s.limit / 24, dayNo(s)), icon, text, m: d?.m || 0, h: d?.h || 0, t: d?.t || 0 });
const failed = s => s.hours <= 0 ? 'days' : null;

async function collapseCheck(s, io) {
  if (s.hp > 0) return;
  s.hp = COLLAPSE.hp; s.hours -= COLLAPSE.hours; s.money -= COLLAPSE.money; s.stats.collapse++;
  const d = { m: -COLLAPSE.money, t: -COLLAPSE.hours, h: COLLAPSE.hp, s: 0 };
  note(s, '🛌', '体力が尽きて入院', d); s.ill = false;
  await io.collapse(s, d);
}
/** where: 起きる場所の候補。都市限定のイベントは優先する。big: 大きな出来事 */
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
  const d = apply(s, out[2], ev.ins);
  d.k = out[2].k ? remember(s, 'hap', out[2].k, ev.icon, `${view.title} ── ${fill(out[1])}`) : 0;
  note(s, ev.icon, `${view.title}：${fill(out[1])}`, d);
  await io.eventResult(s, view, choice.label, fill(out[1]), d);
  await collapseCheck(s, io);
  return d;
}
const pass = (s, h, food = true, x = 1) => { s.hours -= h; if (food) s.money -= Math.round(FOOD * h / 24 * x * s.fx / 10) * 10; };

/** 前回からたった日数ぶんの利息 */
function interest(s) {
  const days = ((s.owed ?? s.hours) - s.hours) / 24; s.owed = s.hours;
  if (s.money >= 0 || days <= 0) return 0;
  const m = Math.ceil(-s.money * DEBT.rate * days / 10) * 10; s.money -= m; s.stats.interest = (s.stats.interest || 0) + m; return m;
}
async function travel(s, dep, opt, award, biz, io, rnd) {
  if (!canBiz(opt) || biz === 'mile' && !canUp(s, opt, award)) biz = null;
  const M = MODES[opt.mode], from = s.city, ship = opt.mode === 'ship';
  const t = { from, to: dep.to, mode: opt.mode, n: opt.n, per: opt.per, km: opt.km, pos: 0, path: opt.path, goal: dep.goal, squares: makeSquares(opt.n, rnd), name: opt.name, code: opt.code, color: opt.color, lcc: opt.lcc, par: opt.par, ride: opt.ride, rolls: 0, late: 0, award, biz };
  const where = [opt.mode, ...(opt.mode === 'rail' || opt.mode === 'bus' ? ['land'] : [])];
  const fare = (award ? r100(TAX * s.fx) : opt.fare) + (biz === 'yen' ? bizFee(s, opt) : 0);
  if (opt.later) s.tab = Math.min(fare, Math.max(0, fare - s.money) + 150000); // 後払いにした船賃のぶん、借りられる額が広がる
  s.money -= fare; s.half = s.charter = false;
  if (award) s.miles[opt.al] -= opt.need;
  if (biz === 'mile') s.miles[opt.al] -= upNeed(opt.km);
  note(s, '🎫', `${CITY[from].name}から${CITY[dep.to].name}へ、${opt.name}で出発${award ? '（特典航空券）' : ''}${biz ? '（ビジネスクラス）' : ''}`, { m: -fare });
  pass(s, opt.wait, true, living(s)); // 出発を待つあいだは、その街の物価で暮らす
  await io.depart(s, t);
  if (failed(s)) return failed(s);
  const elite = opt.al && isElite(s, opt.al), rate = tiring(s, opt, biz), hpRate = M.hp * rate;
  let far = 0, acted = false;
  const step = async k => {
    const prev = t.pos; t.pos = Math.max(0, Math.min(t.n, t.pos + k));
    if (t.pos > far) { const h = (t.pos - far) / t.n * opt.ride; far = t.pos; pass(s, h, !ship); s.hp = Math.max(0, r1(s.hp - h * hpRate)); } // 進んだ分だけ時間がたつ
    if (t.pos !== prev) await io.move(s, t, prev, t.pos);
  };
  while (t.pos < t.n) {
    t.rollHp = (M.roll || 0) * (t.rolls + 1) * rate; // 長く乗るほど、1回ごとの疲れが重くなる
    const tired = s.hp < TIRED || s.ill, ask = await io.askRoll(s, t, tired), use = ask.card && s.cards.includes(ask.card) ? ask.card : null, n = use === 'express' ? 3 : biz ? 2 : 1, dice = use === 'exact' ? [ask.pick] : Array.from({ length: n }, () => 1 + Math.floor(rnd() * 6));
    if (use) dropCard(s, use);
    t.rolls++;
    if (t.rolls > t.par) { const h = t.per * 2; t.late += h; pass(s, h, !ship); } // 予定の投数を超えると遅れる
    s.hp = Math.max(0, r1(s.hp - t.rollHp)); // 飛行機は、振るたびに疲れる
    const go = Math.max(1, dice.reduce((a, b) => a + b) - (tired && use !== 'exact')); // 疲れていると1マス少ない
    await io.dice(s, t, dice, go);
    await step(go);
    s.hp = Math.round(s.hp);
    if (failed(s)) return failed(s);
    if (t.pos >= t.n) break;
    await collapseCheck(s, io);
    if (failed(s)) return failed(s);
    const kind = t.squares[t.pos];
    if (kind !== 'plain') t.squares[t.pos] = 'plain';
    if (kind === 'event' && !acted) {
      acted = true; t.squares = t.squares.map(k => k === 'event' ? 'plain' : k); // 移動中のイベントは1回まで
      const big = rnd() < .08, d = await runEvent(s, io, where, rnd, { to: dep.to, lcc: opt.lcc, big }) || await runEvent(s, io, where, rnd, { to: dep.to, lcc: opt.lcc });
      if (failed(s)) return failed(s);
      if (d.s) await step(d.s);
    } else if (kind === 'boost') { await io.square(s, t, kind); await step(2); }
    else if (kind === 'heart') { apply(s, { h: 10 }); await io.square(s, t, kind); }
    else if (kind === 'photo') { const V = VIEWS[opt.mode], v = V[Math.floor(rnd() * V.length)]; remember(s, 'view', 5, '📷', v); note(s, '📷', v); await io.square(s, t, kind, v); }
    else if (kind === 'delay') { const V = DELAYS[opt.mode], v = V[Math.floor(rnd() * V.length)], h = 2 + Math.floor(rnd() * 5); pass(s, h, !ship); t.late += h; note(s, '⏱️', v, { t: -h }); await io.square(s, t, kind, { v, h }); if (failed(s)) return failed(s); }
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
  if (opt.mode === 'plane' && jet >= 5 && !biz && s.job !== 'sleeper') { t.jet = jet; s.hp = Math.max(1, s.hp - (elite ? JET / 2 : JET)); }
  t.dateline = Math.abs(CITY[from].lon - CITY[dep.to].lon) > 180;
  s.city = dep.to; s.did = {};
  s.wind += opt.path.wind; s.stats[opt.mode] += opt.km; s.stats.longest = Math.max(s.stats.longest, opt.km);
  s.trail.push({ a: from, b: dep.to, mode: opt.mode });
  const due = interest(s); if (due) note(s, '💳', '借金の利息', { m: -due });
  s.last = { interest: due, mode: opt.mode, name: opt.name, late: r1(t.late), saved: t.saved, miles: t.miles || 0, al: opt.al, jet: t.jet || 0, elite: !!t.elite, dateline: t.dateline, newAir: !!t.newAir };
  return null;
}

// 旅先でたのまれごと。届ける(deliver)と、代わりに見てくる(see)
const ITEMS = [
  ['💌', '祖母から孫への手紙', '「足が悪くて、もう会いに行けないの。あの子に渡してもらえる？」', '孫は玄関先で封を切り、その場で泣いて笑った。'],
  ['🎼', '亡き友の楽譜', '「あいつの故郷の楽団に、最後の曲を届けたいんだ」', '小さな楽団が、その場で演奏してくれた。'],
  ['🌱', 'ふるさとの花の種', '「向こうで暮らす妹の庭に、この花を咲かせてほしい」', '妹さんは両手で種を包み、すぐに土を掘りはじめた。'],
  ['📷', '現像前のフィルム', '「三十年前の旅で撮った。写っている人に返したい」', '写真の少年は、もう孫のいる歳になっていた。'],
  ['🧸', '修理したぬいぐるみ', '「うちの店に預けたまま、引っ越してしまった子がいてね」', '女の子はぬいぐるみを抱いたまま、しばらく離さなかった。'],
  ['🎻', '父のバイオリン', '「音楽学校に入った息子に、持たせてやりたい」', '駅前で一曲。音は、海を越えてきたとは思えないほど澄んでいた。'],
  ['🏆', '忘れ物の優勝カップ', '「相手チームの控え室に置きっぱなしだったんだ」', '選手たちに胴上げされた。なぜか自分が。'],
  ['🫙', '秘伝の味噌', '「修業に出た弟子が、味に迷っているらしい」', '弟子はひとなめして、黙って深くうなずいた。'],
];
const WISHES = [
  ['👵', '「若いころ、新婚旅行で行くはずだったの。代わりに見てきてくれる？」', '写真を送ると「二人で行けた気がするわ」と返事が来た。'],
  ['🧒', '「図鑑で見てから、ずっと夢なんだ。どんな音がするか教えて！」', '音を録って送ったら、教室じゅうで聞いたという。'],
  ['🧑‍🎨', '「次の絵の題材にしたい。君の言葉で、どう見えたか知りたいんだ」', '後日、葉書で小さなスケッチが届いた。'],
  ['👨‍🏫', '「授業で使う、本物の写真がほしい。子どもたちに見せたくてね」', '三十人分の感想文が、写真で送られてきた。'],
  ['🧑‍🍳', '「私の生まれた街だ。まだ変わらずにあるか、見てきてくれないか」', '「変わってないな」。電話の向こうで、長い沈黙があった。'],
];
export const kmOf = (a, b) => routePath({ a, b }, 'plane', a).km;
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
      const due = Math.round(elapsed(s) + (14 + km / 800) * 24), see = rnd() < .6;
      if (see) { const k = rnd() < .5 ? 1 : 2, [icon, story, thanks] = WISHES[Math.floor(rnd() * WISHES.length)]; s.offer = { kind: 'see', to, spot: k, icon, item: `「${SIGHTS[to][k]}」を見てきて`, story, thanks, pay: r1k(15000 + km * 3), due }; }
      else { const [icon, item, story, thanks] = ITEMS[Math.floor(rnd() * ITEMS.length)]; s.offer = { kind: 'deliver', to, icon, item, story, thanks, pay: r1k(20000 + km * 3), due }; }
    }
  }
}
export function takeOffer(s) { if (!s.offer || s.quests.length >= MAX_QUESTS) return; note(s, s.offer.icon, `たのまれごとを引き受けた：${s.offer.item}（${CITY[s.offer.to].name}）`); s.quests.push(s.offer); s.offer = null; }
/** 着いたとき(k なし)と、観光 k をしたときに、たのまれごとを片づける */
function settleQuests(s, k) {
  const done = s.quests.filter(q => q.to === s.city && elapsed(s) <= q.due && (q.kind === 'see' ? q.spot === k : true)), gone = s.quests.filter(q => elapsed(s) > q.due);
  s.quests = s.quests.filter(q => !done.includes(q) && !gone.includes(q));
  for (const q of done) { s.money += q.pay; s.stats.earned += q.pay; s.done++; remember(s, 'quest', QUEST_K, q.icon, `${q.item} ── ${q.thanks}`); note(s, q.icon, `たのまれごとを果たした：${q.item}`, { m: q.pay }); }
  for (const q of gone) note(s, '⌛', `約束の日に間に合わなかった：${q.item}`);
  return { done, gone };
}

// ── 持ち物 ──
export const dropCard = (s, k) => { const i = s.cards.indexOf(k); if (i >= 0) s.cards.splice(i, 1); };
/** 1枚引く。手持ちがいっぱいなら null */
export function giveCard(s, rnd, sure) {
  if (s.cards.length >= MAX_CARDS) return null;
  const pool = Object.entries(CARDS).filter(([id]) => id !== 'guard' || !s.cards.includes('guard')); let x = rnd() * pool.reduce((a, [, c]) => a + c.w, 0), k = sure;
  if (!k) for (const [id, c] of pool) { if ((x -= c.w) <= 0) { k = id; break; } }
  s.cards.push(k ||= 'half'); return k;
}
/** 街で持ち物を使う。使えないときは ok:false */
export function useCard(G, s, k, rnd = Math.random) {
  const no = text => ({ ok: false, text });
  if (!s.cards.includes(k)) return no('それは持っていない。');
  let text, m = 0;
  if (k === 'charter') { if (s.charter) return no('もう手配してある。'); s.charter = true; text = '小型機の相乗りを予約した。7,000km以内なら、どの街へも飛べる。'; }
  else if (k === 'half') { if (s.half) return no('もう使ってある。'); s.half = true; text = '次の運賃が半額になった。'; }
  else if (k === 'spa') { if (s.hp >= 100 && !s.ill) return no('いまは元気いっぱい。'); s.hp = Math.min(100, s.hp + 60); s.ill = false; text = '薬が効いてきた。体が軽い！'; }
  else return no('サイコロを振るときか、困ったときに働く。');
  dropCard(s, k); note(s, CARDS[k].icon, text, { m }); return { ok: true, text, m };
}

export function buyInsurance(s) {
  if (s.cards.includes('guard') || s.cards.length >= MAX_CARDS || purse(s) < INSURANCE) return false;
  s.money -= INSURANCE; s.cards.push('guard'); note(s, '📄', '海外旅行保険に入った', { m: -INSURANCE }); return true;
}

// ── カジノ ── 色当て(約2分の1で2倍)と、一点賭け(6分の1で5.5倍)
export const BETS = { color: { name: '赤に賭ける', p: 18 / 37, x: 2 }, number: { name: '一点に賭ける', p: 1 / 6, x: 5.5 } };
export const MAX_PLAYS = 3;
export function gamble(s, kind, bet, rnd = Math.random) {
  bet = Math.min(bet, s.money); if (bet < 1000 || (s.did.casino || 0) >= MAX_PLAYS) return null;
  const B = BETS[kind], win = rnd() < B.p * 1, m = win ? r1k(bet * (B.x - 1)) : -bet;
  s.did.casino = (s.did.casino || 0) + 1; s.money += m; s.stats[win ? 'win' : 'loss'] += Math.abs(m); if (win) s.stats.earned += m; else s.stats.lost -= m;
  note(s, '🎰', `カジノで${bet.toLocaleString()}円を賭け、${win ? '勝った！' : '負けた……'}`, { m }); return { win, bet, m, left: MAX_PLAYS - s.did.casino };
}

// ── 目的地 ── 全員共通。だれも直行便では行けない街を選び、世界をひと回りする順に出していく
/** 残りがこの日数を切ったら、最後の目的地が東京になる。一周のゴールはそれから */
export const finalDays = G => G.days <= 60 ? 7 : 9;
const shift = (a, b, dir) => (((CITY[b].lon - CITY[a].lon) * dir) % 360 + 360) % 360;
function finale(G) { G.dest = { to: HOME, prize: 0, final: true, hops: 0 }; for (const p of G.players) p.ending = true; }
/** 旅程表。世界一周券のように片方向へちょうど1周するよう、目的地の数を決めて等間隔に並べ、決まった日に1つずつ発表する */
export const stops = G => G.days <= 35 ? 3 : G.days <= 60 ? 5 : 9;
const slot = G => (G.days - finalDays(G)) * 24 / stops(G);
/** 次の目的地が発表される時刻（出発からの時間）。もうなければ null */
export const nextAt = G => G.dest || (G.leg || 0) >= stops(G) ? null : (G.leg || 0) * slot(G);
export function newDest(G, rnd) {
  const act = G.players.filter(p => !p.result), seen = new Set(G.players.flatMap(p => [p.city, ...p.visited])); G.dest = null;
  if (!act.length) return;
  // 遅れているときは、その日の分まで飛ばす
  const now = Math.min(...act.map(elapsed)), k = Math.min(stops(G), Math.max((G.leg || 0) + 1, Math.floor(now / slot(G)) + 1)), n = stops(G), step = G.dir > 0 ? (360 / (n + 1) * n - 72) / (n - 1) : 360 / (n + 1), goal = G.dir > 0 ? 72 + step * (k - 1) : step * k; // 東回りは太平洋が広いので、最初からアメリカ大陸も候補に入れる
  const all = CITIES.filter(c => c.id !== 'antarctica' && c.id !== HOME && !seen.has(c.id)).map(c => { const h = hopsTo(c.id), hs = act.map(p => h[p.city]), ks = act.map(p => kmOf(p.city, c.id)); return { id: c.id, min: Math.min(...hs), gap: Math.max(...hs) - Math.min(...hs), km: Math.min(...ks), mean: ks.reduce((a, b) => a + b) / ks.length, at: shift(HOME, c.id, G.dir) }; });
  // 選ぶ範囲は、進む向きに広い帯にする（狭いと、いつも同じ街ばかりになる）。前の目的地より先にあることだけは守る
  const W = Math.max(45, step * .9), first = !G.at, from = first ? 25 : Math.max(G.at + 6, goal - W), hi = first ? (G.dir > 0 ? 150 : 110) : Math.min(340, Math.max(goal + W, from + 35)), lo = Math.min(hi - 30, from);
  const same = act.every(p => p.city === act[0].city), lane = c => c.at > lo && c.at < hi, away = c => c.km > 1500, fair = c => c.gap <= 1 && (c.min >= 2 || act.length < 2 || c.gap === 0 && !same); // 先に動いた人だけが得をする街を避ける
  const pool = [c => lane(c) && away(c) && fair(c), c => lane(c) && c.min >= 2, c => lane(c) && away(c), lane, () => true].map(f => all.filter(f)).find(l => l.length >= 5) || all;
  if (!pool.length) return;
  // どの街も選ばれうる。遠すぎる街と、街の数が多い地域は少し控えめにして、各地に散らばるようにする
  const many = {}; for (const c of pool) many[CITY[c.id].region] = (many[CITY[c.id].region] || 0) + 1;
  const w = c => 1 / (1 + c.mean / 12000) / Math.sqrt(many[CITY[c.id].region]); let x = rnd() * pool.reduce((a, c) => a + w(c), 0);
  const c = pool.find(c => (x -= w(c)) <= 0) || pool.at(-1); G.leg = k; G.at = Math.max(G.at || 0, c.at);
  // 賞金は直線距離で決め、期限は一定にする（乗りつぎの回数が金額や日数から分からないように）
  G.dest = { to: c.id, prize: Math.round(((G.days <= 60 ? 180000 : 100000) + c.mean * 8) / 10000) * 10000, hops: c.min, due: now + slot(G) * 1.8 };
}
/** 1ゲームを最後まで進める。全員の旅が終わると戻る */
export async function run(G, io, rnd = Math.random) {
  if (!G.ready) {
    for (const s of G.players) {
      const ids = Object.keys(JOBS).map(k => [rnd(), k]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]);
      s.job = await io.job(G, s, ids); s.cards = []; giveCard(s, rnd);
      prepareCity(s, rnd);
    }
    newDest(G, rnd); G.ready = true; await io.dest(G, null);
  }
  while (G.players.some(s => !s.result)) {
    const s = G.players[G.turn];
    if (!s.result) {
      const at = nextAt(G); if (at !== null && elapsed(s) >= at) { newDest(G, rnd); if (G.dest) await io.dest(G, s); }
      io.save(G); await io.turn(G, s);
      // 1人旅では、期限までに目的地へ着けないと違約金がかかる
      if (!s.versus && G.dest && !G.dest.final && !G.dest.fined && elapsed(s) > G.dest.due) { G.dest.fined = true; G.dest.prize = r1k(G.dest.prize / 2); fine(s, '目的地の期限に間に合わなかった'); await io.fine(s, FINE); }
      const end = failed(s) ? { type: 'over', reason: 'days' } : await playTurn(G, s, io, rnd);
      if (end) {
        s.result = end; if (end.type === 'goal') s.home = ++G.home;
        if (G.players.some(p => !p.result)) finale(G);
        await io.finish(G, s);
      }
    }
    // 次は、旅の日付が進んでいないほうの番。のんびりしすぎると、相手が続けて動ける
    const was = G.turn, rest = G.players.filter(p => !p.result); if (rest.length) G.turn = rest.reduce((a, b) => b.hours > a.hours ? b : a).i;
    G.streak = G.turn === was ? (G.streak || 1) + 1 : 1;
    if (++G.moves % G.players.length === 0) { G.round++; if (G.dest && !G.dest.final) G.dest.prize = Math.max(100000, G.dest.prize - 5000); }
    const act = G.players.filter(p => !p.result);
    if (act.length && !G.dest?.final && Math.min(...act.map(daysLeft)) < finalDays(G)) { finale(G); await io.dest(G, null); }
  }
  return G;
}
const fine = (s, why) => { s.money -= FINE; s.stats.lost += FINE; s.stats.fine++; note(s, '💸', why, { m: -FINE }); };
/** 街での行動の費用を、借金もふくめて払えるか。行き詰まらないよう、安宿にはいつでも泊まれる */
export const canPay = (s, act) => act.type === 'sight' ? spot(s, ICE(s) ? 0 : act.spot).cost <= purse(s) || ICE(s) : act.type === 'rest' ? act.grade === 0 || restCost(s, act.grade ?? 1) <= purse(s) || ICE(s) : true;
/** 1人の番。街での行動を終え、次の街に着くまで */
async function playTurn(G, s, io, rnd) {
  const over = reason => ({ type: 'over', reason });
  while (true) {
    const act = await io.city(s, G);
    if (act.type === 'depart') {
      const bad = await travel(s, act.dep, act.opt, act.award, act.biz, io, rnd);
      if (bad) return over(bad);
      // ゴール判定は期限ぴったりの到着も認める
      if (s.city === HOME && G.dest?.final && lapped(s) && s.hours >= 0) { note(s, '🏁', `世界一周を達成し、${CITY[HOME].name}に帰ってきた！`); return { type: 'goal' }; }
      if (failed(s)) return over(failed(s));
      const isNew = !s.visited.includes(s.city), c = CITY[s.city], more = {};
      if (isNew) { s.visited.push(s.city); note(s, c.icon, `${c.name}に到着。名物は「${c.card}」`); if (s.job === 'gourmet') { more.eat = remember(s, 'sight', 8, c.icon, `${c.name}で味わった「${c.card}」`); s.hp = Math.min(100, s.hp + 8); } } else note(s, '📍', `${c.name}に再び到着`);
      if (isNew && RARE[s.city]) {
        const T = rareTour(s), st = RARE_STEPS.find(x => x[0] === T.n);
        if (st) { more.tour = { n: T.n, k: st[1] }; note(s, '🧭', `秘境めぐり${T.n}か所`); }
        if (POLES.includes(s.city) && poles(s)) { more.poles = POLES_K; note(s, '🧭', '北と南の果て、両方に立った'); }
      }
      const hit = G.dest && !G.dest.final && G.dest.to === s.city, old = G.dest?.to;
      if (hit) {
        more.prize = G.dest.prize; s.money += more.prize; s.stats.earned += more.prize; s.dests++; note(s, '🎯', `目的地の${c.name}に${s.versus ? '一番乗り' : '到着'}！`, { m: more.prize });
        remember(s, 'dest', DEST_K, '🎯', `${s.versus ? 'だれよりも早く' : 'はるばる'}、目的地の${c.name}へ`);
        more.fined = G.players.filter(p => p !== s && !p.result).map(p => { fine(p, `${s.name}に先を越された。到着が遅れた違約金`); return p.name; });
        G.dest = null; if (elapsed(s) >= nextAt(G) && nextAt(G) !== null) newDest(G, rnd);
      }
      await io.arrive(s, isNew, settleQuests(s), more, G);
      if (hit && G.dest) await io.dest(G, s);
      if (!s.flags.grand && continentsOf(s).length === 7) { s.flags.grand = true; note(s, '🏆', '七つの大陸すべてに立った'); await io.grand(s, grandK(s)); }
      await collapseCheck(s, io);
      if (failed(s)) return over(failed(s));
      const rival = G.players.find(p => p !== s && !p.result && p.city === s.city && s.city !== HOME);
      if (rival && !G.met[s.city]) {
        G.met[s.city] = 1; for (const [a, b] of [[s, rival], [rival, s]]) { remember(a, 'meet', MEET_K, '🤝', `${c.name}で${b.name}とばったり。旅の話が止まらない`); a.hp = Math.min(100, a.hp + 10); note(a, '🤝', `${c.name}で${b.name}と再会した`, { h: 10 }); }
        await io.meet(s, rival, MEET_K);
      }
      const ice = s.city === 'antarctica', x = rnd();
      if (ice) await runEvent(s, io, ['antarctic'], rnd);
      else if (x < ARRIVE.big) await runEvent(s, io, ['city'], rnd, { big: true });
      else if (x < (isNew ? ARRIVE.fresh : ARRIVE.again)) await runEvent(s, io, ['city'], rnd);
      if (failed(s)) return over(failed(s));
      prepareCity(s, rnd);
      return null;
    }
    let d, extra = {}, type = act.type; const ice = ICE(s), c = CITY[s.city];
    // 滞在：選んだ観光を順にこなし、最後に宿で休む。観光だけ、宿だけでもよい
    const stay = type === 'stay' ? act : type === 'sight' ? { spots: [act.spot], grade: null } : type === 'rest' ? { spots: [], grade: act.grade ?? 1 } : null;
    if (stay) {
      const spots = ice ? (stay.spots.length ? [0] : []) : [...new Set(stay.spots)].sort().slice(0, Math.max(0, actsLeft(s))), X = { spots: [], names: [], quests: [] }; let quiet = 1;
      d = { m: 0, t: 0, h: 0, k: 0 }; const add = x => { d.m += x.m || 0; d.t += x.t || 0; d.h += x.h || 0; d.k += x.k || 0; };
      for (const k of spots) {
        const S = spot(s, k); if (S.done || !ice && S.cost > purse(s)) continue;
        const x = apply(s, { t: -S.hours, h: -S.hp }); x.m = -S.cost; s.money += x.m; s.did.n = (s.did.n || 0) + 1;
        (s.seen[s.city] ||= []).push(k); if (!s.gold.includes(s.city)) s.gold.push(s.city);
        x.k = remember(s, 'sight', S.k, c.icon, `${c.name}の${S.name}`);
        note(s, '🌟', `${c.name}で「${S.name}」`, x); add(x); X.spots.push(k); X.names.push(S.name); X.kind = S.kind; X.quests.push(...settleQuests(s, k).done); quiet *= 1 - SIGHT_EVENT[k];
        if (s.hp <= 0 || failed(s)) break; // 倒れたら、残りの予定は取りやめ
      }
      const g = ice ? 1 : stay.grade;
      if (g !== null && g !== undefined && s.hp > 0 && !failed(s) && canRest(s) && (g === 0 || ice || restCost(s, g) <= purse(s))) {
        const cost = restCost(s, g), bad = g === 0 && s.job !== 'sleeper' && rnd() < .3;
        const x = apply(s, { t: -REST.hours, h: bad ? 8 : LODGE[g].hp }); s.money -= cost; x.m = -cost; X.cured = s.ill && !bad; if (!bad) s.ill = false; s.did.rest = 1;
        if (LODGE[g].k) x.k = remember(s, 'sight', LODGE[g].k, '🛏️', `${c.name}のあこがれの宿に泊まった`);
        X.grade = g; X.bad = bad; note(s, '🛏️', ice ? '探検船の船室で休んだ' : `${c.name}の${LODGE[g].name}に泊まった`, x); add(x);
      }
      if (!X.spots.length && X.grade === undefined) continue;
      type = X.spots.length > 1 || X.spots.length && X.grade !== undefined ? 'stay' : X.spots.length ? 'sight' : 'rest';
      extra = { ...X, spot: X.spots[0], name: X.names[0], event: X.spots.length && (ice || rnd() < 1 - quiet) };
    } else {
      const g = act.gig || 'day', J = GIGS[g], n = 1 + Math.floor(rnd() * 10), m = gigPay(s, g, n);
      d = apply(s, { m, big: true, t: -J.hours, h: -J.hp }); s.stats.gigs++; s.did.n = (s.did.n || 0) + 1;
      if (g !== 'day' && n >= 9) d.k = remember(s, 'hap', 16, J.icon, `${c.name}の${J.name}が大盛況`);
      extra = { n, gig: g }; note(s, J.icon, `${c.name}で${J.name}`, d);
    }
    interest(s);
    await io.cityResult(s, type, d, extra);
    await collapseCheck(s, io);
    if (extra.event && !failed(s)) await runEvent(s, io, ice ? ['antarctic'] : ['sight'], rnd);
    if (failed(s)) return over(failed(s));
  }
}

export const CITY_K = 12;
export const themeProgress = s => THEMES.map(t => { const n = t.cities.filter(c => s.gold.includes(c)).length, lv = t.steps.filter(x => n >= x).length; return { ...t, n, lv, bonus: lv ? THEME_BONUS[lv - 1] : 0 }; });
export const continentsOf = s => CONTINENTS.filter(k => s.visited.some(v => continentOf(v) === k));
/** 思い出の合計。出発地の東京とアジアは数えない。観光・都市・出会い・達成の4つに分ける。お金は数えない */
export function score(s) {
  const lands = continentsOf(s), th = themeProgress(s), won = th.filter(t => t.lv), rare = s.visited.filter(v => RARE[v]), goal = s.result?.type === 'goal', P = s.pts, spots = Object.values(s.seen).reduce((a, x) => a + x.length, 0);
  const rows = [
    ['観光', '見た名所と体験', `${spots}か所`, P.sight],
    ['観光', 'テーマ旅', won.length ? won.map(t => `${t.name}${'★'.repeat(t.lv)}`).join('、') : 'なし', th.reduce((a, t) => a + t.bonus, 0)],
    ['都市', '訪れた都市', `${s.visited.length}都市`, (s.visited.length - 1) * CITY_K],
    ['都市', '大陸', `${lands.length}大陸`, (lands.length - 1) * 20],
    ['都市', '秘境', rare.length ? rare.map(v => CITY[v].name).join('、') : 'なし', rare.reduce((a, v) => a + rareK(s, v), 0)],
    ...(rareTour(s).k ? [['都市', '秘境めぐり', `${rare.length}か所`, rareTour(s).k]] : []),
    ...(poles(s) ? [['都市', '北と南の果て', '両方に立った', POLES_K]] : []),
    ['出会い', '旅の出来事', `${s.stats.events}回`, P.hap],
    ['出会い', '道中の景色', `${P.view / 5}枚`, P.view],
    ...(s.versus ? [['出会い', '旅先での再会', `${P.meet / MEET_K}回`, P.meet]] : []),
    ['達成', s.versus ? '目的地に一番乗り' : '目的地に到着', `${s.dests}回`, P.dest],
    ['達成', 'たのまれごと', `${s.done}件`, P.quest],
    ['達成', '世界一周', goal ? `完遂（残り${Math.floor(daysLeft(s))}日）` : '未達成', goal ? LAP_K : 0],
    ...(lands.length === 7 ? [['達成', '七大陸制覇', '世界のすべてに立った', grandK(s)]] : []),
    ...(s.money < 0 ? [['達成', '返せなかった借金', `${Math.ceil(-s.money / 10000)}万円`, -Math.ceil(-s.money / 10000) * DEBT.k]] : []),
  ];
  const cats = {}; for (const r of rows) cats[r[0]] = (cats[r[0]] || 0) + r[3];
  const total = rows.reduce((a, r) => a + r[3], 0), rank = TITLES.find(t => total >= t[0] * s.limit / 2400);
  const { plane, rail, bus, ship } = s.stats, km = plane + rail + bus + ship, badges = [];
  if (lands.length === 7) badges.push('七大陸踏破');
  if (s.seen.antarctica) badges.push('南極上陸'); else if (s.visited.includes('antarctica')) badges.push('南極到達');
  if (rare.length >= 5) badges.push('秘境の達人');
  if (!plane) badges.push('空を飛ばない旅人');
  if (ship > km * .4) badges.push('海の申し子');
  if (rail + bus > km * .35) badges.push('大地を行く者');
  for (const k of ['S', 'O', 'T']) if (isElite(s, k)) badges.push(`${ALLIANCES[k].name}上級会員`);
  if (s.air.length >= 15) badges.push('翼の収集家');
  if (goal && s.hours >= s.limit * .15) badges.push('韋駄天');
  if (!s.stats.collapse) badges.push('健康優良児');
  if (goal && s.money >= 0 && s.money < 50000) badges.push('予算を使い切った達人');
  if (goal && s.money < 0) badges.push('借金して帰国');
  if (s.stats.gigs >= 8) badges.push('路上の人気者');
  if (spots >= 30) badges.push('名所めぐりの名人');
  if (s.done >= 3) badges.push('たのまれ上手');
  if (s.dests >= 3) badges.push('目的地ハンター');
  badges.push(s.wind < 0 ? '西回り' : '東回り');
  return { rows, cats, total, title: rank[1], comment: rank[2], badges, km };
}
/** 勝った人の番号。世界一周を完遂した人が優先、同じなら思い出の多い人。引き分けは -1 */
export function winner(G) {
  const v = G.players.map(p => [p.result?.type === 'goal' ? 1 : 0, score(p).total]), [a, b] = v;
  return a[0] !== b[0] ? (a[0] > b[0] ? 0 : 1) : a[1] === b[1] ? -1 : a[1] > b[1] ? 0 : 1;
}
export const TITLES = [
  [5600, '伝説の旅人', 'あなたの旅は、世界中の宿で語り継がれるだろう。'],
  [4900, '世界の達人', '地球はもう、あなたの庭のようなもの。'],
  [4000, '一流の冒険家', '計画も度胸も一級品。次は伝説を狙える。'],
  [2900, '一人前の旅人', '旅の楽しさも厳しさも、しっかり味わった。'],
  [-9999, '駆け足の旅人', '次はもっと寄り道してみよう。'],
];
export { CITIES, REGIONS };
