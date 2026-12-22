// Slow ambient chords, made live in the browser: no audio files, never the same twice, never ends.
const Sound = (() => {
  const LEVEL = 0.8, MUSIC = 0.5, BAR = 14; // overall and music loudness; seconds per chord
  const CHORDS = [ // D major, all close neighbours, as MIDI notes
    [38, 57, 61, 64, 66], [35, 54, 57, 61, 66], [43, 55, 59, 62, 66], [45, 57, 59, 62, 64]];
  const BELLS = [74, 76, 78, 81, 83, 86];
  const hz = m => 440 * 2 ** ((m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a);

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
    const music = node('Gain', { gain: MUSIC }), room = node('Convolver', { buffer: hall(ctx) }), wet = node('Gain', { gain: .8 });
    music.connect(limit); music.connect(room).connect(wet).connect(limit);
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
    let nextChord = ctx.currentTime + .1;
    const fill = until => { while (nextChord < until) nextChord += chord(nextChord); };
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
