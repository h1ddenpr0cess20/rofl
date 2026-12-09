/**
 * ROFL's theme: an original piece in the manner of a network's football broadcast music, played live with Web Audio
 * (no samples). A timpani roll and a snare roll open it; then a trumpet takes the tune over sixteenth-note strings and a
 * marching snare, the brass section answering with chord hits; a broader bridge for the horns; the tune again with
 * the whole band; and a fanfare tag that leads back round. In B♭ major, 120 to the minute, about 80 seconds round.
 *
 *   intro (4 bars) · A (8) · A′ (8) · bridge (8) · A′ (8) · tag (4), then from A again
 *
 * The harmony leans on the flat seventh (A♭) for the heroic lift. Everything here (tune, harmony, parts) was written for
 * this game.
 */

const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ——— the score. MIDI note numbers; time in sixteenths (16 to the bar).
const Bb = 58; // B♭3
// Chords: [root MIDI (octave 3), quality].
const CH = {
  Bb: [58, 'M'], Ab: [56, 'M'], Eb: [51, 'M'], Gm: [55, 'm'], Cm: [48, 'm'], F: [53, 'M'], F7: [53, '7'], Fsus: [53, 's'],
};
const SHAPE = { M: [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], s: [0, 5, 7] };

// The tune, by bar: [start, note, length].
const A_TUNE = [
  [[0, 70, 6], [6, 74, 2], [8, 77, 6], [14, 74, 2]],
  [[0, 75, 6], [6, 72, 2], [8, 68, 4], [12, 72, 2], [14, 75, 2]],
  [[0, 77, 2], [2, 79, 10], [12, 77, 2], [14, 75, 2]],
  [[0, 74, 8]],
  [[0, 70, 2], [2, 74, 2], [4, 79, 6], [10, 77, 2], [12, 74, 4]],
  [[0, 75, 4], [4, 79, 4], [8, 82, 8]],
  [[0, 81, 6], [6, 79, 2], [8, 77, 4], [12, 75, 2], [14, 72, 2]],
  [[0, 72, 12], [13, 65, 1], [14, 67, 1], [15, 69, 1]],
];
const A2_TUNE = [
  ...A_TUNE.slice(0, 6),
  [[0, 81, 4], [4, 82, 4], [8, 84, 8]],
  [[0, 82, 12], [13, 65, 1], [14, 67, 1], [15, 69, 1]],
];
const BRIDGE_TUNE = [
  [[0, 67, 6], [6, 69, 2], [8, 70, 8]],
  [[0, 67, 4], [4, 70, 4], [8, 75, 8]],
  [[0, 74, 6], [6, 72, 2], [8, 70, 4], [12, 69, 4]],
  [[0, 72, 12], [12, 69, 4]],
  [[0, 70, 6], [6, 72, 2], [8, 74, 8]],
  [[0, 75, 4], [4, 77, 4], [8, 79, 8]],
  [[0, 79, 4], [4, 77, 4], [8, 75, 4], [12, 74, 4]],
  [[0, 72, 8], [13, 65, 1], [14, 67, 1], [15, 69, 1]],
];
// The scale, for the horns' harmony a third under the tune.
const SCALE = [0, 2, 4, 5, 7, 9, 11].map((s) => (Bb + s) % 12);
function thirdBelow(m) {
  for (let d = 3; d <= 4; d++) if (SCALE.includes((m - d + 120) % 12)) return m - d;
  return m - 3;
}

// The sections: chords by bar, and how each part plays.
const SECTIONS = {
  intro: { bars: ['Bb', 'Bb', 'Ab', 'Fsus'], kind: 'intro' },
  A: { bars: ['Bb', 'Ab', 'Eb', 'Bb', 'Gm', 'Eb', 'F', 'F7'], tune: A_TUNE, kind: 'A' },
  A2: { bars: ['Bb', 'Ab', 'Eb', 'Bb', 'Gm', 'Cm', 'F', 'Bb'], tune: A2_TUNE, kind: 'A2' },
  B: { bars: ['Gm', 'Eb', 'Bb', 'F', 'Gm', 'Eb', 'Cm', 'Fsus'], tune: BRIDGE_TUNE, kind: 'B' },
  tag: { bars: ['Ab', 'Bb', 'Ab', 'Fsus'], kind: 'tag' },
};
const FORM = ['intro', 'A', 'A2', 'B', 'A2', 'tag'];
const LOOP_FROM = 1; // round again from A

export const TEMPO = 120;

export function createBroadcast(ctx, out) {
  // ——— the room and the mix
  const bus = ctx.createGain();
  bus.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
  const hall = ctx.createConvolver();
  hall.buffer = impulse(2.4, 2.6);
  const wet = ctx.createGain();
  wet.gain.value = 0.28;
  bus.connect(comp).connect(out);
  bus.connect(hall).connect(wet).connect(comp);

  const noise = (() => {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();
  function impulse(seconds, decay) {
    const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  }

  const env = (g, t, peak, attack, hold, release) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak * 0.8, t + Math.max(attack, hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, hold) + release);
  };
  const osc = (type, f, t, end, detune = 0) => {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    o.start(t); o.stop(end);
    return o;
  };
  const pan = (x) => { const p = ctx.createStereoPanner(); p.pan.value = x; p.connect(bus); return p; };
  const L = { brass: pan(-0.15), horns: pan(0.3), lead: pan(0), strings: pan(-0.35), low: pan(0), drums: pan(0.05), timp: pan(-0.1), bells: pan(0.4) };

  // ——— the instruments
  /** Brass (`bright` 0..1): three saws a hair apart, the filter blatting open at the attack and settling. */
  function brass(m, t, dur, vel, dest, bright = 0.6) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.1;
    const top = 900 + 3200 * bright * vel;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(top, t + 0.05);
    f.frequency.exponentialRampToValueAtTime(top * 0.55, t + 0.3);
    const g = ctx.createGain();
    env(g, t, 0.09 * vel, 0.035, dur, 0.14);
    f.connect(g).connect(dest);
    const end = t + dur + 0.2;
    for (const d of [-8, 0, 7]) osc('sawtooth', NOTE(m), t, end, d).connect(f);
  }
  /** The trumpet with the tune: brighter, a little vibrato coming in on long notes. */
  function trumpet(m, t, dur, vel) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(5200 * vel, t + 0.04);
    f.frequency.exponentialRampToValueAtTime(3000 * vel, t + 0.25);
    const g = ctx.createGain();
    env(g, t, 0.13 * vel, 0.025, dur * 0.92, 0.1);
    f.connect(g).connect(L.lead);
    const end = t + dur + 0.15;
    const a = osc('sawtooth', NOTE(m), t, end), b = osc('square', NOTE(m), t, end, 4);
    const bg = ctx.createGain(); bg.gain.value = 0.35; b.connect(bg).connect(f); a.connect(f);
    if (dur > 0.4) {
      const lfo = osc('sine', 5.6, t, end), depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(9, t + Math.min(dur, 0.6));
      lfo.connect(depth); depth.connect(a.detune); depth.connect(b.detune);
    }
  }
  /** Strings, short: a sixteenth-note pulse. */
  function stringHit(m, t, vel) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; f.Q.value = 0.7;
    const g = ctx.createGain();
    env(g, t, 0.05 * vel, 0.006, 0.03, 0.09);
    f.connect(g).connect(L.strings);
    for (const d of [-6, 6]) osc('sawtooth', NOTE(m), t, t + 0.2, d).connect(f);
  }
  /** Strings, held: a slow swell under the bridge. */
  function stringPad(m, t, dur, vel) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035 * vel, t + 0.35);
    g.gain.setValueAtTime(0.035 * vel, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
    f.connect(g).connect(L.strings);
    for (const d of [-9, 0, 9]) osc('sawtooth', NOTE(m), t, t + dur + 0.6, d).connect(f);
  }
  /** The low brass and the bass under them. */
  function low(m, t, dur, vel) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.04); f.frequency.exponentialRampToValueAtTime(500, t + 0.2);
    const g = ctx.createGain();
    env(g, t, 0.14 * vel, 0.02, dur * 0.85, 0.08);
    f.connect(g).connect(L.low);
    const end = t + dur + 0.15;
    osc('sawtooth', NOTE(m), t, end).connect(f);
    const sub = osc('sine', NOTE(m - 12), t, end), sg = ctx.createGain(); sg.gain.value = 0.9; sub.connect(sg).connect(f);
  }
  /** Timpani: a tuned drum, the pitch settling as it rings. */
  function timpani(m, t, vel) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    g.connect(L.timp);
    const o = osc('sine', NOTE(m) * 1.04, t, t + 1.5); o.frequency.exponentialRampToValueAtTime(NOTE(m), t + 0.08); o.connect(g);
    const o2 = osc('sine', NOTE(m) * 1.51, t, t + 0.6), g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.25, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o2.connect(g2).connect(g);
    hit(t, 0.12 * vel, 'lowpass', 400, 0.08, L.timp);
  }
  /** A burst of noise through a filter: the drums and the cymbals. */
  function hit(t, gain, type, freq, decay, dest, q = 0.8) {
    const s = ctx.createBufferSource(); s.buffer = noise;
    s.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + decay + 0.05);
  }
  function snare(t, vel) {
    hit(t, 0.16 * vel, 'bandpass', 2200, 0.16, L.drums, 0.6);
    hit(t, 0.06 * vel, 'highpass', 6000, 0.1, L.drums);
    const g = ctx.createGain(); env(g, t, 0.07 * vel, 0.002, 0.01, 0.07); g.connect(L.drums);
    osc('triangle', 190, t, t + 0.12).connect(g);
  }
  function kick(t, vel) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    g.connect(L.drums);
    const o = osc('sine', 130, t, t + 0.35); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); o.connect(g);
  }
  const hat = (t, vel) => hit(t, 0.035 * vel, 'highpass', 8000, 0.04, L.drums);
  const crash = (t, vel = 1) => { hit(t, 0.11 * vel, 'highpass', 5000, 2.2, L.drums); hit(t, 0.05 * vel, 'bandpass', 9000, 1.4, L.bells); };
  /** Bells over the top: a glockenspiel. */
  function bell(m, t, vel) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * vel, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    g.connect(L.bells);
    for (const [k, a] of [[1, 1], [2.76, 0.4], [5.4, 0.15]]) { const p = ctx.createGain(); p.gain.value = a; osc('sine', NOTE(m) * k, t, t + 1.2).connect(p).connect(g); }
  }

  // ——— the parts: what each plays in a bar of a section
  const chordNotes = (name, octave = 0) => { const [r, q] = CH[name]; return SHAPE[q].map((s) => r + s + 12 * octave); };
  const S = () => 60 / TEMPO / 4; // a sixteenth, in seconds

  function playBar(sec, bar, t0) {
    const s = S(), name = SECTIONS[sec].bars[bar], kind = SECTIONS[sec].kind, [root] = CH[name];
    const at = (step) => t0 + step * s;
    const last = bar === SECTIONS[sec].bars.length - 1;

    if (kind === 'intro') {
      // A timpani roll swelling under a snare roll; the band's chord hits on the third bar; a pickup into the tune.
      for (let i = 0; i < 16; i += bar < 2 ? 1 : 2) timpani(bar < 2 ? Bb - 12 : root - 12, at(i), 0.25 + 0.04 * i + 0.2 * bar);
      if (bar >= 1) for (let i = 0; i < 16; i++) snare(at(i), 0.2 + 0.05 * i * (bar / 3));
      if (bar === 0) crash(at(0), 0.5);
      if (bar === 2) {
        crash(at(0)); kick(at(0), 1);
        for (const [st, len] of [[0, 3], [3, 3], [6, 2]]) for (const m of chordNotes(name, 1)) brass(m, at(st), len * s * 0.9, 0.9, L.brass, 0.9);
        for (const st of [10, 12, 14]) for (const m of chordNotes('Bb', 1)) brass(m, at(st), s * 1.6, 0.8, L.brass, 0.8);
      }
      if (bar === 3) {
        for (const m of chordNotes(name, 1)) brass(m, at(0), 12 * s, 0.7, L.brass, 0.7);
        low(root - 12, at(0), 12 * s, 0.9);
        trumpet(65, at(13), s, 0.85); trumpet(67, at(14), s, 0.9); trumpet(69, at(15), s, 0.95);
      }
      return;
    }

    if (kind === 'tag') {
      // The fanfare that ends it: hits on A♭, a held B♭ with the timpani, then a roll back into the tune.
      if (bar === 0) {
        crash(at(0)); kick(at(0), 1);
        for (const st of [0, 3, 6]) { for (const m of chordNotes('Ab', 1)) brass(m, at(st), s * 2.2, 1, L.brass, 1); timpani(56 - 12, at(st), 0.9); }
        for (const st of [10, 12, 14]) snare(at(st), 0.9);
      }
      if (bar === 1) {
        crash(at(0)); kick(at(0), 1);
        for (const m of [...chordNotes('Bb', 1), 82]) brass(m, at(0), 14 * s, 1, L.brass, 1);
        trumpet(82, at(0), 14 * s, 1); low(46, at(0), 14 * s, 1); timpani(46, at(0), 1);
        bell(82, at(0), 1); bell(89, at(4), 0.7); bell(94, at(8), 0.6);
      }
      if (bar === 2) for (let i = 0; i < 16; i += 2) timpani(44, at(i), 0.3 + 0.03 * i);
      if (bar === 3) {
        for (let i = 0; i < 16; i++) { snare(at(i), 0.25 + 0.045 * i); if (i % 2 === 0) timpani(41, at(i), 0.4 + 0.03 * i); }
        for (const m of chordNotes(name, 1)) brass(m, at(0), 12 * s, 0.55, L.brass, 0.6);
        trumpet(65, at(13), s, 0.85); trumpet(67, at(14), s, 0.9); trumpet(69, at(15), s, 0.95);
      }
      return;
    }

    const tune = SECTIONS[sec].tune[bar];
    const big = kind === 'A2', bridge = kind === 'B';

    // The tune: the trumpet (in the bridge, the horns take it, warmer, an octave of strings under them).
    for (const [st, m, len] of tune) {
      const dur = len * s;
      if (bridge) { brass(m, at(st), dur * 0.95, 0.75, L.horns, 0.35); if (len >= 4) stringPad(m - 12, at(st), dur, 0.8); }
      else {
        trumpet(m, at(st), dur * 0.95, big ? 1 : 0.9);
        // Second time round, the horns a third under it, and the bells with the long notes.
        if (big && len >= 2 && st < 13) brass(thirdBelow(m), at(st), dur * 0.95, 0.55, L.horns, 0.4);
        if (big && len >= 6) bell(m + 12, at(st), 0.8);
      }
    }

    // The brass section: the chord held, and answering hits where the tune rests.
    const chord = chordNotes(name, 1);
    if (!bridge) {
      for (const m of chord) brass(m, at(0), s * 5.5, big ? 0.5 : 0.38, L.brass, 0.45);
      if (bar === 3) for (const st of [10, 13]) for (const m of chord) brass(m, at(st), s * (st === 10 ? 2.5 : 3), big ? 1 : 0.85, L.brass, 0.9);
    } else {
      for (const m of chord) stringPad(m, at(0), 15 * s, 0.6);
    }

    // The strings' pulse: root, octave, fifth in a 3-3-2 swing of accents.
    if (!bridge) {
      const pulse = [0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 7, 12];
      for (let i = 0; i < 16; i++) stringHit(root + pulse[i] + 12, at(i), [0, 3, 6, 8, 11, 14].includes(i) ? 1 : 0.55);
    } else {
      for (let i = 0; i < 16; i += 2) stringHit(root + (i % 4 ? 7 : 12) + 12, at(i), i % 8 === 0 ? 0.8 : 0.45);
    }

    // The low end.
    if (!bridge) {
      for (const [st, off, len] of [[0, 0, 5], [6, 0, 2], [8, 7, 5], [14, 0, 2]]) low(root + off - 12, at(st), len * s, 0.9);
    } else {
      low(root - 12, at(0), 7 * s, 0.75); low(root - 12 + 7, at(8), 7 * s, 0.7);
    }

    // The drums.
    if (bar === 0) crash(at(0), big ? 1 : 0.8);
    if (!bridge) {
      for (const st of [0, 8, 10]) kick(at(st), st === 10 ? 0.6 : 1);
      for (let i = 0; i < 16; i++) {
        if (i === 4 || i === 12) snare(at(i), 1);
        else if ([2, 7, 10, 15].includes(i)) snare(at(i), 0.22);
        if (i % 2 === 0) hat(at(i), i % 4 === 0 ? 1 : 0.6);
      }
      if (bar === 0 || bar === 4) timpani(root - 12, at(0), 0.8);
    } else {
      // The bridge: lighter, the timpani on the beat, building to a roll back into the tune.
      kick(at(0), 0.7);
      for (const st of [0, 8]) timpani(root - 12, at(st), 0.55);
      for (let i = 0; i < 16; i += 2) hat(at(i), 0.5);
      if (bar === 3 || bar === 7) snare(at(12), 0.8);
    }
    if (last) {
      // A fill into what comes next.
      for (let i = 8; i < 16; i++) snare(at(i), 0.35 + 0.08 * (i - 8));
      timpani(root - 12, at(8), 0.8); timpani(root - 5, at(12), 0.9);
    }
  }

  // ——— the clock: bars scheduled a little ahead
  let timer = null, playing = false, part = 0, bar = 0, nextBar = 0, ahead = 0.3;
  function pump() {
    const barLen = 16 * S();
    while (nextBar < ctx.currentTime + ahead) {
      try { playBar(FORM[part], bar, nextBar); } catch (e) { console.warn('music', e); }
      nextBar += barLen;
      if (++bar >= SECTIONS[FORM[part]].bars.length) { bar = 0; part = part + 1 >= FORM.length ? LOOP_FROM : part + 1; }
    }
  }

  return {
    get playing() { return playing; },
    /** From the top. (`lookahead`: how far ahead to write the notes, in seconds; all of it at once to render offline.) */
    start({ lookahead = 0.3 } = {}) {
      if (playing) return;
      playing = true; part = 0; bar = 0; nextBar = ctx.currentTime + 0.1; ahead = lookahead;
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setValueAtTime(0.9, ctx.currentTime);
      pump();
      timer = setInterval(pump, 50);
    },
    /** Fades out over a moment. */
    stop() {
      if (!playing) return;
      playing = false;
      clearInterval(timer); timer = null;
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + 0.6);
    },
  };
}
