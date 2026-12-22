// Ocean waves and slow ambient chords, made live in the browser: no audio files, never the same twice, never ends.
const Sound = (() => {
  const LEVEL = 0.8, WAVES = 0.55, MUSIC = 0.5, BAR = 14; // overall, sea and music loudness; seconds per chord
  const CHORDS = [ // D major, all close neighbours, as MIDI notes
    [38, 57, 61, 64, 66], [35, 54, 57, 61, 66], [43, 55, 59, 62, 66], [45, 57, 59, 62, 64]];
  const BELLS = [74, 76, 78, 81, 83, 86];
  const hz = m => 440 * 2 ** ((m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a);

  function noise(ctx, secs) { // brown-pink noise whose end melts into its start
    const n = Math.floor(secs * ctx.sampleRate), f = Math.floor(ctx.sampleRate * 1.5), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const raw = new Float32Array(n + f), out = buf.getChannelData(ch); let a = 0, b = 0;
      for (let i = 0; i < n + f; i++) { const w = Math.random() * 2 - 1; a = .985 * a + .08 * w; b = .8 * b + .1 * w; raw[i] = a + b; }
      for (let i = 0; i < n; i++) { const k = i / f; out[i] = i < f ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i]; }
    }
    return buf;
  }
  function hall(ctx) { // a big soft room
    const n = Math.floor(6 * ctx.sampleRate), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (.35 * (1 - t) + .04); d[i] = lp * (1 - t) ** 3 * Math.min(1, i / (.03 * ctx.sampleRate)); } }
    return buf;
  }

  function build(ctx) {
    const node = (type, set = {}) => { const x = ctx['create' + type](); for (const k in set) x[k] instanceof AudioParam ? x[k].value = set[k] : x[k] = set[k]; return x; };
    const master = node('Gain', { gain: 0 }), limit = node('DynamicsCompressor', { threshold: -14, ratio: 4, attack: .02, release: .5 });
    limit.connect(master).connect(ctx.destination);
    const sea = node('Gain', { gain: WAVES }), music = node('Gain', { gain: MUSIC }), room = node('Convolver', { buffer: hall(ctx) }), wet = node('Gain', { gain: .8 });
    sea.connect(node('BiquadFilter', { type: 'highpass', frequency: 90, Q: .3 })).connect(limit); music.connect(limit); music.connect(room).connect(wet).connect(limit);
    const src = noise(ctx, 23), loop = (at, rate, stop) => { const s = node('BufferSource', { buffer: src, loop: true, playbackRate: rate }); s.start(at, rnd(0, 20)); if (stop) s.stop(stop); return s; };
    loop(0, .7).connect(node('BiquadFilter', { type: 'lowpass', frequency: 260 })).connect(node('Gain', { gain: .28 })).connect(sea); // the far-off sea

    function wave(t) { // swells in, breaks, then hisses back down the sand
      const up = rnd(3.5, 5), down = rnd(6, 8.5), end = t + up + down, f = node('BiquadFilter', { type: 'lowpass', frequency: 250, Q: .3 }), g = node('Gain', { gain: 0 }), size = rnd(.55, 1);
      f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(900 + 2300 * size, t + up); f.frequency.exponentialRampToValueAtTime(380, end);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.75 * size, t + up); g.gain.setTargetAtTime(0, t + up + .4, down / 5);
      loop(t, rnd(.85, 1.1), end + 1).connect(f).connect(g).connect(node('StereoPanner', { pan: rnd(-.45, .45) })).connect(sea);
      return rnd(6.5, 9);
    }
    function tone(t, f, vol, rise, hold, fall, pan, type) {
      const o = node('Oscillator', { type, frequency: f, detune: rnd(-5, 5) }), g = node('Gain', { gain: 0 });
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + rise); g.gain.setTargetAtTime(0, t + rise + hold, fall / 4);
      o.connect(node('BiquadFilter', { type: 'lowpass', frequency: 1100, Q: .2 })).connect(g).connect(node('StereoPanner', { pan })).connect(music);
      o.start(t); o.stop(t + rise + hold + fall * 1.6);
    }
    let bar = 0;
    function chord(t) {
      CHORDS[bar++ % CHORDS.length].forEach((m, i) => { // slow warm pad, two slightly different voices a note
        for (const side of [-1, 1]) tone(t + rnd(0, 1.2), hz(m), i ? .055 : .05, 5, BAR - 7, 8, side * (i ? .5 : .1), i ? 'triangle' : 'sine'); });
      for (let at = rnd(3, 5); at < BAR; at += rnd(3.5, 6)) { const m = BELLS[Math.floor(rnd(0, BELLS.length))]; tone(t + at, hz(m), .045, .06, 0, 5, rnd(-.6, .6), 'sine'); }
      return BAR;
    }
    let nextWave = ctx.currentTime + .1, nextOther = ctx.currentTime + 4, nextChord = ctx.currentTime + 1;
    const fill = until => { while (nextWave < until) nextWave += wave(nextWave); while (nextOther < until) nextOther += wave(nextOther) * 1.3; while (nextChord < until) nextChord += chord(nextChord); };
    return { master, fill };
  }

  let ctx, mix, timer, on = false, sleep;
  function set(want) {
    on = want; clearTimeout(sleep);
    if (want) {
      if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); mix = build(ctx); }
      ctx.resume(); mix.fill(ctx.currentTime + 12); clearInterval(timer); timer = setInterval(() => mix.fill(ctx.currentTime + 12), 2000);
    } else if (!ctx) return;
    const g = mix.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(want ? LEVEL : 0, t, want ? 1.4 : .35);
    if (!want) sleep = setTimeout(() => { clearInterval(timer); ctx.suspend(); }, 2200);
  }
  return { build, set, LEVEL, get on() { return on; }, get state() { return ctx ? ctx.state : 'none'; }, get gain() { return mix ? mix.master.gain.value : 0; } };
})();
