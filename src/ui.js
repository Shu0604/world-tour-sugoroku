// 画面表示と入力。game.js の進行役 (io) を実装する。
import { CITIES, CITY, MODES, REGIONS, AIRLINES, ALLIANCES, RARE, THEMES, THEME_BONUS, CONTINENTS, CASINO, HOME, hopsTo, CARDS, MAX_CARDS, JOBS, LODGE } from './data.js';
import { EVENTS } from './events.js';
import { departures, lap, preview, worth, restCost, sightCost, workPay, canAct, canWork, poorLine, score, daysLeft, elapsed, localTime, utcNow, START_UTC, takeOffer, isElite, themeProgress, continentsOf, START, FOOD, SIGHT, REST, WORK, LANDING, DICE2, TAX, MAX_QUESTS, gamble, BETS, MAX_PLAYS, useCard, shopOffer, buyShop, shopValue, income, nextPay, ownerOf, RATE, TOLL, PAYDAY, TIRED, HOME_PRIZE, LAST_DAYS, finalDays } from './game.js';
import { LEVELS, cpuCity, cpuEvent, cpuRoll, cpuDuel, cpuJob } from './cpu.js';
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
/** 得点1点は1,000円ぶんの値打ち */
const pt = p => p >= 10000 ? `${Math.round(p / 10).toLocaleString()}万円` : man(Math.round(p) * 1000);
let speed = 1;
const wait = ms => new Promise(r => setTimeout(r, ms / speed));
export const COLORS = ['#ffa25c', '#62c6ff'];
/** 時間を「9時間35分」「6日4時間」の形にする */
const dur = h => { if (h >= 48) { const d = Math.floor(h / 24), r = Math.round(h % 24); return r === 24 ? `${d + 1}日` : `${d}日${r ? `${r}時間` : ''}`; } const m = Math.round(h * 12) * 5, H = Math.floor(m / 60), M = m % 60; return `${H ? `${H}時間` : ''}${M || !H ? `${M}分` : ''}`; };
const clock = d => `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
const date = d => `${d.getUTCMonth() + 1}月${d.getUTCDate()}日(${'日月火水木金土'[d.getUTCDay()]})`;
const tag = r => `<span class="tag" style="--c:${REGIONS[r].color}">${REGIONS[r].name}</span>`;
const stamp = (c, got, gold) => `<div class="stamp${gold ? ' gold' : ''}${got ? '' : ' none'}" style="--c:${REGIONS[c.region].color}"><div>${got ? c.icon : c.code}</div></div>`;
const tile = o => `<span class="tile" style="--c:${o.code ? AIRLINES[o.code].color : '#3b4d61'}">${o.code || ICON[o.mode]}</span>`;
function effects(d, empty = '変化なし', past) {
  const a = [];
  if (d.m) a.push([d.m > 0, sign(d.m, '円')]);
  if (d.t) a.push([d.t > 0, d.t < 0 ? `${dur(-d.t)}${past ? '経過' : 'かかる'}` : `${dur(d.t)}得する`]);
  if (d.h) a.push([d.h > 0, `体力${sign(d.h, '')}`]);
  if (d.ins) a.push([1, `保険金${sign(d.ins, '円')}を含む`]);
  if (d.mi) a.push([1, `全連合に+${d.mi.toLocaleString()}マイル`]);
  if (d.s) a.push([d.s > 0, d.s > 0 ? `${d.s}マス進む` : `${-d.s}マス戻る`]);
  if (d.fx) a.push([d.fx <= 1, `為替 ×${d.fx.toFixed(2)}`]);
  return `<div class="fx">${a.length ? a.map(([u, t]) => `<span class="${u ? 'up' : 'dn'}">${t}</span>`).join('') : `<span class="q">${empty}</span>`}</div>`;
}

export function createUI(globe, audio) {
  let state = null, shown = null, G = null;
  const pc = s => COLORS[s.i];
  function layout() {
    const open = !panel.hidden, r = panel.getBoundingClientRect(), side = r.width < innerWidth * .7;
    if (!screen.hidden && screen.dataset.kind === 'title') return innerWidth > 820 ? globe.setOffset(-innerWidth * .2, 0) : globe.setOffset(0, innerHeight * .16);
    if (!open) return globe.setOffset(0, 0);
    side ? globe.setOffset((r.width + 12) / 2, 0) : globe.setOffset(0, Math.max(0, (r.height - hud.getBoundingClientRect().bottom) / 2));
  }
  new ResizeObserver(layout).observe(panel); addEventListener('resize', layout);
  function show(html, anim = true) {
    panel.hidden = false; panel.innerHTML = html;
    if (anim) { panel.classList.remove('in'); void panel.offsetWidth; panel.classList.add('in'); }
    layout();
  }
  const on = (sel, f) => panel.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => { audio.init(); audio.play('click'); f(b); }));
  const focusFirst = () => panel.querySelector('.btn:not(:disabled),.act:not(:disabled)')?.focus({ preventScroll: true, focusVisible: false });
  /** 「つづける」を待つ。コンピューターの番は自動で進む */
  const hold = (s, ms = 1500) => s.cpu ? wait(ms) : press('[data-ok]');
  const okBtn = (s, t = 'つづける') => s.cpu ? '' : `<button class="btn" data-ok>${t}</button>`;
  const press = sel => new Promise(res => { on(sel, b => res(b)); focusFirst(); });

  // ── 計器 ──
  function drawHud(s) {
    state = s; hud.hidden = false; globe.setClock(utcNow(s));
    const old = shown?.i === s.i ? shown : null, d = Math.floor(daysLeft(s)), h = Math.floor(Math.max(0, s.hours) % 24); shown = { i: s.i, m: s.money, h: Math.round(s.hp) };
    const p = Math.round(lap(s) * 100), goals = themeProgress(s).filter(t => t.lv).length;
    const g = (k, label, val, low, bar) => `<div class="g${low ? ' low' : ''}" data-k="${k}"><small>${label}</small><b>${val}</b>${bar === undefined ? '' : `<div class="bar"><span style="width:${bar}%"></span></div>`}</div>`;
    const rivals = G && G.players.length > 1 ? `<div class="vs">${G.players.map(q => `<div class="${q === s ? 'on' : ''}" style="--c:${pc(q)}"><b>${q.name}</b><span>${q.result ? (q.result.type === 'goal' ? '帰国' : '時間切れ') : `残り${Math.floor(daysLeft(q))}日`}</span><span>現金${man(q.money)}</span><span>店${Object.keys(q.shops).length}</span><span>${q.tanuki ? '🦝' : ''}${q.skip ? '⛔' : ''}</span><em>${pt(score(q).total)}</em></div>`).join('')}</div>` : '';
    hud.innerHTML = `<div class="left"><div class="gauges">
      ${g('m', s.money < 0 ? '借金' : s.fx !== 1 ? `現金（為替×${s.fx.toFixed(2)}）` : '現金', `${s.money.toLocaleString()}<i>円</i>`, s.money < 100000)}
      ${g('d', '残り時間', `${d}<i>日</i>${h}<i>時間</i>`, d < 14, Math.max(0, s.hours / s.limit * 100))}
      ${g('h', '体力', Math.round(s.hp), s.hp < TIRED, s.hp)}
      ${g('w', `一周${s.wind < -1 ? '（西）' : s.wind > 1 ? '（東）' : ''}`, `${p}<i>%</i>`, false, p)}
      <button class="g mi" data-b="goals" data-k="mi" aria-label="マイル残高"><small>マイル残高</small><div>${Object.entries(ALLIANCES).map(([k, a]) => `<span style="--c:${a.color}"><i>${a.tiny}</i>${s.miles[k].toLocaleString()}</span>`).join('')}</div></button>
    </div>
    <div class="sub">${G?.dest ? `<button class="dest" data-dest>🎯 <b>${CITY[G.dest.to].name}</b> ${G.dest.final ? '最後の目的地' : `あと${hopsTo(G.dest.to)[s.city]}回　賞金${man(G.dest.prize)}`}</button>` : ''}${s.tanuki ? '<span class="chip tanu">🦝 散財ダヌキ</span>' : ''}${s.hp < TIRED ? '<span class="chip tanu">疲労中</span>' : ''}<span class="chip">決算まで${Math.max(1, nextPay(s))}日</span></div>${rivals}</div>
    <nav class="tools"><button data-b="goals">目標<span class="n">${goals ? `★${goals}` : ''}${s.quests.length ? `✉${s.quests.length}` : ''}</span></button><button data-b="hand">カード<span class="n">${s.cards.length}</span></button><button data-b="cards">名物<span class="n">${s.visited.length}</span></button><button data-b="help">メニュー</button></nav>`;
    hud.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { audio.play('click'); openBook(b.dataset.b); });
    const ds = hud.querySelector('[data-dest]'); if (ds) ds.onclick = () => { audio.play('click'); globe.focusCity(G.dest.to, 2.6); };
    if (old) for (const [k, u] of [['m', '円'], ['h', '']]) {
      const diff = shown[k] - old[k]; if (!diff) continue;
      const e = document.createElement('span'); e.className = `delta${diff > 0 ? ' up' : ''}${Math.abs(diff) >= 200000 ? ' huge' : ''}`; e.textContent = sign(diff, u); hud.querySelector(`[data-k=${k}]`).append(e);
      setTimeout(() => e.remove(), 2000);
    }
  }
  const status = (s, o = {}) => { globe.setStatus({ city: s.city, visited: new Set(s.visited), dest: G.dest?.to || null, shops: Object.fromEntries(G.players.flatMap(p => Object.keys(p.shops).map(id => [id, pc(p)]))), ...o }); globe.setRivals(G.players.filter(q => q !== s).map(q => ({ city: q.city, color: pc(q), name: q.name })), pc(s)); };

  // ── 冊子 ──
  const questLine = (s, q) => `<b>${q.icon} ${q.item}</b><small>${CITY[q.to].name}（${CITY[q.to].code}・${REGIONS[CITY[q.to].region].name}）へ　報酬${yen(q.pay)}　期限 あと${dur(Math.max(0, q.due - elapsed(s)))}</small>`;
  function openBook(kind, who) {
    const s = who ?? (G && state.cpu ? G.players.find(p => !p.cpu) || state : state); let t, body;
    if (kind === 'goals') {
      t = '旅の目標'; const lands = continentsOf(s);
      body = `<h3>七大陸　${lands.length}／7　<em>1大陸12万円、すべてで+150万円</em></h3><div class="chips">${CONTINENTS.map(k => `<span class="${lands.includes(k) ? 'got' : ''}">${k}</span>`).join('')}</div>
      <h3>テーマ旅　<em>観光して金のカードにすると進む</em></h3><div class="themes">${themeProgress(s).map(t => `<article class="${t.lv ? 'on' : ''}"><header><span>${t.icon}</span><b>${t.name}</b><i>${'★'.repeat(t.lv)}${'☆'.repeat(3 - t.lv)}</i></header><div class="bar"><span style="width:${Math.min(100, t.n / t.steps[2] * 100)}%"></span></div><small>${t.n}都市　${t.lv < 3 ? `次は${t.steps[t.lv]}都市で${pt(THEME_BONUS[t.lv])}` : `達成！ ${pt(t.bonus)}`}</small><p>${t.cities.map(c => `<span class="${s.gold.includes(c) ? 'got' : s.visited.includes(c) ? 'half' : ''}">${CITY[c].name}</span>`).join('')}</p></article>`).join('')}</div>
      <h3>秘境　<em>着くだけでボーナス</em></h3><div class="chips">${Object.entries(RARE).map(([c, v]) => `<span class="${s.visited.includes(c) ? 'got' : ''}">${CITY[c].name} ${pt(v)}</span>`).join('')}</div>
      <h3>マイル　<em>同じ連合でためると特典航空券に</em></h3><div class="miles">${Object.entries(ALLIANCES).map(([k, a]) => `<div style="--c:${a.color}"><b>${a.name}</b><strong>${s.miles[k].toLocaleString()}</strong><small>${(isElite(s, k) ? '上級会員：機内の疲れ4割減' : `上級会員まで ${Math.max(0, 10000 - s.flown[k]).toLocaleString()}マイル`) + '　特典は4,000マイルから'}</small></div>`).join('')}</div>
      <h3>引き受けた依頼　${s.quests.length}／${MAX_QUESTS}</h3>${s.quests.length ? `<ul class="quests">${s.quests.map(q => `<li>${questLine(s, q)}</li>`).join('')}</ul>` : '<p class="none">なし。街で依頼を見つけたら引き受けられる。</p>'}`;
    } else if (kind === 'hand') {
      const ids = Object.keys(s.shops);
      t = 'カードと店';
      body = `${s.job ? `<h3>職業　${JOBS[s.job].icon} ${JOBS[s.job].name}　<em>${JOBS[s.job].text}</em></h3>` : ''}<h3>カード　${s.cards.length}／${MAX_CARDS}　<em>街のメニューか、サイコロのときに使う</em></h3>${s.cards.length ? `<div class="hand">${s.cards.map(k => `<article><span>${CARDS[k].icon}</span><div><b>${CARDS[k].name}</b><small>${CARDS[k].text}</small></div></article>`).join('')}</div>` : '<p class="none">1枚もない。途中の★マスや決算で手に入る。</p>'}
      <h3>店　${ids.length}都市　<em>次の決算の収入 ${yen(income(s))}</em></h3>${ids.length ? `<div class="hand">${ids.map(id => `<article><span>${CITY[id].icon}</span><div><b>${CITY[id].name}　${['', '屋台', '専門店', '本店'][s.shops[id].lv]}</b><small>値打ち${yen(s.shops[id].v)}　名物代${yen(Math.round(s.shops[id].v * TOLL / 1000) * 1000)}</small></div></article>`).join('')}</div>` : '<p class="none">まだない。街に着いたら「店を開く」で買える。</p>'}`;
    } else if (kind === 'cards') {
      t = `名物コレクション　${s.visited.length}／${CITIES.length}`;
      body = Object.entries(REGIONS).map(([id, r]) => {
        const cs = CITIES.filter(c => c.region === id), n = cs.filter(c => s.visited.includes(c.id)).length;
        return `<h3>${tag(id)}${n}／${cs.length}</h3><div class="cards">${cs.map(c => {
          const got = s.visited.includes(c.id), gold = s.gold.includes(c.id);
          return `<article>${stamp(c, got, gold)}<div><b>${got ? c.card : '？？？'}</b><small>${c.name}${gold ? '・金のカード' : ''}${RARE[c.id] ? '・秘境' : ''}</small><small>${got ? c.desc : 'まだ訪れていない'}</small></div></article>`;
        }).join('')}</div>`;
      }).join('') + `<h3>乗った航空会社　${s.air.length}社</h3><div class="livery">${s.air.map(c => `<span>${tile({ code: c })}${AIRLINES[c].name}</span>`).join('') || '<p class="none">まだない</p>'}</div>`;
    } else if (kind === 'log') {
      t = '旅の記録';
      body = s.log.length ? `<ol class="log">${[...s.log].reverse().map(l => `<li><time>${l.day}日目</time><span>${l.icon}</span><div>${l.text}${l.m || l.h || l.t ? effects(l, '', true) : ''}</div></li>`).join('')}</ol>` : '<p class="none">まだ何も起きていない。最初の行き先を選ぼう。</p>';
    } else {
      t = 'メニューと遊び方';
      body = `<div class="sets"><button data-set="mute">音：${audio.muted ? 'オフ' : 'オン'}</button><button data-set="speed">動きの速さ：${speed > 1 ? 'はやい' : 'ふつう'}</button><button data-set="log">旅の記録</button><button data-set="quit">中断してタイトルへ</button></div>
      <div class="help"><h3>めざすこと</h3><ul><li>${CITY[HOME].name}を出発して${G ? G.days : START.days}日間、世界を旅する。最後に<b>総資産</b>がいちばん多い人の勝ち。</li><li>総資産は、現金・店・集めた名物・回った都市・旅の経験を、すべてお金に直した合計。</li></ul>
      <h3>1回の番</h3><ul><li><b>① 行動を1つ</b>：観光・宿・仕事のどれか1つ。しなくてもいい。</li><li><b>② 好きなだけ</b>：店を開く、カードを使う、カジノ、依頼。</li><li><b>③ 出発</b>：行き先を選び、サイコロで進む。次の街に着いたら番が終わる。</li></ul>
      <h3>🎯 目的地</h3><ul><li>直行では行けず、2〜3つの街を経由する所が選ばれる。乗りつぎの道すじを考えよう。出発案内の「あと◯回」が減る街へ進めば近づく。</li><li>いちばん先に着いた人だけが賞金をもらえる。番が一巡するごとに1万円下がる（最低10万円）。</li><li>残り${G ? finalDays(G) : 20}日を切ると、最後の目的地が${CITY[HOME].name}になる。「一周」を100%にして着けばゴール。世界一周の100万円が総資産に加わり、最初に着いた人は賞金${man(HOME_PRIZE)}も受け取る。対戦では、残る人の時間は最大${LAST_DAYS}日になる。</li></ul>
      <h3>🦝 散財ダヌキ</h3><ul><li>だれかが目的地に着くと、いちばん遠い人に取りつく。番のたびに勝手にお金を使うなど、いたずらを3回する。</li><li>追い払うには、目的地に着く、相手と同じ街で会って押しつける、カードを使う。1人旅では、期限までに目的地へ着けないと現れる。</li></ul>
      <h3>🏪 店</h3><ul><li>1つの街に店主は1人。屋台、専門店、本店と3回まで大きくできる。</li><li>${PAYDAY / 24}日ごとの決算で、値打ちの${RATE * 100}%が入る。店のある大陸が増えるほど1割ずつ多くなる。</li><li>相手が店のある街に着くと、値打ちの${TOLL * 100}%を名物代として受け取れる。</li></ul>
      <h3>マスとサイコロ</h3><ul><li>飛行1時間が1マス。＋はお金が増え、−は減る。★はカード、！は出来事（1回の移動で1度だけ）、»は2マス進む、♥は体力+10。</li><li>サイコロは基本1個。体力${DICE2.hp}と${yen(DICE2.money)}を使うと2個振れる。「定刻まで」の回数を超えると遅れる。</li></ul>
      <h3>体力とお金</h3><ul><li>移動すると体力が減る。${TIRED}を切ると疲れて、進むマスが1つ減る。0になると倒れ、3日と6万円を失う。宿や温泉カードで回復しよう。</li><li>旅費（食事と安い宿）が1日${yen(FOOD)}かかる。仕事の給料はルーレットの目しだいで、10なら2倍。</li><li>現金がなくなっても終わりではない。6万円（最後の目的地が出てからは15万円）より少ないときは、続けて働ける。</li></ul>
      <h3>マイル</h3><ul><li>大手の航空会社に乗ると、連合ごとにマイルがたまる。4,000〜18,000マイルで、税金${yen(TAX)}だけの特典航空券に替えられる。</li><li>格安航空（LCC）は安いが疲れやすく、マイルはたまらない。</li></ul>
      <h3>南極へ</h3><ul><li>ウシュアイアから探検船が出る。往復こみ50万円、上陸探検を入れて約10日。着くと200万円分の値打ちがある。</li></ul>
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
  function setSpeed(v) { speed = v; globe.setSpeed(v); try { localStorage.setItem('sugoroku-speed', v); } catch { /* なくてもよい */ } }
  try { if (localStorage.getItem('sugoroku-speed') === '2') setSpeed(2); } catch { /* なくてもよい */ }
  book.addEventListener('click', e => { if (e.target === book) book.close(); });

  // ── 街 ──
  const cityHead = s => { const c = CITY[s.city], n = localTime(s); return `<div class="view"${G?.players.length > 1 ? ` style="border-top:4px solid ${pc(s)}"` : ''}><canvas></canvas><div class="cap"><span class="iata">${c.code}</span><div><h2>${c.name}</h2><p>${c.en}　${tag(c.region)}</p></div><time>${clock(n)}<small>${date(n)}</small></time></div></div>`; };
  const paint = s => paintScene(panel.querySelector('.view canvas'), CITY[s.city], localTime(s));
  async function cityMenu(s) {
    io.save(G); drawHud(s); audio.region(CITY[s.city].region);
    if (s.cpu) return cpuMenu(s);
    const c = CITY[s.city], deps = departures(s), gold = s.gold.includes(c.id), ice = c.id === 'antarctica', S = ice ? LANDING : SIGHT, sc = sightCost(s) + (ice ? 0 : Math.round(FOOD * SIGHT.hours / 24));
    status(s); globe.showOptions(deps); globe.focusCity(s.city, 2.45);
    let resolvePick; const picked = new Promise(r => resolvePick = r);
    globe.onPick = id => resolvePick({ pick: id });
    const o = s.offer, sale = s.sale && deps.flatMap(d => d.options.filter(x => x.sale).map(x => ({ d, x })))[0], free = canAct(s), shop = shopOffer(G, s), own = ownerOf(G, c.id), D = G.dest, h = D ? hopsTo(D.to)[c.id] : 0;
    const act = (a, t, fx, off) => `<button class="act" data-a="${a}" ${off ? 'disabled' : ''}><span class="t">${t}</span>${fx ? `<div class="fx">${fx.map(([k, x]) => `<span class="${k}">${x}</span>`).join('')}</div>` : ''}</button>`;
    const hint = !D ? '' : D.final ? (lap(s) > .97 ? `🏁 世界一周はほぼ達成。${CITY[HOME].name}へ帰ればゴール！` : `🏁 最後の目的地は${CITY[HOME].name}。${s.wind < 0 ? '西' : '東'}回りで「一周」を100%にして帰ろう（いま${Math.round(lap(s) * 100)}%）`) : `🎯 ${CITY[D.to].name}まで最短${h}回${h > 1 ? `（${h - 1}つの街を経由）` : '。直行で行ける！'}${!s.versus ? `　期限あと${Math.max(0, Math.ceil((D.due - elapsed(s)) / 24))}日` : ''}`;
    show(`${cityHead(s)}<div class="pad">${hint ? `<p class="hint">${hint}</p>` : ''}${s.money < poorLine(s) && canWork(s) ? `<p class="hint poor">💴 現金が少ない。${man(poorLine(s))}にとどくまでは、続けて何回でも働ける。</p>` : ''}
      ${o ? `<div class="offer"><small>依頼</small>${questLine(s, o)}<button data-a="take" ${s.quests.length >= MAX_QUESTS ? 'disabled' : ''}>${s.quests.length >= MAX_QUESTS ? '手いっぱい' : '引き受ける'}</button></div>` : ''}
      ${sale ? `<button class="offer sale" data-sale="${sale.d.to}"><small>本日の割引</small><b>${CITY[sale.d.to].name}行き ${yen(sale.x.fare)}</b><small>${sale.x.name}　通常${yen(sale.x.full)}</small></button>` : ''}
      <h3 class="step">${free ? '行動を1つ選べる' : '行動は済んだ。次は出発しよう'}</h3><div class="acts three">
        ${act('sight', gold ? '観光済み' : ice ? '上陸探検' : '観光', gold ? null : [['up', `値打ち+${pt(80)}`], ['dn', dur(S.hours)], ...(sc ? [['dn', `−${man(sc)}`]] : [])], !free || gold)}
        ${act('rest', ice ? '船室で休む' : '宿', [['up', '体力回復'], ['dn', dur(REST.hours)]], !free || s.hp >= 100)}
        ${ice ? '' : act('work', '仕事', canWork(s) ? [['up', `+${(workPay(s, 1) / 1e4).toFixed(1)}〜${man(workPay(s, 10))}`], ['dn', dur(WORK.hours)]] : [['q', 'また次の街で']], !canWork(s))}
      </div><div class="acts two">
        ${ice ? '' : act('shop', own && own !== s ? `${own.name}の店がある` : shop ? (shop.lv ? '店を大きくする' : '店を開く') : '店は最大', shop ? [['dn', `−${man(shop.cost)}`], ['up', `決算ごとに+${man(shop.income)}`]] : null, !shop || s.money <= shop.cost)}
        ${act('card', `カード${s.cards.length}枚`, [['q', s.half || s.charter ? '使用中：' + [s.half && '半額', s.charter && 'チャーター'].filter(Boolean).join('・') : s.cards.map(k => CARDS[k].icon).join(' ') || '★マスで手に入る']], !s.cards.length)}
        ${CASINO.has(c.id) ? act('casino', 'カジノ', [['q', `あと${MAX_PLAYS - (s.did.casino || 0)}回`]], (s.did.casino || 0) >= MAX_PLAYS || s.money < 10000) : ''}
      </div><button class="btn gap" data-a="go">${ice ? '船に戻って出発する' : `行き先を選ぶ<small>${deps.length}都市へ直行</small>`}</button></div>`);
    paint(s);
    const r = await Promise.race([press('[data-a],[data-sale]').then(b => b.dataset.sale ? { pick: b.dataset.sale } : { a: b.dataset.a }), picked]);
    globe.onPick = null;
    const again = () => cityMenu(s);
    if (r.a === 'take') { takeOffer(s); audio.play('good'); return again(); }
    if (r.a === 'shop') { await shopPanel(s); return again(); }
    if (r.a === 'card') { await cardPanel(s); return again(); }
    if (r.a === 'casino') { await casino(s); return again(); }
    if (r.a === 'rest' && !ice) { const grade = await lodgePanel(s); if (grade === null) return again(); globe.hideOptions(); return { type: 'rest', grade }; }
    if (r.a && r.a !== 'go') { globe.hideOptions(); return { type: r.a }; }
    return await board(s, departures(s), r.pick) || cityMenu(s);
  }
  async function lodgePanel(s) {
    show(`<div class="pad ev"><div class="ic">🛏️</div><h2>どこに泊まる？</h2><p>いまの体力は${Math.round(s.hp)}。どの宿でも1日たつ。</p><div class="acts">${LODGE.map((l, k) => `<button class="act" data-l="${k}" ${restCost(s, k) >= s.money && k ? 'disabled' : ''}><span class="t">${l.name}<small>${l.note}</small></span><div class="fx"><span class="up">体力+${l.hp}</span><span class="dn">−${yen(restCost(s, k))}</span></div></button>`).join('')}</div><button class="btn sub gap" data-l="x">やめる</button></div>`);
    const v = (await press('[data-l]')).dataset.l; return v === 'x' ? null : +v;
  }
  async function shopPanel(s) {
    const o = shopOffer(G, s), c = CITY[s.city];
    show(`<div class="pad ev"><div class="ic">${c.icon}</div><h2>${o.name}</h2><p>${c.desc}</p><ul class="notes"><li class="up">${PAYDAY / 24}日ごとの決算で +${yen(o.income)}</li><li class="up">値打ち${yen(o.value)}は、最後の総資産に入る</li>${s.versus ? `<li class="up">相手がこの街に着いたら、名物代 +${yen(Math.round((shopValue({ shops: { x: s.shops[c.id] || { v: 0 } } }) + o.value) * TOLL / 1000) * 1000)}</li>` : ''}<li class="q">次の決算まであと${Math.max(1, nextPay(s))}日。買うと現金は${yen(s.money - o.cost)}になる</li></ul><button class="btn" data-y="1">${yen(o.cost)}で開く</button><button class="btn sub gap" data-y="0">やめる</button></div>`);
    if ((await press('[data-y]')).dataset.y === '1') { buyShop(G, s); audio.play('coin'); }
  }
  async function cardPanel(s) {
    let msg = '';
    while (true) {
      drawHud(s);
      show(`<div class="pad ev"><h2>カードを使う</h2>${msg || '<p>カードは1回の番に何枚でも使える。</p>'}<div class="acts">${s.cards.map(k => `<button class="act" data-k="${k}" ${CARDS[k].when === 'city' ? '' : 'disabled'}><span class="t">${CARDS[k].icon} ${CARDS[k].name}<small>${CARDS[k].text}${{ roll: '（サイコロのときに使う）', auto: '（持っているだけで働く）' }[CARDS[k].when] || ''}</small></span></button>`).join('')}</div><button class="btn sub gap" data-k="">街に戻る</button></div>`, !msg);
      const k = (await press('[data-k]')).dataset.k; if (!k) return;
      const x = useCard(G, s, k); audio.play(x.ok ? (x.m ? 'coin' : 'good') : 'bad'); io.save(G); status(s);
      msg = `<p class="res ${x.ok ? 'up' : 'dn'}">${x.text}</p>`;
    }
  }
  async function casino(s) {
    let kind = 'color', last = '';
    while (true) {
      const left = MAX_PLAYS - (s.did.casino || 0), B = BETS[kind], bets = [...new Set([50000, 200000, s.money])].filter(b => b <= s.money && b > 0); drawHud(s);
      show(`<div class="pad ev cas"><div class="ic">🎰</div><h2>${CITY[s.city].name}のカジノ</h2>${last || '<p>勝てば一気に大金持ち。負ければ、それまで。</p>'}
        <div class="seg">${Object.entries(BETS).map(([k, b]) => `<button data-kind="${k}" aria-pressed="${k === kind}"><b>${b.name}</b><small>${Math.round(b.p * 100)}%で${b.x}倍</small></button>`).join('')}</div>
        <div class="acts">${left ? bets.map(b => `<button class="act" data-bet="${b}"><span class="t">${b === s.money ? '全財産を賭ける' : `${yen(b)}を賭ける`}</span><div class="fx"><span class="up">当たれば${sign(Math.round(b * (B.x - 1)), '円')}</span></div></button>`).join('') : ''}</div><button class="btn sub gap" data-x>${left ? `カジノを出る（あと${left}回遊べる）` : '今日はおしまい。カジノを出る'}</button></div>`, !last);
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
    const t = a.type === 'depart' ? `${CITY[a.dep.to].name}へ向かう` : { sight: '観光する', rest: '宿で休む', work: '働く' }[a.type];
    panel.querySelector('.pad').innerHTML = `<h2>${t}</h2>${notes.length ? `<ul class="notes">${notes.map(n => `<li class="q">${n}</li>`).join('')}</ul>` : ''}`; drawHud(s); status(s); await wait(700 + notes.length * 700);
    return a;
  }

  // ── 出発案内板 ── 戻るときは null
  const themeOf = id => THEMES.filter(t => t.cities.includes(id));
  let filter = { r: 'all', sort: 'near' };
  function board(s, deps, first) {
    return new Promise(res => {
      let sel = null, openTo = null;
      const has = { new: deps.some(d => d.isNew), ground: deps.some(d => d.options.some(o => o.mode !== 'plane')), award: deps.some(d => d.options.some(o => o.award)), target: deps.some(d => RARE[d.to] || themeOf(d.to).length || s.quests.some(q => q.to === d.to) || d.to === G.dest?.to) };
      const D = G.dest, H = D && !D.final ? hopsTo(D.to) : null, far = d => D?.final ? -Math.abs(s.wind + d.wind) + (d.to === HOME && !d.goal ? 999 : 0) : H ? H[d.to] * 1e6 + d.min : d.km;
      const regs = Object.keys(REGIONS).filter(r => deps.some(d => CITY[d.to].region === r));
      const chips = [['all', `すべて ${deps.length}`], ...(has.new ? [['new', '未訪問']] : []), ...(has.target ? [['target', '目標']] : []), ...(has.ground ? [['ground', '鉄道・バス・船']] : []), ...(has.award ? [['award', '特典']] : []), ...(regs.length > 1 ? regs.map(r => [r, REGIONS[r].name]) : [])];
      if (!chips.some(c => c[0] === filter.r) || first) filter.r = 'all';
      show(`<div class="head"><div class="row"><span class="iata">${CITY[s.city].code}</span><div><h2>出発案内</h2><p>${CITY[s.city].name}から直行。運賃は目安</p></div><label>並び順<select><option value="near">目的地優先</option><option value="km">近い順</option><option value="min">安い順</option><option value="fast">早い順</option><option value="far">遠い順</option></select></label></div></div>
        <div class="filters">${chips.map(c => `<button data-f="${c[0]}">${c[1]}</button>`).join('')}</div>
        <div class="board"></div>
        <div class="foot"><button class="btn sub" data-back>戻る</button><button class="btn" data-go disabled>便を選ぶ</button></div>`);
      const go = panel.querySelector('[data-go]'), list = panel.querySelector('.board'), sort = panel.querySelector('select'); sort.value = filter.sort;
      const pass = d => ({ all: true, new: d.isNew, target: d.goal || d.to === G.dest?.to || RARE[d.to] || themeOf(d.to).length || s.quests.some(q => q.to === d.to), ground: d.options.some(o => o.mode !== 'plane'), award: d.options.some(o => o.award) })[filter.r] ?? CITY[d.to].region === filter.r;
      const optHTML = (d, i) => `<div class="opts">${d.options.map((o, j) => `<div class="opt${o.ok ? '' : ' no'}" data-i="${i}" data-j="${j}"><button data-pick ${o.ok ? '' : 'disabled'}>${tile(o)}<span class="nm"><b>${o.name}</b><small>${o.mode === 'plane' ? `${o.lcc ? '<em class="lcc">LCC</em>' : ''}${o.al !== '-' ? `<em style="--c:${ALLIANCES[o.al].color}">${ALLIANCES[o.al].short}</em>${o.miles.toLocaleString()}マイル` : o.lcc ? '' : o.charter ? 'カードの貸し切り便' : '独立系'}` : MODES[o.mode].name}</small></span><span class="pr"><b>${o.fare ? yen(o.fare) : '往路に込み'}</b>${o.sale ? `<s>${yen(o.full)}</s>` : ''}</span><span class="tm">${{ plane: '飛行', ship: '航海' }[o.mode] || '乗車'} ${dur(o.ride)}<i>＋出発まで ${dur(o.wait)}${o.few ? '（便が少ない）' : ''}</i> <b class="sqn">${o.n}マス</b></span></button>${o.award ? `<button class="aw" data-award>特典航空券に替える　${o.need.toLocaleString()}マイル＋${yen(TAX)}<small>（残高 ${s.miles[o.al].toLocaleString()}）</small></button>` : o.al && o.al !== '-' ? `<p class="awn">特典まで あと${Math.max(0, o.need - s.miles[o.al]).toLocaleString()}マイル（必要 ${o.need.toLocaleString()}）</p>` : ''}</div>`).join('')}</div>`;
      const draw = () => {
        const L = deps.map((d, i) => [d, i]).filter(([d]) => pass(d)).sort(([a], [b]) => b.goal - a.goal || (b.to === G.dest?.to) - (a.to === G.dest?.to) || ({ near: far(a) - far(b), km: a.km - b.km, min: a.min - b.min, fast: a.fast - b.fast, far: b.km - a.km })[filter.sort]);
        panel.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === filter.r));
        list.innerHTML = L.map(([d, i]) => {
          const c = CITY[d.to], q = s.quests.some(q => q.to === d.to), th = themeOf(d.to);
          return `<div class="flight${openTo === i ? ' on' : ''}" data-i="${i}"><button class="to" data-to="${i}" aria-expanded="${openTo === i}"><span class="c">${c.code}</span><span class="nm"><b>${c.name}</b><small>${d.goal ? '<span class="mark goal">ゴール</span>' : ''}${d.to === G.dest?.to ? `<span class="mark dst">🎯${D.final ? '最後の目的地' : `賞金${man(D.prize)}`}</span>` : H ? `<span class="mark ${H[d.to] < H[s.city] ? 'sell' : ''}">目的地まであと${H[d.to]}回</span>` : D?.final ? `<span class="mark ${Math.abs(s.wind + d.wind) > Math.abs(s.wind) ? 'sell' : ''}">一周${Math.min(100, Math.round(Math.abs(s.wind + d.wind) / 3.6))}%</span>` : ''}${ownerOf(G, d.to) ? `<span class="mark" style="background:${pc(ownerOf(G, d.to))};color:#0b1520">${ownerOf(G, d.to) === s ? '自分の店' : `名物代${man(ownerOf(G, d.to).shops[d.to].v * TOLL)}`}</span>` : ''}${q ? '<span class="mark quest">届け先</span>' : ''}${RARE[d.to] ? '<span class="mark rare">秘境</span>' : ''}${d.isNew ? '' : '<span class="mark">訪問済み</span>'}${th.map(t => t.icon).join('')}</small></span><span class="pr"><b>${d.min ? `${yen(d.min)}〜` : '無料'}</b><small>${[...new Set(d.options.map(o => o.mode))].map(m => ICON[m]).join('')}${dur(d.ride)}</small></span></button>${openTo === i ? optHTML(d, i) : ''}</div>`;
        }).join('') || '<p class="none">当てはまる街がない</p>';
        list.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { audio.init(); audio.play('click'); openCity(+b.dataset.to === openTo ? null : +b.dataset.to); });
        list.querySelectorAll('[data-pick],[data-award]').forEach(b => b.onclick = () => { audio.play('click'); const e = b.parentElement; choose(+e.dataset.i, +e.dataset.j, 'award' in b.dataset); });
      };
      const openCity = (i, scroll) => {
        openTo = i; sel = null; go.disabled = true; go.textContent = '便を選ぶ';
        if (i !== null) { const d = deps[i]; globe.showRoute(d.options[0].path, d.options[0].mode, d.options[0].n); globe.pickCity(d.to); globe.focusRoute(d.options[0].path); }
        draw(); if (i === null) return;
        const j = deps[i].options.findIndex(o => o.ok); if (deps[i].options.length === 1 && j === 0) choose(i, 0);
        list.querySelector('.flight.on')?.scrollIntoView({ block: scroll ? 'start' : 'nearest', behavior: 'smooth' });
      };
      const choose = (i, j, award) => {
        const d = deps[i], o = d.options[j]; sel = { type: 'depart', dep: d, opt: o, award: !!award };
        list.querySelectorAll('.opt').forEach(e => { e.classList.toggle('on', +e.dataset.j === j && !award); e.classList.toggle('onaw', +e.dataset.j === j && !!award); });
        go.disabled = false; go.innerHTML = `${ICON[o.mode]}${CITY[d.to].name}へ出発<small>${dur(o.total)}後に到着</small>`; globe.showRoute(o.path, o.mode, o.n);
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
  const MARK = { event: '!', boost: '»', heart: '♥', blue: '＋', red: '−', card: '★', goal: '着', start: '', plain: '' };
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const FACE = { 1: '', 6: 'rotateY(180deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)' };
  const SHOWF = { 1: [0, 0], 6: [0, 180], 2: [-90, 0], 5: [90, 0], 3: [0, -90], 4: [0, 90] };
  const half = () => innerWidth <= 820 ? 22 : 26;
  const die = x => `<div class="die${x ? ' x' : ''}">${[1, 2, 3, 4, 5, 6].map(n => `<div class="face f${n}" style="transform:${FACE[n]} translateZ(${half()}px)">${PIPS[n].map(p => `<i style="grid-area:${Math.ceil(p / 3)}/${(p - 1) % 3 + 1}"></i>`).join('')}</div>`).join('')}</div>`;
  const track = t => `<div class="track${t.n > 14 ? ' long' : ''}">${t.squares.map((k, i) => `<div class="sq ${k}${i < t.pos ? ' past' : ''}${i === t.pos ? ' here' : ''}">${MARK[k]}</div>`).join('')}</div>`;
  const flightNo = t => `${t.code}${100 + (t.from.charCodeAt(0) * 7 + t.to.charCodeAt(1) * 13 + t.km) % 800}`;
  // 搭乗券ふうの見出し
  const pass = (s, t) => `<div class="bp" style="--c:${t.code ? AIRLINES[t.code].color : '#2d4257'}"><div class="strip">${t.code ? `<b>${t.code}</b>` : ICON[t.mode]}<span>${t.name}</span><em>${t.award ? '特典航空券' : { plane: '搭乗券', rail: '乗車券', bus: '乗車券', ship: '乗船券' }[t.mode]}</em></div>
    <div class="leg"><div><span class="iata">${CITY[t.from].code}</span><small>${CITY[t.from].name}</small></div><div class="mid">${ICON[t.mode]}<small>${dur(t.ride)}</small></div><div><span class="iata">${CITY[t.to].code}</span><small>${CITY[t.to].name}</small></div></div>
    <dl><div><dt>便名</dt><dd>${t.code ? flightNo(t) : MODES[t.mode].name}</dd></div><div><dt>距離</dt><dd>${t.km.toLocaleString()}km</dd></div><div><dt>1マス</dt><dd>${t.per}時間</dd></div><div><dt>定刻まで</dt><dd>${t.rolls < t.par ? `あと${t.par - t.rolls}投` : '遅れ発生中'}</dd></div></dl></div>`;
  function travelPanel(s, t, body, anim) { show(`${pass(s, t)}<div class="pad tr">${track(t)}${body}</div>`, anim); }
  const moveTrack = (t, p) => panel.querySelectorAll('.sq').forEach((e, i) => { e.classList.toggle('here', i === p); e.classList.toggle('past', i < p); });

  const io = {
    save(g) { try { localStorage.setItem('sugoroku-save', JSON.stringify(g)); } catch { /* 保存できなくても遊べる */ } },
    city: s => cityMenu(s),
    async turn(g, s) {
      G = g; hud.hidden = false; globe.setTrails(G.players.map(p => ({ list: p.trail, color: pc(p) }))); status(s); globe.setClock(utcNow(s)); drawHud(s);
      if (G.players.length < 2) return;
      globe.focusCity(s.city, 2.6); audio.play('event');
      const o = G.players[1 - s.i], a = score(s).total, b = score(o).total;
      show(`<div class="turn" style="--c:${pc(s)}"><small>${G.round}巡目</small><h2>${s.name}の番</h2><p>${CITY[s.city].name}　${man(s.money)}　残り${Math.floor(daysLeft(s))}日</p><p>${a === b ? '総資産は同じ' : a > b ? `${pt(a - b)}リード中` : `${pt(b - a)}差を追う`}</p>${s.cpu ? '' : '<button class="btn" data-ok>はじめる</button>'}</div>`);
      await hold(s, 900);
    },
    async job(g, s, ids) {
      G = g; globe.setTrails([]); status(s); drawHud(s); globe.focusCity(s.city, 2.6);
      show(`<div class="pad ev"${s.versus ? ` style="border-top:5px solid ${pc(s)}"` : ''}><h2>${s.versus ? `${s.name}の` : ''}職業を選ぼう</h2><p>旅のあいだ、ずっと得意わざが使える。</p><div class="acts">${ids.map(k => `<button class="act" data-j="${k}" ${s.cpu ? 'disabled' : ''}><span class="t">${JOBS[k].icon} ${JOBS[k].name}<small>${JOBS[k].text}</small></span></button>`).join('')}</div></div>`);
      if (s.cpu) { await wait(900); const k = cpuJob(ids, LEVELS[s.cpu]); panel.querySelector(`[data-j=${k}]`).classList.add('pickd'); await wait(900); return k; }
      return (await press('[data-j]')).dataset.j;
    },
    /** 目的地の発表。by: 前の目的地に着いた人 */
    async dest(g, by) {
      G = g; const D = G.dest, s = by || G.players.find(p => !p.result); if (!D) return;
      status(s, { dest: null }); drawHud(s); hud.querySelector('.dest')?.remove();
      const c = CITY[D.to], first = !by && !D.final, act = G.players.filter(p => !p.result);
      show(`<div class="turn" style="--c:#ff7466"><small>${D.final ? '旅も大詰め' : first ? '最初の目的地は' : '次の目的地は'}</small><h2 class="slot">？？？</h2><div class="after" hidden></div></div>`);
      const el = panel.querySelector('.slot'); if (!D.final) for (let i = 0; i < 14; i++) { el.textContent = CITIES[Math.floor(Math.random() * CITIES.length)].name; audio.play('step'); await wait(50 + i * 9); }
      el.textContent = `${c.name}${D.final ? 'へ帰ろう！' : '！'}`; audio.play('goal'); status(s); globe.focusCity(D.to, 2.7);
      const box = panel.querySelector('.after'); box.hidden = false;
      box.innerHTML = D.final ? `<p>「一周」を100%にして${c.name}に着けばゴール。世界一周の値打ち100万円が加わる。${s.versus ? `最初に着いた人には賞金${man(HOME_PRIZE)}。` : `賞金は${man(HOME_PRIZE)}。`}</p><ul class="notes">${act.map(p => `<li class="q">${s.versus ? `${p.name}：` : ''}一周${Math.round(lap(p) * 100)}%　残り${Math.floor(daysLeft(p))}日</li>`).join('')}</ul><button class="btn" data-ok>最後の旅へ</button>`
        : `<p>${REGIONS[c.region].name}　賞金${man(D.prize)}</p><ul class="notes">${act.map(p => `<li class="q">${s.versus ? `${p.name}：` : ''}${CITY[p.city].name}から最短${hopsTo(D.to)[p.city]}回（${hopsTo(D.to)[p.city] - 1}つの街を経由）</li>`).join('')}${first ? `<li class="up">${s.versus ? '先に着いた人だけが賞金をもらえる' : '期限までに着けば賞金。遅れると散財ダヌキが現れる'}</li><li class="up">もうけたお金で各地に店を開くと、${PAYDAY / 24}日ごとに収入が入る</li><li class="up">最後に総資産がいちばん多い人の勝ち</li>` : ''}</ul><button class="btn" data-ok>${first ? '旅に出る' : 'つづける'}</button>`;
      layout(); await press('[data-ok]');
    },
    async skip(g, s) { G = g; status(s); drawHud(s); audio.play('bad'); show(`<div class="turn" style="--c:${pc(s)}"><h2>${s.name}は1回休み</h2><p>⛔ 足止めカードで、手続きが終わらない。</p>${okBtn(s)}</div>`); await hold(s, 1400); },
    async tanukiCome(g, s) { audio.play('bad'); drawHud(s); show(`<div class="pad ev big"><div class="ic">🦝</div><h2>散財ダヌキが現れた！</h2><p>期限までに目的地へ着けなかった。番のたびに、勝手にお金を使ってしまう。目的地に着けばいなくなる。</p><button class="btn" data-ok>つづける</button></div>`); await press('[data-ok]'); },
    async tanuki(s, text, d, king) { audio.play('bad'); drawHud(s); show(`<div class="pad ev${king ? ' big' : ''}"><div class="ic${king ? ' king' : ''}">🦝</div><h2>${king ? '大散財ダヌキ！' : '散財ダヌキのいたずら'}</h2><p class="res">${text}</p>${effects(d)}<p>${d.gone ? '気がすんだのか、山へ帰っていった。' : s.versus ? '目的地に着くか、相手と同じ街で会えば離れる。' : '目的地に着けば離れる。'}</p>${okBtn(s)}</div>`); await hold(s, 1700); },
    async payday(s, p) {
      audio.play(p.m ? 'goal' : 'event'); drawHud(s);
      show(`<div class="pad ev"><div class="ic">📈</div><h2>${s.versus ? `${s.name}の` : ''}第${p.n}回 決算</h2>${p.shops ? `<p class="res up">店の収入 +${yen(p.m)}</p><p>${p.shops}都市の店から${p.chain > 1 ? `（大陸をまたぐ出店で${Math.round((p.chain - 1) * 100)}%増し）` : ''}</p>` : '<p>店がないので収入はなし。街で「店を開く」と、次の決算からお金が入る。</p>'}${p.card ? `<ul class="notes"><li class="up">${CARDS[p.card].icon} ${p.behind ? '追いかける人への応援' : '旅の応援'}：「${CARDS[p.card].name}」をもらった</li></ul>` : ''}${okBtn(s)}</div>`);
      await hold(s, 1700);
    },
    async finish(g, s) {
      if (G.players.length < 2) return;
      const win = s.result.type === 'goal'; globe.endTravel(); drawHud(s); audio.play(win ? 'goal' : 'over');
      show(`<div class="turn" style="--c:${pc(s)}"><h2>${win ? `${s.name}が世界一周を達成！` : `${s.name}は時間切れ`}</h2><p>${win ? (s.home === 1 ? `一番乗りで帰国。賞金${man(HOME_PRIZE)}！` : `無事に${CITY[HOME].name}へ帰ってきた。`) : '期限までに帰り着けなかった。世界一周の値打ちは加わらない。'}</p><p>総資産 ${pt(score(s).total)}</p>${G.players.filter(p => !p.result).map(p => `<p>${p.name}の旅はつづく。残り${Math.ceil(daysLeft(p))}日！</p>`).join('')}<button class="btn" data-ok>つづける</button></div>`);
      await press('[data-ok]');
    },
    async duel(s, rival, stake) {
      audio.play('event'); drawHud(s);
      show(`<div class="pad ev"><div class="ic">⚔️</div><h2>${CITY[s.city].name}で鉢合わせ！</h2><p>${rival.name}がこの街にいる。サイコロ2個の大きい目が勝ち。賭け金は${yen(stake)}。</p>${s.cpu ? '' : '<div class="acts"><button class="act" data-y="1"><span class="t">勝負を挑む</span></button><button class="act" data-y="0"><span class="t">あいさつだけする</span></button></div>'}</div>`);
      if (s.cpu) { await wait(1200); return cpuDuel(s, rival, LEVELS[s.cpu]); }
      return (await press('[data-y]')).dataset.y === '1';
    },
    async duelResult(s, rival, a, b, m) {
      const all = [...a, ...b]; audio.play('dice');
      show(`<div class="pad ev"><div class="duel">${[[s, a], [rival, b]].map(([p]) => `<div style="--c:${pc(p)}"><b>${p.name}</b><div class="dice">${die()}${die()}</div></div>`).join('')}</div><p class="res">　</p>${okBtn(s)}</div>`);
      await wait(60); panel.querySelectorAll('.die').forEach((e, i) => { const [x, y] = SHOWF[all[i]]; e.style.transform = `perspective(700px) rotateX(${x + 720}deg) rotateY(${y - 720}deg)`; });
      await wait(1150); panel.querySelector('.res').textContent = `${a[0] + a[1]} 対 ${b[0] + b[1]}　${m > 0 ? s.name : rival.name}の勝ち！ ${yen(Math.abs(m))}を受け取った`; audio.play(m > 0 ? 'coin' : 'bad'); drawHud(s); await hold(s);
    },
    async depart(s, t) {
      drawHud(s); globe.beginTravel(t); audio.play(t.mode);
      travelPanel(s, t, `<div class="say">${t.name}で${CITY[t.to].name}へ！</div>`, true);
      await globe.move(t, 0, 0.0001); await wait(450);
    },
    async askRoll(s, t) {
      const left = t.n - t.pos, poor = s.hp <= DICE2.hp + 5 || s.money < DICE2.money * 2, has = k => s.cards.includes(k);
      const draw = () => travelPanel(s, t, `<div class="dice">${die()}</div>${s.cpu ? '<div class="rolls"><div class="say">サイコロを振る</div></div>' : `<div class="rolls"><button class="btn" data-n="1">サイコロを振る<small>1〜6マス${s.hp < TIRED ? '（疲労で−1）' : ''}</small></button><button class="btn sub" data-n="2" ${poor ? 'disabled' : ''}>2個で急ぐ<small>体力−${DICE2.hp}・−${yen(DICE2.money)}</small></button></div>${has('express') || has('exact') ? `<div class="use">${has('express') ? '<button data-use="express">🚄 特急カード<small>3個振る</small></button>' : ''}${has('exact') ? '<button data-use="exact">🎯 ぴったりカード<small>目を選ぶ</small></button>' : ''}</div>` : ''}`}
        <div class="legend"><span>到着まで${left}マス</span><span>＋− お金</span><span>★ カード</span><span>! 出来事</span><span>» 2マス進む</span><span>♥ 体力</span></div>`, false);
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
      const n = ask.card === 'express' ? 3 : ask.n || 1;
      panel.querySelector('.dice').innerHTML = Array.from({ length: n }, (_, i) => die(i === 1)).join('');
      return ask;
    },
    async dice(s, t, dice, tired) {
      panel.querySelectorAll('.rolls .btn,.use button').forEach(b => b.disabled = true); audio.play('dice');
      const els = panel.querySelectorAll('.die'); void els[0].offsetWidth;
      dice.forEach((n, i) => { const [x, y] = SHOWF[n]; els[i].style.transform = `perspective(700px) rotateX(${x + 720 + 360 * (i % 2)}deg) rotateY(${y - 720}deg)`; });
      await wait(900);
      const sum = dice.reduce((a, b) => a + b); panel.querySelector('.use')?.remove();
      panel.querySelector('.rolls').innerHTML = `<div class="say">${Math.max(1, sum - tired)}マス進む${tired ? '（疲れで−1）' : ''}</div>`;
      drawHud(s); await wait(150);
    },
    async move(s, t, a, b) {
      if (!panel.querySelector('.track')) travelPanel(s, t, `<div class="say">${b > a ? `${b - a}マス進む！` : `${a - b}マス戻る……`}</div>`, false);
      await globe.move(t, a, b, p => { audio.play('step'); moveTrack(t, p); });
      moveTrack(t, b); drawHud(s); await wait(120);
    },
    async square(s, t, kind, v) {
      const T = { boost: ['追い風に乗った！ 2マス進む', 'good'], heart: ['ひと休み。体力が回復した', 'good'], blue: [`思わぬ収入！ +${yen(v || 0)}`, 'coin', 'up'], red: [`思わぬ出費…… −${yen(-v || 0)}`, 'bad', 'dn'], card: v ? [`${CARDS[v]?.icon} 「${CARDS[v]?.name}」を手に入れた！`, 'good', 'up'] : ['カードは手持ちがいっぱいだった', 'bad'] }[kind];
      travelPanel(s, t, `<div class="say ${T[2] || ''}">${T[0]}</div>`, false); audio.play(T[1]); drawHud(s); await wait(1000);
    },
    async arrive(s, isNew, q, more) {
      globe.endTravel(); globe.addTrail(s.trail[s.trail.length - 1], pc(s)); status(s, { targets: new Set(), pick: null });
      drawHud(s); audio.play('arrive'); globe.focusCity(s.city, 2);
      const c = CITY[s.city], L = s.last, n = [];
      if (L.late) n.push(['dn', `予定より${dur(L.late)}遅れて到着`]); else if (L.saved) n.push(['up', `早く着いて、ゆっくり眠れた。体力+${2 * L.saved}`]); else n.push(['q', '定刻どおりに到着']);
      if (more.prize) n.unshift(['up', `🎯 目的地に到着！ 賞金${yen(more.prize)}`]);
      if (more.toll) n.unshift(['dn', `🏪 ${more.toll.to}の店で名物代${yen(more.toll.m)}を払った`]);
      if (more.tanuki) n.push(['q', `🦝 散財ダヌキが${more.tanuki}に取りついた！`]);
      if (more.swap) n.push([more.swap === s.name ? 'dn' : 'up', `🦝 散財ダヌキが${more.swap}に乗り移った！`]);
      if (more.first) n.push(['up', 'この街に一番乗り！ 値打ち+3万円']);
      if (L.miles) n.push(['up', `${ALLIANCES[L.al].name} +${L.miles.toLocaleString()}マイル（残高 ${s.miles[L.al].toLocaleString()}）`]);
      if (L.elite) n.push(['up', `${ALLIANCES[L.al].name}の上級会員になった！`]);
      if (L.jet) n.push(['dn', `時差${L.jet}時間。時差ぼけで少し疲れた`]);
      if (L.dateline) n.push(['q', '日付変更線を越えた']);
      if (isNew && RARE[c.id]) n.push(['up', `秘境に到達！ 値打ち+${pt(RARE[c.id])}`]);
      for (const x of q.done) n.push(['up', `「${x.item}」を届けた。報酬${yen(x.pay)}`]);
      for (const x of q.gone) n.push(['dn', `「${x.item}」の依頼は期限切れ`]);
      show(`${cityHead(s)}<div class="pad ev arr"><div class="big">${stamp(c, true, s.gold.includes(c.id))}</div><h2>${isNew ? `「${c.card}」を獲得` : `${c.name}に戻ってきた`}</h2><p>${c.desc}</p><ul class="notes">${n.map(([k, t]) => `<li class="${k}">${t}</li>`).join('')}</ul>${okBtn(s, c.id === 'antarctica' ? '氷の大地へ' : 'つづける')}</div>`);
      paint(s); if (q.done.length) audio.play('coin'); if (more.prize) audio.play('goal');
      await hold(s, more.prize || more.toll ? 2200 : 1200);
    },
    async event(s, ev) {
      audio.play('event');
      show(`<div class="pad ev${ev.big ? ' big' : ''}">${ev.big ? '<div class="bigl">大勝負</div>' : ''}<div class="ic">${ev.icon}</div><h2>${ev.title}</h2><p>${ev.text}</p><div class="acts">${ev.choices.map((c, i) => {
        const p = preview(s, c);
        return `<button class="act" data-c="${i}" ${s.cpu ? 'disabled' : ''}><span class="t">${c.label}</span>${p.chance ? `<div class="fx"><span class="q">成功${p.chance}%</span>${p.up > 0 ? `<span class="up">${sign(p.up, '円')}</span>` : ''}${p.down < 0 ? `<span class="dn">失敗${sign(p.down, '円')}</span>` : ''}</div>` : effects(p)}</button>`;
      }).join('')}</div></div>`);
      if (s.cpu) { await wait(1500); const i = cpuEvent(s, ev, LEVELS[s.cpu]); panel.querySelectorAll('[data-c]')[i].classList.add('pickd'); await wait(500); return i; }
      return +(await press('[data-c]')).dataset.c;
    },
    async eventResult(s, ev, label, text, d) {
      const w = worth({ ...d, d: 0, big: true }); audio.play(d.m >= 200000 ? 'goal' : w >= 0 ? 'good' : 'bad'); drawHud(s);
      show(`<div class="pad ev"><div class="ic">${ev.icon}</div><div class="chose">「${label}」を選んだ</div><p class="res">${text}</p>${effects(d)}${okBtn(s)}</div>`, false);
      await hold(s, 1700);
    },
    async collapse(s, d) {
      audio.play('bad'); drawHud(s);
      show(`<div class="pad ev"><div class="ic">🛌</div><h2>体力の限界……</h2><p>旅の無理がたたって倒れてしまった。病院で強制的に休むことになった。</p>${effects(d)}${okBtn(s, '起き上がる')}</div>`);
      await hold(s);
    },
    async cityResult(s, type, d, x) {
      const c = CITY[s.city], ice = c.id === 'antarctica', T = { sight: ['金のカードを手に入れた！', ice ? '小舟で氷の海を渡り、六日かけて大陸を歩いた。' : `${c.name}を二日かけてじっくり歩いた。「${c.card}」の思い出が金色に輝く。${x.fee ? `写真が売れて${yen(x.fee)}！` : ''}`], rest: x.bad ? ['眠れなかった……', '隣の部屋が朝までうるさい。安い宿には理由がある。'] : ['ぐっすり眠った', x.card ? `極上の一日。支配人から「${CARDS[x.card].icon}${CARDS[x.card].name}」をもらった。` : '体が軽い。また歩き出せそうだ。'], work: [x.n === 10 ? '10が出た！ 給料2倍！' : x.n >= 7 ? 'いい稼ぎになった！' : x.n <= 2 ? '今日はさっぱり……' : 'よく働いた！', `${c.name}で一日働いた。ルーレットの目は${x.n}。`] }[type];
      if (type === 'work') {
        show(`${cityHead(s)}<div class="pad ev"><h2>給料のルーレット</h2><div class="wheel">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<span>${n}</span>`).join('')}</div></div>`); paint(s);
        const W = panel.querySelectorAll('.wheel span'), end = 20 + x.n - 1, from = s.cpu ? end - 8 : 0;
        for (let i = from; i <= end; i++) { W.forEach((e, j) => e.classList.toggle('on', j === i % 10)); audio.play('step'); await wait(i > end - 6 ? 60 + (6 - (end - i)) * 35 : 45); }
        await wait(450);
      }
      const th = type === 'sight' ? themeProgress(s).filter(t => t.cities.includes(c.id)) : [];
      audio.play(type === 'work' ? 'coin' : 'good'); drawHud(s);
      show(`${cityHead(s)}<div class="pad ev"><h2>${T[0]}</h2><p>${T[1]}</p>${effects(d, '', true)}${th.length ? `<ul class="notes">${th.map(t => `<li class="${t.steps.includes(t.n) ? 'up' : 'q'}">${t.icon} ${t.name}　${t.n}都市${t.steps.includes(t.n) ? `達成！ 値打ち+${pt(t.bonus)}` : ''}</li>`).join('')}</ul>` : ''}${okBtn(s)}</div>`);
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
      globe.focusCity(HOME, 3.2).then(() => { if (screen.dataset.kind === 'title' && !screen.hidden) globe.setSpin(-.05); }); layout(); audio.region('title');
      const o = { mode: 'two', lv: 2, days: 100, n: ['', ''], ...load('sugoroku-setup') };
      const draw = () => {
        const seg = (k, list) => `<div class="seg">${list.map(([v, t, n]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${String(o[k]) === String(v)}"><b>${t}</b><small>${n}</small></button>`).join('')}</div>`;
        screen.innerHTML = `<div class="title"><h1>世界一周<span>すごろく</span></h1><p>100万円を手に、東京から世界へ。目的地を追いかけ、各地に店を開き、最後にいちばんのお金持ちをめざそう。</p>
          ${saved ? `<button class="btn cont" data-go="load">つづきから<small>${saved.players.map(p => `${p.name}：${CITY[p.city].name}`).join('　')}</small></button>` : ''}
          <div class="setup">${seg('mode', [['two', '2人で対戦', '1台を交代で'], ['cpu', 'CPUと対戦', '1人で遊ぶ'], ['solo', '1人旅', '自分の記録に挑む']])}
          ${o.mode === 'cpu' ? seg('lv', [1, 2, 3].map(i => [i, LEVELS[i].name, LEVELS[i].note])) : ''}
          ${seg('days', [[100, '100日', `およそ${{ two: 45, cpu: 35, solo: 25 }[o.mode]}分`], [60, '60日', `およそ${{ two: 27, cpu: 20, solo: 14 }[o.mode]}分`]])}
          ${o.mode === 'solo' ? '' : `<div class="names">${(o.mode === 'two' ? [0, 1] : [0]).map(i => `<label style="--c:${COLORS[i]}">${o.mode === 'two' ? `プレイヤー${i + 1}` : 'あなた'}の名前<input data-n="${i}" maxlength="8" autocomplete="off" value="${(o.n[i] || '').replace(/[&"<>]/g, '')}" placeholder="${o.mode === 'two' ? `プレイヤー${i + 1}` : 'あなた'}"></label>`).join('')}</div>`}</div>
          <button class="btn start" data-go="new">旅に出る</button>
          ${best ? `<p class="best">1人旅の最高記録（100日）　${pt(best.total)}「${best.title}」</p>` : ''}</div>`;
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
  const dist = (s, q) => `<p class="dist">旅した距離　${Math.round(q.km).toLocaleString()}km（飛行機${Math.round(s.stats.plane).toLocaleString()}・鉄道${Math.round(s.stats.rail).toLocaleString()}・バス${Math.round(s.stats.bus).toLocaleString()}・船${Math.round(s.stats.ship).toLocaleString()}）　かせいだお金 ${man(s.stats.earned)}</p><div class="souv" aria-label="集めた名物">${s.visited.map(v => `<span title="${CITY[v].card}">${CITY[v].icon}</span>`).join('')}</div>`;
  function ending(g, record) {
    G = g;
    return new Promise(res => {
      const P = G.players, two = P.length > 1, Q = P.map(score), s = P[0], win = s.result.type === 'goal';
      globe.endTravel(); globe.setTrails(P.map(p => ({ list: p.trail, color: pc(p) }))); globe.setRivals([], COLORS[0]); drawHud(s); hud.hidden = panel.hidden = true; screen.hidden = false; screen.dataset.kind = 'end'; layout();
      globe.setStatus({ city: HOME, targets: new Set(), pick: null, dest: null }); globe.focusCity(HOME, 3.2).then(() => globe.setSpin(.12)); audio.region('title');
      const top = !two ? 0 : Q[0].total === Q[1].total ? -1 : Q[0].total > Q[1].total ? 0 : 1; audio.play(two ? (top >= 0 && P[top].cpu ? 'over' : 'goal') : win ? 'goal' : 'over');
      const btns = '<div class="acts"><button class="btn" data-k="again">もう一度旅に出る</button><button class="btn sub" data-k="title">タイトルへ戻る</button></div>';
      if (two) {
        const cat = ['お金', 'アイテム', '都市', '経験'], names = [...new Set(Q.flatMap(q => q.rows.map(r => r[1])))], cell = (a, b) => `<td class="${a > b ? 'hi' : ''}">${pt(a)}</td>`;
        const wins = [0, 1].map(i => cat.filter(c => Q[i].cats[c] > Q[1 - i].cats[c]).length);
        screen.innerHTML = `<div class="end in win"><div class="top"><p>${top < 0 ? '結果は……' : `4部門中${wins[top]}部門を制して`}</p><h1>${top < 0 ? '引き分け！' : `${P[top].name}の勝ち！`}</h1><p>${top < 0 ? 'これほどの接戦は、めったにない。' : `${pt(Q[top].total - Q[1 - top].total)}差　称号「${Q[top].title}」`}</p></div><div class="pad">
          <table class="duo"><thead><tr><th></th>${P.map(p => `<th style="--c:${pc(p)}">${p.name}</th>`).join('')}</tr></thead>${cat.map(c => `<tr class="cat"><th>${c}</th>${cell(Q[0].cats[c], Q[1].cats[c])}${cell(Q[1].cats[c], Q[0].cats[c])}</tr>${names.filter(n => Q.some(q => q.rows.some(r => r[1] === n && r[0] === c))).map(n => { const v = Q.map(q => q.rows.find(r => r[1] === n)); return `<tr><th>${n}</th>${v.map(r => `<td><small>${r ? (['テーマ旅', '秘境'].includes(n) ? `${r[2] === 'なし' ? 0 : r[2].split('、').length}件` : r[2]) : 'なし'}</small>${pt(r ? r[3] : 0)}</td>`).join('')}</tr>`; }).join('')}`).join('')}
          <tr class="sum"><th>総資産</th>${cell(Q[0].total, Q[1].total)}${cell(Q[1].total, Q[0].total)}</tr></table>
          ${P.map((p, i) => `<h3 style="--c:${pc(p)}">${p.name}の旅</h3><p class="route">${[HOME, ...p.trail.map(t => t.b)].map(c => CITY[c].name).join(' → ')}</p><div class="badges">${Q[i].badges.map(b => `<span>${b}</span>`).join('')}</div>${dist(p, Q[i])}`).join('')}${btns}</div></div>`;
      } else {
        const q = Q[0];
        screen.innerHTML = `<div class="end in${win ? ' win' : ''}"><div class="top">${win ? `<p>世界一周達成！ あなたの称号は</p><h1>${q.title}</h1><p>${q.comment}</p>` : `<p>世界一周は未達成</p><h1>${G.days}日が過ぎた</h1><p>約束の日までに、東京へ帰り着けなかった。一周の達成度は${Math.round(lap(s) * 100)}%。</p>`}</div><div class="pad">
          <table>${q.rows.map(r => `<tr><th>${r[1]}</th><td>${r[2]}</td><td>${pt(r[3])}</td></tr>`).join('')}</table><div class="total"><span>総資産${record ? '　<span class="mark quest">新記録</span>' : ''}</span><b>${pt(q.total)}</b></div><div class="badges">${q.badges.map(b => `<span>${b}</span>`).join('')}</div>
          <p class="route">${[HOME, ...s.trail.map(t => t.b)].map(c => CITY[c].name).join(' → ')}</p>${dist(s, q)}${btns}</div></div>`;
      }
      screen.scrollTop = 0;
      screen.querySelectorAll('button').forEach(b => b.onclick = () => { audio.play('click'); screen.hidden = true; globe.setSpin(0); shown = null; res(b.dataset.k); });
    });
  }
  return { io, title, ending, eventCount: EVENTS.length };
}
