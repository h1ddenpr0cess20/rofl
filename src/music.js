/** The music: the engine's band in the stadium's speakers once the sound wakes. */
import { createAudio } from 'madness-engine/audio';
import { createBand, THEMES } from 'madness-engine/music/band';

export const TEMPO = 124;

export function createMusic(settings) {
  let band = null;
  const audio = createAudio({
    storageKey: 'rofl.muted', glue: true, volume: { music: settings.music, sfx: settings.sfx },
    onWake(a) { band = createBand(a.ctx, a.music, a.noise); band.start(THEMES.festival, TEMPO); },
  });
  for (const event of ['pointerdown', 'keydown']) addEventListener(event, () => audio.wake(), { passive: true });
  return { audio, get band() { return band; } };
}
