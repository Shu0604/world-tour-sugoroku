// BGM と効果音をすべて Web Audio API で合成する
const hz = n => 440 * Math.pow(2, (n - 69) / 12);
// 地域ごとの音階と拍子で BGM の雰囲気を変える
const STYLE = {
  title: { root: 57, scale: [0, 2, 4, 7, 9], bpm: 84, prog: [0, 5, 3, 4], wave: 'triangle' },
  ea: { root: 57, scale: [0, 2, 4, 7, 9], bpm: 96, prog: [0, 3, 1, 4], wave: 'triangle' },
  se: { root: 59, scale: [0, 1, 3, 7, 8], bpm: 90, prog: [0, 2, 1, 3], wave: 'sine' },
  af: { root: 57, scale: [0, 2, 4, 5, 7, 9, 10], bpm: 120, prog: [0, 3, 0, 4], wave: 'triangle' },
  an: { root: 52, scale: [0, 2, 3, 7, 9], bpm: 60, prog: [0, 2, 4, 1], wave: 'sine' },
  sa: { root: 55, scale: [0, 1, 4, 5, 7, 8, 11], bpm: 92, prog: [0, 1, 0, 3], wave: 'sawtooth' },
  me: { root: 57, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 100, prog: [0, 1, 3, 0], wave: 'square' },
  eu: { root: 60, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 104, prog: [0, 5, 3, 4], wave: 'triangle' },
  ru: { root: 52, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 92, prog: [0, 3, 4, 0], wave: 'triangle' },
  na: { root: 55, scale: [0, 3, 5, 6, 7, 10], bpm: 112, prog: [0, 0, 2, 4], wave: 'square' },
  la: { root: 57, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 116, prog: [0, 3, 4, 0], wave: 'triangle' },
  oc: { root: 60, scale: [0, 2, 4, 7, 9], bpm: 88, prog: [0, 2, 3, 4], wave: 'sine' },
};
export function createAudio() {
  let ctx, master, bgm, sfx, noiseBuf, timer, next = 0, step = 0, style = STYLE.title, motif = [];
  let muted = localStorage.getItem('sugoroku-mute') === '1';
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : .8;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
    bgm = ctx.createGain(); bgm.gain.value = .34; sfx = ctx.createGain(); sfx.gain.value = .8; bgm.connect(master); sfx.connect(master);
    const dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(); dl.delayTime.value = .33; fb.gain.value = .32; wet.gain.value = .3;
    bgm.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    compose(); next = ctx.currentTime + .1; timer = setInterval(schedule, 60);
  }
  function tone(f, t, dur, { type = 'sine', vol = .2, to, out = sfx, attack = .006, cut } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    if (cut) { const l = ctx.createBiquadFilter(); l.frequency.value = cut; o.connect(l).connect(g); } else o.connect(g);
    g.connect(out); o.start(t); o.stop(t + dur + .02);
  }
  function noise(t, dur, { f = 1000, to, q = 1, vol = .2, type = 'bandpass', out = sfx, attack = .004 } = {}) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true;
    b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .02);
  }
  const note = deg => { const n = style.scale.length; return style.root + style.scale[((deg % n) + n) % n] + 12 * Math.floor(deg / n); };
  function compose() { // 16分×16の短い旋律を作り、少しずつ変奏する
    let d = 4; motif = Array.from({ length: 16 }, (_, i) => { d = Math.max(0, Math.min(9, d + Math.floor(Math.random() * 5) - 2)); return Math.random() < (i % 4 ? .38 : .85) ? d : null; });
  }
  function schedule() {
    if (document.hidden) { next = ctx.currentTime + .1; return; }
    const s16 = 60 / style.bpm / 4;
    while (next < ctx.currentTime + .2) {
      const i = step % 16, bar = Math.floor(step / 16), ch = style.prog[bar % 4], t = next;
      if (i % 8 === 0) tone(hz(note(ch) - 12), t, s16 * 7, { type: 'triangle', vol: .34, out: bgm });
      if (i % 8 === 6) tone(hz(note(ch + 2) - 12), t, s16 * 2, { type: 'triangle', vol: .2, out: bgm });
      if (i === 0) for (const k of [0, 2, 4]) tone(hz(note(ch + k)), t, s16 * 15, { type: 'sine', vol: .075, attack: .25, out: bgm });
      if (i % 4 === 2) tone(hz(note(ch + 2 + (i >> 2) % 3)), t, .16, { type: 'triangle', vol: .08, out: bgm });
      if (bar % 8 < 6 && motif[i] !== null) tone(hz(note(motif[i] + (bar % 4 === 3 ? 1 : 0)) + 12), t, s16 * 3.2, { type: style.wave, vol: style.wave === 'triangle' || style.wave === 'sine' ? .17 : .06, cut: 2200, out: bgm });
      if (style !== STYLE.title) { if (i % 4 === 0) noise(t, .04, { f: 7000, vol: .05, out: bgm }); if (i % 8 === 4) noise(t, .09, { f: 1700, vol: .09, out: bgm }); if (i % 16 === 0) tone(110, t, .16, { to: 45, vol: .4, out: bgm }); }
      step++; next += s16; if (step % 128 === 0) compose();
    }
  }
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
    region(r) { const s = STYLE[r] || STYLE.title; if (s !== style) { style = s; if (ctx) { step = 0; compose(); } } },
  };
}
