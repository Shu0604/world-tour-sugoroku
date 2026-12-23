// 画面表示と入力。game.js の進行役 (io) を実装する。
import { CITIES, CITY, MODES, REGIONS, AIRLINES, ALLIANCES, RARE, THEMES, THEME_BONUS, CONTINENTS, CASINO, HOME, CARDS, MAX_CARDS, INSURANCE, JOBS, LODGE, GIGS, RARE_MAX, RARE_TIERS, links } from './data.js';
import { EVENTS } from './events.js';
import { rareK, rareTour, departures, kmOf, lap, preview, worth, restCost, spot, spotsOf, gigPay, actsLeft, canAct, canWork, poorLine, score, winner, daysLeft, elapsed, localTime, utcNow, START_UTC, takeOffer, isElite, themeProgress, continentsOf, START, budget, FOOD, FINE, MAX_ACTS, CITY_K, LAP_K, DEST_K, QUEST_K, REST, canBiz, canUp, purse, canPay, DEBT, upNeed, bizFee, tireOf, TAX, MAX_QUESTS, gamble, BETS, MAX_PLAYS, useCard, buyInsurance, TIRED, finalDays, stops, nextAt, mileNeed, WEARY, JET, canRest, planStay } from './game.js';
import { LEVELS, cpuCity, cpuEvent, cpuRoll, cpuJob } from './cpu.js';
import { paintScene } from './scene.js';

const $ = id => document.getElementById(id);
const hud = $('hud'), panel = $('panel'), screen = $('screen'), book = $('book');
const ICON = {
  plane: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
  ship: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14l1.8 5c1.2 0 1.8-.8 3.2-.8s2 .8 4 .8 2.600-.8 4-.8 2 .8 3.200.8L21 14l-3-1V8h-3V4H9v4H6v5zm5-4h8v2.300L12 11l-4 1.300z"/></svg>',
  rail: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3l2 3h-2.500l-1.300-2H8.800l-1.300 2H5l2-3a3 3 0 0 1-3-3V5c0-1.100.9-2 2-2zm1 3v5h10V6zm1.500 7.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm7 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z"/></svg>',
  bus: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.500A2.500 2.500 0 0 1 6.500 3h11A2.500 2.500 0 0 1 20 5.500V17a1 1 0 0 1-1 1v2h-2.500v-2h-9v2H5v-2a1 1 0 0 1-1-1zM6 6v6h12V6zm1.500 8a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zm9 0a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z"/></svg>',
};
const yen = n => `${n.toLocaleString()}円`;
const sign = (n, u) => `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString()}${u}`;
const man = n => Math.abs(n) >= 10000 ? `${(n / 10000).toLocaleString(undefined, { maximumFractionDigits: 1 })}万円` : yen(n);
/** 思い出の数 */
const pt = p => Math.round(p).toLocaleString();
// speed は設定（ふつう1・はやい2）、pace は実際の速さ。コンピューターの番は2倍にする
let speed = 1, pace = 1.1;
const wait = ms => new Promise(r => setTimeout(r, ms / pace));
export const COLORS = ['#ffa25c', '#62c6ff'];
/** 時間を「9時間35分」「6日4時間」の形にする */
const dur = h => { if (h >= 48) { const d = Math.floor(h / 24), r = Math.round(h % 24); return r === 24 ? `${d + 1}日` : `${d}日${r ? `${r}時間` : ''}`; } const m = Math.round(h * 12) * 5, H = Math.floor(m / 60), M = m % 60; return `${H ? `${H}時間` : ''}${M || !H ? `${M}分` : ''}`; };
const clock = d => `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
const date = d => `${d.getUTCMonth() + 1}月${d.getUTCDate()}日(${'日月火水木金土'[d.getUTCDay()]})`;
const tag = r => `<span class="tag" style="--c:${REGIONS[r].color}">${REGIONS[r].name}</span>`;
const stamp = (c, got, gold) => `<div class="stamp${gold ? ' gold' : ''}${got ? '' : ' none'}" style="--c:${REGIONS[c.region].color}"><div>${got ? c.icon : c.code}</div></div>`;
const tile = o => `<span class="tile" style="--c:${o.code ? AIRLINES[o.code].color : '#3b4d61'}">${o.code || ICON[o.mode]}</span>`;
// まだ行っていない南極は、一覧に出さない
const known = (s, c) => c !== 'antarctica' || s.visited.includes(c);
function effects(d, empty = '変化なし', past) {
  const a = [];
  if (d.k) a.push(['k', `思い出+${d.k}`]);
  if (d.m) a.push([d.m > 0, sign(d.m, '円')]);
  if (d.t) a.push([d.t > 0, d.t < 0 ? `${dur(-d.t)}${past ? '経過' : 'かかる'}` : `${dur(d.t)}得する`]);
  if (d.h) a.push([d.h > 0, `体力${sign(d.h, '')}`]);
  if (d.ins) a.push([1, `保険金${sign(d.ins, '円')}を含む`]);
  if (d.ill) a.push([0, '体調不良（治るまで1投につき−1マス）']);
  if (d.mi) a.push([1, `全連合に+${d.mi.toLocaleString()}マイル`]);
  if (d.s) a.push([d.s > 0, d.s > 0 ? `${d.s}マス進む` : `${-d.s}マス戻る`]);
  if (d.fx) a.push([d.fx <= 1, `為替 ×${d.fx.toFixed(2)}`]);
  return `<div class="fx">${a.length ? a.map(([u, t]) => `<span class="${u === 'k' ? 'mem' : u ? 'up' : 'dn'}">${t}</span>`).join('') : `<span class="q">${empty}</span>`}</div>`;
}

export function createUI(globe, audio) {
  let state = null, shown = null, G = null;
  const pc = s => COLORS[s.i];
  function layout() {
    const open = !panel.hidden, r = panel.getBoundingClientRect(), side = r.width < innerWidth * .7;
    if (!screen.hidden && screen.dataset.kind === 'title') return innerWidth > 820 ? globe.setOffset(-innerWidth * .2, 0) : globe.setOffset(0, innerHeight * .16);
    setTop(); if (!open) return globe.setOffset(0, 0);
    side ? globe.setOffset((r.width + 12) / 2, 0) : globe.setOffset(0, Math.max(0, (r.height - hud.getBoundingClientRect().bottom) / 2));
  }
  new ResizeObserver(layout).observe(panel); addEventListener('resize', layout);
  function show(html, anim = true) {
    panel.hidden = false; panel.innerHTML = html;
    if (anim) { panel.classList.remove('in'); void panel.offsetWidth; panel.classList.add('in'); }
    dock(); fit(); layout(); setTimeout(fit, 320);
  }
  /** 押すものは、紙面の下に固定する。文章が長くても、スクロールせずに押せる */
  function dock() {
    const p = panel.querySelector(':scope > .pad, :scope > .turn'); if (!p) return;
    const run = []; let e = p.lastElementChild;
    while (e && e.matches('.btn,.acts:not(.spots),.use,.seg')) { run.unshift(e); e = e.previousElementSibling; }
    if (!run.length) return;
    let d = panel.querySelector(':scope > .dock'); if (!d) { d = document.createElement('div'); panel.append(d); }
    d.className = `dock${p.classList.contains('ev') ? ' ev' : ''}${p.classList.contains('cas') ? ' cas' : ''}`; d.append(...run);
  }
  /** 収まらないときは、まず詰め、次に紙面を上へ広げ、最後に飾りを省く */
  const FIT = ['t1', 't2', 'tall', 't3', 't4'];
  function fit() {
    const p = panel.querySelector(':scope > .pad, :scope > .turn'); panel.classList.remove(...FIT); if (!p || panel.hidden) return;
    for (const c of FIT) { if (p.scrollHeight <= p.clientHeight + 1) break; panel.classList.add(c); }
  }
  const setTop = () => document.documentElement.style.setProperty('--top', `${Math.round(hud.hidden ? 0 : hud.getBoundingClientRect().bottom) + 6}px`);
  let flash = ''; const take = () => { const f = flash; flash = ''; return f; };
  const on = (sel, f) => panel.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => { audio.init(); audio.play('click'); f(b); }));
  const focusFirst = () => panel.querySelector('.btn:not(:disabled),.act:not(:disabled)')?.focus({ preventScroll: true, focusVisible: false });
  /** 「つづける」を待つ。コンピューターの番は自動で進む */
  const hold = (s, ms = 1500) => s.cpu ? wait(ms) : press('[data-ok]');
  const okBtn = (s, t = 'つづける') => s.cpu ? '' : `<button class="btn" data-ok>${t}</button>`;
  const press = sel => new Promise(res => { on(sel, b => res(b)); focusFirst(); });

  // ── 計器 ──
  function drawHud(s) {
    state = s; hud.hidden = false; globe.setClock(utcNow(s));
    const old = shown?.i === s.i ? shown : null, d = Math.floor(daysLeft(s)), h = Math.floor(Math.max(0, s.hours) % 24); shown = { i: s.i, m: s.money, h: Math.round(s.hp), k: score(s).total };
    const p = Math.round(lap(s) * 100), goals = themeProgress(s).filter(t => t.lv).length;
    const g = (k, label, val, low, bar) => `<div class="g${low ? ' low' : ''}" data-k="${k}"><small>${label}</small><b>${val}</b>${bar === undefined ? '' : `<div class="bar"><span style="width:${bar}%"></span></div>`}</div>`;
    const rivals = G && G.players.length > 1 ? `<div class="vs">${G.players.map(q => `<div class="${q === s ? 'on' : ''}" style="--c:${pc(q)}"><b>${q.name}</b><span>${q.result ? (q.result.type === 'goal' ? '帰国' : '時間切れ') : `残り${Math.floor(daysLeft(q))}日`}</span><span>${q.visited.length}都市</span><span>${man(q.money)}</span><em>${pt(score(q).total)}</em></div>`).join('')}</div>` : '';
    hud.innerHTML = `<div class="left"><div class="gauges">
      <button class="g mem" data-b="album" data-k="k" aria-label="思い出"><small>思い出</small><b>${pt(shown.k)}</b></button>
      ${g('m', s.money < 0 ? '借金' : s.fx !== 1 ? `予算（為替×${s.fx.toFixed(2)}）` : '予算の残り', `${s.money.toLocaleString()}<i>円</i>`, s.money < 100000)}
      ${g('d', '残り時間', `${d}<i>日</i>${h}<i>時間</i>`, d < 14, Math.max(0, s.hours / s.limit * 100))}
      ${g('h', '体力', Math.round(s.hp), s.hp < TIRED, s.hp)}
      ${g('w', `一周${s.wind < -1 ? '（西）' : s.wind > 1 ? '（東）' : ''}`, `${p}<i>%</i>`, false, p)}
    </div>
    <div class="sub">${G?.dest ? `<button class="dest" data-dest>🎯 <b>${CITY[G.dest.to].name}</b> ${G.dest.final ? '最後の目的地' : `賞金${man(G.dest.prize)}`}</button>` : G && nextAt(G) !== null ? `<span class="chip">次の目的地は${Math.floor(nextAt(G) / 24) + 1}日目に発表</span>` : ''}${s.ill ? '<span class="chip warn">🤒 体調不良</span>' : s.hp < TIRED ? '<span class="chip warn">疲労中</span>' : ''}</div>${rivals}</div>
    <nav class="tools"><button data-b="goals">目標<span class="n">${goals ? `★${goals}` : ''}${s.quests.length ? `✉${s.quests.length}` : ''}</span></button><button data-b="hand">持ち物<span class="n">${s.cards.length}</span></button><button data-b="album">アルバム<span class="n">${s.mem.length}</span></button><button data-b="help">メニュー</button></nav>`;
    hud.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { audio.play('click'); openBook(b.dataset.b); });
    const ds = hud.querySelector('[data-dest]'); if (ds) ds.onclick = () => { audio.play('click'); globe.focusCity(G.dest.to, 2.6); };
    if (old) for (const [k, u] of [['m', '円'], ['h', ''], ['k', '']]) {
      const diff = shown[k] - old[k]; if (!diff) continue;
      const e = document.createElement('span'); e.className = `delta${diff > 0 ? ' up' : ''}${Math.abs(diff) >= 200000 ? ' huge' : ''}`; e.textContent = sign(diff, u); hud.querySelector(`[data-k=${k}]`).append(e);
      setTimeout(() => e.remove(), 2000);
    }
    setTop();
  }
  const status = (s, o = {}) => { globe.setStatus({ city: s.city, visited: new Set(s.visited), dest: G.dest?.to || null, ...o }); globe.setRivals(G.players.filter(q => q !== s).map(q => ({ city: q.city, color: pc(q), name: q.name })), pc(s)); };

  // ── 冊子 ──
  const questLine = (s, q) => `<b>${q.icon} ${q.item}</b><small>${CITY[q.to].name}（${CITY[q.to].code}・${REGIONS[CITY[q.to].region].name}）へ　${q.kind === 'see' ? '観光して思い出を届ける' : '着いたら渡せる'}　お礼${yen(q.pay)}と思い出+${QUEST_K}　期限 あと${dur(Math.max(0, q.due - elapsed(s)))}</small>`;
  function openBook(kind, who) {
    const s = who ?? (G && state.cpu ? G.players.find(p => !p.cpu) || state : state); let t, body;
    if (kind === 'goals') {
      t = '旅の目標'; const lands = continentsOf(s);
      body = `<h3>訪れた大陸　${lands.length}　<em>アジアの次から1つ+20</em></h3><div class="chips">${CONTINENTS.filter(k => k !== '南極' || lands.includes(k)).map(k => `<span class="${lands.includes(k) ? 'got' : ''}">${k}</span>`).join('')}</div>
      <h3>テーマ旅　<em>その街を1か所でも観光すると進む</em></h3><div class="themes">${themeProgress(s).map(t => `<article class="${t.lv ? 'on' : ''}"><header><span>${t.icon}</span><b>${t.name}</b><i>${'★'.repeat(t.lv)}${'☆'.repeat(3 - t.lv)}</i></header><div class="bar"><span style="width:${Math.min(100, t.n / t.steps[2] * 100)}%"></span></div><small>${t.n}都市　${t.lv < 3 ? `次は${t.steps[t.lv]}都市で思い出+${THEME_BONUS[t.lv]}` : `達成！ 思い出+${t.bonus}`}</small><p>${t.cities.filter(c => known(s, c)).map(c => `<span class="${s.gold.includes(c) ? 'got' : s.visited.includes(c) ? 'half' : ''}">${CITY[c].name}</span>`).join('')}</p></article>`).join('')}</div>
      <h3>秘境　${rareTour(s).n}か所　<em>乗りかえなしで行ける街が${RARE_MAX}つ以下の、たどり着きにくい街。初めて着くと、行ける街が${RARE_TIERS.map((x, i) => `${i ? RARE_TIERS[i - 1][0] + 1 + '〜' : ''}${x[0]}つ${i ? '' : '以下'}なら+${x[1]}`).join('、')}。${rareTour(s).next ? `${rareTour(s).next[0]}か所めぐると、まとめて+${rareTour(s).next[1]}` : 'めぐり尽くした！'}</em></h3><div class="chips">${Object.entries(RARE).filter(([c]) => known(s, c)).map(([c]) => `<span class="${s.visited.includes(c) ? 'got' : ''}">${CITY[c].name} +${rareK(s, c)}</span>`).join('')}</div>
      <h3>マイル　<em>同じ連合でためると特典航空券に</em></h3><div class="miles">${Object.entries(ALLIANCES).map(([k, a]) => `<div style="--c:${a.color}"><b>${a.name}</b><strong>${s.miles[k].toLocaleString()}</strong><small>${(isElite(s, k) ? '上級会員：機内の疲れ4割減' : `上級会員まで ${Math.max(0, 10000 - s.flown[k]).toLocaleString()}マイル`) + `　特典は${mileNeed(0).toLocaleString()}マイルから`}</small></div>`).join('')}</div>
      <h3>たのまれごと　${s.quests.length}／${MAX_QUESTS}</h3>${s.quests.length ? `<ul class="quests">${s.quests.map(q => `<li>${questLine(s, q)}</li>`).join('')}</ul>` : '<p class="none">なし。街で声をかけられたら引き受けられる。</p>'}`;
    } else if (kind === 'hand') {
      t = '旅の持ち物';
      body = `${s.job ? `<h3>旅のスタイル　${JOBS[s.job].icon} ${JOBS[s.job].name}　<em>${JOBS[s.job].text}</em></h3>` : ''}<h3>持ち物　${s.cards.length}／${MAX_CARDS}　<em>街のメニューか、サイコロのときに使う</em></h3>${s.cards.length ? `<div class="hand">${s.cards.map(k => `<article><span>${CARDS[k].icon}</span><div><b>${CARDS[k].name}</b><small>${CARDS[k].text}</small></div></article>`).join('')}</div>` : '<p class="none">まだない。途中の★マスで手に入る。保険は街のメニューで入れる。</p>'}`;
    } else if (kind === 'album') {
      t = `旅のアルバム　思い出 ${pt(score(s).total)}`;
      body = `<h3>心に残ったこと　${s.mem.length}</h3>${s.mem.length ? `<ol class="log">${[...s.mem].reverse().map(l => `<li><time>${l.day}日目</time><span>${l.icon}</span><div>${l.text}<div class="fx"><span class="mem">+${l.k}</span><span class="q">${CITY[l.city].name}</span></div></div></li>`).join('')}</ol>` : '<p class="none">まだ白紙。観光をしたり、旅の出来事に出会うと増えていく。</p>'}` + `<h3>訪れた街と名物　${s.visited.length}</h3>` + Object.entries(REGIONS).map(([id, r]) => {
        const cs = CITIES.filter(c => c.region === id && known(s, c.id)), n = cs.filter(c => s.visited.includes(c.id)).length;
        return cs.length && `<h3>${tag(id)}${n}／${cs.length}</h3><div class="cards">${cs.map(c => {
          const got = s.visited.includes(c.id), seen = s.seen[c.id] || [];
          return `<article>${stamp(c, got, seen.length)}<div><b>${c.name}${RARE[c.id] ? '<small>　秘境</small>' : ''}</b><small>${got ? `名物：${c.card}` : 'まだ訪れていない'}</small><small>${spotsOf(c.id).map((x, k) => `<span class="${seen.includes(k) ? 'got' : ''}">${seen.includes(k) ? '✓' : '・'}${x}</span>`).join(' ')}</small></div></article>`;
        }).join('')}</div>`;
      }).filter(Boolean).join('') + `<h3>乗った航空会社　${s.air.length}社</h3><div class="livery">${s.air.map(c => `<span>${tile({ code: c })}${AIRLINES[c].name}</span>`).join('') || '<p class="none">まだない</p>'}</div>`;
    } else if (kind === 'log') {
      t = '旅の記録';
      body = s.log.length ? `<ol class="log">${[...s.log].reverse().map(l => `<li><time>${l.day}日目</time><span>${l.icon}</span><div>${l.text}${l.m || l.h || l.t ? effects(l, '', true) : ''}</div></li>`).join('')}</ol>` : '<p class="none">まだ何も起きていない。最初の行き先を選ぼう。</p>';
    } else {
      t = 'メニューと遊び方';
      body = `<div class="sets"><button data-set="mute">音：${audio.muted ? 'オフ' : 'オン'}</button><button data-set="speed">動きの速さ：${speed > 1 ? 'はやい' : 'ふつう'}</button><button data-set="log">旅の記録</button><button data-set="quit">中断してタイトルへ</button></div>
      <div class="help"><h3>めざすこと</h3><ul><li>予算${G ? `${man(budget(G.days))}で` : 'を持って'}${CITY[HOME].name}を出発し、${G ? G.days : START.days}日のうちに地球を一周して帰ってくる。</li><li>勝敗を決めるのはお金ではなく<b>思い出</b>。世界一周をやりとげた人どうしなら、思い出の多い人の勝ち。やりとげたのが1人だけなら、その人の勝ち。</li><li>残ったお金は思い出にならない。帰りの旅費だけ気をつけて、うまく使い切ろう。借金を残して終わると、思い出が減る。</li></ul>
      <h3>1回の番</h3><ul><li><b>① 街ですごす</b>：見たいものを選んで「滞在する」を押すと、まとめて観光する。「観光＋宿」なら、最後に宿で休む。何もせず出発してもいい。宿は1つの街で1回（疲れきっているときは何度でも）。</li><li><b>② 出発</b>：行き先と便を選び、サイコロで進む。次の街に着いたら番が終わる。</li><li>2人のときは、<b>旅の日付が進んでいない人</b>が次に動く。早い便で動けば続けて番が回ることもあり、街でゆっくりすると相手が先に進む。</li></ul>
      <h3>🌟 思い出の増やし方</h3><ul><li><b>観光</b>：どの街にも、街歩き・名所・特別な体験の3つがある。街歩きは半日、名所は1日、特別な体験は2日。時間と体力は倍々にかかり、思い出も倍々に増える。入場料や案内料を払う名所と特別な体験には、そのぶんの上乗せがある。疲れているとき（体力${TIRED}未満）は、思い出が${Math.round((1 - WEARY) * 10)}割減る。</li><li><b>出来事</b>：うれしい出会いも、つらいトラブルも、あとで旅の話になる。</li><li><b>たのまれごと</b>：手紙を届けたり、代わりに名所を見てきたり。果たすと思い出+${QUEST_K}とお礼。</li><li><b>訪れた街</b>は1つ+${CITY_K}。大陸、テーマ旅でも増える。</li><li><b>秘境</b>：乗りかえなしで行ける街が${RARE_MAX}つ以下の、たどり着きにくい街。便は週に3〜4便しかなく、運賃も少し高い。そのかわり、初めて着くと大きな思い出になる（行ける街が${RARE_TIERS.map((x, i) => `${i ? RARE_TIERS[i - 1][0] + 1 + '〜' : ''}${x[0]}つ${i ? '' : '以下'}なら+${x[1]}`).join('、')}）。2か所、3か所とめぐるほど、さらにまとめて増える。行き先の一覧に「秘境」の印と思い出の数が出る。</li><li><b>物価</b>：宿・観光・食費は街の物価しだい。安い街では同じ予算で長く楽しめ、高い街では財布がすぐ軽くなる。<b>世界一周</b>の達成は+${LAP_K}。</li></ul>
      <h3>🎯 目的地</h3><ul><li>30日の旅では3つ、50日の旅では5つ、100日の旅では9つ。世界を片方向に1周する順に、決まった日に1つずつ発表される。早く着いたら、次の発表まで自由に過ごせる。</li><li>世界中の街から抽選で選ばれる。たいていは乗りつぎが必要。何回乗りつぐか、どの街を通るかは表示されない。地球儀の位置と各地の路線を手がかりに、自分で道すじを見つけよう。</li><li>2人のときは、先に着いた人が賞金と思い出+${DEST_K}。間に合わなかった人は違約金${yen(FINE)}。1人旅では、期限に遅れると違約金がかかり、賞金は半分になる。</li><li>残り${G ? finalDays(G) : 9}日を切ると、最後の目的地が${CITY[HOME].name}になる。東か西へ回り続け、「一周」を100%にして着けば世界一周達成。</li></ul>
      <h3>💴 やりくり</h3><ul><li>食費や宿代、街での交通費などで1日${yen(FOOD)}かかる。</li><li>足りなくなったら、手伝い仕事・路上ライブ・露店でかせぐ。カジノのある街では、運だめしもできる。</li><li>6万円（帰国のときは15万円）より少なければ、回数に関係なく続けて働ける。</li><li><b>借金</b>：お金が足りなくても、${man(DEBT.limit)}まで借りて旅を続けられる（カジノには使えない）。利息は1日${DEBT.rate * 100}%。かせいだお金や賞金が入ると、自動で返済になる。旅の終わりに残っていると、1万円ごとに思い出−${DEBT.k}。</li></ul>
      <h3>🤒 体力とトラブル</h3><ul><li>移動・観光・資金かせぎで体力が減る。長い飛行機と時差ぼけ（−${JET}）はとくにこたえる。数日おきに宿で休むのが目安。</li><li>${TIRED}を切るか、体調を崩すと、進むマスが1つ減り、観光の思い出も減る。宿や常備薬で治そう。</li><li>体力が0になると入院し、3日と4万円を失う。</li><li>海外旅行保険（${yen(INSURANCE)}）に入っておくと、盗難・病気・紛失で1万円以上かかったとき、1回だけ全額が戻る。</li></ul>
      <h3>便と待ち時間</h3><ul><li>荷物をまとめて空港へ行き、搭乗手続きをするのに6時間。そのあとに出る、いちばん早い便に乗る。夜おそくに着いた街では、翌朝の便になることが多い。</li><li>便数は会社と路線ごとに違う。毎日何便も飛ぶ路線はほとんど待たず、週に数便の路線は出る曜日まで数日待つことがある。待つあいだに観光すると無駄がない。</li></ul>
      <h3>マスとサイコロ</h3><ul><li>飛行1時間が1マス。◎は車窓の一枚（思い出+5）、⏱は遅れ、★は持ち物、！は出来事（1回の移動で1度だけ）、»は2マス進む、♥は体力+10。</li><li>「定刻まで」の回数を超えると遅れ、早く着けば体力が回復する。</li><li>飛行機は、<b>サイコロを振るたびに体力が減り、回を重ねるほど重くなる</b>（−2、−4、−6…）。長い便ほど疲れる。</li><li><b>ビジネスクラス</b>：便を選ぶときに追加料金で変更できる。サイコロを2個振れて、疲れは半分、時差ぼけもない。料金は12,000円＋飛行1時間あたり4,000円（12時間の便なら6万円）。ここぞという長距離便で使おう。格安航空と小型機にはない。</li></ul>
      <h3>マイル</h3><ul><li>大手の航空会社に乗ると、連合ごとにマイルがたまる。距離に応じて${mileNeed(0).toLocaleString()}〜${mileNeed(1e5).toLocaleString()}マイルで、税金${yen(TAX)}だけの特典航空券に替えられる。${upNeed(0).toLocaleString()}〜${upNeed(1e5).toLocaleString()}マイルでビジネスクラスにも変更できる。</li><li>格安航空（LCC）は安いが疲れやすく、マイルはたまらない。</li></ul>
      <h3>地球儀</h3><ul><li>ドラッグで回転、ホイールやピンチで拡大。光る街を押しても行き先を選べる。太陽の向きは、ゲーム内の日時に合わせて動く。</li></ul>
      <h3>データについて</h3><ul><li><b>運賃は実際の販売価格ではない。</b>距離、大手か格安か、競争の多さなどから計算した目安で、予約サイトとはつながっていない。</li><li>直行便と航空会社は、Wikipedia英語版の各空港の記事（2026年12月17日時点、CC BY-SA 4.0）をもとに作成。各路線で代表的な最大4社を表示している。</li><li>海岸線・湖・植生・都市の人口は Natural Earth、標高と水深は米国海洋大気庁の ETOPO5（どちらもパブリックドメイン）。</li></ul></div>`;
    }
    book.innerHTML = `<header><h2>${t}</h2>${G && G.players.length > 1 && kind !== 'help' ? `<div class="who">${G.players.map(p => `<button data-who="${p.i}" aria-pressed="${p === s}" style="--c:${pc(p)}">${p.name}</button>`).join('')}</div>` : ''}<button class="x">閉じる</button></header><div class="pad">${body}</div>`;
    book.querySelector('.x').onclick = () => book.close();
    book.querySelectorAll('[data-who]').forEach(b => b.onclick = () => openBook(kind, G.players[b.dataset.who]));
    book.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
      if (b.dataset.set === 'log') return openBook('log');
      if (b.dataset.set === 'quit') { location.reload(); return; }
      if (b.dataset.set === 'mute') audio.toggle(); else setSpeed(speed > 1 ? 1 : 2);
      openBook('help');
    });
    if (!book.open) book.showModal(); book.querySelector('.pad').scrollTop = 0;
  }
  const applyPace = cpu => { pace = 1.1 * Math.min(3, speed * (cpu ? 2 : 1)); globe.setSpeed(pace); document.documentElement.style.setProperty('--pace', pace); };
  applyPace(false);
  function setSpeed(v) { speed = v; applyPace(G?.players[G.turn]?.cpu); try { localStorage.setItem('sugoroku-speed', v); } catch { /* なくてもよい */ } }
  try { if (localStorage.getItem('sugoroku-speed') === '2') setSpeed(2); } catch { /* なくてもよい */ }
  book.addEventListener('click', e => { if (e.target === book) book.close(); });

  // ── 街 ──
  const cityHead = s => { const c = CITY[s.city], n = localTime(s); return `<div class="view"${G?.players.length > 1 ? ` style="border-top:4px solid ${pc(s)}"` : ''}><canvas></canvas><div class="cap"><span class="iata">${c.code}</span><div><h2>${c.name}</h2><p>${c.en}　${tag(c.region)}</p></div><time>${clock(n)}<small>${date(n)}</small></time></div></div>`; };
  const paint = s => paintScene(panel.querySelector('.view canvas'), CITY[s.city], localTime(s));
  async function cityMenu(s, sel = new Set()) {
    io.save(G); drawHud(s); audio.travel(null); audio.region(CITY[s.city].region); { const h = localTime(s).getUTCHours(); audio.mood(h >= 21 || h < 5, !!G.dest?.final); }
    if (s.cpu) return cpuMenu(s);
    const c = CITY[s.city], deps = departures(s), ice = c.id === 'antarctica';
    status(s); globe.showOptions(deps); globe.focusCity(s.city, 2.45);
    let resolvePick; const picked = new Promise(r => resolvePick = r);
    globe.onPick = id => resolvePick({ pick: id });
    const o = s.offer, sale = s.sale && deps.flatMap(d => d.options.filter(x => x.sale).map(x => ({ d, x })))[0], free = canAct(s), D = G.dest;
    const act = (a, t, fx, off) => `<button class="act" data-a="${a}" ${off ? 'disabled' : ''}><span class="t">${t}</span>${fx ? `<div class="fx">${fx.map(([k, x]) => `<span class="${k}">${x}</span>`).join('')}</div>` : ''}</button>`;
    const at = nextAt(G), hint = !D ? (at === null ? '🧭 目的地はすべて回り終えた。帰国の日まで、旅を楽しもう' : `🧭 次の目的地は${Math.floor(at / 24) + 1}日目に発表。それまで自由に旅をしよう（${G.dir > 0 ? '東' : '西'}へ進む）`) : D.final ? (lap(s) > .97 ? `🏁 世界一周はほぼ達成。${CITY[HOME].name}へ帰ればゴール！` : `🏁 最後の目的地は${CITY[HOME].name}。${s.wind < 0 ? '西' : '東'}回りで「一周」を100%にして帰ろう（いま${Math.round(lap(s) * 100)}%）`) : `🎯 目的地は${CITY[D.to].name}（${REGIONS[CITY[D.to].region].name}）${!s.versus ? `　期限あと${Math.max(0, Math.ceil((D.due - elapsed(s)) / 24))}日` : ''}`;
    show(`${cityHead(s)}<div class="pad">${take()}${hint ? `<p class="hint">${hint}</p>` : ''}${s.money < poorLine(s) && canWork(s) ? `<p class="hint poor">${s.money < 0 ? `💳 借金中。あと${man(Math.max(0, purse(s)))}まで借りられる。利息は1日${DEBT.rate * 100}%。` : '💴 予算が残りわずか。'}${man(poorLine(s))}にとどくまでは、続けて何回でも働ける。</p>` : ''}
      <h3 class="step"><span class="sum" data-sum></span><span data-ttl>${c.name}の見どころ</span>　<em>${!free ? '行動は済んだ。次は出発しよう' : ice ? '選んで「滞在する」' : '<button class="all" data-all>ぜんぶ選ぶ</button>'}</em></h3><div class="acts spots">
        ${spotsOf(c.id).map((_, k) => { const S = spot(s, k); return `<button class="act${S.done ? ' seen' : ''}" data-s="${k}" aria-pressed="${sel.has(k)}" ${S.done ? 'disabled' : ''}><span class="t"><small>${S.kind}${S.dear ? '・許可料や船代が高い' : ''}</small>${S.name}</span><div class="fx">${S.done ? '<span class="mem">✓ 思い出になった</span>' : `<span class="mem">思い出+${S.k}${S.weary ? '（疲れで減）' : ''}</span><span class="dn">${dur(S.hours)}</span><span class="dn">体力−${S.hp}</span>${S.cost ? `<span class="dn">−${yen(S.cost)}${S.cost > s.money ? '（借金）' : ''}</span>` : ''}`}</div></button>`; }).join('')}
      </div>
      ${o ? `<div class="offer"><small>たのまれごと</small><p>${o.story}</p>${questLine(s, o)}<button data-a="take" ${s.quests.length >= MAX_QUESTS ? 'disabled' : ''}>${s.quests.length >= MAX_QUESTS ? '手いっぱい' : '引き受ける'}</button></div>` : ''}
      ${sale ? `<button class="offer sale" data-sale="${sale.d.to}"><small>本日の割引</small><b>${CITY[sale.d.to].name}行き ${yen(sale.x.fare)}</b><small>${sale.x.name}　通常${yen(sale.x.full)}</small></button>` : ''}
      </div><div class="dock"><div class="acts ${ice ? 'two' : CASINO.has(c.id) ? 'four' : 'three'}">
        ${act('rest', ice ? '船室で休む' : '宿に泊まる', [['up', '体力回復'], ['dn', dur(REST.hours)]])}
        ${ice ? '' : act('work', '資金かせぎ', [['q', canWork(s) ? '働く・ライブ' : 'また次の街で']], !canWork(s))}
        ${act('card', `持ち物 ${s.cards.length}`, [['q', s.half || s.charter ? '使用中：' + [s.half && 'クーポン', s.charter && '小型機'].filter(Boolean).join('・') : s.cards.map(k => CARDS[k].icon).join(' ') || '保険に入れる']])}
        ${CASINO.has(c.id) ? act('casino', 'カジノ', [['q', `あと${MAX_PLAYS - (s.did.casino || 0)}回`]], (s.did.casino || 0) >= MAX_PLAYS || s.money < 10000) : ''}
      </div><button class="btn" data-a="go">${ice ? (s.seen.antarctica ? '船に戻って出発する' : '上陸せずに船で戻る') : `行き先を選ぶ<small>${deps.length}都市へ直行</small>`}</button></div>`);
    paint(s);
    // 見たいものを選んでから、まとめて滞在する。選んだ分の合計を、押すボタンに出す
    const goBtn = panel.querySelector('[data-a=go]'), restBtn = panel.querySelector('[data-a=rest]'), goHTML = goBtn.innerHTML, room = () => actsLeft(s) - sel.size;
    const fits = k => { const P = planStay(s, [...sel, k]); return !P.faint && (ice || P.cost <= purse(s)); };
    const refresh = () => {
      const P = planStay(s, [...sel]);
      panel.querySelectorAll('[data-s]').forEach(b => { const k = +b.dataset.s, on = sel.has(k); b.setAttribute('aria-pressed', on); if (!b.classList.contains('seen')) b.disabled = !on && (room() <= 0 || !fits(k)); });
      goBtn.innerHTML = sel.size ? `滞在する<small>${dur(P.hours)}　体力−${P.down}${P.cost ? `　−${yen(P.cost)}` : ''}　思い出+${P.k}</small>` : goHTML;
      const sum = panel.querySelector('[data-sum]'); sum.textContent = sel.size ? `合計 ${dur(P.hours)}・体力−${P.down}${P.cost ? `・−${man(P.cost)}` : ''}・思い出+${P.k}` : ''; panel.querySelector('[data-ttl]').hidden = sel.size > 0;
      restBtn.querySelector('.t').textContent = ice ? '船室で休む' : sel.size ? '観光＋宿' : '宿に泊まる';
      restBtn.disabled = !(canRest(s) || sel.size && !s.did.rest);
      const all = panel.querySelector('[data-all]'); if (all) all.textContent = sel.size ? '選びなおす' : 'ぜんぶ選ぶ';
    };
    panel.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { audio.init(); audio.play('click'); const k = +b.dataset.s; sel.has(k) ? sel.delete(k) : sel.add(k); refresh(); });
    panel.querySelector('[data-all]')?.addEventListener('click', () => { audio.init(); audio.play('click'); if (sel.size) sel.clear(); else for (const k of [0, 1, 2]) if (!spot(s, k).done && room() > 0 && fits(k)) sel.add(k); refresh(); });
    refresh();
    const r = await Promise.race([press('[data-a],[data-sale]').then(b => b.dataset.sale ? { pick: b.dataset.sale } : { a: b.dataset.a, s: +b.dataset.s }), picked]);
    globe.onPick = null;
    const again = () => cityMenu(s, sel);
    if (r.a === 'take') { takeOffer(s); audio.play('good'); return again(); }
    if (r.a === 'work') { const gig = await gigPanel(s); if (!gig) return again(); globe.hideOptions(); return { type: 'work', gig }; }
    if (r.a === 'card') { await cardPanel(s); return again(); }
    if (r.a === 'casino') { await casino(s); return again(); }
    if (r.a === 'rest') { const grade = ice ? 1 : await lodgePanel(s, sel); if (grade === null) return again(); globe.hideOptions(); return { type: 'stay', spots: [...sel], grade }; }
    if (r.a === 'go' && sel.size) { globe.hideOptions(); return { type: 'stay', spots: [...sel], grade: null }; }
    return await board(s, departures(s), r.pick) || cityMenu(s);
  }
  async function lodgePanel(s, sel = new Set()) {
    const P = planStay(s, [...sel]), left = purse(s) - P.cost;
    show(`<div class="pad ev"><div class="ic">🛏️</div><h2>どこに泊まる？</h2><p>${sel.size ? `観光（${dur(P.hours)}・思い出+${P.k}）のあとに泊まる。そのときの体力は約${Math.round(P.hp)}` : `いまの体力は${Math.round(s.hp)}`}${s.ill ? '、体調不良。ぐっすり眠れば治る' : ''}。どの宿でも1日たつ。</p><div class="acts">${LODGE.map((l, k) => `<button class="act" data-l="${k}" ${k && restCost(s, k) > left ? 'disabled' : ''}><span class="t">${l.name}<small>${l.note}</small></span><div class="fx">${l.k ? `<span class="mem">思い出+${l.k}</span>` : ''}<span class="up">体力+${Math.min(l.hp, 100 - Math.round(P.hp))}</span><span class="dn">−${yen(restCost(s, k))}${restCost(s, k) > s.money ? '（借金）' : ''}</span></div></button>`).join('')}</div><button class="btn sub gap" data-l="x">やめる</button></div>`);
    const v = (await press('[data-l]')).dataset.l; return v === 'x' ? null : +v;
  }
  async function gigPanel(s) {
    const range = g => g === 'day' ? `+${yen(gigPay(s, g, 5))}` : g === 'live' ? `0〜${man(gigPay(s, g, 10))}` : `−${man(8000)}〜+${man(gigPay(s, g, 10))}`;
    show(`<div class="pad ev"><div class="ic">💴</div><h2>どうやってかせぐ？</h2><p>路上ライブと露店は、1〜10の目で売り上げが決まる。大盛況なら思い出にもなる。</p><div class="acts">${Object.entries(GIGS).map(([k, g]) => `<button class="act" data-g="${k}"><span class="t">${g.icon} ${g.name}<small>${g.text}</small></span><div class="fx"><span class="up">${range(k)}</span><span class="dn">${dur(g.hours)}</span><span class="dn">体力−${g.hp}</span></div></button>`).join('')}</div><button class="btn sub gap" data-g="">やめる</button></div>`);
    return (await press('[data-g]')).dataset.g || null;
  }
  async function cardPanel(s) {
    let msg = '';
    while (true) {
      drawHud(s);
      show(`<div class="pad ev"><h2>旅の持ち物</h2>${msg || '<p>1回の番に、いくつでも使える。</p>'}<div class="acts">${s.cards.map(k => `<button class="act" data-k="${k}" ${CARDS[k].when === 'city' ? '' : 'disabled'}><span class="t">${CARDS[k].icon} ${CARDS[k].name}<small>${CARDS[k].text}${{ roll: '（サイコロのときに使う）', auto: '（持っているだけで働く）' }[CARDS[k].when] || ''}</small></span></button>`).join('')}${s.cards.includes('guard') ? '' : `<button class="act" data-k="buy" ${s.cards.length >= MAX_CARDS || purse(s) < INSURANCE ? 'disabled' : ''}><span class="t">📄 海外旅行保険に入る<small>${CARDS.guard.text}</small></span><div class="fx"><span class="dn">−${yen(INSURANCE)}</span></div></button>`}</div><button class="btn sub gap" data-k="">街に戻る</button></div>`, !msg);
      const k = (await press('[data-k]')).dataset.k; if (!k) return;
      const x = k === 'buy' ? { ok: buyInsurance(s), text: '海外旅行保険に入った。これで少し安心。' } : useCard(G, s, k); audio.play(x.ok ? (x.m ? 'coin' : 'good') : 'bad'); io.save(G); status(s);
      msg = `<p class="res ${x.ok ? 'up' : 'dn'}">${x.text}</p>`;
    }
  }
  async function casino(s) {
    let kind = 'color', last = '';
    while (true) {
      const left = MAX_PLAYS - (s.did.casino || 0), B = BETS[kind], bets = [...new Set([10000, 30000, 100000])].filter(b => b <= s.money && b > 0); drawHud(s);
      show(`<div class="pad ev cas"><div class="ic">🎰</div><h2>${CITY[s.city].name}のカジノ</h2>${last || '<p>旅の資金の足しになるか、高い授業料になるか。熱くなりすぎにご用心。</p>'}
        <div class="seg">${Object.entries(BETS).map(([k, b]) => `<button data-kind="${k}" aria-pressed="${k === kind}"><b>${b.name}</b><small>${Math.round(b.p * 100)}%で${b.x}倍</small></button>`).join('')}</div>
        <div class="acts">${left ? bets.map(b => `<button class="act" data-bet="${b}"><span class="t">${yen(b)}を賭ける</span><div class="fx"><span class="up">当たれば${sign(Math.round(b * (B.x - 1)), '円')}</span></div></button>`).join('') : ''}</div><button class="btn sub gap" data-x>${left ? `カジノを出る（あと${left}回遊べる）` : '今日はおしまい。カジノを出る'}</button></div>`, !last);
      const b = await press('[data-kind],[data-bet],[data-x]');
      if ('x' in b.dataset) return;
      if (b.dataset.kind) { kind = b.dataset.kind; continue; }
      panel.querySelectorAll('button').forEach(x => x.disabled = true); panel.querySelector('.ic').classList.add('spin'); audio.play('dice'); await wait(1300);
      const r = gamble(s, kind, +b.dataset.bet); io.save(G); audio.play(r.win ? 'goal' : 'bad');
      last = `<p class="res ${r.win ? 'up' : 'dn'}">${r.win ? '当たり！' : 'はずれ……'}　${sign(r.m, '円')}</p>`;
    }
  }
  async function cpuMenu(s) {
    status(s); globe.focusCity(s.city, 2.6); globe.hideOptions(); const L = LEVELS[s.cpu], notes = [];
    show(`${cityHead(s)}<div class="pad ev"><h2>${s.name}が考えている……</h2></div>`); paint(s); await wait(450);
    const a = cpuCity(s, G, L, Math.random, notes);
    const t = a.type === 'depart' ? `${CITY[a.dep.to].name}へ向かう` : a.type === 'sight' ? `「${spot(s, a.spot || 0).name}」へ` : a.type === 'rest' ? '宿で休む' : `${GIGS[a.gig || 'day'].name}でかせぐ`;
    panel.querySelector('.pad').innerHTML = `<h2>${t}</h2>${notes.length ? `<ul class="notes">${notes.map(n => `<li class="q">${n}</li>`).join('')}</ul>` : ''}`; drawHud(s); status(s); await wait(700 + notes.length * 700);
    return a;
  }

  // ── 出発案内板 ── 戻るときは null
  const themeOf = id => THEMES.filter(t => t.cities.includes(id));
  let filter = { r: 'all', sort: 'near' };
  function board(s, deps, first) {
    return new Promise(res => {
      let sel = null, openTo = null, biz = null;
      const has = { new: deps.some(d => d.isNew), ground: deps.some(d => d.options.some(o => o.mode !== 'plane')), award: deps.some(d => d.options.some(o => o.award)), target: deps.some(d => RARE[d.to] || themeOf(d.to).length || s.quests.some(q => q.to === d.to) || d.to === G.dest?.to) };
      const D = G.dest, far = d => D?.final ? -Math.abs(s.wind + d.wind) + (d.to === HOME && !d.goal ? 999 : 0) : d.km;
      const regs = Object.keys(REGIONS).filter(r => deps.some(d => CITY[d.to].region === r));
      const chips = [['all', `すべて ${deps.length}`], ...(has.new ? [['new', '未訪問']] : []), ...(has.target ? [['target', '目標']] : []), ...(has.ground ? [['ground', '鉄道・バス・船']] : []), ...(has.award ? [['award', '特典']] : []), ...(regs.length > 1 ? regs.map(r => [r, REGIONS[r].name]) : [])];
      if (!chips.some(c => c[0] === filter.r) || first) filter.r = 'all';
      show(`<div class="head"><div class="row"><span class="iata">${CITY[s.city].code}</span><div><h2>出発案内</h2><p>${CITY[s.city].name}から直行（目安）</p></div><label>並び順<select><option value="near">${D?.final ? '一周が進む順' : '近い順'}</option>${D?.final ? '<option value="km">近い順</option>' : ''}<option value="min">安い順</option><option value="fast">早い順</option><option value="far">遠い順</option></select></label></div></div>
        <div class="filters">${chips.map(c => `<button data-f="${c[0]}">${c[1]}</button>`).join('')}</div>
        <div class="board"></div>
        <div class="foot"><button class="btn sub" data-back>戻る</button><button class="btn" data-go disabled>便を選ぶ</button></div>`);
      const go = panel.querySelector('[data-go]'), list = panel.querySelector('.board'), sort = panel.querySelector('select'); if (filter.sort === 'km' && !D?.final) filter.sort = 'near'; sort.value = filter.sort;
      const pass = d => ({ all: true, new: d.isNew, target: d.goal || d.to === G.dest?.to || RARE[d.to] || themeOf(d.to).length || s.quests.some(q => q.to === d.to), ground: d.options.some(o => o.mode !== 'plane'), award: d.options.some(o => o.award) })[filter.r] ?? CITY[d.to].region === filter.r;
      const DAY = '日月火水木金土', often = o => o.days ? `週${o.f}便（${o.days.map(d => DAY[d]).join('・')}）` : `毎日${o.f / 7}便`;
      const leave = o => { const t = new Date(o.at), n = Math.floor(o.at / 864e5) - Math.floor(localTime(s) / 864e5); return `${['きょう', 'あす', 'あさって'][n] || `${t.getUTCMonth() + 1}/${t.getUTCDate()}（${DAY[t.getUTCDay()]}）`} ${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, '0')}発`; };
      const bizOk = (o, how, award) => canBiz(o) && (award ? o.award : o.ok) && (award ? TAX * s.fx : o.fare) + (how === 'yen' ? bizFee(s, o) : 0) <= purse(s) && (how === 'yen' || canUp(s, o, award));
      const optHTML = (d, i) => `<div class="opts">${d.options.map((o, j) => `<div class="opt${o.ok ? '' : ' no'}" data-i="${i}" data-j="${j}"><button data-pick ${o.ok ? '' : 'disabled'}>${tile(o)}<span class="nm"><b>${o.name}</b><small>${o.mode === 'plane' ? `${o.lcc ? '<em class="lcc">LCC</em>' : ''}${o.al !== '-' ? `<em style="--c:${ALLIANCES[o.al].color}">${ALLIANCES[o.al].short}</em>${o.miles.toLocaleString()}マイル` : o.lcc ? '' : o.charter ? '相乗り便' : '独立系'}` : MODES[o.mode].name}</small></span><span class="pr"><b>${o.fare ? yen(o.fare) : '往路に込み'}</b>${o.later ? '<small>後払いできる</small>' : ''}${o.sale ? `<s>${yen(o.full)}</s>` : ''}</span><span class="tm">${{ plane: '飛行', ship: '航海' }[o.mode] || '乗車'} ${dur(o.ride)}<i>＋出発まで ${dur(o.wait)}</i> <b class="sqn">${o.n}マス</b> <i class="nw">体力 約−${tireOf(s, o)}</i>${o.f ? `<span class="fl">${often(o)}　<b>${leave(o)}</b></span>` : ''}</span></button>${canBiz(o) ? `<div class="bzr"><p>ビジネスクラスに変更<small>サイコロ2個　体力 約−${tireOf(s, o)} → 約−${tireOf(s, o, true)}</small></p><button class="bz" data-biz="yen" aria-pressed="false" ${bizOk(o, 'yen') || bizOk(o, 'yen', true) ? '' : 'disabled'}>＋${yen(bizFee(s, o))}</button>${o.al !== '-' ? `<button class="bz" data-biz="mile" aria-pressed="false" ${bizOk(o, 'mile') || bizOk(o, 'mile', true) ? '' : 'disabled'}>${upNeed(o.km).toLocaleString()}マイル<small>残高 ${s.miles[o.al].toLocaleString()}</small></button>` : ''}</div>` : ''}${o.award ? `<button class="aw" data-award>特典航空券に替える　${o.need.toLocaleString()}マイル＋${yen(TAX)}<small>（残高 ${s.miles[o.al].toLocaleString()}）</small></button>` : o.al && o.al !== '-' ? `<p class="awn">特典まで あと${Math.max(0, o.need - s.miles[o.al]).toLocaleString()}マイル（必要 ${o.need.toLocaleString()}）</p>` : ''}</div>`).join('')}</div>`;
      const draw = () => {
        const L = deps.map((d, i) => [d, i]).filter(([d]) => pass(d)).sort(([a], [b]) => b.goal - a.goal || (b.to === G.dest?.to) - (a.to === G.dest?.to) || ({ near: far(a) - far(b), km: a.km - b.km, min: a.min - b.min, fast: a.fast - b.fast, far: b.km - a.km })[filter.sort]);
        panel.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === filter.r));
        list.innerHTML = L.map(([d, i]) => {
          const c = CITY[d.to], q = s.quests.some(q => q.to === d.to), th = themeOf(d.to);
          return `<div class="flight${openTo === i ? ' on' : ''}" data-i="${i}"><button class="to" data-to="${i}" aria-expanded="${openTo === i}"><span class="c">${c.code}</span><span class="nm"><b>${c.name}</b><small>${d.goal ? '<span class="mark goal">ゴール</span>' : ''}${d.to === G.dest?.to ? `<span class="mark dst">🎯${D.final ? '最後の目的地' : `賞金${man(D.prize)}`}</span>` : D?.final ? `<span class="mark ${Math.abs(s.wind + d.wind) > Math.abs(s.wind) ? 'sell' : ''}">一周${Math.min(100, Math.round(Math.abs(s.wind + d.wind) / 3.6))}%</span>` : ''}${q ? '<span class="mark quest">たのまれごと</span>' : ''}${RARE[d.to] ? `<span class="mark rare">秘境${d.isNew ? ` +${rareK(s, d.to)}` : ''}</span>` : ''}${d.isNew ? '' : '<span class="mark">訪問済み</span>'}${th.map(t => t.icon).join('')}</small></span><span class="pr"><b>${d.min ? `${yen(d.min)}〜` : '無料'}</b><small>${[...new Set(d.options.map(o => o.mode))].map(m => ICON[m]).join('')}${dur(d.ride)}</small></span></button>${openTo === i ? optHTML(d, i) : ''}</div>`;
        }).join('') || '<p class="none">当てはまる街がない</p>';
        list.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { audio.init(); audio.play('click'); openCity(+b.dataset.to === openTo ? null : +b.dataset.to); });
        list.querySelectorAll('[data-pick],[data-award]').forEach(b => b.onclick = () => { audio.play('click'); const e = b.parentElement; choose(+e.dataset.i, +e.dataset.j, 'award' in b.dataset); });
        list.querySelectorAll('[data-biz]').forEach(b => b.onclick = () => { audio.play('click'); const e = b.closest('.opt'), i = +e.dataset.i, j = +e.dataset.j, o = deps[i].options[j], how = b.dataset.biz, same = sel && sel.opt === o; biz = same && biz === how ? null : how; choose(i, j, biz && !bizOk(o, how, same && sel.award) ? !(same && sel.award) && !bizOk(o, how) : same && sel.award, true); });
      };
      const openCity = (i, scroll) => {
        openTo = i; sel = null; biz = null; go.disabled = true; go.textContent = '便を選ぶ';
        if (i !== null) { const d = deps[i]; globe.showRoute(d.options[0].path, d.options[0].mode, d.options[0].n); globe.pickCity(d.to); globe.focusRoute(d.options[0].path); }
        draw(); if (i === null) return;
        // 乗れる便のうち、一覧のいちばん上を先に選んでおく。押すのは「出発」だけで済む
        const j = deps[i].options.findIndex(o => o.ok); if (j >= 0) choose(i, j);
        list.querySelector('.flight.on')?.scrollIntoView({ block: scroll ? 'start' : 'nearest', behavior: 'smooth' });
      };
      const choose = (i, j, award, keep) => {
        const d = deps[i], o = d.options[j], cost = award ? TAX * s.fx : o.fare;
        if (!keep && sel?.opt !== o || biz && !bizOk(o, biz, award)) biz = null;
        sel = { type: 'depart', dep: d, opt: o, award: !!award, biz };
        list.querySelectorAll('.opt').forEach(e => { e.classList.toggle('on', +e.dataset.j === j && !award); e.classList.toggle('onaw', +e.dataset.j === j && !!award); e.querySelectorAll('[data-biz]').forEach(b => b.setAttribute('aria-pressed', +e.dataset.j === j && b.dataset.biz === biz)); });
        const after = s.money - cost - (biz === 'yen' ? bizFee(s, o) : 0);
        go.disabled = false; go.innerHTML = `${ICON[o.mode]}${CITY[d.to].name}へ出発<small>${after < 0 && cost ? `借金が${man(-after)}に　` : ''}${biz ? `${yen(cost + (biz === 'yen' ? bizFee(s, o) : 0))}${biz === 'mile' ? `＋${upNeed(o.km).toLocaleString()}マイル` : ''}` : `${cost ? `${yen(cost)}　` : ''}${dur(o.total)}後に到着`}</small>`; globe.showRoute(o.path, o.mode, o.n);
      };
      const done = v => { globe.onPick = null; res(v); };
      on('[data-f]', b => { filter.r = b.dataset.f; openTo = null; sel = null; go.disabled = true; go.textContent = '便を選ぶ'; draw(); list.scrollTop = 0; });
      sort.onchange = () => { filter.sort = sort.value; draw(); };
      on('[data-back]', () => done(null)); on('[data-go]', () => { globe.hideOptions(); done(sel); });
      globe.onPick = id => { audio.play('click'); filter.r = 'all'; openCity(deps.findIndex(d => d.to === id), true); };
      draw(); if (first) openCity(deps.findIndex(d => d.to === first), true);
    });
  }

  // ── 移動 ──
  const MARK = { event: '!', boost: '»', heart: '♥', photo: '◎', delay: '⏱', card: '★', goal: '着', start: '', plain: '' };
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const FACE = { 1: '', 6: 'rotateY(180deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)' };
  const SHOWF = { 1: [0, 0], 6: [0, 180], 2: [-90, 0], 5: [90, 0], 3: [0, -90], 4: [0, 90] };
  const half = () => innerWidth <= 820 ? 22 : 26;
  const die = x => `<div class="die${x ? ' x' : ''}">${[1, 2, 3, 4, 5, 6].map(n => `<div class="face f${n}" style="transform:${FACE[n]} translateZ(${half()}px)">${PIPS[n].map(p => `<i style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></i>`).join('')}</div>`).join('')}</div>`;
  const track = t => `<div class="track${t.n > 14 ? ' long' : ''}">${t.squares.map((k, i) => `<div class="sq ${k}${i < t.pos ? ' past' : ''}${i === t.pos ? ' here' : ''}">${MARK[k]}</div>`).join('')}</div>`;
  const flightNo = t => `${t.code}${100 + (t.from.charCodeAt(0) * 7 + t.to.charCodeAt(1) * 13 + t.km) % 800}`;
  // 搭乗券ふうの見出し
  const pass = (s, t) => `<div class="bp" style="--c:${t.code ? AIRLINES[t.code].color : '#2d4257'}"><div class="strip">${t.code ? `<b>${t.code}</b>` : ICON[t.mode]}<span>${t.name}</span><em>${t.biz ? 'ビジネスクラス' : t.award ? '特典航空券' : { plane: '搭乗券', rail: '乗車券', bus: '乗車券', ship: '乗船券' }[t.mode]}</em></div>
    <div class="leg"><div><span class="iata">${CITY[t.from].code}</span><small>${CITY[t.from].name}</small></div><div class="mid">${ICON[t.mode]}<small>${dur(t.ride)}</small></div><div><span class="iata">${CITY[t.to].code}</span><small>${CITY[t.to].name}</small></div></div>
    <dl><div><dt>便名</dt><dd>${t.code ? flightNo(t) : MODES[t.mode].name}</dd></div><div><dt>距離</dt><dd>${t.km.toLocaleString()}km</dd></div><div><dt>1マス</dt><dd>${t.per}時間</dd></div><div><dt>定刻まで</dt><dd>${t.rolls < t.par ? `あと${t.par - t.rolls}投` : '遅れ発生中'}</dd></div></dl></div>`;
  function travelPanel(s, t, body, anim) { show(`${pass(s, t)}<div class="pad tr">${track(t)}${body}</div>`, anim); }
  const moveTrack = (t, p) => panel.querySelectorAll('.sq').forEach((e, i) => { e.classList.toggle('here', i === p); e.classList.toggle('past', i < p); });

  const io = {
    save(g) { try { localStorage.setItem('sugoroku-save', JSON.stringify(g)); } catch { /* 保存できなくても遊べる */ } },
    city: s => cityMenu(s),
    async turn(g, s) {
      G = g; applyPace(s.cpu); hud.hidden = false; globe.setTrails(G.players.map(p => ({ list: p.trail, color: pc(p) }))); status(s); globe.setClock(utcNow(s)); drawHud(s);
      if (G.players.length < 2) return;
      globe.focusCity(s.city, 2.6); audio.play('event');
      const o = G.players[1 - s.i], a = score(s).total, b = score(o).total;
      show(`<div class="turn" style="--c:${pc(s)}"><small>旅の${Math.floor(elapsed(s) / 24) + 1}日目</small><h2>${s.name}の番</h2>${G.streak > 1 && !o.result ? `<p>${o.name}より日付が前なので、つづけて動ける！</p>` : ''}<p>${CITY[s.city].name}　予算${man(s.money)}　残り${Math.floor(daysLeft(s))}日</p><p>${a === b ? '思い出の数は同じ' : a > b ? `思い出 ${pt(a)}（${pt(a - b)}リード）` : `思い出 ${pt(a)}（あと${pt(b - a)}で並ぶ）`}</p>${s.cpu || o.cpu ? '' : '<button class="btn" data-ok>はじめる</button>'}</div>`);
      flash = ''; if (o.cpu && !s.cpu) await wait(1200); else await hold(s, 900);
    },
    async job(g, s, ids) {
      G = g; globe.setTrails([]); status(s); drawHud(s); globe.focusCity(s.city, 2.6);
      show(`<div class="pad ev"${s.versus ? ` style="border-top:5px solid ${pc(s)}"` : ''}><h2>${s.versus ? `${s.name}の` : ''}旅のスタイルを選ぼう</h2><p>旅のあいだ、ずっと続く特技になる。</p><div class="acts">${ids.map(k => `<button class="act" data-j="${k}" ${s.cpu ? 'disabled' : ''}><span class="t">${JOBS[k].icon} ${JOBS[k].name}<small>${JOBS[k].text}</small></span></button>`).join('')}</div></div>`);
      if (s.cpu) { await wait(900); const k = cpuJob(ids, LEVELS[s.cpu]); panel.querySelector(`[data-j=${k}]`).classList.add('pickd'); await wait(900); return k; }
      return (await press('[data-j]')).dataset.j;
    },
    /** 目的地の発表。by: 前の目的地に着いた人 */
    async dest(g, by) {
      G = g; applyPace(false); const D = G.dest, s = by || G.players.find(p => !p.result); if (!D) return;
      status(s, { dest: null }); drawHud(s); hud.querySelector('.dest')?.remove();
      const c = CITY[D.to], first = G.leg === 1 && !D.final, act = G.players.filter(p => !p.result);
      show(`<div class="turn" style="--c:#ff7466"><small>${D.final ? '旅も大詰め' : first ? `今回は${G.dir > 0 ? '東' : '西'}回り。最初の目的地は` : `${G.leg}つ目の目的地は`}</small><h2 class="slot">？？？</h2><div class="after" hidden></div></div>`);
      const el = panel.querySelector('.slot'); if (!D.final) for (let i = 0; i < 14; i++) { el.textContent = CITIES[Math.floor(Math.random() * CITIES.length)].name; audio.play('step'); await wait(50 + i * 9); }
      el.textContent = `${c.name}${D.final ? 'へ帰ろう！' : '！'}`; audio.play('goal'); status(s); globe.focusCity(D.to, 2.7);
      const box = panel.querySelector('.after'); box.hidden = false;
      box.innerHTML = D.final ? `<p>「一周」を100%にして${c.name}に着けばゴール。世界一周の達成は、思い出+${LAP_K}。帰りの運賃を残しつつ、最後まで楽しもう。</p><ul class="notes">${act.map(p => `<li class="q">${s.versus ? `${p.name}：` : ''}一周${Math.round(lap(p) * 100)}%　残り${Math.floor(daysLeft(p))}日</li>`).join('')}</ul>`
        : `<p>${REGIONS[c.region].name}　賞金${man(D.prize)}</p><ul class="notes">${act.map(p => `<li class="q">${s.versus ? `${p.name}：` : ''}${CITY[p.city].name}から直線で約${(Math.round(kmOf(p.city, D.to) / 100) * 100).toLocaleString()}km</li>`).join('')}${first ? `<li class="up">${s.versus ? `先に着くと賞金と思い出+${DEST_K}。遅れた人は違約金${man(FINE)}` : `期限までに着くと賞金と思い出+${DEST_K}。遅れると違約金${man(FINE)}`}</li><li class="up">目的地は全部で${stops(G)}つ。世界を片方向に1周する順に、決まった日に発表される。早く着いたら、次の発表まで近くをゆっくり楽しもう</li><li class="up">地球を一周して${CITY[HOME].name}へ帰ってくれば、旅は完成</li>` : ''}</ul>`;
      panel.querySelector('.turn').insertAdjacentHTML('beforeend', `<button class="btn" data-ok>${D.final ? '最後の旅へ' : first ? '旅に出る' : 'つづける'}</button>`); dock(); fit(); layout(); await press('[data-ok]'); applyPace(G.players[G.turn]?.cpu);
    },
    async fine(s, m) { audio.play('bad'); drawHud(s); show(`<div class="pad ev"><div class="ic">⌛</div><h2>目的地の期限に遅れた</h2><p>予約していた宿と現地ツアーの違約金がかかった。いまからでも、着けば賞金の半分はもらえる。</p>${effects({ m: -m })}<button class="btn" data-ok>つづける</button></div>`); await press('[data-ok]'); },
    async finish(g, s) {
      if (G.players.length < 2) return;
      const win = s.result.type === 'goal'; globe.endTravel(); drawHud(s); audio.play(win ? 'goal' : 'over');
      show(`<div class="turn" style="--c:${pc(s)}"><h2>${win ? `${s.name}が世界一周を達成！` : `${s.name}は時間切れ`}</h2><p>${win ? `${s.home === 1 ? '一番乗りで' : '無事に'}${CITY[HOME].name}へ帰ってきた。思い出+${LAP_K}。` : '期限までに帰り着けなかった。それでも、旅の思い出は消えない。'}</p><p>思い出 ${pt(score(s).total)}</p>${G.players.filter(p => !p.result).map(p => `<p>${p.name}の旅はつづく。残り${Math.ceil(daysLeft(p))}日！</p>`).join('')}<button class="btn" data-ok>つづける</button></div>`);
      await press('[data-ok]');
    },
    async meet(s, rival, k) {
      audio.play('good'); drawHud(s);
      show(`<div class="pad ev"><div class="ic">🤝</div><h2>${CITY[s.city].name}でばったり！</h2><p>${s.name}と${rival.name}が同じ街に。食堂で向かい合い、ここまでの旅を夜ふけまで語り合った。</p><div class="fx"><span class="mem">2人とも 思い出+${k}</span><span class="up">体力+10</span></div>${s.cpu ? '' : '<button class="btn" data-ok>つづける</button>'}</div>`);
      await hold(s, 1700);
    },
    async grand(s, k) {
      globe.endTravel(); drawHud(s); audio.play('goal');
      show(`<div class="pad ev grand"><div class="ic">🏆</div><div class="bigl">七大陸制覇</div><h2>世界のすべてに立った</h2><p>アジア、ヨーロッパ、アフリカ、北と南のアメリカ、オセアニア、そして南極。${s.name}の足あとが、七つの大陸をひとつにつないだ。</p><div class="gk">思い出 +${pt(k)}</div>${s.cpu ? '' : '<button class="btn" data-ok>この景色を忘れない</button>'}</div>`);
      await hold(s, 2600);
    },
    async depart(s, t) {
      drawHud(s); globe.beginTravel(t); audio.play(t.mode); audio.travel(t.mode);
      travelPanel(s, t, `<div class="say">${t.name}で${CITY[t.to].name}へ！</div>`, true);
      await globe.move(t, 0, 0.0001); await wait(450);
    },
    async askRoll(s, t, tired) {
      const left = t.n - t.pos, has = k => s.cards.includes(k);
      const draw = () => travelPanel(s, t, `<div class="dice">${die()}${t.biz ? die(1) : ''}</div>${s.cpu ? '<div class="rolls"><div class="say">サイコロを振る</div></div>' : `<div class="rolls"><button class="btn" data-n="1">サイコロを振る<small>${t.biz ? 'ビジネスクラス 2〜12' : '1〜6'}マス${tired ? '（不調で−1）' : ''}${t.rollHp ? `　体力−${Math.round(t.rollHp)}` : ''}</small></button></div>${has('express') || has('exact') ? `<div class="use">${has('express') ? '<button data-use="express">🛂 優先レーン券<small>3個の合計</small></button>' : ''}${has('exact') ? '<button data-use="exact">🗺️ 乗りつぎ案内<small>目を選ぶ</small></button>' : ''}</div>` : ''}`}
        <div class="legend"><span>到着まで${left}マス</span><span>◎ 景色</span><span>⏱ 遅れ</span><span>★ 持ち物</span><span>! 出来事</span><span>» 2マス進む</span><span>♥ 体力</span></div>`, false);
      draw(); let ask;
      if (s.cpu) { await wait(200); ask = cpuRoll(s, t, LEVELS[s.cpu]); }
      else while (!ask) {
        panel.querySelector('[data-n="1"]').focus({ preventScroll: true, focusVisible: false });
        const b = await new Promise(res => on('[data-n],[data-use]', res));
        if (b.dataset.n) ask = { n: +b.dataset.n }; else if (b.dataset.use === 'express') ask = { card: 'express' };
        else {
          panel.querySelector('.use').innerHTML = `<div class="eyes">${[1, 2, 3, 4, 5, 6].map(n => `<button data-v="${n}" ${n > left ? 'disabled' : ''}><b>${n}</b><small>${MARK[t.squares[t.pos + n]] || '・'}</small></button>`).join('')}<button data-v="0"><small>やめる</small></button></div>`;
          const v = await new Promise(res => on('[data-v],[data-n]', res));
          if (v.dataset.n) ask = { n: +v.dataset.n }; else if (+v.dataset.v) ask = { card: 'exact', pick: +v.dataset.v }; else draw();
        }
      }
      const n = ask.card === 'express' ? 3 : ask.card || !t.biz ? 1 : 2;
      panel.querySelector('.dice').innerHTML = Array.from({ length: n }, (_, i) => die(i === 1)).join('');
      return ask;
    },
    async dice(s, t, dice, go) {
      panel.querySelectorAll('.rolls .btn,.use button').forEach(b => b.disabled = true); audio.play('dice');
      const els = panel.querySelectorAll('.die'); void els[0].offsetWidth;
      dice.forEach((n, i) => { const [x, y] = SHOWF[n]; els[i].style.transform = `perspective(700px) rotateX(${x + 720 + 360 * (i % 2)}deg) rotateY(${y - 720}deg)`; });
      await wait(900);
      panel.querySelector('.use')?.remove();
      const sum = dice.reduce((a, b) => a + b), off = t.rollHp ? Math.round(t.rollHp) : 0;
      panel.querySelector('.rolls').innerHTML = `<div class="say">${go}マス進む${go < sum ? '（疲れで−1）' : ''}${off ? `<small>体力−${off}</small>` : ''}</div>`;
      drawHud(s); await wait(150);
    },
    async move(s, t, a, b) {
      if (!panel.querySelector('.track')) travelPanel(s, t, `<div class="say">${b > a ? `${b - a}マス進む！` : `${a - b}マス戻る……`}</div>`, false);
      await globe.move(t, a, b, p => { audio.play('step'); moveTrack(t, p); });
      moveTrack(t, b); drawHud(s); await wait(120);
    },
    async square(s, t, kind, v) {
      const T = { boost: ['追い風に乗った！ 2マス進む', 'good'], heart: ['ひと休み。体力が回復した', 'good'], photo: [`📷 ${v}`, 'good', 'mem', '思い出+5'], delay: [`${v?.v}`, 'bad', 'dn', `${v?.h}時間の遅れ`], card: v ? [`${CARDS[v]?.icon} 「${CARDS[v]?.name}」を手に入れた！`, 'good', 'up'] : ['かばんがいっぱいで、持てなかった', 'bad'] }[kind];
      travelPanel(s, t, `<div class="say ${T[2] || ''}">${T[0]}${T[3] ? `<small>${T[3]}</small>` : ''}</div>`, false); audio.play(T[1]); drawHud(s); await wait(T[3] ? 1400 : 1000);
    },
    async arrive(s, isNew, q, more) {
      globe.endTravel(); globe.addTrail(s.trail[s.trail.length - 1], pc(s)); status(s, { targets: new Set(), pick: null });
      drawHud(s); audio.travel(null); audio.region(CITY[s.city].region); audio.play('arrive'); globe.focusCity(s.city, 2);
      const c = CITY[s.city], L = s.last, n = [];
      if (L.late) n.push(['dn', `予定より${dur(L.late)}遅れて到着`]); else if (L.saved) n.push(['up', `早く着いて、ゆっくり眠れた。体力+${2 * L.saved}`]); else n.push(['q', '定刻どおりに到着']);
      n.unshift(...(isNew ? [['mem', `新しい街に到着。思い出+${CITY_K}${more.eat ? `、名物を味わって+${more.eat}` : ''}`]] : []));
      if (more.prize) n.unshift(['up', `🎯 目的地に${s.versus ? '一番乗り' : '到着'}！ 賞金${yen(more.prize)}と思い出+${DEST_K}`], ...(more.fined || []).map(x => ['q', `先を越された${x}は、違約金${yen(FINE)}`]));
      if (L.miles) n.push(['up', `${ALLIANCES[L.al].name} +${L.miles.toLocaleString()}マイル（残高 ${s.miles[L.al].toLocaleString()}）`]);
      if (L.interest) n.push(['dn', `💳 借金の利息 −${yen(L.interest)}`]);
      if (L.elite) n.push(['up', `${ALLIANCES[L.al].name}の上級会員になった！`]);
      if (L.jet) n.push(['dn', `時差${L.jet}時間。時差ぼけで少し疲れた`]);
      if (L.dateline) n.push(['q', '日付変更線を越えた']);
      if (isNew && RARE[c.id]) n.push(['up', `秘境に到達！${c.id === 'antarctica' ? '' : `（ここから行ける街は${links(c.id)}つだけ）`} 思い出+${rareK(s, c.id)}`]);
      if (more.tour) n.push(['up', `🧭 秘境めぐり${more.tour.n}か所め。まとめて思い出+${more.tour.k}`]);
      if (more.poles) n.push(['up', `🧭 北の果てと南の果て、両方に立った。思い出+${more.poles}`]);
      for (const x of q.done) n.push(['mem', `${x.icon} ${x.item}を届けた。${x.thanks} 思い出+${QUEST_K}、お礼${yen(x.pay)}`]);
      for (const x of q.gone) n.push(['dn', `約束の日に間に合わなかった：${x.item}`]);
      show(`${cityHead(s)}<div class="pad ev arr"><div class="big">${stamp(c, true, s.gold.includes(c.id))}</div><h2>${isNew ? `${c.name}に着いた！` : `${c.name}に戻ってきた`}</h2><p>名物は「${c.card}」。${c.desc}</p><ul class="notes">${n.map(([k, t]) => `<li class="${k}">${t}</li>`).join('')}</ul>${okBtn(s, c.id === 'antarctica' ? '氷の大地へ' : 'つづける')}</div>`);
      paint(s); if (q.done.length) audio.play('coin'); if (more.prize) audio.play('goal');
      await hold(s, more.prize ? 2200 : 1200);
    },
    async event(s, ev) {
      audio.play('event');
      show(`<div class="pad ev${ev.big ? ' big' : ''}">${take()}${ev.big ? '<div class="bigl">大ハプニング</div>' : ''}<div class="ic">${ev.icon}</div><h2>${ev.title}</h2><p>${ev.text}</p><div class="acts">${ev.choices.map((c, i) => {
        const p = preview(s, c);
        return `<button class="act" data-c="${i}" ${s.cpu ? 'disabled' : ''}><span class="t">${c.label}</span>${p.chance ? `<div class="fx"><span class="q">うまくいく確率${p.chance}%</span>${p.k ? `<span class="mem">思い出+${p.k}</span>` : ''}${p.up > 0 ? `<span class="up">${sign(p.up, '円')}</span>` : ''}${p.down < 0 || p.dh || p.dt || p.ill ? `<span class="dn">外れ：${[p.down < 0 && sign(p.down, '円'), p.dh && `体力${sign(p.dh, '')}`, p.dt && `${dur(-p.dt)}かかる`, p.ill && '体調不良'].filter(Boolean).join('、')}</span>` : ''}</div>` : effects(p)}</button>`;
      }).join('')}</div></div>`);
      if (s.cpu) { await wait(1500); const i = cpuEvent(s, ev, LEVELS[s.cpu]); panel.querySelectorAll('[data-c]')[i].classList.add('pickd'); await wait(500); return i; }
      return +(await press('[data-c]')).dataset.c;
    },
    async eventResult(s, ev, label, text, d) {
      const w = worth({ ...d, d: 0, big: true }); audio.play(d.m >= 100000 ? 'goal' : w >= 0 ? 'good' : 'bad'); drawHud(s);
      show(`<div class="pad ev"><div class="ic">${ev.icon}</div><div class="chose">「${label}」を選んだ</div><p class="res">${text}</p>${effects(d)}${okBtn(s)}</div>`, false);
      await hold(s, 1700);
    },
    async collapse(s, d) {
      audio.play('bad'); drawHud(s);
      show(`<div class="pad ev">${take()}<div class="ic">🛌</div><h2>体力の限界……</h2><p>旅の無理がたたって倒れ、病院で休むことになった。観光と休養のバランスも、旅の腕のうち。</p>${effects(d)}${okBtn(s, '起き上がる')}</div>`);
      await hold(s);
    },
    async cityResult(s, type, d, x) {
      const c = CITY[s.city], ice = c.id === 'antarctica', J = GIGS[x.gig] || {};
      const T = { stay: [`${(x.names || []).join('・')}${x.grade !== undefined ? (x.bad ? '　宿では眠れなかった……' : '　宿でぐっすり') : ''}`, `${c.name}でゆっくり過ごした。`], sight: [x.name, ice ? '小舟で氷の海を渡り、六日かけて大陸を歩いた。' : [`気の向くままに歩いた。店先の声、石畳の音、夕暮れの匂い。${c.name}の空気が、体にしみこんでいく。`, `写真では何度も見た場所。それでも、自分の目で見るのはまるで違った。`, `一日がかりの特別な体験。${c.name}と聞くたびに、きっとこの日を思い出す。`][x.spot]], rest: x.bad ? ['眠れなかった……', '隣の部屋が朝までうるさい。安い宿には理由がある。'] : [x.cured ? '体調がもどった！' : 'ぐっすり眠った', x.grade === 2 ? '窓いっぱいの景色と、忘れられない朝食。一生に一度のぜいたくだ。' : '体が軽い。また歩き出せそうだ。'], work: x.gig === 'day' ? ['よく働いた！', `${c.name}で一日手伝った。まかない飯がうまい。`] : [x.n >= 9 ? '大盛況！' : d.m <= 0 ? '今日はさっぱり……' : 'まずまずの売り上げ', `${J.name}の目は${x.n}。${x.n >= 9 ? '人だかりが人だかりを呼んだ。' : d.m <= 0 ? 'こういう日もある。空がきれいだった。' : '足を止めてくれた人に、感謝。'}`] }[type];
      if (type === 'work' && x.gig !== 'day') {
        show(`${cityHead(s)}<div class="pad ev"><h2>${J.icon} ${J.name}</h2><div class="wheel">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<span>${n}</span>`).join('')}</div></div>`); paint(s);
        const W = panel.querySelectorAll('.wheel span'), end = 20 + x.n - 1, from = s.cpu ? end - 8 : 0;
        for (let i = from; i <= end; i++) { W.forEach((e, j) => e.classList.toggle('on', j === i % 10)); audio.play('step'); await wait(i > end - 6 ? 60 + (6 - (end - i)) * 35 : 45); }
        await wait(450);
      }
      const th = type === 'sight' || type === 'stay' ? themeProgress(s).filter(t => t.cities.includes(c.id)) : [];
      audio.play(type === 'work' ? (d.m > 0 ? 'coin' : 'bad') : x.bad ? 'bad' : 'good'); drawHud(s);
      const extra = `${x.quests?.length ? `<ul class="notes">${x.quests.map(q => `<li class="mem">${q.icon} 約束を果たした！ ${q.thanks} 思い出+${QUEST_K}、お礼${yen(q.pay)}</li>`).join('')}</ul>` : ''}${th.filter(t => t.steps.includes(t.n)).map(t => `<ul class="notes"><li class="up">${t.icon} ${t.name}　${t.n}都市達成！ 思い出+${t.bonus}</li></ul>`).join('')}`;
      if (!s.cpu) { flash = `<div class="flash"><b>${type === 'sight' || type === 'stay' ? `✓ ${T[0]}` : T[0]}</b>${effects(d, '', true)}${extra}</div>`; return; }
      show(`${cityHead(s)}<div class="pad ev"><h2>${T[0]}</h2><p>${T[1]}</p>${effects(d, '', true)}${x.quests?.length ? `<ul class="notes">${x.quests.map(q => `<li class="mem">${q.icon} 約束を果たした！ ${q.thanks} 思い出+${QUEST_K}、お礼${yen(q.pay)}</li>`).join('')}</ul>` : ''}${th.length ? `<ul class="notes">${th.map(t => `<li class="${t.steps.includes(t.n) ? 'up' : 'q'}">${t.icon} ${t.name}　${t.n}都市${t.steps.includes(t.n) ? `達成！ 思い出+${t.bonus}` : ''}</li>`).join('')}</ul>` : ''}${okBtn(s)}</div>`);
      paint(s); await hold(s, 900);
    },
  };

  // ── 全画面 ──
  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  /** 戻り値: {load:true} か {players, days} */
  function title(saved, best) {
    return new Promise(res => {
      hud.hidden = panel.hidden = true; screen.hidden = false; screen.dataset.kind = 'title'; shown = null; G = null;
      globe.endTravel(); globe.hideOptions(); globe.setTrails([]); globe.setRivals([], COLORS[0]); globe.setStatus({ city: HOME, visited: new Set([HOME]), dest: null }); globe.setClock(START_UTC + 7 * 3600e3, true);
      globe.focusCity(HOME, 3.2).then(() => { if (screen.dataset.kind === 'title' && !screen.hidden) globe.setSpin(-.05); }); layout(); (audio.travel(null), audio.mood(false, false), audio.region('title'));
      const o = { mode: 'two', lv: 2, days: 50, n: ['', ''], ...load('sugoroku-setup') }; if (![30, 50, 100].includes(o.days)) o.days = 50;
      const draw = () => {
        const seg = (k, list) => `<div class="seg">${list.map(([v, t, n]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${String(o[k]) === String(v)}"><b>${t}</b><small>${n}</small></button>`).join('')}</div>`;
        screen.innerHTML = `<div class="title"><h1>世界一周<span>すごろく</span></h1><p>東京を出発し、名所をめぐり、出会いとハプニングを乗りこえて、地球をひと回り。いちばん多くの思い出を持ち帰ろう。</p>
          ${saved ? `<button class="btn cont" data-go="load">つづきから<small>${saved.players.map(p => `${p.name}：${CITY[p.city].name}`).join('　')}</small></button>` : ''}
          <div class="setup">${seg('mode', [['two', '2人で対戦', '1台を交代で'], ['cpu', 'CPUと対戦', '1人で遊ぶ'], ['solo', '1人旅', '自分の記録に挑む']])}
          ${o.mode === 'cpu' ? seg('lv', [1, 2, 3].map(i => [i, LEVELS[i].name, LEVELS[i].note])) : ''}
          ${seg('days', [[30, '30日', `80万円・約${{ two: 17, cpu: 12, solo: 9 }[o.mode]}分`], [50, '50日', `100万円・約${{ two: 27, cpu: 19, solo: 15 }[o.mode]}分`], [100, '100日', `200万円・約${{ two: 52, cpu: 37, solo: 29 }[o.mode]}分`]])}
          ${o.mode === 'solo' ? '' : `<div class="names">${(o.mode === 'two' ? [0, 1] : [0]).map(i => `<label style="--c:${COLORS[i]}">${o.mode === 'two' ? `プレイヤー${i + 1}` : 'あなた'}の名前<input data-n="${i}" maxlength="8" autocomplete="off" value="${(o.n[i] || '').replace(/[&"<>]/g, '')}" placeholder="${o.mode === 'two' ? `プレイヤー${i + 1}` : 'あなた'}"></label>`).join('')}</div>`}</div>
          <button class="btn start" data-go="new">旅に出る</button>
          ${best ? `<p class="best">1人旅の最高記録（100日）　思い出${pt(best.total)}「${best.title}」</p>` : ''}</div>`;
        screen.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { audio.init(); audio.play('click'); o[b.dataset.k] = b.dataset.k === 'mode' ? b.dataset.v : +b.dataset.v; const y = screen.scrollTop; draw(); screen.scrollTop = y; });
        screen.querySelectorAll('input').forEach(e => e.oninput = () => { o.n[e.dataset.n] = e.value; });
        screen.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
          audio.init(); audio.play('click'); screen.hidden = true; globe.setSpin(0);
          if (b.dataset.go === 'load') return res({ load: true });
          try { localStorage.setItem('sugoroku-setup', JSON.stringify(o)); } catch { /* なくてもよい */ }
          const nm = (i, d) => (o.n[i] || '').replace(/[&"<>]/g, '').trim() || d;
          res({ days: o.days, players: o.mode === 'two' ? [{ name: nm(0, 'プレイヤー1'), cpu: 0 }, { name: nm(1, 'プレイヤー2'), cpu: 0 }] : o.mode === 'cpu' ? [{ name: nm(0, 'あなた'), cpu: 0 }, { name: `CPU（${LEVELS[o.lv].name}）`, cpu: o.lv }] : [{ name: 'あなた', cpu: 0 }] });
        });
      };
      draw();
    });
  }
  /** とくに心に残った思い出を日付順に */
  const album = s => { const L = [...s.mem].sort((a, b) => b.k - a.k).slice(0, 8).sort((a, b) => a.day - b.day); return L.length ? `<ol class="log best">${L.map(l => `<li><time>${l.day}日目</time><span>${l.icon}</span><div><b>${CITY[l.city].name}</b>　${l.text}</div></li>`).join('')}</ol>` : ''; };
  const dist = (s, q) => `<p class="dist">旅した距離　${Math.round(q.km).toLocaleString()}km（飛行機${Math.round(s.stats.plane).toLocaleString()}・鉄道${Math.round(s.stats.rail).toLocaleString()}・バス${Math.round(s.stats.bus).toLocaleString()}・船${Math.round(s.stats.ship).toLocaleString()}）　旅先でかせいだお金 ${man(s.stats.earned)}　${s.money < 0 ? "返せなかった借金" : "残った予算"} ${man(Math.abs(s.money))}</p>${album(s)}<div class="souv" aria-label="集めた名物">${s.visited.map(v => `<span title="${CITY[v].card}">${CITY[v].icon}</span>`).join('')}</div>`;
  function ending(g, record) {
    G = g;
    return new Promise(res => {
      const P = G.players, two = P.length > 1, Q = P.map(score), s = P[0], win = s.result.type === 'goal';
      globe.endTravel(); globe.setTrails(P.map(p => ({ list: p.trail, color: pc(p) }))); globe.setRivals([], COLORS[0]); drawHud(s); hud.hidden = panel.hidden = true; screen.hidden = false; screen.dataset.kind = 'end'; layout();
      globe.setStatus({ city: HOME, targets: new Set(), pick: null, dest: null }); globe.focusCity(HOME, 3.2).then(() => globe.setSpin(.12)); (audio.travel(null), audio.mood(false, false), audio.region('title'));
      const top = !two ? 0 : winner(g); audio.play(two ? (top >= 0 && P[top].cpu ? 'over' : 'goal') : win ? 'goal' : 'over');
      const btns = '<div class="acts"><button class="btn" data-k="again">もう一度旅に出る</button><button class="btn sub" data-k="title">タイトルへ戻る</button></div>';
      if (two) {
        const cat = ['観光', '都市', '出会い', '達成'], names = [...new Set(Q.flatMap(q => q.rows.map(r => r[1])))], cell = (a, b) => `<td class="${a > b ? 'hi' : ''}">${pt(a)}</td>`;
        const only = top >= 0 && P[top].result.type === 'goal' && P[1 - top].result.type !== 'goal', gap = top < 0 ? 0 : Q[top].total - Q[1 - top].total;
        screen.innerHTML = `<div class="end in win"><div class="top"><p>${top < 0 ? '結果は……' : only ? 'ただ1人、世界一周をやりとげて' : P[top].result.type === 'goal' ? 'ともに世界一周を達成！ 思い出の数で' : 'ともに帰国はならず。思い出の数で'}</p><h1>${top < 0 ? '引き分け！' : `${P[top].name}の勝ち！`}</h1><p>${top < 0 ? 'これほどの接戦は、めったにない。' : `${gap >= 0 ? `思い出${pt(gap)}差　` : ''}称号「${Q[top].title}」`}</p></div><div class="pad">
          <table class="duo"><thead><tr><th></th>${P.map(p => `<th style="--c:${pc(p)}">${p.name}</th>`).join('')}</tr></thead>${cat.map(c => `<tr class="cat"><th>${c}</th>${cell(Q[0].cats[c], Q[1].cats[c])}${cell(Q[1].cats[c], Q[0].cats[c])}</tr>${names.filter(n => Q.some(q => q.rows.some(r => r[1] === n && r[0] === c))).map(n => { const v = Q.map(q => q.rows.find(r => r[1] === n)); return `<tr><th>${n}</th>${v.map(r => `<td><small>${r ? (['テーマ旅', '秘境'].includes(n) ? `${r[2] === 'なし' ? 0 : r[2].split('、').length}件` : r[2]) : 'なし'}</small>${pt(r ? r[3] : 0)}</td>`).join('')}</tr>`; }).join('')}`).join('')}
          <tr class="sum"><th>思い出</th>${cell(Q[0].total, Q[1].total)}${cell(Q[1].total, Q[0].total)}</tr></table>
          ${P.map((p, i) => `<h3 style="--c:${pc(p)}">${p.name}の旅</h3><p class="route">${[HOME, ...p.trail.map(t => t.b)].map(c => CITY[c].name).join(' → ')}</p><div class="badges">${Q[i].badges.map(b => `<span>${b}</span>`).join('')}</div>${dist(p, Q[i])}`).join('')}${btns}</div></div>`;
      } else {
        const q = Q[0];
        screen.innerHTML = `<div class="end in${win ? ' win' : ''}"><div class="top">${win ? `<p>世界一周達成！ あなたの称号は</p><h1>${q.title}</h1><p>${q.comment}</p>` : `<p>世界一周は未達成</p><h1>${G.days}日が過ぎた</h1><p>約束の日までに、東京へ帰り着けなかった。一周の達成度は${Math.round(lap(s) * 100)}%。それでも、この旅は忘れない。</p>`}</div><div class="pad">
          <table>${q.rows.map(r => `<tr><th>${r[1]}</th><td>${r[2]}</td><td>${pt(r[3])}</td></tr>`).join('')}</table><div class="total"><span>思い出${record ? '　<span class="mark quest">新記録</span>' : ''}</span><b>${pt(q.total)}</b></div><div class="badges">${q.badges.map(b => `<span>${b}</span>`).join('')}</div>
          <p class="route">${[HOME, ...s.trail.map(t => t.b)].map(c => CITY[c].name).join(' → ')}</p>${dist(s, q)}${btns}</div></div>`;
      }
      screen.scrollTop = 0;
      screen.querySelectorAll('button').forEach(b => b.onclick = () => { audio.play('click'); screen.hidden = true; globe.setSpin(0); shown = null; res(b.dataset.k); });
    });
  }
  return { io, title, ending, eventCount: EVENTS.length };
}
