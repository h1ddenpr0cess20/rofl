/**
 * The robots on the field: eight in the standard build (whoever has the ball plays them) and eight in the heavy,
 * armored build (the defense; on a kickoff, the kicking team). Each is dressed in its team's finish when the ball
 * changes hands, put where the play says its player is, turned the way he faces, and posed by what he is doing:
 * set at the line, running, blocking, throwing, diving, down, celebrating.
 *
 * Posing a robot costs about as much as drawing it, so not all sixteen are posed every frame: the ball carrier and the
 * player's own man are, and the rest take turns within a budget.
 */
import { createRobot } from 'madness-engine/people/robot';
import { OFFENSE, DEFENSE, LINE, DLINE } from './roster.js';
import { toWorld } from './field.js';

const BUDGET = 6; // robots posed a frame besides the ones that always are

export function createSquad(GFX, scene, { detail = 0.6 } = {}) {
  const make = (build, pos) => {
    const bot = createRobot(GFX, { build, detail });
    bot.group.traverse?.((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(bot.group);
    return { bot, pos, build, clip: null, t: 0, phase: Math.random() * 10, last: 0, team: -1, unit: build === 'heavy' ? 'D' : 'O', face: 0, posedAt: -1, seed: Math.random() * 10 };
  };
  const O = Object.fromEntries(OFFENSE.map((p) => [p, make('standard', p)]));
  const D = Object.fromEntries(DEFENSE.map((p) => [p, make('heavy', p)]));
  const all = [...Object.values(O), ...Object.values(D)];
  const dressed = { O: null, D: null };
  let turn = 0;

  // The player's man: a ring on the turf under him, as the broadcast games mark him, and a fainter one that pulses.
  const ringMat = new GFX.MeshBasicMaterial({ color: '#39d0ff', transparent: true, opacity: 0.85, depthWrite: false });
  const pulseMat = new GFX.MeshBasicMaterial({ color: '#39d0ff', transparent: true, opacity: 0.4, depthWrite: false });
  const ring = new GFX.Group();
  // (A torus pressed flat: the engine has no ring.)
  const flat = (geo, mat) => { const m = new GFX.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.scale.z = 0.15; m.renderOrder = 2; ring.add(m); return m; };
  flat(new GFX.TorusGeometry(0.68, 0.06, 4, 48), ringMat);
  const pulse = flat(new GFX.TorusGeometry(0.83, 0.03, 4, 48), pulseMat);
  ring.position.y = 0.025;
  ring.visible = false;
  scene.add(ring);

  /** Dresses unit `unit` ('O' or 'D') in `team`'s finish (teams.js), or a finish given in full. */
  function dress(unit, team, finish = team.finish) {
    const set = unit === 'O' ? O : D;
    const key = team.id + JSON.stringify(finish);
    if (dressed[unit] === key) return;
    dressed[unit] = key;
    for (const v of Object.values(set)) {
      const b = v.bot;
      if (finish.shell === 'metal') b.setShell('metal', { metal: finish.metal });
      else if (finish.shell === 'wood') b.setShell('wood', { wood: finish.wood });
      else b.setShell('resin', { color: finish.color });
      b.setTrim(finish.trim); b.setFrame(finish.frame); b.setAccent(finish.accent);
    }
  }

  const viewOf = (p) => (p.unit === 'O' ? O : D)[p.pos];

  /** What player `p` in `play` is doing, as a clip: { clip, t?, speed?, style? }. */
  function action(p, play, after) {
    const speed = Math.hypot(p.vx, p.vy);
    if (after?.celebrate?.has(p.id)) return { clip: 'dance', dance: after.dance ?? 'robot', loop: true };
    if (after?.mourn?.has(p.id)) return { clip: 'idle', loop: true };
    if (p.down > 0 || p.act === 'tackled') return { clip: 'ko', t: Math.min(1, (p.downT ?? 0) / 0.9) };
    if (p.act === 'dive') return { clip: 'leap', t: Math.min(1, p.actT / 0.7) };
    if (p.act === 'jump') return { clip: 'jump', t: Math.min(1, p.actT / 0.7) };
    if (p.act === 'throw') return { clip: 'cast', t: Math.min(1, 0.25 + p.actT / 0.55) };
    if (p.act === 'kick') return { clip: 'attack', t: Math.min(1, p.actT / 0.7), style: 'front-kick' };
    if (p.act === 'stiff') return { clip: 'attack', t: Math.min(1, p.actT / 0.5), style: 'palm' };
    if (p.act === 'kneel') return { clip: 'bow', t: Math.min(0.5, p.actT) };
    if (p.eng) return { clip: 'attack', t: 0.35 + 0.15 * Math.sin(play.t * 7 + p.x), style: 'palm' };
    if (play.t <= 0 && !play.done) {
      if (LINE.includes(p.pos) || DLINE.includes(p.pos) || (play.kind !== 'kickoff' && p.pos === 'MLB')) return { clip: 'stance', stance: 'horse', loop: true };
      return { clip: 'idle', loop: true };
    }
    if (speed > 4.2) return { clip: 'run', speed: speed / 8, loop: true };
    if (speed > 0.5) return { clip: 'walk', speed: Math.max(0.6, speed / 2.2), loop: true };
    return { clip: 'idle', loop: true };
  }

  /**
   * Puts the robots where `play` (sim/play.js) has its players. `focus` are ids posed every frame (the carrier, the
   * player's man). `after`: { celebrate: Set of ids, dance } once the whistle has gone.
   */
  function sync(play, dt, time, { focus = [], after = null, me = null } = {}) {
    const mine = me ? play.byId.get(me) : null;
    ring.visible = !!mine && !after;
    if (mine) {
      const [x, , z] = toWorld(mine.x, mine.y);
      ring.position.x = x; ring.position.z = z;
      const k = (time * 1.6) % 1;
      pulse.scale.set(1 + k * 0.45, 1 + k * 0.45, 0.15);
      pulseMat.opacity = 0.45 * (1 - k);
      ringMat.color.set(mine.team === play.off ? '#39d0ff' : '#ffd23a');
      pulseMat.color.copy(ringMat.color);
    }
    const seen = new Set();
    for (const p of play.players) {
      const v = viewOf(p);
      if (!v) continue;
      seen.add(v);
      v.bot.group.visible = true;
      const [x, , z] = toWorld(p.x, p.y);
      v.bot.group.position.set(x, 0, z);
      // Field facing (0 = toward +y) to world yaw: the robot's front is +z; field +y is world −z.
      v.bot.group.rotation.y = Math.PI - p.face;
      if (p.down > 0) p.downT = (p.downT ?? 0) + dt; else p.downT = 0;
      v.want = action(p, play, after);
      v.phase += dt;
    }
    for (const v of all) if (!seen.has(v)) v.bot.group.visible = false;

    // Pose: the focus every frame; the rest by turns, those that changed clip first.
    const must = new Set(focus.map((id) => play.byId.get(id)).filter(Boolean).map(viewOf));
    const list = [...seen];
    let budget = BUDGET;
    for (const v of list) if (must.has(v) || v.want.clip !== v.clip) pose(v, time);
    for (let i = 0; i < list.length && budget > 0; i++) {
      const v = list[(turn + i) % list.length];
      if (v.posedAt === time) continue;
      pose(v, time); budget--;
    }
    turn = (turn + BUDGET) % Math.max(1, list.length);
  }

  function pose(v, time) {
    const w = v.want;
    if (w.style !== v.style || w.stance !== v.stanceName) {
      v.bot.setStyle({ attack: w.style ?? 'cross', stance: w.stance ?? 'boxing', heavy: v.build === 'heavy' ? 0.4 : 0 });
      v.style = w.style; v.stanceName = w.stance;
    }
    v.clip = w.clip;
    v.bot.pose({ clip: w.clip, t: w.t ?? 0, time: v.phase + v.seed, speed: w.speed ?? 1, dance: w.dance, stance: w.stance });
    v.posedAt = time;
  }

  /** Stands everyone still in a pose (the menus behind). */
  function hide() { for (const v of all) v.bot.group.visible = false; ring.visible = false; }

  return { O, D, all, dress, sync, hide, viewOf };
}
