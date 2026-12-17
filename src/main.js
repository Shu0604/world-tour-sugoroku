import { createGlobe } from './globe.js';
import { createAudio } from './audio.js';
import { createUI } from './ui.js';
import { startIcons } from './icons.js';
import { newGame, run, score } from './game.js';

const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存不可 */ } };

async function main() {
  await new Promise(r => setTimeout(r, 30)); // 読み込み表示を先に出す
  const globe = await createGlobe(document.getElementById('globe'), document.getElementById('labels'));
  startIcons();
  const audio = createAudio(), ui = createUI(globe, audio);
  let next = 'title', setup = null;
  while (true) {
    let G = null;
    if (next === 'title') {
      const saved = load('sugoroku-save'), ok = saved?.v === 5 ? saved : null;
      const r = await ui.title(ok, load('sugoroku-best6'));
      if (r.load) { G = ok; setup = { days: ok.days, players: ok.players.map(p => ({ name: p.name, cpu: p.cpu })) }; } else setup = r;
    }
    if (!G) { // 東回りと西回りは、遊ぶたびに入れ替える
      const last = load('sugoroku-dir'), dir = last === 1 || last === -1 ? -last : Math.random() < .5 ? 1 : -1;
      store('sugoroku-dir', dir); G = newGame(setup.players, setup.days, dir);
    }
    await run(G, ui.io);
    store('sugoroku-save', null);
    let record = false;
    if (G.players.length === 1 && G.days === 100 && G.players[0].result.type === 'goal') {
      const q = score(G.players[0]), best = load('sugoroku-best6');
      record = !best || q.total > best.total;
      if (record) store('sugoroku-best6', { total: q.total, title: q.title });
    }
    next = await ui.ending(G, record);
  }
}
main().catch(e => {
  console.error(e);
  const el = document.getElementById('screen'); el.hidden = false;
  el.innerHTML = '<p class="loading">起動できませんでした。WebGL 2 に対応した最新のブラウザで開いてください。</p>';
});
