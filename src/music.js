/**
 * The music, the way a football broadcast does it: the game's own theme in the menus (broadcast.js: brass, timpani,
 * strings and a marching snare), and in the game itself no band at all, only the crowd and the stadium's stingers
 * (sfx.js).
 */
import { createAudio } from 'madness-classics/audio';
import { createBroadcast } from './broadcast.js';

export { TEMPO } from './broadcast.js';

export function createMusic(settings) {
  let band = null, want = 'menu';
  const audio = createAudio({
    storageKey: 'rofl.muted', glue: true, volume: { music: settings.music, sfx: settings.sfx },
    onWake(a) { band = createBroadcast(a.ctx, a.music); apply(); },
  });
  function apply() {
    if (!band) return;
    if (want === 'menu' && !band.playing) band.start();
    else if (want !== 'menu' && band.playing) band.stop();
  }
  for (const event of ['pointerdown', 'keydown']) addEventListener(event, () => audio.wake(), { passive: true });
  return {
    audio,
    get band() { return band; },
    /** 'menu' plays the theme; 'game' leaves the stadium to the crowd. */
    scene(name) { want = name; apply(); },
  };
}
