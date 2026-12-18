// BGM と効果音をすべて Web Audio API で合成する
const hz = n => 440 * 2 ** ((n - 69) / 12);
// 地域ごとに、音階・楽器・リズムを変える。
// lead: 旋律の楽器  bass: 低音の動き  k/s/h/p: バスドラム・スネア・ハイハット・打楽器の型（x=打つ o=弱く打つ）  perc: 打楽器の種類
// len: 1小節の16分音符の数（12なら3拍子）  swing: 裏拍をうしろへずらす量  dens: 旋律の音の多さ
const STYLE = {
  title: { root: 57, scale: [0, 2, 4, 7, 9], bpm: 84, prog: [0, 5, 3, 4], lead: 'bell', dens: .4 },
  ea: { root: 57, scale: [0, 2, 4, 7, 9], bpm: 92, prog: [0, 3, 1, 4], lead: 'pluck', k: 'x.......x.......', h: '..o...o...o...o.', p: '....x.......x.x.', perc: 'wood', dens: .45 },
  se: { root: 59, scale: [0, 1, 3, 7, 8], bpm: 88, prog: [0, 2, 1, 3], lead: 'bell', k: 'x...............', h: 'o.o.o.o.o.o.o.o.', p: 'x.....x...x.....', perc: 'gong', dens: .6 },
  sa: { root: 55, scale: [0, 1, 4, 5, 7, 8, 11], bpm: 96, prog: [0, 1, 0, 3], lead: 'sitar', bass: 'drone', p: 'x..x..o.x.o.x.oo', perc: 'tabla', dens: .5 },
  me: { root: 57, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 100, prog: [0, 1, 3, 0], lead: 'flute', bass: 'drone', k: 'x..x....x.......', p: '....x.o...x.x.oo', perc: 'tabla', dens: .5 },
  af: { root: 57, scale: [0, 2, 4, 5, 7, 9, 10], bpm: 116, prog: [0, 3, 0, 4], lead: 'marimba', bass: 'latin', k: 'x.....x...x.....', s: '....o.......o...', h: 'x.xox.xox.xox.xo', p: 'x..x..x..x.x..x.', perc: 'bongo', dens: .65 },
  eu: { root: 60, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 132, len: 12, prog: [0, 5, 3, 4], lead: 'reed', bass: 'oom', h: '....o...o...', dens: .5 },
  ru: { root: 52, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 96, prog: [0, 3, 4, 0], lead: 'pluck', bass: 'oom', h: '....o.......o...', dens: .6, trem: true },
  na: { root: 55, scale: [0, 3, 5, 6, 7, 10], bpm: 108, swing: .3, prog: [0, 0, 2, 4], lead: 'reed', bass: 'walk', k: 'x.........x.....', s: '....x.......x...', h: 'x.oxx.oxx.oxx.ox', dens: .5 },
  la: { root: 57, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 112, prog: [0, 3, 4, 0], lead: 'pluck', bass: 'latin', k: 'x.......x.......', h: 'o.o.o.o.o.o.o.o.', p: 'x..x..x...x.x...', perc: 'clave', dens: .55 },
  oc: { root: 60, scale: [0, 2, 4, 7, 9], bpm: 86, swing: .22, prog: [0, 2, 3, 4], lead: 'marimba', k: 'x.......x.......', h: '..o...o...o...o.', p: '....x.....x.x...', perc: 'shaker', dens: .5 },
  an: { root: 52, scale: [0, 2, 3, 7, 9], bpm: 58, prog: [0, 2, 4, 1], lead: 'flute', wind: true, dens: .25 },
};
// 移動中は、乗り物の音の気配を重ねる
const TRAVEL = { plane: { bpm: 1 }, rail: { bpm: 1.06 }, bus: { bpm: 1.03 }, ship: { bpm: .92 } };
export function createAudio() {
  let ctx, master, bgm, tint, sfx, noiseBuf, timer, next = 0, step = 0, style = STYLE.title, motif = [], moving = null, night = false, rush = false;
  let muted = localStorage.getItem('sugoroku-mute') === '1';
  function build() {
    master = ctx.createGain(); master.gain.value = muted ? 0 : .8;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
    bgm = ctx.createGain(); bgm.gain.value = .34; sfx = ctx.createGain(); sfx.gain.value = .8; sfx.connect(master);
    tint = ctx.createBiquadFilter(); tint.type = 'lowpass'; tint.frequency.value = night ? 2600 : 12000; bgm.connect(tint).connect(master); // 夜は音をやわらかくする
    const dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(); dl.delayTime.value = .33; fb.gain.value = .32; wet.gain.value = .3;
    tint.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); build();
    compose(); next = ctx.currentTime + .1; timer = setInterval(() => { if (document.hidden) next = ctx.currentTime + .1; else schedule(ctx.currentTime + .2); }, 60);
  }
  /** 1音。cut〜cutTo: 音色を閉じていく  det: 音程のずれ(セント)  bend: 出だしの音程  vib: ビブラートの深さ  hold: 音量を保つ  pan: 左右 */
  function tone(f, t, dur, { type = 'sine', vol = .2, to, out = sfx, attack = .006, cut, cutTo, q = .7, det = 0, bend, vib, hold, pan } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.detune.value = det; o.frequency.setValueAtTime(bend ? f * bend : f, t);
    if (bend) o.frequency.exponentialRampToValueAtTime(f, t + .07);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * vib, t + Math.min(.3, dur)); l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + .05); }
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    if (hold) { g.gain.setValueAtTime(vol, t + Math.max(attack, dur * .75)); g.gain.linearRampToValueAtTime(.0001, t + dur); } else g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    let n = o;
    if (cut) { const l = ctx.createBiquadFilter(); l.Q.value = q; l.frequency.setValueAtTime(cut, t); if (cutTo) l.frequency.exponentialRampToValueAtTime(cutTo, t + Math.min(dur, .3)); n = n.connect(l); }
    n = n.connect(g); if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; n = n.connect(p); }
    n.connect(out); o.start(t); o.stop(t + dur + .05);
  }
  function noise(t, dur, { f = 1000, to, q = 1, vol = .2, type = 'bandpass', out = sfx, attack = .004, hold } = {}) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true;
    b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    if (hold) { g.gain.setValueAtTime(vol, t + Math.max(attack, dur * .6)); g.gain.linearRampToValueAtTime(.0001, t + dur); } else g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .02);
  }
  // 旋律の楽器。f: 高さ  d: 長さ  v: 強さ
  const LEAD = {
    pluck: (f, t, d, v) => tone(f, t, Math.max(.5, d * 1.6), { type: 'sawtooth', vol: .1 * v, cut: Math.min(6000, f * 6), cutTo: f * 1.5, out: bgm }), // 琴・ギター
    sitar: (f, t, d, v) => { tone(f, t, Math.max(.7, d * 2), { type: 'sawtooth', vol: .075 * v, cut: Math.min(7000, f * 8), cutTo: f * 2, q: 5, bend: .96, out: bgm }); tone(f * 2, t, .5, { type: 'triangle', vol: .02 * v, out: bgm }); },
    bell: (f, t, d, v) => { tone(f, t, 1.3, { vol: .13 * v, out: bgm }); tone(f * 2.76, t, .45, { vol: .035 * v, out: bgm }); tone(f * 5.4, t, .14, { vol: .012 * v, out: bgm }); }, // ガムラン・鉄琴
    marimba: (f, t, d, v) => { tone(f, t, .42, { vol: .2 * v, out: bgm }); tone(f * 4, t, .07, { vol: .05 * v, out: bgm }); },
    reed: (f, t, d, v) => { for (const det of [-7, 7]) tone(f, t, d * 1.05, { type: 'sawtooth', vol: .055 * v, attack: .04, cut: Math.min(5000, f * 4), det, hold: true, out: bgm }); }, // アコーディオン・ハーモニカ
    flute: (f, t, d, v) => { tone(f, t, d * 1.1, { vol: .13 * v, attack: .06, vib: .006, hold: true, out: bgm }); noise(t, Math.min(.25, d), { f: f * 2, q: 2, vol: .012 * v, out: bgm, attack: .03 }); },
  };
  const PERC = {
    wood: (t, v) => tone(880, t, .05, { type: 'square', vol: .035 * v, cut: 2400, out: bgm, pan: .3 }),
    gong: (t, v) => { tone(146.8, t, 2.2, { vol: .11 * v, out: bgm }); tone(146.8 * 2.76, t, .9, { vol: .03 * v, out: bgm }); },
    tabla: (t, v) => { tone(v < 1 ? 330 : 190, t, v < 1 ? .09 : .2, { to: v < 1 ? 300 : 120, vol: .17 * v, out: bgm, pan: -.25 }); noise(t, .03, { f: 2500, vol: .04 * v, out: bgm }); },
    bongo: (t, v) => tone(v < 1 ? 392 : 294, t, .1, { to: v < 1 ? 340 : 240, vol: .13 * v, out: bgm, pan: .3 }),
    clave: (t, v) => tone(2350, t, .05, { type: 'triangle', vol: .07 * v, out: bgm, pan: -.3 }),
    shaker: (t, v) => noise(t, .07, { f: 5200, q: 1.5, vol: .05 * v, out: bgm, attack: .02 }),
  };
  const note = deg => { const n = style.scale.length; return style.root + style.scale[((deg % n) + n) % n] + 12 * Math.floor(deg / n); };
  /** 4小節の旋律を作る。同じ型をくり返して覚えやすくし(A A' B)、最後は主音に落ち着かせる */
  function compose() {
    const len = style.len || 16, n = style.scale.length, dens = style.dens ?? .45, top = n + 4;
    const rhythm = () => Array.from({ length: len }, (_, i) => Math.random() < (i % 4 === 0 ? .9 : i % 2 === 0 ? dens : dens * .4));
    const snap = (d, ch) => { for (let k = 0; k < n; k++) for (const e of [d - k, d + k]) if (e >= 0 && e <= top && [0, 2, 4].includes((((e - ch) % n) + n) % n)) return e; return d; }; // 強拍は和音の音にする
    const line = (r, start, from = 0, base = []) => { let d = start; return r.map((on, i) => { if (i < from) { if (base[i] != null) d = base[i]; return base[i]; } if (!on) return null; return d = Math.max(0, Math.min(top, d + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)])); }); };
    const fit = (bar, ch) => bar.map((d, i) => d != null && i % 8 === 0 ? snap(d, ch) : d);
    const rA = rhythm(), rB = rhythm(), A = line(rA, 4), A2 = line(rA, 4, len - 6, A), B = line(rB, 7), C = line(rA, 4, len - 8, A).map((d, i) => i < len - 8 ? d : i === len - 8 ? n : null);
    motif = [A, A2, B, C].map((bar, k) => fit(bar, style.prog[k]));
  }
  function bass(i, ch, t, s16, len) {
    const b = (deg, d, vol) => tone(hz(note(deg) - 12), t, s16 * d, { type: 'triangle', vol, out: bgm }), B = style.bass || 'root';
    if (B === 'root') { if (i % 8 === 0) b(ch, 7, .34); if (i % 8 === 6) b(ch + 2, 2, .2); }
    else if (B === 'walk') { if (i % 4 === 0) b(ch + [0, 2, 4, 5][i / 4], 3.6, .3); }
    else if (B === 'latin') { if (i % 8 === 0) b(ch, 5, .32); if (i % 8 === 6) b(ch + 4, 2, .24); }
    else if (B === 'oom') { if (i % (len === 12 ? 12 : 8) === 0) b(ch + (i ? 4 : 0), 4, .34); else if (i % 4 === 0) for (const k of [2, 4]) tone(hz(note(ch + k)), t, s16 * 1.6, { type: 'triangle', vol: .07, out: bgm, pan: .2 }); } // ブン・チャッ・チャッ
    else if (B === 'drone') { if (i === 0) for (const [n, v] of [[style.root - 12, .15], [style.root - 5, .08]]) tone(hz(n), t, s16 * len, { type: 'sawtooth', vol: v, attack: .3, cut: 500, hold: true, out: bgm }); if (i % 8 === 0) b(ch, 6, .2); }
  }
  /** until までの音を並べる。16小節でひと回り: 静かな入り → 全員 → 打楽器が抜けて和音だけ → ハモリつきで全員 */
  function schedule(until) {
    const s16 = 60 / (style.bpm * (rush ? 1.07 : 1) * (TRAVEL[moving]?.bpm || 1)) / 4, len = style.len || 16, dv = night ? .6 : 1;
    while (next < until) {
      const i = step % len, bar = Math.floor(step / len), sec = Math.floor(bar / 4) % 4, ch = style.prog[bar % 4], t = next + (i % 2 ? (style.swing || 0) * s16 : 0), full = sec === 1 || sec === 3, quiet = sec === 2;
      bass(i, ch, t, s16, len);
      if (i === 0) for (const k of [0, 2, 4]) tone(hz(note(ch + k)), t, s16 * (len - 1), { vol: quiet ? .095 : .07, attack: .25, out: bgm, pan: (k - 2) * .2 });
      const on = (k, x = style[k]?.[i]) => x === 'x' ? 1 : x === 'o' ? .5 : 0;
      if (full && on('k')) tone(110, t, .16, { to: 45, vol: .4 * dv, out: bgm });
      if (full && on('s')) { noise(t, .09, { f: 1700, vol: .1 * on('s') * dv, out: bgm }); tone(190, t, .05, { vol: .05 * dv, out: bgm }); }
      if (!quiet && on('h')) noise(t, .04, { f: 7000, vol: .055 * on('h') * dv, out: bgm });
      if (on('p') && (!quiet || i % 8 === 0)) PERC[style.perc](t, on('p') * dv * (quiet ? .6 : 1));
      if (style.wind && i === 0) noise(t, s16 * len * 1.2, { f: 420, to: 900, q: .8, vol: .05, attack: 1.4, hold: true, out: bgm });
      // 旋律。和音だけの4小節は、分散和音でひと休みする
      const d = motif[bar % 4][i], L = LEAD[style.lead];
      if (quiet) { if (i % 2 === 0) L(hz(note(ch + [0, 2, 4, 2][(i / 2) % 4]) + 12), t, s16 * 2, .45); }
      else if (d != null) {
        let n = 1; while (n < 6 && i + n < len && motif[bar % 4][i + n] == null) n++;
        if (style.trem && n >= 3) for (let k = 0; k < n; k++) L(hz(note(d) + 12), t + k * s16, s16, k ? .6 : 1); else L(hz(note(d) + 12), t, s16 * n, 1); // バラライカのトレモロ
        if (sec === 3 && i % 4 === 0) L(hz(note(d + 2) + 12), t, s16 * n, .4);
      }
      // 乗り物の気配
      if (moving === 'rail' && (i % 8 === 0 || i % 8 === 1)) noise(t, .05, { f: 420, q: 2, vol: .11, out: bgm });
      if (moving === 'plane' && i === 0) { noise(t, s16 * len * 1.1, { f: 300, to: 380, q: .5, vol: .035, attack: .8, hold: true, out: bgm }); tone(hz(note(ch + 4) + 24), t, s16 * len, { vol: .02, attack: .6, hold: true, out: bgm }); }
      if (moving === 'ship' && i === 0 && bar % 2 === 0) noise(t, s16 * len * 2, { f: 500, to: 220, q: .7, vol: .06, attack: s16 * len * .8, out: bgm });
      if (moving === 'bus' && i % 2 === 0 && !quiet) tone(hz(note(ch) - 12), t, s16 * .9, { type: 'triangle', vol: .09, cut: 300, out: bgm });
      step++; next += s16; if (step % (len * 16) === 0) compose();
    }
  }
  /** 曲を切りかえる。いったん音量をしぼってから、新しい曲を頭から始める */
  function restart() { if (!ctx) return; const t = ctx.currentTime; bgm.gain.cancelScheduledValues(t); bgm.gain.setTargetAtTime(.0001, t, .08); bgm.gain.setTargetAtTime(.34, t + .4, .12); step = 0; next = t + .45; compose(); }
  const arp = (ns, gap, o) => ns.forEach((n, i) => tone(hz(n), ctx.currentTime + i * gap, o?.dur || .35, { type: 'triangle', vol: .22, ...o }));
  const S = {
    click: t => tone(880, t, .06, { type: 'triangle', vol: .1, to: 1200 }),
    dice: t => { for (let i = 0; i < 9; i++) { const u = t + i * .05 + i * i * .008; noise(u, .05, { f: 1800 + Math.random() * 1800, q: 3, vol: .5 }); tone(260 + Math.random() * 160, u, .04, { type: 'square', vol: .05 }); } },
    plane: t => { noise(t, 2.2, { f: 250, to: 1500, q: .7, vol: .32, attack: .5 }); tone(90, t, 2, { to: 190, type: 'sawtooth', vol: .05, attack: .4 }); },
    ship: t => { for (const f of [116, 146, 174]) tone(f, t, 1.5, { type: 'sawtooth', vol: .08, attack: .12, cut: 700 }); noise(t + .4, 2, { f: 500, to: 250, vol: .16, attack: .7 }); },
    rail: t => { for (const f of [466, 587, 698]) tone(f, t, .5, { type: 'square', vol: .035, attack: .04 }); for (let i = 0; i < 8; i++) for (const k of [0, .09]) noise(t + .55 + i * .24 + k, .05, { f: 420, q: 2, vol: .4 }); },
    bus: t => { noise(t, 1.8, { f: 120, to: 380, q: 1.5, vol: .5, attack: .3 }); for (const d of [.1, .32]) tone(392, t + d, .16, { type: 'square', vol: .05 }); },
    step: t => tone(700, t, .07, { type: 'triangle', vol: .12, to: 980 }),
    arrive: () => { arp([72, 76, 79, 84], .09); arp([88, 91], .42, { dur: .7, vol: .12 }); },
    event: () => arp([67, 73, 79], .1, { type: 'square', vol: .07, dur: .28 }),
    good: () => arp([76, 81, 88], .07),
    bad: () => arp([62, 58, 53], .13, { type: 'sawtooth', vol: .07, dur: .3 }),
    coin: () => arp([88, 93], .07, { type: 'square', vol: .06 }),
    goal: t => { [[72, 0], [72, .16], [72, .32], [76, .48], [79, .8], [76, 1.12], [79, 1.28], [84, 1.5]].forEach(([n, d]) => { for (const k of [0, -5, 4]) tone(hz(n + k), t + d, d > 1.4 ? 1.8 : .4, { type: 'sawtooth', vol: .08, cut: 3200 }); }); for (let i = 0; i < 7; i++) { noise(t + 1.6 + i * .28, .7, { f: 2500, to: 300, vol: .2 }); } },
    over: () => arp([64, 62, 60, 55, 48], .28, { dur: .9 }),
  };
  return {
    init, get muted() { return muted; },
    toggle() { init(); muted = !muted; localStorage.setItem('sugoroku-mute', muted ? '1' : '0'); master.gain.setTargetAtTime(muted ? 0 : .8, ctx.currentTime, .05); return muted; },
    play(n) { if (ctx) S[n]?.(ctx.currentTime + .01); },
    region(r) { const s = STYLE[r] || STYLE.title; if (s !== style) { style = s; restart(); } },
    /** 乗り物での移動中か（plane / rail / bus / ship、街にいるときは null） */
    travel(m) { moving = m || null; },
    /** night: 現地が夜  rush: 帰国が近い */
    mood(n, r) { rush = !!r; if (night !== !!n) { night = !!n; if (ctx) tint.frequency.setTargetAtTime(night ? 2600 : 12000, ctx.currentTime, .6); } },
    /** 検証用。その地域の曲を sec 秒ぶん作り、音の大きさを返す */
    async probe(r, sec = 16, mode = null) {
      const keep = [ctx, master, bgm, tint, sfx, noiseBuf, style, step, next, motif, moving];
      ctx = new OfflineAudioContext(2, 44100 * sec, 44100); build(); master.gain.value = .8; style = STYLE[r]; moving = mode; step = 0; next = .05; compose(); schedule(sec - .5);
      const buf = await ctx.startRendering(), d = buf.getChannelData(0); let peak = 0, sum = 0; for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
      [ctx, master, bgm, tint, sfx, noiseBuf, style, step, next, motif, moving] = keep;
      return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), bad: d.some(x => !Number.isFinite(x)) };
    },
  };
}
