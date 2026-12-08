/**
 * The game's sounds, made with Web Audio (the engine's `audio`), no samples: the crowd's roar under everything (up
 * on a big play), the whistle, the quarterback's cadence, the pop of pads (robot plating here: a clank), the thump
 * of a kick, the slap of a catch, the horn for a touchdown, the organ stab on third down.
 */
export function createSfx(audio) {
  let crowd = null, crowdLevel = 0.03, hype = 0;
  audio.onWake((a) => {
    crowd = a.loop({ filters: [{ type: 'bandpass', freq: 700, q: 0.6 }] });
    crowd?.set({ gain: crowdLevel });
  });
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sfx = {
    /** Each frame: the crowd's noise eases back down after a roar. */
    update(dt) {
      hype = Math.max(0, hype - dt * 0.25);
      crowd?.set({ gain: crowdLevel + hype * 0.14, filter: 650 + hype * 500, smooth: 0.15 });
    },
    roar(amount = 1) { hype = Math.min(1.2, hype + amount); },
    whistle() { audio.tone({ freq: 2900, length: 0.42, gain: 0.09, type: 'sine', vibrato: 60 }); audio.tone({ freq: 3100, length: 0.42, gain: 0.05, type: 'sine', vibrato: 55 }); },
    /** "Set… hut!" as two barked tones. */
    hut(word = 0) { audio.tone({ freq: word ? 210 : 180, to: word ? 150 : 170, length: word ? 0.12 : 0.18, gain: 0.16, type: 'sawtooth' }); },
    snap() { audio.burst({ length: 0.04, type: 'lowpass', freq: 500, gain: 0.25 }); },
    /** Plating on plating. */
    clank(power = 1) {
      audio.burst({ length: 0.05, type: 'bandpass', freq: rnd(1500, 2600), q: 6, gain: 0.22 * power });
      audio.tone({ freq: rnd(380, 520), to: 260, length: 0.16, gain: 0.08 * power, type: 'square' });
      audio.burst({ length: 0.08, type: 'lowpass', freq: 300, gain: 0.3 * power });
    },
    kick() { audio.burst({ length: 0.05, type: 'lowpass', freq: 420, gain: 0.6 }); audio.tone({ freq: 120, to: 60, length: 0.12, gain: 0.35, type: 'sine' }); },
    throw() { audio.burst({ length: 0.16, type: 'bandpass', freq: 900, sweep: 1800, q: 1.4, gain: 0.12 }); },
    catch() { audio.burst({ length: 0.04, type: 'bandpass', freq: 1200, q: 2, gain: 0.3 }); },
    drop() { audio.burst({ length: 0.06, type: 'lowpass', freq: 600, gain: 0.25 }); audio.tone({ freq: 300, to: 200, length: 0.08, gain: 0.08, type: 'triangle' }); },
    horn() { audio.tone({ freq: 233, length: 1.1, gain: 0.12, type: 'sawtooth' }); audio.tone({ freq: 294, length: 1.1, gain: 0.09, type: 'sawtooth' }); audio.tone({ freq: 349, length: 1.1, gain: 0.07, type: 'sawtooth' }); },
    /** The organ's "charge!" */
    charge() { audio.jingle([67, 72, 76, 79, 76, 79], { step: 0.11, gain: 0.08, length: 0.2, type: 'square' }); },
    good() { audio.jingle([72, 76, 79, 84], { step: 0.08, gain: 0.09, length: 0.22, type: 'triangle' }); },
    bad() { audio.jingle([64, 60, 55], { step: 0.12, gain: 0.08, length: 0.3, type: 'triangle' }); },
    click() { audio.tone({ freq: 1200, length: 0.025, gain: 0.06, type: 'square' }); },
    unlock() { audio.jingle([79, 83, 86, 91], { step: 0.08, gain: 0.1, length: 0.2, type: 'triangle' }); },
    final(won) { audio.jingle(won ? [67, 72, 76, 79, 84] : [67, 64, 60], { step: 0.14, gain: 0.11, length: 0.35, type: 'triangle' }); },
  };
  return sfx;
}
