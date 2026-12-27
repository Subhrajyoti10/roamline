// Sound effects are synthesised from the trip's own timeline, so every cue lands on its movement.
const Sound = (() => {
let seedN = 1; const rand = () => (seedN = seedN * 16807 % 2147483647) / 2147483647 * 2 - 1;
async function mix(T, fx, file, clips = []) {
  const rate = 48000, dur = Math.ceil(T.dur * 30) / 30, X = new OfflineAudioContext(2, Math.ceil(dur * rate), rate), master = X.createGain(); master.connect(X.destination); master.gain.setValueAtTime(1, Math.max(0, dur - .4)); master.gain.linearRampToValueAtTime(0, dur);
  const heard = []; for (const c of clips) if (c.m.type === 'video' && c.m.edit.vol > 0) { const b = await Media.audio(c.m, X); if (b) heard.push({ ...c, b }); }
  // music and effects dip while a clip with sound plays
  const under = X.createGain(); under.connect(master); for (const c of heard) { under.gain.setTargetAtTime(.28, Math.max(0, c.t - .1), .1); under.gain.setTargetAtTime(1, c.t + c.d - .1, .18); }
  for (const { m, b, t, d } of heard) { const s = X.createBufferSource(), g = X.createGain(), v = m.edit.vol; s.buffer = b; s.playbackRate.value = m.edit.speed; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .08); g.gain.setValueAtTime(v, Math.max(t + .09, t + d - .15)); g.gain.linearRampToValueAtTime(0, t + d + .05); s.connect(g).connect(master); s.start(t, m.edit.start); s.stop(t + d + .1); }
  let tune = null; if (file) try { tune = await X.decodeAudioData(await file.arrayBuffer()); } catch {}
  if (tune) { const s = X.createBufferSource(), g = X.createGain(); s.buffer = tune; s.loop = true; g.gain.setValueAtTime(fx ? .75 : .95, 0); g.gain.setValueAtTime(fx ? .75 : .95, Math.max(0, dur - 1.8)); g.gain.linearRampToValueAtTime(0, dur); s.connect(g).connect(under); s.start(); }
  if (fx) { const bus = X.createGain(); bus.gain.value = tune ? .5 : .85; bus.connect(under); effects(X, bus, T, rate); }
  const pcm = await X.startRendering(); pcm.badMusic = !!file && !tune; return pcm;
}
function effects(X, bus, T, rate) {
  seedN = 7; const nb = X.createBuffer(1, rate * 2, rate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rand();
  const env = (g, t, pts) => { g.gain.setValueAtTime(0, t); for (const [dt, v] of pts) g.gain.linearRampToValueAtTime(v, t + dt); };
  const noise = (t, len, type, f0, f1, q, vol, shape) => { const s = X.createBufferSource(), f = X.createBiquadFilter(), g = X.createGain(); s.buffer = nb; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); env(g, t, shape || [[len * .45, vol], [len, 0]]); s.connect(f).connect(g).connect(bus); s.start(t, (t * .37) % 1); s.stop(t + len + .05); };
  const tone = (t, len, f0, f1, vol, type = 'sine') => { const o = X.createOscillator(), g = X.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g).connect(bus); o.start(t); o.stop(t + len + .02); };
  const hum = (t, len, f, vol, cut) => { const g = X.createGain(), p = X.createBiquadFilter(); p.type = 'lowpass'; p.frequency.value = cut; env(g, t, [[.5, vol], [len - .6, vol], [len, 0]]); for (const m of [1, 1.503]) { const o = X.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * m * .7, t); o.frequency.linearRampToValueAtTime(f * m, t + len * .3); o.frequency.setValueAtTime(f * m, t + len * .68); o.frequency.linearRampToValueAtTime(f * m * .65, t + len); o.connect(p); o.start(t); o.stop(t + len); } p.connect(g).connect(bus); };
  for (const s of T.segs) { const t = s.t0, L = s.d;
    if (s.kind === 'opening' || s.kind === 'closing') s.items.forEach((a, n) => { if (n || s.kind === 'closing') noise(t + a.t0, .5, 'bandpass', 500, 2600, .9, .15); });
    if (s.kind === 'intro') { noise(t, 1.5, 'bandpass', 300, 900, .8, .16); noise(t + 1.1, 1.8, 'bandpass', 260, 1900, .9, .3, [[1.3, .3], [1.8, 0]]); }
    if (s.kind === 'stop') { const h = Math.max(0, t + (s.i ? .14 : .42)); tone(h, .28, 170, 52, .55); tone(h, .05, 1500, 700, .12, 'triangle'); tone(h + .1, .5, s.i % 2 ? 784 : 659, s.i % 2 ? 784 : 659, .07); for (const a of s.items) { noise(t + a.t0, .35, 'bandpass', 900, 3200, .9, .14); if (a.m.type === 'photo') noise(t + a.t0 + .32, .05, 'highpass', 3000, 5000, .7, .25, [[.004, .25], [.05, 0]]); } }
    if (s.kind === 'leg') { const m = T.legs[s.i].mode, hold = v => [[Math.min(.7, L * .25), v], [L - .7, v * .8], [L, 0]]; noise(t - .1 > 0 ? t - .1 : 0, .6, 'bandpass', 400, 1500, .8, .13);
      if (m === 'plane') { noise(t, L, 'lowpass', 420, 620, .5, .34, hold(.34)); noise(t, L, 'bandpass', 1700, 2100, 3, .035, hold(.035)); }
      if (m === 'train') { noise(t, L, 'lowpass', 260, 300, .5, .2, hold(.2)); let x = t + .3, gap = .62; while (x < t + L - .35) { for (const e of [0, .11]) noise(x + e, .06, 'bandpass', 900, 500, 1.6, .4, [[.004, .42], [.06, 0]]); gap = Math.max(.36, gap - .07); x += gap; } }
      if (m === 'bus') { hum(t, L, 58, .085, 330); noise(t, L, 'lowpass', 300, 380, .5, .12, hold(.12)); noise(t + L - .3, .45, 'highpass', 3600, 2600, .6, .1, [[.03, .1], [.45, 0]]); }
      if (m === 'car') { hum(t, L, 82, .06, 420); noise(t, L, 'lowpass', 380, 480, .5, .13, hold(.13)); }
      if (m === 'ship') { for (let x = t; x < t + L - .4; x += 1.3) noise(x, Math.min(1.6, t + L - x), 'lowpass', 500, 340, .5, .26); tone(t + .15, 1.1, 128, 126, .16, 'triangle'); }
      if (m === 'bike') for (let x = t + .3; x < t + L - .3; x += .11) noise(x, .02, 'bandpass', 3600, 3200, 3, .12, [[.002, .13], [.02, 0]]);
      if (m === 'walk') for (let x = t + .35; x < t + L - .2; x += Math.PI / 7) noise(x, .09, 'lowpass', 900, 260, .8, .35, [[.008, .36], [.09, 0]]); }
    if (s.kind === 'outro') { noise(t, 1.9, 'bandpass', 1700, 240, .8, .26); tone(t + 1.35, .5, 110, 46, .5); }
    if (s.kind === 'end') { [523, 659, 784, 1047].forEach((f, i) => tone(t + .1 + i * .11, 1.3, f, f, .085)); } }
}
return { mix };
})();
