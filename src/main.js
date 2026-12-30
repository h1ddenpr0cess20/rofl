/**
 * ROFL, the Robot Football League, on the Madness engine. This file wires the parts together: the stadium
 * (stadium.js), the robots (squad.js), the ball (ballview.js), the camera (director.js), the game (game.js, which runs
 * the rules and the plays), the menus and the HUD (ui.js), the season (league.js) and what you have earned
 * (progress.js). Behind the title menu, two computer teams play each other.
 */
import * as GFX from 'madness-engine/gfx';
import { createStage } from 'madness-engine/stage';
import { paintRoom } from 'madness-classics/textures/rooms/venue';
import { paintSky } from 'madness-classics/textures/skies/skyline';
import { createStadium } from './stadium.js';
import { createSquad } from './squad.js';
import { createBallView } from './ballview.js';
import { createDirector } from './director.js';
import { createSfx } from './sfx.js';
import { createMusic } from './music.js';
import { createUI } from './ui.js';
import { createInput } from './input.js';
import { createGame } from './game.js';
import { createSave, LOCKER, addGame, describe, finishFor } from './progress.js';
import { TEAMS, teamById } from './teams.js';
import { toWorld } from './field.js';
import { createSeason, userGame, record, finishWeek, quickGame } from './league.js';

const save = createSave();
const params = new URLSearchParams(location.search);

const loading = document.createElement('div');
loading.id = 'loading';
loading.innerHTML = '<div><b>ROFL</b><span>Bolting on the pads…</span></div>';
document.body.append(loading);

const stage = await createStage(document.getElementById('game'), {
  room: paintRoom({ colors: ['#fff6dc', '#39d0ff', '#ffd23a', '#fff6dc'], ceiling: '#0a0d18', strips: true }),
  sky: paintSky({ sky: ['#02030a', '#050914', '#0b1228', '#16204a', '#2a2f5a'], stars: true, skyline: null, cloudy: false }),
  label: 'rofl', lens: { distance: 1, fov: 46 },
  pixelRatio: params.has('lowres') ? 1 : 1.5, shadowSize: params.has('lowres') ? 1024 : 2048,
  depth: { far: 500 },
  lights: {
    hemisphere: { sky: '#9aa6d0', ground: '#2a4a2a', intensity: 0.9 },
    key: { color: '#fff6e8', intensity: 1.7, from: new GFX.Vector3(0.25, 1, 0.35).normalize() },
    fill: { color: '#c8d4ff', intensity: 0.35 },
  },
});
const { scene } = stage;

const music = createMusic(save.data.settings);
const sfx = createSfx(music.audio);
const stadium = createStadium(GFX, scene);
const squad = createSquad(GFX, scene, { detail: params.has('lowres') ? 0.4 : 0.6, camera: stage.camera });
const ballView = createBallView(GFX, scene);
ballView.restyle(save.data.loadout.ball);
const director = createDirector(GFX, stage);
director.view = save.data.settings.camera;

// Where field spot (x, y), h meters up, is on the screen (for the markers over heads).
const v3 = new GFX.Vector3();
const project = (x, y, h) => {
  const [wx, , wz] = toWorld(x, y);
  v3.set(wx, h, wz).project(stage.camera);
  if (v3.z > 1) return null;
  const r = stage.renderer.domElement.getBoundingClientRect();
  return [(v3.x * 0.5 + 0.5) * r.width + r.left, (-v3.y * 0.5 + 0.5) * r.height + r.top];
};

const ctx = { GFX, stage, scene, save, sfx, stadium, squad, ballView, director };
let game = null;
const S = () => save.data;

// ——— the menus' handlers
const handlers = {
  onClick: () => sfx.click(),
  onMute: () => ui.setMuted(music.audio.toggleMute()),
  onPause: () => pause(),
  onResume: () => { ui.go(null); game.pause(false); },
  onTimeout: () => game.timeout(),
  onQuit: () => { game.quit(); ui.go('title'); music.scene('menu'); demo(); },
  onStick: (x, y, on) => input.stick(x, y, on),
  onPress: (name) => input.press(name),
  onPage(page, args) {
    if (page === 'locker') { save.markSeen(); showcase(args.tab ?? 'ball'); } else if (inMenus()) showcase(null);
  },
  onExhibition({ mine, theirs, home }) {
    const a = teamById(mine), b = teamById(theirs);
    play({ teams: home ? [a, b] : [b, a], user: home ? 0 : 1, mode: 'exhibition' });
  },
  onPractice({ mine, side, spot, call }) {
    const a = teamById(mine), b = TEAMS.find((t) => t.id !== mine);
    play({ teams: [a, b], user: 0, mode: 'practice', practice: { side, spot, call } });
  },
  // Back to the practice setup from the pause menu (the same practice, set up again).
  onPracticeSetup() { game.quit(); ui.go('practice'); music.scene('menu'); demo(); },
  practicing: () => game.practicing,
  onNewSeason(team, next = false) {
    const year = next && S().season ? S().season.year + 1 : 1;
    if (next && S().season?.champion) S().stats.seasons++;
    S().season = { ...createSeason(team), year };
    save.save();
    ui.go('season');
  },
  onSeasonGame() {
    const s = S().season, g = userGame(s);
    if (!g) return;
    const home = teamById(g.home), away = teamById(g.away);
    play({ teams: [home, away], user: g.home === s.user ? 0 : 1, mode: 'season', playoff: !!s.playoffs });
  },
  onSimGame() {
    const s = S().season, g = userGame(s);
    if (g) record(s, g, quickGame(g.home, g.away, Math.random, !!s.playoffs));
    finishWeek(s);
    // Out of it: play the rest out.
    while (!s.champion && !userGame(s)) finishWeek(s);
    save.save();
    ui.go('season');
  },
  onBall(change) { Object.assign(S().loadout.ball, change); save.save(); ballView.restyle(S().loadout.ball); },
  onPick(slot, value) {
    S().loadout[slot] = value; save.save();
    if (slot === 'uniform' || slot === 'dance') showcase(slot);
  },
  onSetting(key, v) {
    S().settings[key] = v; save.save();
    if (key === 'music' || key === 'sfx') music.audio.setVolume(key, v);
    if (key === 'camera') director.view = v;
    if (key === 'hints') ui.hint('');
  },
  onReset() { save.reset(); },
  onFinalDone() { afterFinal(); },
  // The controller's back button on a page with no Back of its own: the pause menu goes back to the game.
  onBack() { if (ui.page === 'pause') handlers.onResume(); },
};
const ui = createUI(document.getElementById('ui'), { save, handlers, project });
ctx.ui = ui;
const input = createInput({
  pause: () => pause(),
  mute: () => handlers.onMute(),
  timeout: () => game?.timeout(),
  blocked: () => ui.modalOpen,
  // Esc in a menu: the keys are in use there, so the page it goes back to opens highlighted.
  menuKey: () => { if (ui.modalOpen) ui.menu.show(); },
  connected: (family) => ui.toast(`Controller connected${family === 'playstation' ? ' (PlayStation)' : family === 'nintendo' ? ' (Nintendo)' : family === 'xbox' ? ' (Xbox)' : ''}. See How to Play for the buttons.`),
});
ctx.input = input;
game = createGame(ctx);
ui.setMuted(music.audio.muted);

const inMenus = () => game.G.mode === 'demo' || game.phase === 'idle';
function pause() {
  if (inMenus() || game.phase === 'over') { if (ui.page && ui.page !== 'title' && ui.page !== 'final') ui.go(ui.page === 'pause' ? null : 'title'); return; }
  if (ui.page === 'pause') { handlers.onResume(); return; }
  if (ui.page) return;
  game.pause(true);
  ui.go('pause');
}

// ——— the demo: two computer teams behind the menus
function demo() {
  const a = TEAMS[Math.floor(Math.random() * TEAMS.length)];
  let b = TEAMS[Math.floor(Math.random() * TEAMS.length)];
  if (b === a) b = TEAMS[(TEAMS.indexOf(a) + 3) % TEAMS.length];
  game.start({ teams: [a, b], user: null, mode: 'demo' });
  ui.hud(false);
  director.mode = 'menu';
}
game.onFinal = () => {
  if (game.G.mode === 'demo') { setTimeout(() => { if (game.G.mode === 'demo') demo(); }, 1500); return; }
  finishedGame();
};

/** The locker's "show me": the demo stops, and the camera comes down on a robot in your uniform, the ball beside him. */
let shown = null;
function showcase(tab) {
  const was = shown;
  shown = tab;
  if (!tab) {
    if (was) { game.pause(false); game.redress(); ballView.show(true); director.mode = 'menu'; }
    return;
  }
  game.pause(true);
  director.mode = tab === 'ball' ? 'lockerBall' : 'locker';
}
function showcaseTick(dt, time) {
  const v = squad.O.QB, lo = S().loadout, team = teamById(S().team);
  for (const r of squad.all) r.bot.group.visible = r === v;
  squad.referee.hide();
  squad.dress('O', team, finishFor(team, lo.uniform));
  v.bot.group.position.set(0, 0, 0);
  v.bot.group.rotation.y = 0.35;
  v.bot.pose(shown === 'dance' ? { clip: 'dance', time, dance: lo.dance } : { clip: 'idle', time });
  // The ball turns beside him on its own tab only.
  ballView.show(shown === 'ball');
  ballView.holder.position.set(0.95, 1.35, 0.7);
  ballView.holder.rotation.set(0.3, time * 0.8, 0.2);
  ui.markers([]);
}

// ——— a game of the player's
let current = null;
function play({ teams, user, mode, playoff = false, practice = null }) {
  current = { teams, user, mode };
  music.scene('game');
  ui.go(null);
  shown = null;
  game.start({ teams, user, mode, playoff, practice });
}

let finalInfo = null;
function finishedGame() {
  const g = game.match, user = current.user;
  const margin = g.score[user] - g.score[1 - user];
  const box = { ...g.box[user], sacksMade: g.box[user].sacks, intsMade: g.box[1 - user].ints, points: g.score[user] };
  const before = new Set(save.newItems());
  let seasonNote = null, title = false;
  if (current.mode === 'season') {
    const s = S().season, sg = userGame(s);
    if (sg) {
      record(s, sg, [g.score[0], g.score[1]]);
      const wasFinal = s.playoffs && s.playoffs.round.length === 1;
      finishWeek(s);
      if (wasFinal && s.champion === s.user) { title = true; seasonNote = 'Gear Bowl champions!'; }
      else if (s.playoffs && !userGame(s) && !s.champion) seasonNote = 'Your season is over.';
    }
  }
  S().stats = addGame(S().stats, { box, margin, title });
  save.save();
  const fresh = save.newItems().filter((k) => !before.has(k)).map((k) => {
    const [slot, id] = k.split(':');
    const item = LOCKER[slot].find((x) => x.id === id);
    return `${item.name} (${slot}): ${describe(item.req).toLowerCase()}`;
  });
  for (const f of fresh) { ui.toast(`Unlocked: ${f}`); sfx.unlock(); }
  finalInfo = { g, user, fresh, seasonNote };
  ui.go('final', finalInfo);
}
function afterFinal() {
  const mode = current?.mode;
  current = null;
  music.scene('menu');
  game.quit();
  ui.go(mode === 'season' ? 'season' : 'title');
  demo();
}

// ——— the frame
let time = 0, started = false;
/** A menu open: the controller and the arrow keys move its highlight, press it and go back; Start pauses and resumes. */
function menus(dt) {
  const { step, pressed } = input.menu(dt);
  // (A controller can start the sound too, where the browser lets it.)
  if (pressed.length) music.audio.wake();
  if (step) ui.menu.step(step[0], step[1]);
  for (const b of pressed) {
    if (b === 'south') ui.menu.press();
    else if (b === 'east') ui.menu.back();
    else if (b === 'start') pause();
  }
}

let device = '';
function tick(dt) {
  dt = Math.min(dt, 1 / 20);
  time += dt;
  if (ui.modalOpen) menus(dt);
  // The buttons on screen are named for what the player is using.
  const now = `${input.device}:${input.family}`;
  if (now !== device) { device = now; ui.setDevice(input.device, input.family); game.refreshHint(); }
  if (shown) showcaseTick(dt, time);
  else game.update(dt, time);
  director.update(dt);
  stage.shake = Math.max(0, stage.shake - dt * 0.15);
  if (!started) { started = true; loading.classList.add('gone'); setTimeout(() => loading.remove(), 800); }
}
const stopLoop = stage.run(tick);
demo();
director.cut();
ui.go('title');

/** For the console and for tests. */
globalThis.rofl = {
  ctx, game, ui, tick, save,
  stop: stopLoop,
  advance(seconds, dt = 1 / 60) { for (let t = 0; t < seconds; t += dt) tick(dt); },
  draw() { stage.look(); stage.render(); },
  play: (o) => play(o),
};
