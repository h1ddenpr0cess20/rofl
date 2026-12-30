/**
 * The game's sounds, made with Web Audio (the engine's `audio`), no samples. The crowd is two beds of noise, a low
 * murmur and a brighter chatter, that swell into a roar on a big play. Over it, the stadium: an air horn and a brass
 * fanfare for a touchdown, the organ's "charge!" on third down, a brass hit for a turnover. On the field: the
 * whistle (a pea whistle's trill), the quarterback's "set, hut!" in a robot's voice, plating on plating, the thump of
 * a kick, the slap of a catch.
 */
import { NOTE } from 'madness-classics/audio';

export function createSfx(audio) {
  let murmur = null, chatter = null, hype = 0, base = 0.05;
  let ctx = null, out = null;
  audio.onWake((a) => {
    ctx = a.ctx; out = a.sfx;
    murmur = a.loop({ filters: [{ type: 'lowpass', freq: 520, q: 0.5 }, { type: 'highpass', freq: 110, q: 0.5 }] });
    chatter = a.loop({ filters: [{ type: 'bandpass', freq: 1400, q: 0.9 }] });
    murmur?.set({ gain: base });
    chatter?.set({ gain: base * 0.3 });
  });
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ——— voices of our own, for the stadium's instruments
  const live = () => ctx && out && ctx.state === 'running';
  function envGain(when, peak, attack, hold, release, dest = out) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.setValueAtTime(peak, when + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + hold + release);
    g.connect(dest);
    return [g, when + attack + hold + release + 0.05];
  }
  /** A brass note: three detuned saws through a filter that opens with the breath, a little vibrato as it holds. */
  function brass(note, at, length, level = 0.05) {
    if (!live()) return;
    const when = ctx.currentTime + at;
    const [g, end] = envGain(when, level, 0.035, length, 0.18);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, when);
    f.frequency.linearRampToValueAtTime(3200, when + 0.06);
    f.frequency.exponentialRampToValueAtTime(1500, when + 0.06 + Math.max(0.05, length));
    f.connect(g);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 5.5; depth.gain.setValueAtTime(0, when); depth.gain.linearRampToValueAtTime(length > 0.3 ? 9 : 0, when + 0.3);
    lfo.connect(depth);
    for (const d of [-7, 0, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = NOTE(note); o.detune.value = d;
      depth.connect(o.detune);
      o.connect(f); o.start(when); o.stop(end);
    }
    lfo.start(when); lfo.stop(end);
  }
  /** A stadium organ: drawbars of sines, a little Leslie wobble. */
  function organ(note, at, length, level = 0.05) {
    if (!live()) return;
    const when = ctx.currentTime + at;
    const [g, end] = envGain(when, level, 0.008, length, 0.09);
    const trem = ctx.createGain(); trem.gain.value = 1; trem.connect(g);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 6.4; depth.gain.value = 0.18; lfo.connect(depth).connect(trem.gain);
    lfo.start(when); lfo.stop(end);
    for (const [h, l] of [[0.5, 0.5], [1, 1], [2, 0.6], [3, 0.35], [4, 0.25]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = NOTE(note) * h; og.gain.value = l * 0.4;
      o.connect(og).connect(trem); o.start(when); o.stop(end);
    }
  }
  /** A robot's voice: a buzz through two formants, the pitch falling. */
  function voice(at, { pitch = 120, to = 90, length = 0.14, f1 = 650, f2 = 1150, level = 0.14 } = {}) {
    if (!live()) return;
    const when = ctx.currentTime + at;
    const [g, end] = envGain(when, level, 0.01, length * 0.6, length * 0.4);
    for (const [fr, q, l] of [[f1, 6, 1], [f2, 8, 0.6], [2600, 10, 0.25]]) {
      const bp = ctx.createBiquadFilter(), bg = ctx.createGain();
      bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = q; bg.gain.value = l * 3;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(pitch, when);
      o.frequency.exponentialRampToValueAtTime(to, when + length);
      o.connect(bp).connect(bg).connect(g); o.start(when); o.stop(end);
    }
    // A ring modulator's grit, so he sounds like a machine.
    audio.burst({ at, length: 0.03, type: 'highpass', freq: 3000, gain: level * 0.4 });
  }

  const sfx = {
    /** Each frame: the crowd eases back down after a roar. */
    update(dt) {
      hype = Math.max(0, hype - dt * 0.22);
      murmur?.set({ gain: base + hype * 0.11, filter: 520 + hype * 900, smooth: 0.2 });
      chatter?.set({ gain: base * 0.3 + hype * 0.05, filter: 1400 + hype * 600, smooth: 0.2 });
    },
    roar(amount = 1) { hype = Math.min(1.3, hype + amount); },
    /** The crowd's level between plays: louder late and close (0..1). */
    tension(k) { base = 0.045 + 0.04 * Math.max(0, Math.min(1, k)); },
    /** A pea whistle: a high tone with the pea's fast trill on it. */
    whistle(long = false) {
      const length = long ? 0.75 : 0.42;
      audio.tone({ freq: 3150, length, gain: 0.07, type: 'sine', vibrato: 90, attack: 0.01 });
      audio.tone({ freq: 2650, length, gain: 0.035, type: 'triangle', vibrato: 70, attack: 0.01 });
      audio.burst({ length: length * 0.9, type: 'bandpass', freq: 3000, q: 3, gain: 0.03 });
    },
    /** "Set" (word 0), "hut!" (word 1). */
    hut(word = 0) {
      if (word) voice(0, { pitch: 150, to: 105, length: 0.13, f1: 600, f2: 1050, level: 0.16 });
      else voice(0, { pitch: 125, to: 115, length: 0.2, f1: 480, f2: 1800, level: 0.12 });
    },
    snap() { audio.burst({ length: 0.035, type: 'lowpass', freq: 700, gain: 0.2 }); },
    /** Plating on plating. */
    clank(power = 1) {
      audio.burst({ length: 0.05, type: 'bandpass', freq: rnd(1500, 2600), q: 6, gain: 0.2 * power });
      audio.tone({ freq: rnd(380, 520), to: 260, length: 0.16, gain: 0.07 * power, type: 'square' });
      audio.tone({ freq: rnd(70, 90), to: 45, length: 0.12, gain: 0.22 * power, type: 'sine' });
      audio.burst({ length: 0.09, type: 'lowpass', freq: 320, gain: 0.3 * power });
    },
    kick() { audio.burst({ length: 0.04, type: 'bandpass', freq: 1100, q: 1.5, gain: 0.35 }); audio.burst({ length: 0.06, type: 'lowpass', freq: 380, gain: 0.6 }); audio.tone({ freq: 130, to: 55, length: 0.13, gain: 0.35, type: 'sine' }); },
    throw() { audio.burst({ length: 0.18, type: 'bandpass', freq: 800, sweep: 2000, q: 1.4, gain: 0.08 }); },
    catch() { audio.burst({ length: 0.035, type: 'bandpass', freq: 1300, q: 2, gain: 0.28 }); audio.tone({ freq: 180, to: 120, length: 0.06, gain: 0.08 }); },
    drop() { audio.burst({ length: 0.06, type: 'lowpass', freq: 600, gain: 0.25 }); audio.tone({ freq: 300, to: 200, length: 0.08, gain: 0.07, type: 'triangle' }); },
    /** The stadium's air horn: a big low chord, slightly out. */
    horn() {
      for (const [f, l] of [[110, 0.1], [138.6, 0.08], [165, 0.07], [220.8, 0.04]]) audio.tone({ freq: f, length: 1.3, gain: l, type: 'sawtooth', attack: 0.03 });
    },
    /** The touchdown fanfare: the horn, then the brass up the chord and a long chord to finish. */
    touchdown() {
      sfx.horn();
      const t0 = 0.55;
      [[62, 0, 0.12], [66, 0.14, 0.12], [69, 0.28, 0.12], [74, 0.42, 0.9]].forEach(([n, at, len]) => brass(n, t0 + at, len, 0.045));
      for (const n of [57, 62, 66]) brass(n, t0 + 0.42, 0.9, 0.03);
    },
    /** The field goal is good: three brass hits. */
    fieldGoal() { [[67, 0], [67, 0.16], [72, 0.32]].forEach(([n, at], i) => { brass(n, at, i === 2 ? 0.6 : 0.1, 0.045); brass(n - 5, at, i === 2 ? 0.6 : 0.1, 0.03); }); },
    /** A turnover: a brass hit. */
    turnover() { for (const n of [50, 57, 62, 65]) brass(n, 0, 0.35, 0.035); },
    /** The organ's "charge!": da-da-da DAA, da DAAA. */
    charge() {
      let at = 0;
      for (const [n, len] of [[67, 0.13], [72, 0.13], [76, 0.13], [79, 0.32], [76, 0.16], [79, 0.7]]) { organ(n, at, len * 0.85, 0.05); at += len; }
    },
    good() { audio.jingle([72, 76, 79, 84], { step: 0.08, gain: 0.08, length: 0.22, type: 'triangle' }); },
    bad() { for (const [n, at] of [[62, 0], [61, 0.22], [60, 0.44]]) brass(n, at, at > 0.4 ? 0.6 : 0.16, 0.04); },
    click() { audio.tone({ freq: 1400, length: 0.02, gain: 0.04, type: 'square' }); },
    unlock() { audio.jingle([79, 83, 86, 91], { step: 0.08, gain: 0.09, length: 0.2, type: 'triangle' }); },
    final(won) {
      sfx.horn();
      if (won) [[62, 0.5, 0.14], [66, 0.66, 0.14], [69, 0.82, 0.14], [74, 0.98, 1.3]].forEach(([n, at, len]) => { brass(n, at, len, 0.05); brass(n - 12, at, len, 0.03); });
      else [[62, 0.5, 0.3], [60, 0.85, 0.3], [57, 1.2, 1.1]].forEach(([n, at, len]) => brass(n, at, len, 0.04));
    },
  };
  return sfx;
}
