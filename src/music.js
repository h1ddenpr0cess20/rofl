/**
 * The music, the way a football broadcast does it: a stadium anthem in the menus (rock drums under a brass section,
 * a trumpet with the tune, the guitars in on the choruses), and in the game itself no band at all, only the crowd and
 * the stadium's stingers (sfx.js). The band is the engine's, with the brass and the trumpet (band.rocknroller-ii).
 */
import { createAudio } from 'madness-engine/audio';
import { createBand } from 'madness-engine/music/band.rocknroller-ii';

export const TEMPO = 128;

/**
 * The anthem, in D major: I, IV, vi, V, two bars each. The tune is a fanfare on the major pentatonic, the riff in
 * [sixteenth, scale degree, length] over two bars: a pickup on the fifth, up to the octave, and down by steps.
 */
export const ANTHEM = Object.freeze({
  key: 38, scale: 'major', prog: [0, 0, 5, 5, 9, 9, 7, 7],
  drums: 'drive', rhythm: 'brass', strum: 'stabs', bass: 'drive', tone: 'electric', guitars: true, pad: true,
  riff: [[0, 3, 2], [2, 3, 1], [3, 3, 1], [4, 5, 4], [8, 6, 2], [10, 5, 2], [12, 7, 4],
    [16, 6, 2], [18, 5, 2], [20, 3, 4], [24, 4, 2], [26, 5, 2], [28, 5, 4]],
  lead: 'trumpet', gain: 0.95,
});

export function createMusic(settings) {
  let band = null, want = 'menu';
  const audio = createAudio({
    storageKey: 'rofl.muted', glue: true, volume: { music: settings.music, sfx: settings.sfx },
    onWake(a) { band = createBand(a.ctx, a.music, a.noise); apply(); },
  });
  function apply() {
    if (!band) return;
    if (want === 'menu' && !band.playing) band.start(ANTHEM, TEMPO);
    else if (want !== 'menu' && band.playing) band.stop();
  }
  for (const event of ['pointerdown', 'keydown']) addEventListener(event, () => audio.wake(), { passive: true });
  return {
    audio,
    get band() { return band; },
    /** 'menu' plays the anthem; 'game' leaves the stadium to the crowd. */
    scene(name) { want = name; apply(); },
  };
}
