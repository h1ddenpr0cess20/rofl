/**
 * One play, from the snap to the whistle: sixteen players and the ball, in field yards and seconds (field.js). No
 * drawing here: the game draws what this says, and the tests and the league run whole games on it alone.
 *
 *     const play = createPlay({ kind: 'scrimmage', rosters, off: 0, dir: 1, los: 25, offCall, defCall, user: 0 });
 *     while (!play.done) play.step(1 / 60, input);   // input: { move: [x, y], sprint, action }
 *     play.result                                     // what happened, for the rules (rules.js)
 *
 * Who is who: each player's `id` is his team (0 or 1), his unit ('O' the standard robots, 'D' the heavy ones) and his
 * position: '0O:QB'. The team with the ball at the snap plays its O unit; on a kickoff the kicking team plays its D.
 */
import { FIELD, toField, inBounds } from '../field.js';
import { OFFENSE, DEFENSE, LINE, DLINE } from '../roster.js';
import { FORMATIONS, routeOf, routePoints, underCenter } from '../playbook.js';
import { EVEN } from './difficulty.js';
import { RADIUS, accelerate, ahead, dist, drive, halt, integrate, intercept, len, steer } from './body.js';

const SNAP_TIME = 0.32; // the shotgun snap's flight
const TOUCHBACK = { kickoff: 25, punt: 20, int: 20 };

/** A gaussian-ish number, mean 0, sd about 1, from `rnd`. */
const gauss = (rnd) => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.7071; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const USER_PUSH = 1.7, USER_CUT = 2.6, USER_STOP = 2.6; // how much more the player's own man accelerates (body.js `accelerate`)

/**
 * @param {object} o
 * @param {'scrimmage'|'kickoff'|'punt'|'fieldGoal'|'kneel'|'spike'} o.kind
 * @param {Array} o.rosters   both teams' rosters (roster.js rosterOf), by team index
 * @param {number} o.off      the team with the ball (or kicking off)
 * @param {number} o.dir      the way that team goes, +1 or −1
 * @param {number} o.los      the line of scrimmage, field y
 * @param {number} [o.ballX]  the ball across the field (on a hash)
 * @param {object} [o.offCall], [o.defCall]   the plays (playbook.js)
 * @param {number|null} [o.user]  the team the player controls, or null
 * @param {string} [o.userPos]    on defense, the position he starts on
 * @param {object} [o.diff]   difficulty.js
 * @param {object} [o.kickInput]  the player's kick: { power 0..1, aim −1..1 }
 * @param {Function} [o.rnd]
 */
export function createPlay(o) {
  const rnd = o.rnd ?? Math.random;
  const diff = o.diff ?? EVEN;
  const kind = o.kind ?? 'scrimmage';
  const off = o.off, def = 1 - off, dir = o.dir, los = o.los, ballX = o.ballX ?? 0;
  const offCall = o.offCall ?? null, defCall = o.defCall ?? null;
  const user = o.user ?? null;
  const goalOf = (team) => (team === off ? dir : -dir);
  const isCpu = (team) => user === null || team !== user;

  const play = {
    kind, t: 0, done: false, result: null, events: [], off, def, dir, los, ballX, offCall, defCall, user,
    players: [], byId: new Map(), ball: null, eng: [], controlled: null, turbo: 1, flags: {},
  };
  const emit = (type, data = {}) => play.events.push({ type, t: play.t, ...data });

  // ——— the players
  const unitFor = (team) => (kind === 'kickoff' ? (team === off ? 'D' : 'O') : team === off ? 'O' : 'D');
  function addPlayer(team, pos, at) {
    const unit = unitFor(team);
    const a = { ...o.rosters[team][unit][pos] };
    // The computer's speed, by the difficulty.
    if (user !== null && team !== user) { a.spd *= diff.cpuSpeed; a.acc *= diff.cpuSpeed; }
    const [x, y] = at;
    const p = {
      id: `${team}${unit}:${pos}`, team, unit, pos, a, x, y, vx: 0, vy: 0, face: team === off ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI : 0,
      r: RADIUS * (unit === 'D' ? 1.12 : pos === 'C' || pos === 'LG' || pos === 'RG' ? 1.1 : 1),
      job: null, route: null, ri: 0, eng: null, stun: 0, down: 0, slow: 0, react: 0, tackleCool: 0, hist: [],
      anim: 'stance', act: null, actT: 0, target: null, faceLock: false, lag: 0.12 + rnd() * 0.14,
    };
    // Nobody is quite the same twice: a step quicker or slower today.
    p.a.spd *= 1 + gauss(rnd) * 0.025; p.a.acc *= 1 + gauss(rnd) * 0.04;
    play.players.push(p); play.byId.set(p.id, p);
    return p;
  }
  const P = (team, pos) => play.players.find((p) => p.team === team && p.pos === pos);
  const field = (r, d) => toField(r, d, los, dir, ballX);
  const keepIn = ([x, y]) => [clamp(x, -FIELD.half + 0.6, FIELD.half - 0.6), y];

  // ——— the ball
  const ball = play.ball = { mode: 'held', carrier: null, x: ballX, y: los, h: 0.25, air: null, spin: 0, owner: off, thrown: false, kicked: false, from: null };
  const give = (p, how) => {
    ball.mode = 'held'; ball.carrier = p; ball.owner = p.team; ball.air = null; ball.x = p.x; ball.y = p.y;
    if (how === 'handoff' && !play.flags.rusher) play.flags.rusher = p.pos;
    if (how) emit(how, { who: p.id });
  };

  function airBall({ from, to, T, peak, kind: k, target = null, passer = null, h0 = 1.8, h1 = 1.3 }) {
    ball.mode = 'air'; ball.carrier = null;
    ball.air = { x0: from[0], y0: from[1], h0, x1: to[0], y1: to[1], h1, T, t: 0, peak, kind: k, target, passer };
  }

  // ——— the line-up
  if (kind === 'scrimmage' || kind === 'kneel' || kind === 'spike' || kind === 'punt' || kind === 'fieldGoal') lineUpScrimmage();
  else if (kind === 'kickoff') lineUpKickoff();

  function lineUpScrimmage() {
    const fid = kind === 'punt' ? 'punt' : kind === 'fieldGoal' ? 'kick' : kind === 'kneel' ? 'victory' : offCall?.formation ?? 'spread';
    const f = FORMATIONS[fid];
    play.formation = fid;
    for (const pos of OFFENSE) {
      const p = addPlayer(off, pos, keepIn(field(...f[pos])));
      p.align = f[pos];
      p.job = jobFor(pos);
      const rt = offCall ? routeOf(offCall, pos) : null;
      if (rt && kind === 'scrimmage') p.route = routePoints(rt, f[pos]).map(([r, d]) => keepIn(field(r, d)));
      if (rt) p.sit = rt.sit;
    }
    const call = defCall ?? { id: 'cover-3' };
    for (const pos of DEFENSE) {
      const j = kind === 'scrimmage' ? call[pos] ?? { job: 'rush', lane: 0 } : kickJob(pos);
      const at = alignDefender(pos, j, f);
      const p = addPlayer(def, pos, keepIn(field(...at)));
      p.job = { ...j };
      if (p.job.job === 'zone') p.zoneAt = keepIn(field(...j.at));
    }
    // The center has the ball.
    give(P(off, 'C'));
    ball.h = 0.2;
    if (kind === 'scrimmage' && underCenter(fid) && offCall?.id !== 'spike') ball.snapUnder = true;
  }

  function jobFor(pos) {
    if (kind === 'punt') return pos === 'QB' ? { job: 'punter' } : pos === 'X' || pos === 'Z' ? { job: 'gunner' } : { job: 'puntBlock' };
    if (kind === 'fieldGoal') return pos === 'QB' ? { job: 'holder' } : pos === 'Y' ? { job: 'kicker' } : { job: 'fgBlock' };
    if (kind === 'kneel' || kind === 'spike') return { job: 'stand' };
    const a = offCall[pos];
    if (pos === 'QB') return { job: 'qb', drop: (a?.drop ?? [[0, -6]]).map(([r, d]) => keepIn(field(r, d))), path: a?.carry ? a.carry.map(([r, d]) => keepIn(field(r, d))) : undefined };
    if (LINE.includes(pos)) return { job: 'line', scheme: offCall.line, pull: (offCall.line === 'power' || offCall.line === 'counter') && pos === (offCall.pull ?? 'LG') };
    if (a === 'block') return { job: 'block' };
    if (pos === 'RB' && a?.carry) return { job: 'runner', path: a.carry.map(([r, d]) => keepIn(field(r, d))), handoff: a.handoff };
    if (pos === 'RB' && a?.fake) return { job: 'fake', path: a.fake.map(([r, d]) => keepIn(field(r, d))) };
    if (a?.type === 'check') return { job: 'check' };
    if (a?.type === 'screen') return { job: 'screen', wait: a.wait };
    if (a?.type === 'route') return { job: 'route' };
    return { job: 'block' };
  }

  function kickJob(pos) {
    if (kind === 'punt') return pos === 'FS' ? { job: 'returner' } : { job: 'returnBlock' };
    if (kind === 'fieldGoal') return DLINE.includes(pos) || pos === 'MLB' ? { job: 'fgRush' } : { job: 'stand' };
    return { job: 'stand' };
  }

  /** Where a defender lines up, in the play's coordinates, for his job against formation `f`. */
  function alignDefender(pos, j, f) {
    if (kind === 'punt') {
      if (pos === 'FS') return [0, 40 + 8 * o.rosters[off].kick];
      if (DLINE.includes(pos)) return [(DLINE.indexOf(pos) - 1) * 3, 1];
      return { MLB: [0, 6], LCB: [-19, 1], RCB: [19, 1], NB: [6, 8] }[pos];
    }
    if (kind === 'fieldGoal') {
      if (DLINE.includes(pos)) return [(DLINE.indexOf(pos) - 1) * 2.2, 1];
      return { MLB: [0, 3], LCB: [-6, 1.5], RCB: [6, 1.5], NB: [-9, 4], FS: [0, 12] }[pos];
    }
    if (DLINE.includes(pos) && (j.job === 'rush' || j.job === 'spy' || (j.job === 'zone' && DLINE.includes(pos)))) {
      return { LE: [-3.4, 1], DT: [0.5, 1], RE: [3.4, 1] }[pos];
    }
    const over = (who) => f[who] ?? [0, 0];
    const naturally = { LCB: 'X', RCB: 'Z', NB: 'Y', MLB: 'RB', FS: null }[pos];
    if (j.job === 'man') {
      const m = over(j.on);
      const inside = m[0] > 0 ? -0.8 : 0.8;
      const depth = j.press ? 1.3 : j.on === 'RB' ? 5 : 6;
      return [m[0] + inside, depth];
    }
    if (j.job === 'rush') return [j.lane * 2.2, pos === 'NB' ? 3.5 : 4];
    if (j.job === 'fit') return [j.gap * 2, j.depth ?? 4.5];
    if (j.job === 'zone') {
      const deep = j.at[1] >= 14;
      if (pos === 'FS' || pos === 'MLB') return deep ? [j.at[0] * 0.6, 12] : [j.at[0] * 0.6, 5];
      const m = naturally ? over(naturally) : [j.at[0], 0];
      return [m[0] + (m[0] > 0 ? -0.6 : 0.6), deep ? 7.5 : 4];
    }
    return [0, 5];
  }

  function lineUpKickoff() {
    // The kicking team on its own 35 (relative to the way it kicks), the return team spread down the field.
    play.formation = 'kickoff';
    const lanes = [-21, -15, -9, -3.5, 3.5, 9, 15, 21];
    DEFENSE.forEach((pos, i) => {
      const p = addPlayer(off, pos, keepIn(field(lanes[i], -1)));
      p.job = { job: 'cover', lane: lanes[i] };
    });
    const kicker = P(off, 'MLB');
    kicker.x = ballX - 1.5 * dir; kicker.y = los - 7 * dir; kicker.job = { job: 'kickoff' };
    const spots = { RB: [0, 62], X: [-9, 48], Z: [9, 48], Y: [0, 42], QB: [-14, 38], C: [-5, 30], LG: [5, 30], RG: [14, 38] };
    for (const pos of OFFENSE) {
      const p = addPlayer(def, pos, keepIn(field(...spots[pos])));
      p.job = pos === 'RB' ? { job: 'returner' } : { job: 'returnBlock' };
    }
    ball.mode = 'tee'; ball.x = ballX; ball.y = los; ball.h = 0.15; ball.carrier = null;
  }

  // ——— who the player controls
  if (user !== null) {
    if (kind === 'kickoff') play.controlled = user === off ? P(off, 'LCB') : P(def, 'RB');
    else if (kind === 'punt') play.controlled = user === off ? P(off, 'X') : P(def, 'FS');
    else if (user === off) play.controlled = P(off, 'QB');
    else play.controlled = P(def, o.userPos ?? 'MLB');
  }
  const isUser = (p) => p && p === play.controlled;

  /** Hands control to `p` (the player's team only). */
  function control(p) {
    if (user === null || !p || p.team !== user) return;
    play.controlled = p;
  }
  /** Switches to the player's man nearest the ball. */
  function switchToNearest() {
    if (user === null) return;
    const b = ballSpot();
    const mine = play.players.filter((p) => p.team === user && p.down <= 0 && p !== ball.carrier);
    mine.sort((a, c) => len(a.x - b[0], a.y - b[1]) - len(c.x - b[0], c.y - b[1]));
    if (mine[0]) control(mine[0]);
  }
  const ballSpot = () => (ball.mode === 'air' ? [ball.air.x1, ball.air.y1] : [ball.x, ball.y]);

  // ——— pre-play reaction times (how long each takes to read run or pass)
  for (const p of play.players) {
    const base = DLINE.includes(p.pos) ? 0.05 : p.pos === 'MLB' ? 0.2 : 0.32;
    p.react = base + (isCpu(p.team) && user !== null ? diff.react : 0.1) + (1 - (p.a.cov ?? 0.5)) * 0.12 + rnd() * 0.15;
  }

  // ——— blocking
  /** The defenders who come after the passer (or the carrier). */
  const threats = () => play.players.filter((p) => p.team !== ball.owner && p.down <= 0 && p.stun <= 0 && (p.job?.job === 'rush' || p.job?.job === 'fit' || p.job?.job === 'pursue' || p.job?.job === 'fgRush' || DLINE.includes(p.pos)));
  const engagedCount = (d) => play.eng.filter((e) => e.d === d).length;

  function engage(b, d) {
    if (b.eng || d.down > 0 || b.cool > 0) return;
    if (engagedCount(d) >= 2) return;
    const already = play.eng.find((e) => e.d === d);
    const run = play.flags.run || !!ball.carrier && ball.carrier.pos !== 'QB' && ball.carrier.pos !== 'C';
    // Away from the line, in the open field, a block is a moment's shove.
    const open = Math.abs(d.y - los) > 4 || play.flags.caught || kind !== 'scrimmage';
    const jam = kind === 'punt' && !ball.kicked && Math.abs(d.y - los) < 6; // the gunner held up at the line
    const base = jam ? 1.0 : open ? 0.55 : run ? 1.25 : 2.0;
    const ratio = (b.a.str / d.a.str) ** 2;
    let hold = base * ratio * (0.55 + rnd() * 0.9);
    if (already) { hold *= 1.6; already.hold *= 1.4; }
    if (isCpu(d.team) && user !== null) hold *= 1 / Math.max(0.6, diff.cpuTackle);
    const e = { b, d, t: 0, hold };
    b.eng = e; if (!already) d.eng = e;
    play.eng.push(e);
    if (len(b.vx - d.vx, b.vy - d.vy) > 4) emit('pop', { at: [b.x, b.y] });
  }
  function release(e, shed = true) {
    play.eng = play.eng.filter((x) => x !== e);
    if (e.b.eng === e) e.b.eng = null;
    if (e.d.eng === e) e.d.eng = play.eng.find((x) => x.d === e.d) ?? null;
    if (shed) { e.b.cool = 0.9; e.d.shed = 0.6; }
  }

  function stepEngagements(dt, input) {
    for (const e of [...play.eng]) {
      const { b, d } = e;
      if (b.down > 0 || d.down > 0) { release(e, false); continue; }
      e.t += dt;
      // The defender drives for what he is after: the carrier, or the passer.
      const goal = ball.carrier && ball.carrier.team !== d.team ? ball.carrier : P(off, 'QB') ?? b;
      let ux = goal.x - d.x, uy = goal.y - d.y; const ul = len(ux, uy) || 1; ux /= ul; uy /= ul;
      const doubled = play.eng.filter((x) => x.d === d).length;
      const push = d.a.str * (0.85 + 0.3 * Math.sin(e.t * 3 + d.x)) - b.a.str * (doubled > 1 ? 1.6 : 1) * (b.pos === 'RB' || b.pos === 'X' || b.pos === 'Z' || b.pos === 'Y' ? 0.75 : 1);
      const run = play.flags.run;
      const v = clamp(push * 3, -1.6, 1.4) - (run && b.team === off ? 0.5 : 0);
      d.vx = ux * v; d.vy = uy * v;
      b.vx = d.vx; b.vy = d.vy;
      // The blocker keeps himself between the defender and the goal.
      const bx = d.x + ux * (b.r + d.r + 0.08), by = d.y + uy * (b.r + d.r + 0.08);
      b.x += (bx - b.x) * Math.min(1, dt * 10); b.y += (by - b.y) * Math.min(1, dt * 10);
      // A defender the player controls fights harder when he pushes for the ball.
      if (isUser(d) && input?.move && (input.move[0] * ux + input.move[1] * uy) > 0.4) e.t += dt * 1.3;
      // Near the carrier, he gets off the block to make the tackle.
      if (ball.carrier && ball.carrier.team !== d.team && dist(d, ball.carrier) < 1.9) e.t += dt * (2.5 + 4 * d.a.tkl);
      if (e.t > e.hold) { release(e); d.slow = 0; }
    }
  }

  /** Where blocker `b` goes to block defender `d`: between him and what he protects. */
  function blockSpot(b, d, protect) {
    let ux = protect[0] - d.x, uy = protect[1] - d.y; const ul = len(ux, uy) || 1; ux /= ul; uy /= ul;
    return [d.x + ux * (b.r + d.r + 0.1), d.y + uy * (b.r + d.r + 0.1)];
  }

  function chooseBlock(b, candidates, from) {
    let best = null, bd = 1e9;
    for (const d of candidates) {
      if (d.down > 0 || d === ball.carrier) continue;
      const n = engagedCount(d);
      const dd = len(d.x - from[0], d.y - from[1]) + n * 3.5;
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }

  // ——— the snap
  function snap() {
    emit('snap');
    if (kind === 'kickoff') return;
    if (kind === 'kneel') { give(P(off, 'QB')); return; }
    if (kind === 'spike') { give(P(off, 'QB')); return; }
    if (kind === 'punt') { airBall({ from: [ball.x, ball.y], to: [P(off, 'QB').x, P(off, 'QB').y], T: 0.62, peak: 0.4, kind: 'snap', h0: 0.3, h1: 1.1 }); return; }
    if (kind === 'fieldGoal') { airBall({ from: [ball.x, ball.y], to: [P(off, 'QB').x, P(off, 'QB').y], T: 0.4, peak: 0.25, kind: 'snap', h0: 0.3, h1: 0.4 }); return; }
    const qb = P(off, 'QB');
    if (offCall?.sneak) { give(qb); flagRun(); play.flags.rusher = 'QB'; return; }
    if (ball.snapUnder) { give(qb); return; }
    airBall({ from: [ball.x, ball.y], to: [qb.x, qb.y], T: SNAP_TIME, peak: 0.25, kind: 'snap', h0: 0.3, h1: 1.2 });
  }

  // ——— passing
  /** Where a pass to `r` should go, and how long it flies, from the passer at `q`. */
  function leadFor(q, r, arm) {
    const bullet = 17 + 9 * arm;
    let T = 0.5, P0 = [r.x, r.y];
    for (let i = 0; i < 4; i++) {
      // A receiver is led along the rest of his route (one sitting down is thrown at); anyone else, as he runs.
      const [x, y] = r.route && r.job.job === 'route' ? alongRoute(r, T) : ahead(r, T * 0.92);
      P0 = keepIn([x, y]);
      const d = len(P0[0] - q.x, P0[1] - q.y);
      T = d / bullet + (d > 22 ? (d - 22) * 0.02 : 0) + 0.12;
    }
    return { to: P0, T, d: len(P0[0] - q.x, P0[1] - q.y) };
  }

  /** Where receiver `r` will be in `t` seconds, running the rest of his route at speed. */
  function alongRoute(r, t) {
    let x = r.x, y = r.y, left = Math.max(len(r.vx, r.vy), r.a.spd * 0.8) * t;
    for (let i = r.ri; i < r.route.length && left > 0; i++) {
      const [tx, ty] = r.route[i], d = len(tx - x, ty - y);
      if (d >= left) return [x + (tx - x) * (left / d), y + (ty - y) * (left / d)];
      // He slows into a sharp break (followPath), which costs him ground.
      const f = exitFactor(r, x, y, tx, ty, r.route[i + 1], i === r.route.length - 1);
      x = tx; y = ty; left -= d + (1 - f) * 1.8;
    }
    if (r.sit || left <= 0) return [x, y];
    const a = r.route[r.route.length - 1], b = r.route[r.route.length - 2] ?? [r.x, r.y];
    const ux = a[0] - b[0], uy = a[1] - b[1], l = len(ux, uy) || 1;
    return [x + (ux / l) * left, y + (uy / l) * left];
  }

  /** How open `r` is for a throw from `q` now: how far the nearest defender would still be from the catch, in yards. */
  function openness(q, r) {
    const { to, T } = leadFor(q, r, q.a.arm);
    let worst = 9;
    for (const d of play.players) {
      if (d.team === r.team || d.down > 0) continue;
      const reach = Math.max(0, len(d.x - to[0], d.y - to[1]) - d.a.spd * T * 0.75 - (d.eng ? -2 : 0));
      worst = Math.min(worst, reach);
    }
    // Too short to matter is less open (a throw for a loss); out of bounds is not open.
    if (!inBounds(to[0])) return -1;
    return worst;
  }

  function throwTo(q, r) {
    if (ball.carrier !== q || ball.thrown) return false;
    // Past the line he cannot throw it.
    if ((q.y - los) * dir > 0.4) return false;
    const pressure = threats().some((d) => !d.eng && dist(d, q) < 2.4);
    const armF = q.a.arm * (isCpu(q.team) && user !== null ? diff.cpuArm : 1);
    const lead = leadFor(q, r, q.a.arm);
    const sd = lead.d * (0.024 + 0.05 * (1 - armF)) * (pressure ? 1.7 : 1) * (len(q.vx, q.vy) > 3 ? 1.35 : 1) + 0.15;
    const to = [lead.to[0] + gauss(rnd) * sd * 0.8, lead.to[1] + gauss(rnd) * sd];
    const peak = lead.d < 12 ? 0.4 : Math.min(9, 0.6 + (lead.d - 12) * 0.22);
    airBall({ from: [q.x, q.y], to, T: lead.T, peak, kind: 'pass', target: r, passer: q });
    ball.thrown = true; play.flags.pass = true;
    q.act = 'throw'; q.actT = 0;
    emit('throw', { from: q.id, to: r.id, air: lead.d });
    play.stats.pass = { passer: q.pos, target: r.pos, team: q.team, att: 1 };
    // The target runs for the ball; the player takes him over.
    r.chasing = true;
    if (!isCpu(r.team)) control(r);
    return true;
  }

  function throwAway(q) {
    if (ball.carrier !== q || ball.thrown) return;
    const side = q.x >= 0 ? 1 : -1;
    airBall({ from: [q.x, q.y], to: [side * (FIELD.half + 4), q.y + dir * 8], T: 1.1, peak: 2, kind: 'pass', target: null, passer: q });
    ball.thrown = true; play.flags.pass = true; play.flags.throwAway = true;
    q.act = 'throw'; q.actT = 0;
    emit('throw', { from: q.id, to: null, air: 0 });
    play.stats.pass = { passer: q.pos, target: null, team: q.team, att: 1 };
  }

  // ——— the ball in the air arrives
  function arrive() {
    const a = ball.air;
    const at = [a.x1, a.y1];
    if (a.kind === 'snap') {
      give(P(off, 'QB'), null);
      return;
    }
    if (a.kind === 'pitch') { give(a.target, 'handoff'); flagRun(); return; }
    if (a.kind === 'punt' || a.kind === 'kickoff') { kickLands(); return; }
    if (a.kind === 'fg') { fgEnds(); return; }
    // A pass: whoever is there contests it.
    const near = (team) => play.players.filter((p) => p.team === team && p.down <= 0 && p.stun <= 0)
      .map((p) => ({ p, d: len(p.x - at[0], p.y - at[1]) })).filter((x) => x.d < 1.7).sort((x, y) => x.d - y.d);
    const offs = near(a.passer.team), defs = near(1 - a.passer.team);
    const rec = offs[0], dfd = defs[0];
    const contest = dfd ? clamp((1.7 - dfd.d) / 1.7, 0, 1) * (dfd.p.a.cov ?? 0.5) * (isCpu(dfd.p.team) && user !== null ? diff.cpuCover : 1) : 0;
    const jumped = (p) => p && p.act === 'jump' && p.actT < 0.7;
    const userBoost = dfd && jumped(dfd.p) ? 1.6 : 1;
    const outside = !inBounds(at[0]) || (dir * (at[1] - los) > 0 && (at[1] > FIELD.goal + FIELD.endZone || at[1] < -FIELD.endZone));
    // A defender in front of the receiver can pick it off.
    if (dfd && !outside) {
      const inFront = !rec || dfd.d < rec.d - 0.2;
      const pInt = contest * 0.42 * userBoost * (inFront ? 1.5 : 0.6) * (dfd.p.a.hands ?? 0.4) * 1.6;
      if (rnd() < pInt) { intercepted(dfd.p); return; }
    }
    if (rec && !outside) {
      let hands = rec.p.a.hands * (isCpu(rec.p.team) && user !== null ? diff.cpuCatch : user !== null && rec.p.team === user ? diff.userCatch : 1);
      if (jumped(rec.p)) hands *= 1.08;
      const pCatch = hands * clamp(1.12 - rec.d * 0.32, 0, 1) * (1 - 0.62 * contest * userBoost);
      if (rnd() < pCatch) { caught(rec.p); return; }
    }
    if (dfd && contest > 0.25) emit('deflect', { who: dfd.p.id });
    incomplete();
  }

  function caught(r) {
    const a = ball.air;
    // He came down out of bounds: no catch.
    if (!inBounds(r.x)) { incomplete(); return; }
    const yds = (r.y - los) * dir;
    give(r, 'catch');
    r.chasing = false; r.act = 'catch'; r.actT = 0;
    r.slow = 0.35; // securing it
    play.stats.pass = { ...play.stats.pass, cmp: 1, catcher: r.pos };
    play.flags.caught = true;
    play.flags.airYards = (a.y1 - los) * dir;
    flagRun();
    if (!isCpu(r.team)) control(r);
    play.flags.catchYds = yds;
  }

  function intercepted(d) {
    give(d, 'interception');
    d.act = 'catch'; d.actT = 0;
    play.flags.turnover = 'int';
    play.flags.caughtIn = d.y;
    play.stats.pass = { ...play.stats.pass, int: 1, picker: d.pos };
    flagRun();
    if (user !== null && d.team === user) control(d);
    else if (user !== null) switchToNearest();
  }

  function incomplete() {
    ball.mode = 'loose'; ball.carrier = null;
    ball.drop = { vx: (ball.air.x1 - ball.air.x0) / ball.air.T * 0.35, vy: (ball.air.y1 - ball.air.y0) / ball.air.T * 0.35, vh: -2, t: 0 };
    emit('incomplete');
    end({ kind: 'incomplete', spot: los, stopClock: true });
  }

  /** The run is on: everybody who was covering or rushing goes after the carrier, once he sees it. */
  function flagRun() {
    if (play.flags.run) return;
    play.flags.run = true; play.flags.runAt = play.t;
  }

  // ——— kicks
  const legOf = (team) => o.rosters[team].kick;
  function kickoff(kicker) {
    const leg = legOf(off);
    const userKick = user === off ? o.kickInput : null;
    const power = userKick ? userKick.power : 0.8 + rnd() * 0.2;
    const aim = userKick ? userKick.aim : (rnd() - 0.5) * 0.6;
    const d = 46 + 22 * power * (0.85 + 0.3 * leg) + gauss(rnd) * 2;
    const to = keepIn(field(aim * 12, d + 1));
    airBall({ from: [kicker.x, kicker.y], to, T: 3.4 + 0.6 * power, peak: 18 + 6 * power, kind: 'kickoff', h0: 0.2, h1: 1.4 });
    ball.kicked = true;
    emit('kick', { what: 'kickoff' });
  }

  function punt(p) {
    const leg = legOf(off);
    const userKick = user === off ? o.kickInput : null;
    const power = userKick ? userKick.power : 0.75 + rnd() * 0.25;
    const aim = userKick ? userKick.aim : (rnd() - 0.5) * 0.5;
    let d = 40 + 22 * power * (0.8 + 0.4 * leg) + gauss(rnd) * 3.5;
    // Near midfield the computer kicks it short, to pin them inside the 10 (a coffin-corner try).
    const toGoal = Math.abs((dir > 0 ? FIELD.goal : 0) - p.y);
    if (!userKick && d > toGoal - 6) d = toGoal - 7 + gauss(rnd) * 3;
    const to = keepIn([p.x + aim * 10 * dir, p.y + d * dir]);
    airBall({ from: [p.x, p.y], to, T: 3.6 + 0.8 * power, peak: 14 + 5 * power, kind: 'punt', h0: 1.2, h1: 1.4 });
    ball.kicked = true;
    emit('kick', { what: 'punt' });
    play.flags.puntFrom = p.y;
  }

  function kickLands() {
    const a = ball.air, k = a.kind;
    const ly = a.y1;
    const into = (ly - (dir > 0 ? FIELD.goal : 0)) * dir; // past the goal line
    if (into > (k === 'kickoff' ? 3 : 0)) {
      ball.mode = 'loose'; ball.carrier = null; ball.drop = { vx: 0, vy: 2 * dir, vh: -3, t: 0 };
      emit('touchback');
      return end({ kind: 'touchback', team: def, spot: dir > 0 ? FIELD.goal - TOUCHBACK[k] : TOUCHBACK[k], stopClock: true, turnover: true });
    }
    const ret = play.players.find((p) => p.job?.job === 'returner');
    // A fair catch when the coverage is on him.
    const cover = play.players.filter((p) => p.team === off).reduce((m, p) => Math.min(m, len(p.x - a.x1, p.y - a.y1)), 99);
    if (k === 'punt' && (cover < 5 || (cover < 13 && rnd() < 0.3)) && !(user === def && play.controlled === ret && len(ret.vx, ret.vy) > 2)) {
      ball.mode = 'held'; ball.carrier = ret; ball.owner = def;
      emit('fairCatch', { who: ret.id });
      return end({ kind: 'fairCatch', team: def, spot: a.y1, stopClock: true, turnover: true });
    }
    give(ret, 'catch');
    play.flags.run = true; play.flags.runAt = play.t - 1;
    play.flags.turnover = k;
    play.flags.caughtIn = ret.y;
    if (user === def) control(ret);
  }

  function fieldGoal(kicker) {
    const leg = legOf(off);
    const goalY = dir > 0 ? FIELD.goal + FIELD.endZone : -FIELD.endZone;
    const distance = Math.abs(goalY - kicker.y);
    const userKick = user === off ? o.kickInput : null;
    const power = userKick ? userKick.power : clamp(0.78 + distance / 140 + gauss(rnd) * 0.04, 0, 1);
    const aim = userKick ? userKick.aim : gauss(rnd) * (0.05 + (1 - leg) * 0.05 + distance / 900) / (isCpu(off) && user !== null ? diff.cpuArm : 1);
    const range = (40 + 26 * leg) * (0.55 + 0.5 * power);
    const wide = Math.tan(aim * 0.12) * distance; // aim −1..1 is about 7° either way
    const good = range >= distance && Math.abs(wide) < FIELD.postWidth / 2;
    const toY = goalY + dir * (good ? 8 : range < distance ? -(distance - range) : 6);
    const toX = kicker.x + wide * (Math.abs(toY - kicker.y) / distance);
    airBall({ from: [kicker.x, kicker.y], to: [toX, toY], T: 1.2 + distance / 32, peak: Math.min(range, distance) * 0.28, kind: 'fg', h0: 0.2, h1: good ? 4 : 0.3 });
    ball.kicked = true;
    play.flags.fg = { good, distance: Math.round(distance), short: range < distance, wide };
    emit('kick', { what: 'fieldGoal' });
  }
  function fgEnds() {
    const f = play.flags.fg;
    ball.mode = 'loose'; ball.carrier = null; ball.drop = { vx: 0, vy: dir * 3, vh: -4, t: 0 };
    emit(f.good ? 'fgGood' : 'fgMiss', f);
    end({ kind: f.good ? 'fieldGoal' : 'fieldGoalMiss', team: off, spot: los, stopClock: true, distance: f.distance, wide: f.wide, short: f.short });
  }

  // ——— the end of the play
  function end(r) {
    if (play.done) return;
    play.done = true;
    play.result = { team: ball.owner, turnover: ball.owner !== off, x: ball.x, stats: play.stats, flags: play.flags, time: play.t,
      carrier: ball.carrier?.pos ?? null, carrierTeam: ball.carrier?.team ?? null, ...r };
    emit('whistle', { kind: r.kind });
    for (const p of play.players) { p.vx *= 0.3; p.vy *= 0.3; }
  }

  /** The carrier is down where he is (or out of bounds, or in the end zone). */
  function downed(how, by = null) {
    const c = ball.carrier;
    const g = goalOf(c.team);
    // Forward progress: he falls forward.
    let y = c.y + (how === 'tackle' ? g * 0.4 : 0);
    // Falling forward across the goal line breaks the plane.
    if (how === 'tackle' && (g > 0 ? y >= FIELD.goal : y <= 0)) return touchdown(c);
    const own = g > 0 ? y < 0 : y > FIELD.goal; // in his own end zone
    if (own) {
      const caughtThere = play.flags.caughtIn !== undefined && (g > 0 ? play.flags.caughtIn < 0 : play.flags.caughtIn > FIELD.goal);
      if (caughtThere && c.team !== off) return end({ kind: 'touchback', team: c.team, spot: g > 0 ? TOUCHBACK.int : FIELD.goal - TOUCHBACK.int, stopClock: true, tackler: by?.pos });
      if (caughtThere && kind === 'kickoff') return end({ kind: 'touchback', team: c.team, spot: g > 0 ? TOUCHBACK.kickoff : FIELD.goal - TOUCHBACK.kickoff, stopClock: true });
      return end({ kind: 'safety', team: c.team, spot: y, stopClock: true, tackler: by?.pos });
    }
    const sack = c.pos === 'QB' && c.team === off && !ball.thrown && !play.flags.run && (c.y - los) * dir < 0;
    if (sack) emit('sack', { who: by?.id });
    end({ kind: sack ? 'sack' : how === 'out' ? 'out' : 'tackle', spot: y, stopClock: how === 'out', tackler: by?.pos, tacklerTeam: by?.team });
  }

  function touchdown(c) {
    emit('touchdown', { who: c.id });
    end({ kind: 'touchdown', team: c.team, spot: goalOf(c.team) > 0 ? FIELD.goal : 0, stopClock: true, scorer: c.pos });
  }

  // ——— tackling
  function tryTackles(dt) {
    const c = ball.carrier;
    if (!c || play.done) return;
    for (const d of play.players) {
      if (d.team === c.team || d.down > 0 || d.stun > 0 || d.eng || d.tackleCool > 0) continue;
      const diving = d.act === 'dive' && d.actT < 0.45;
      const reach = c.r + d.r + (diving ? 1.1 : 0.22);
      if (dist(c, d) > reach) continue;
      d.tackleCool = 0.6;
      // How sure: his tackling against the carrier's moves; from behind, harder to shake; a second man in helps.
      const rel = len(c.vx, c.vy) > 1 ? ((d.x - c.x) * c.vx + (d.y - c.y) * c.vy) / (dist(c, d) * len(c.vx, c.vy)) : 0;
      const help = play.players.some((h) => h !== d && h.team === d.team && h.down <= 0 && !h.eng && dist(h, c) < 1.9);
      let p = 0.64 + 0.42 * d.a.tkl - 0.22 * c.a.elu * Math.min(1, len(c.vx, c.vy) / 7) - 0.12 * c.a.str + (rel < -0.3 ? 0.1 : 0) + (help ? 0.2 : 0);
      if (diving) p += 0.2;
      if (c.act === 'spin' && c.actT < 0.5) p *= 0.32;
      if (c.act === 'stiff' && c.actT < 0.45 && rel > 0.2) p *= 0.45;
      if (c.pos === 'QB' && !play.flags.run && !ball.thrown) p += 0.25; // a passer in the pocket goes down
      if (user !== null) {
        if (d.team === user) p *= diff.userTackle;
        else p *= diff.cpuTackle;
        if (c.team === user) p /= diff.userBreak;
      }
      if (rnd() < clamp(p, 0.08, 0.97)) {
        c.down = 1.4; c.act = 'tackled'; c.actT = 0; c.tackledBy = d;
        d.act = 'tackle'; d.actT = 0; d.down = 0.6;
        emit('tackle', { who: d.id, carrier: c.id, hard: len(d.vx - c.vx, d.vy - c.vy) > 6 });
        // A fumble, now and then, on a hard hit.
        const hard = len(d.vx - c.vx, d.vy - c.vy);
        if (c.pos !== 'QB' || play.flags.run) {
          const pf = 0.006 + 0.02 * (1 - c.a.str) * Math.min(1, hard / 9);
          if (rnd() < pf && !play.flags.turnover) return fumble(c, d);
        }
        return downed('tackle', d);
      }
      d.stun = diving ? 1.0 : 0.6; d.act = diving ? 'whiff' : 'shoved'; d.actT = 0;
      c.slow = 0.3;
      emit('broken', { who: d.id, carrier: c.id });
    }
  }

  function fumble(c, d) {
    emit('fumble', { who: c.id, by: d.id });
    ball.mode = 'fumble'; ball.carrier = null;
    const a = rnd() * Math.PI * 2;
    ball.drop = { vx: Math.sin(a) * 3, vy: Math.cos(a) * 3, vh: 3, t: 0 };
    ball.h = 1;
    play.flags.fumbleFrom = c.team;
    // Everyone goes for it.
    for (const p of play.players) if (p !== c) p.job = { job: 'recover' };
  }

  function stepFumble(dt) {
    const f = ball.drop;
    f.t += dt;
    ball.x += f.vx * dt; ball.y += f.vy * dt; f.vh -= 18 * dt; ball.h += f.vh * dt;
    if (ball.h < 0.15) { ball.h = 0.15; f.vh = Math.abs(f.vh) * 0.4; f.vx *= 0.6; f.vy *= 0.6; }
    if (!inBounds(ball.x)) {
      ball.mode = 'held'; ball.owner = play.flags.fumbleFrom;
      return end({ kind: 'out', team: play.flags.fumbleFrom, spot: ball.y, stopClock: true });
    }
    if (f.t < 0.5) return;
    const near = play.players.filter((p) => p.down <= 0).map((p) => ({ p, d: len(p.x - ball.x, p.y - ball.y) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 0.9) {
      const p = near.p;
      if (p.team !== play.flags.fumbleFrom) { play.flags.turnover = 'fumble'; emit('recover', { who: p.id, turnover: true }); }
      else emit('recover', { who: p.id, turnover: false });
      give(p, null);
      p.down = 1; // on the ball: down by contact soon after
      downed('recover');
    }
  }

  // ——— the computer's players
  function thinkQB(q, dt) {
    const j = q.job;
    if (ball.carrier !== q) {
      // Without the ball: through his drop (and the fake), then out of the way.
      if (j.drop && q.di < j.drop.length) followPath(q, j.drop, dt, 0.75, 'di');
      else halt(q, dt);
      return;
    }
    // The run plays: he hands it to the back (or pitches it).
    const rb = P(off, 'RB');
    if (offCall?.kind === 'run' && !offCall.sneak) {
      if (j.drop && q.di < j.drop.length) followPath(q, j.drop, dt, 0.75, 'di'); else halt(q, dt);
      const rj = rb.job;
      if (play.t >= (rj.handoff ?? 0.6) && !play.flags.handed) {
        play.flags.handed = true;
        // Out of arm's reach (a back on a wide path is yards from his quarterback when the handoff is due) it goes
        // across as a quick flip rather than appearing in the back's arms.
        const gap = dist(q, rb), T = offCall.pitch ? 0.45 : clamp(gap / 20, 0.1, 0.22);
        if (offCall.pitch || gap > 1.7) {
          airBall({ from: [q.x, q.y], to: ahead(rb, T), T, peak: 0.5, kind: 'pitch', target: rb, passer: q });
          // (A handoff is a run from the moment it goes: the defense does not wait for the ball to get there.)
          if (!offCall.pitch) flagRun();
        }
        else { give(rb, 'handoff'); flagRun(); }
        if (user === off) control(rb);
      }
      return;
    }
    if (offCall?.sneak || play.flags.scramble) { runWithBall(q, dt); return; }
    // Play action: the fake.
    if (offCall?.playAction && !play.flags.faked && play.t > 0.45) { play.flags.faked = true; emit('fake'); for (const d of play.players) if (d.team === def && (d.pos === 'MLB' || d.pos === 'FS' || d.pos === 'NB')) d.bite = 0.55; }
    // The drop, then the pocket.
    if (j.drop && q.di < j.drop.length) followPath(q, j.drop, dt, offCall?.playAction ? 0.9 : 0.8, 'di');
    else pocket(q, dt);
    if (isUser(q)) return;
    // Reading the play.
    const start = offCall?.quick ? 0.9 : offCall?.screen ? 1.75 : offCall?.deep ? 2.4 : 1.7;
    if (play.t < start) return;
    const read = (offCall.read ?? ['X', 'Y', 'Z', 'RB']).map((pos) => P(off, pos)).filter((r) => r && r.job.job !== 'block' && !(r.job.job === 'check' && !r.released));
    const pressure = threats().filter((d) => !d.eng && dist(d, q) < 2.6).length > 0;
    const idx = Math.min(read.length - 1, Math.floor((play.t - start) / 0.55));
    const now = read[idx];
    const want = offCall?.deep ? 0.2 : 1.35 + (isCpu(q.team) && user !== null ? 0 : 0.2);
    if (now && openness(q, now) > want && depthOf(now) > -3) { throwTo(q, now); return; }
    if (pressure || play.t > 4.6) {
      const best = read.map((r) => ({ r, o: openness(q, r) })).sort((a, b) => b.o - a.o)[0];
      if (best && best.o > 0.6) { throwTo(q, best.r); return; }
      if (q.a.elu > 0.5 && rnd() < dt * 2 && laneAhead(q) > 4) { play.flags.scramble = true; play.flags.rusher = 'QB'; flagRun(); emit('scramble'); return; }
      if (play.t > 5.2 || (pressure && rnd() < dt * 1.5 && play.t > 3)) throwAway(q);
    }
  }
  const depthOf = (r) => (r.y - los) * dir;
  /** How far `p` could run straight downfield before someone gets to him. */
  function laneAhead(p) {
    const g = goalOf(p.team);
    let far = 12;
    for (const d of play.players) {
      if (d.team === p.team || d.down > 0) continue;
      const along = (d.y - p.y) * g, across = Math.abs(d.x - p.x);
      if (along > -1 && across < 3 + along * 0.4) far = Math.min(far, along);
    }
    return far;
  }

  /** In the pocket: drifts away from the nearest free rusher, and steps up when he can. */
  function pocket(q, dt) {
    if (isUser(q)) return;
    let ax = 0, ay = 0;
    for (const d of threats()) {
      if (d.eng) continue;
      const dd = dist(d, q);
      if (dd < 4) { ax += (q.x - d.x) / dd * (4 - dd); ay += (q.y - d.y) / dd * (4 - dd); }
    }
    if (len(ax, ay) > 0.3) drive(q, ax / len(ax, ay), ay / len(ax, ay) * 0.4, dt, 0.5);
    else halt(q, dt);
  }

  /** How much of his speed a man keeps through the point (tx, ty), coming from (x, y) toward `next`: 0 to stop (the end of a route he sits down at), up to 1 on a straight line. */
  function exitFactor(p, x, y, tx, ty, next, last) {
    if (last) return p.sit ? 0 : 1;
    if (!next) return 1;
    const ix = tx - x, iy = ty - y, ox = next[0] - tx, oy = next[1] - ty;
    const c = (ix * ox + iy * oy) / ((len(ix, iy) * len(ox, oy)) || 1);
    return clamp((c + 0.2) / 1.2, 0.25, 1);
  }

  function followPath(p, pts, dt, frac = 1, key = 'ri') {
    if (p[key] === undefined) p[key] = 0;
    const i = p[key];
    if (i >= pts.length) return false;
    const [tx, ty] = pts[i];
    const d = len(tx - p.x, ty - p.y);
    // A cut costs speed: he brakes into a sharp break (or a stop) early enough to make it, as fast as his legs slow him,
    // and comes out of it at a speed that fits the turn. Running through it at full speed, he would overshoot by yards
    // and the ball (thrown at where the route goes) would land nowhere near him.
    const last = i === pts.length - 1;
    const exitF = exitFactor(p, p.x, p.y, tx, ty, pts[i + 1], last);
    let f = frac;
    if (exitF < 1) {
      const top = p.a.spd * (p.slow > 0 ? 0.6 : 1);
      const ok = exitF * p.a.spd * frac + Math.sqrt(2 * p.a.acc * 0.7 * Math.max(0, d - 0.5));
      f = Math.min(frac, Math.max(0.15, ok / top));
    }
    steer(p, tx, ty, dt, f, last && p.sit);
    if (d < 0.8) p[key] = i + 1;
    return true;
  }

  /** The carrier, the computer running him: his path first (if any), then the best way through. */
  function runWithBall(c, dt) {
    if (c.down > 0) return;
    const g = goalOf(c.team);
    if (c.job?.path && (c.pi ?? 0) < c.job.path.length && !play.flags.cut && c.team === off && kind === 'scrimmage') {
      followPath(c, c.job.path, dt, 0.95, 'pi');
      // If it is closed in front of him, he cuts it back now.
      if (laneAhead(c) < 1.5 && play.t > 1) play.flags.cut = true;
      return;
    }
    if (!c.headT || play.t > c.headT) { c.head = bestHeading(c, g); c.headT = play.t + 0.12; }
    // With the ball in his arms he is a step slower than running free.
    drive(c, Math.sin(c.head), Math.cos(c.head), dt, 0.91);
    // A juke now and then, when a tackler is right there.
    if (!c.act && c.a.elu > 0.5) {
      const close = play.players.find((d) => d.team !== c.team && d.down <= 0 && !d.eng && dist(d, c) < 1.8);
      if (close && rnd() < dt * 2.2 * c.a.elu) { c.act = rnd() < 0.5 ? 'spin' : 'stiff'; c.actT = 0; emit(c.act, { who: c.id }); }
    }
  }

  /** The heading (field radians, 0 = +y) that gets the carrier farthest before he is caught. */
  function bestHeading(c, g) {
    const base = g > 0 ? 0 : Math.PI;
    let best = base, bestScore = -1e9;
    for (let k = -8; k <= 8; k++) {
      const a = base + k * (Math.PI / 18);
      const ux = Math.sin(a), uy = Math.cos(a);
      let caught = 1.6;
      for (let t = 0.2; t <= 1.6; t += 0.2) {
        const x = c.x + ux * c.a.spd * t, y = c.y + uy * c.a.spd * t;
        if (Math.abs(x) > FIELD.half - 0.8) { caught = Math.min(caught, t); break; }
        let hit = false;
        for (const d of play.players) {
          if (d.team === c.team || d.down > 0 || d.eng || d.stun > 0) continue;
          if (len(d.x - x, d.y - y) < d.a.spd * (t + 0.1) * 0.95 + 0.9) { hit = true; break; }
        }
        if (hit) { caught = t; break; }
      }
      const gain = uy * g * c.a.spd * caught;
      const score = gain + caught * 1.5 - Math.abs(k) * 0.08;
      if (score > bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  function thinkOffense(p, dt) {
    const j = p.job;
    if (p === ball.carrier && (j.job === 'punter' || j.job === 'holder') && !ball.kicked) return kickerThink(p, dt);
    if (p === ball.carrier) return p.pos === 'QB' && j.job === 'qb' ? thinkQB(p, dt) : runWithBall(p, dt);
    if (p.eng) return;
    const carrier = ball.carrier;
    // Once the ball is past the line in someone's hands, everybody blocks for him.
    const past = carrier && (carrier.y - los) * goalOf(carrier.team) > 1;
    const escort = carrier && carrier.team === p.team && (play.flags.run || play.flags.caught) && !(carrier.pos === 'QB' && !play.flags.run)
      && (!LINE.includes(p.pos) || past || play.flags.caught || kind !== 'scrimmage');
    if (escort && p !== carrier) return escortBlock(p, dt, carrier);
    if (carrier && carrier.team !== p.team) return pursue(p, dt);
    switch (j.job) {
      case 'qb': return thinkQB(p, dt);
      case 'line': return lineBlock(p, dt);
      case 'route': return runRoute(p, dt);
      case 'check': {
        if (!p.released && play.t < 1.4) {
          const t = chooseBlock(p, threats().filter((d) => !d.eng), [P(off, 'QB').x, P(off, 'QB').y]);
          if (t && dist(t, P(off, 'QB')) < 7) { const [x, y] = blockSpot(p, t, [P(off, 'QB').x, P(off, 'QB').y]); steer(p, x, y, dt, 0.9); if (dist(p, t) < p.r + t.r + 0.25) engage(p, t); return; }
          halt(p, dt); return;
        }
        if (!p.released) { p.released = true; const rt = routeOf(offCall, p.pos); p.route = routePoints(rt, [(p.x - ballX) * dir, (p.y - los) * dir]).map(([r, d]) => keepIn(field(r, d))); p.ri = 0; p.job = { job: 'route' }; }
        return runRoute(p, dt);
      }
      case 'screen': {
        if (play.t < j.wait) { halt(p, dt); return; }
        return runRoute(p, dt);
      }
      case 'runner': {
        // To the mesh point, for the handoff.
        if (!play.flags.handed) { followPath(p, j.path, dt, 0.7, 'pi'); return; }
        return followPath(p, j.path, dt, 0.9, 'pi');
      }
      case 'fake': {
        if ((p.pi ?? 0) < j.path.length) return followPath(p, j.path, dt, 0.8, 'pi');
        return passBlock(p, dt);
      }
      case 'block': return stalk(p, dt);
      case 'punter': case 'holder': case 'kicker': return kickerThink(p, dt);
      case 'gunner': if (play.t > 0.6) return steer(p, ball.kicked ? ball.air?.x1 ?? p.x : p.x, ball.kicked ? ball.air?.y1 ?? p.y + dir * 30 : p.y + dir * 30, dt, 0.95);
        return halt(p, dt);
      case 'puntBlock': case 'fgBlock':
        if (ball.kicked && kind === 'punt' && play.t > 2.4) return steer(p, ball.air ? ball.air.x1 : p.x, ball.air ? ball.air.y1 : p.y, dt, 0.8);
        return passBlock(p, dt);
      case 'returnBlock': return returnBlock(p, dt);
      case 'returner': return returner(p, dt);
      case 'stand': return halt(p, dt);
      case 'recover': return steer(p, ball.x, ball.y, dt, 1, false);
      default: return halt(p, dt);
    }
  }

  function runRoute(p, dt) {
    // Chasing the ball in the air.
    if (p.chasing && ball.mode === 'air') { steer(p, ball.air.x1, ball.air.y1, dt, 1); return; }
    if (!p.route) return halt(p, dt);
    if (p.ri < p.route.length) {
      followPath(p, p.route, dt, 0.97);
      p.sitting = false;
    } else if (p.sit) {
      // Sitting down in the hole, facing the passer.
      halt(p, dt); p.sitting = true;
    } else {
      // On past the end of the route.
      const last = p.route[p.route.length - 1], prev = p.route[p.route.length - 2] ?? [p.x, p.y - dir];
      const ux = last[0] - prev[0], uy = last[1] - prev[1], l = len(ux, uy) || 1;
      const nx = p.x + (ux / l) * 3, ny = p.y + (uy / l) * 3;
      if (Math.abs(nx) > FIELD.half - 1.5) steer(p, Math.sign(nx) * (FIELD.half - 1.5), ny, dt, 0.8);
      else drive(p, ux / l, uy / l, dt, 0.95);
    }
  }

  /** The line: pass sets, zone steps, the pull. */
  function lineBlock(p, dt) {
    const q = P(off, 'QB');
    const j = p.job;
    if (j.scheme === 'screen' && play.t > 1.0) {
      // Let them go: out to the screen side, then block whoever comes.
      p.job = { job: 'block', screen: true };
      return;
    }
    if (j.pull && !p.pulled) {
      // Pulling: along the line to the play side, then up through the hole.
      const side = offCall.side ?? 1;
      const pts = [field(side * 1.5, -2), field(side * 3.4, -0.6), field(side * 4, 2.5)].map(keepIn);
      if ((p.pi ?? 0) < pts.length) { followPath(p, pts, dt, 0.95, 'pi'); const t = nearestDefender(p, 2.4); if (t && (p.pi ?? 0) >= 1) engage(p, t); return; }
      p.pulled = true;
    }
    const protect = play.flags.run && ball.carrier ? [ball.carrier.x, ball.carrier.y] : [q.x, q.y];
    if (!p.mark || p.mark.down > 0 || (p.mark.eng && p.mark.eng.b !== p && engagedCount(p.mark) >= 2)) {
      // Each guards his zone: the center the middle, the guards outside him (the zone steps play-side first).
      const zoneX = (j.scheme === 'zone' ? (offCall.side ?? 0) * 1.2 : 0) + { C: 0, LG: -2.2, RG: 2.2 }[p.pos];
      const [zx, zy] = field(zoneX, 0.5);
      p.mark = chooseBlock(p, threats(), [zx, zy]);
    }
    const t = p.mark;
    if (!t) return halt(p, dt);
    const [x, y] = blockSpot(p, t, protect);
    // Pass sets give ground; run blocks fire out.
    const pass = !play.flags.run && offCall?.kind !== 'run';
    steer(p, x, pass ? Math.min(y * dir, (los - 0.5 * dir) * dir) * dir : y, dt, pass ? 0.7 : 0.95);
    if (dist(p, t) < p.r + t.r + 0.3) engage(p, t);
  }

  function passBlock(p, dt) {
    const q = P(off, 'QB');
    const t = chooseBlock(p, threats().filter((d) => !d.eng || engagedCount(d) < 2), [q.x, q.y]);
    if (!t) return halt(p, dt);
    const [x, y] = blockSpot(p, t, [q.x, q.y]);
    steer(p, x, y, dt, 0.85);
    if (dist(p, t) < p.r + t.r + 0.3) engage(p, t);
  }

  const nearestDefender = (p, within = 99, team = 1 - p.team) => {
    let best = null, bd = within;
    for (const d of play.players) {
      if (d.team !== team || d.down > 0 || d === ball.carrier) continue;
      const dd = dist(p, d);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  };

  /** A receiver blocking on a run: the nearest man in front of him. */
  function stalk(p, dt) {
    if (p.job.screen) {
      // Leaking out for the screen: to the spot, then the first man who comes.
      const spot = keepIn(field((offCall.side ?? 1) * 6 + (p.pos === 'C' ? 0 : p.pos === 'LG' ? -2 : 2), 1.5));
      if (!ball.carrier || ball.carrier.pos === 'QB') { steer(p, spot[0], spot[1], dt, 0.85); return; }
      return escortBlock(p, dt, ball.carrier);
    }
    const carrier = ball.carrier ?? P(off, 'QB');
    const t = nearestDefender(p, 12);
    if (!t) return halt(p, dt);
    const [x, y] = blockSpot(p, t, [carrier.x, carrier.y]);
    steer(p, x, y, dt, 0.9);
    if (dist(p, t) < p.r + t.r + 0.3) engage(p, t);
  }

  /** With a teammate carrying it: pick off the nearest man coming for him (if he is near enough to help). */
  function escortBlock(p, dt, c) {
    const g = goalOf(c.team);
    const reach = kind === 'scrimmage' ? 9 : 14;
    if (dist(p, c) > reach || (p.y - c.y) * g < -2) { steer(p, c.x * 0.5 + p.x * 0.5, c.y + g * 4, dt, 0.7); return; }
    let best = null, bd = 9;
    for (const d of play.players) {
      if (d.team === p.team || d.down > 0 || d.eng || d.stun > 0) continue;
      const toC = dist(d, c);
      if (toC > 9) continue;
      const score = dist(p, d) + toC * 0.5;
      if (score < bd) { bd = score; best = d; }
    }
    if (!best) { steer(p, c.x + (p.x > c.x ? 2 : -2), c.y + goalOf(c.team) * 3, dt, 0.85); return; }
    const [x, y] = blockSpot(p, best, [c.x, c.y]);
    steer(p, x, y, dt, 0.95);
    if (dist(p, best) < p.r + best.r + 0.3) engage(p, best);
  }

  function returnBlock(p, dt) {
    const c = ball.carrier;
    if (c && c.team === p.team) return escortBlock(p, dt, c);
    // On a punt the corners jam the gunners at the line, and stay on them as long as they can.
    if (kind === 'punt' && (p.pos === 'LCB' || p.pos === 'RCB') && play.t < 3.2) {
      const gunners = play.players.filter((x) => x.job?.job === 'gunner');
      const gnr = gunners.sort((u, v) => Math.abs(u.x - p.x) - Math.abs(v.x - p.x))[0];
      if (gnr) {
        const back = goalOf(p.team);
        steer(p, gnr.x + gnr.vx * 0.2, gnr.y + gnr.vy * 0.2 + back * 0.8, dt, 1);
        if (dist(p, gnr) < p.r + gnr.r + 0.3) engage(p, gnr);
        return;
      }
    }
    // Before the catch: pick up the nearest man in coverage coming down, between him and the ball.
    const back = goalOf(p.team);
    if (ball.kicked && ball.air) {
      const land = [ball.air.x1, ball.air.y1];
      let mark = null, md = 11;
      for (const d of play.players) {
        if (d.team === p.team || d.down > 0 || d.eng || d.job?.job === 'punter' || d.job?.job === 'kicker') continue;
        const dd = dist(p, d) + (play.eng.some((e) => e.d === d) ? 6 : 0);
        if (dd < md && len(d.x - land[0], d.y - land[1]) < 30) { md = dd; mark = d; }
      }
      if (mark) {
        const [x, y] = blockSpot(p, mark, land);
        steer(p, x, y, dt, 0.95);
        if (dist(p, mark) < p.r + mark.r + 0.3) engage(p, mark);
        return;
      }
    }
    // Else back toward the returner to set the wall.
    const ret = play.players.find((x) => x.job?.job === 'returner') ?? p;
    if (ball.kicked && ball.air) steer(p, p.x * 0.6 + ball.air.x1 * 0.4, ball.air.y1 + back * (8 + Math.abs(p.x - ret.x) * 0.2), dt, 0.6);
    else halt(p, dt);
  }

  function returner(p, dt) {
    if (ball.carrier === p) return runWithBall(p, dt);
    if (ball.mode === 'air' && ball.kicked) { steer(p, ball.air.x1, ball.air.y1, dt, 1); return; }
    halt(p, dt);
  }

  function kickerThink(p, dt) {
    const j = p.job.job;
    if (j === 'punter') {
      if (ball.carrier === p && !ball.kicked && play.t > 1.35) { p.act = 'kick'; p.actT = 0; punt(p); }
      else if (ball.carrier === p) halt(p, dt);
      else if (ball.kicked && play.t > 2.5) steer(p, ball.air ? ball.air.x1 : p.x, ball.air ? ball.air.y1 - dir * 10 : p.y, dt, 0.6);
      else halt(p, dt);
      return;
    }
    if (j === 'holder') { halt(p, dt); return; }
    if (j === 'kicker') {
      const h = P(off, 'QB');
      if (ball.carrier === h && !ball.kicked) {
        steer(p, h.x - 0.3, h.y - dir * 0.6, dt, 0.55);
        if (play.t > 1.05) { p.act = 'kick'; p.actT = 0; ball.carrier = null; fieldGoal(h); }
      } else halt(p, dt);
    }
  }

  // ——— the defense
  function thinkDefense(p, dt) {
    if (p.eng) return;
    const c = ball.carrier;
    if (p.job?.job === 'recover') return steer(p, ball.x, ball.y, dt, 1, false);
    if (c === p) return runWithBall(p, dt);
    if (c && c.team === p.team) return escortBlock(p, dt, c);
    // The ball in the air: break on it.
    if (ball.mode === 'air' && ball.air.kind === 'pass') {
      const a = ball.air;
      const near = len(p.x - a.x1, p.y - a.y1);
      if (near < 14 && a.t > p.react * 0.6 && p.job?.job !== 'rush') { steer(p, a.x1, a.y1, dt, 1); return; }
    }
    // A run (or the ball caught): everybody to the ball, once they see it.
    const running = c && c.team !== p.team && (play.flags.run || play.flags.caught || (c.pos === 'QB' && (c.y - los) * goalOf(c.team) > 0.5));
    // (A man right there sees it at once.)
    const react = c && dist(p, c) < 6 ? 0.08 : p.react;
    if (running && play.t - (play.flags.runAt ?? play.t) >= react) return pursue(p, dt);
    if (p.bite > 0) { p.bite -= dt; const [x, y] = field((p.x - ballX) * dir * 0.8, 1.5); steer(p, x, y, dt, 0.6); return; }
    const j = p.job ?? {};
    switch (j.job) {
      case 'rush': return rushPasser(p, dt, j.lane);
      case 'fgRush': return rushPasser(p, dt, 0);
      case 'man': return coverMan(p, dt, j);
      case 'zone': return coverZone(p, dt, j);
      case 'spy': { const q = P(off, 'QB'); steer(p, q.x, q.y + dir * 4.5, dt, 0.8); return; }
      case 'fit': { const [x, y] = field(j.gap * 1.8, 0.4); steer(p, x, y, dt, 1); if (c && c.team !== p.team) pursue(p, dt); return; }
      case 'cover': return coverKick(p, dt, j);
      case 'returner': return returner(p, dt);
      case 'returnBlock': return returnBlock(p, dt);
      case 'kickoff': {
        if (!ball.kicked) { steer(p, ball.x, ball.y - dir * 0.4, dt, 0.7); if (dist(p, ball) < 0.9 && play.t > 0.4) { p.act = 'kick'; p.actT = 0; kickoff(p); } return; }
        return coverKick(p, dt, { lane: p.x });
      }
      default: return halt(p, dt);
    }
  }

  function rushPasser(p, dt, lane) {
    const q = ball.carrier && ball.carrier.team !== p.team ? ball.carrier : P(off, 'QB');
    if (!q) return halt(p, dt);
    // Around the edge on his lane, then in at the passer.
    const wide = dist(p, q) > 4 ? lane * 1.4 : 0;
    steer(p, q.x + wide * dir, q.y, dt, 1, false);
  }

  function coverMan(p, dt, j) {
    const m = P(off, j.on);
    if (!m) return halt(p, dt);
    if (m.job.job === 'block' || (m.job.job === 'check' && !m.released) || m.job.job === 'runner' || m.job.job === 'fake') {
      // His man stayed in: he spies, a few yards off the ball.
      const [x, y] = field((m.x - ballX) * dir * 0.6, 4);
      steer(p, x, y, dt, 0.7); return;
    }
    // Trailing him: where he was a moment ago (how long depends on the cover man), a little over the top.
    const lag = p.lag + (1 - p.a.cov * (isCpu(p.team) && user !== null ? diff.cpuCover : 1)) * 0.4;
    const h = m.hist.find((x) => play.t - x[0] >= lag) ?? m.hist[m.hist.length - 1] ?? [0, m.x, m.y];
    // Off coverage gives ground as he comes (never steps up to him), and closes the cushion as the route goes on.
    const cushion = j.press ? 0.6 : clamp(4 - play.t * 1.4, 1.0, 4);
    const lead = 0.3;
    const mD = (h[2] - los) * dir + m.vy * dir * lead, pD = (p.y - los) * dir;
    const wantD = Math.max(mD + cushion, Math.min(pD, mD + 7));
    steer(p, h[1] + m.vx * lead, los + wantD * dir, dt, 1, false);
  }

  function coverZone(p, dt, j) {
    const [zx, zy] = p.zoneAt;
    const deep = j.at[1] >= 14;
    const radius = deep ? 10 : 7;
    // The most dangerous man in his zone: the deepest one for a deep zone, the nearest underneath.
    let threat = null, score = -1e9;
    for (const r of play.players) {
      if (r.team !== off || !(r.job.job === 'route' || r.job.job === 'screen' || (r.job.job === 'check' && r.released))) continue;
      const dz = len(r.x - zx, r.y - zy);
      if (dz > radius + 3) continue;
      const s = deep ? (r.y - los) * dir - dz * 0.3 : -dz;
      if (s > score) { score = s; threat = r; }
    }
    const qb = P(off, 'QB');
    if (threat) {
      const k = deep ? 0.55 : 0.75;
      let tx = zx + (threat.x - zx) * k, ty = zy + (threat.y - zy) * k;
      // Deep, he stays on top of him.
      if (deep && (threat.y - ty) * dir > -1.5) ty = threat.y + dir * 1.5;
      steer(p, tx, ty, dt, 0.95);
    } else {
      // Nobody there: he sits in it, eyes on the passer, drifting with his eyes.
      steer(p, zx + (qb.x - zx) * 0.12, zy, dt, 0.9);
    }
  }

  function coverKick(p, dt, j) {
    const c = ball.carrier;
    if (c && c.team !== p.team) return pursue(p, dt);
    if (ball.mode === 'air' && ball.air) {
      // Down the field in his lane, closing on where it lands.
      const a = ball.air;
      const x = j.lane * 0.6 + a.x1 * 0.4;
      steer(p, x, a.y1, dt, 0.97, false);
    } else halt(p, dt);
  }

  /**
   * After the carrier. A man in front of him keeps his leverage: he gets across to the line the carrier is running on,
   * between him and the goal line, and comes up to meet him there. Anyone else takes the angle to cut him off.
   */
  function pursue(p, dt) {
    const c = ball.carrier;
    if (!c || c.team === p.team) return halt(p, dt);
    if (p.stun > 0) return;
    const g = goalOf(c.team);
    const ahead_ = (p.y - c.y) * g;
    if (ahead_ > 2) {
      // Where the carrier will cross my depth if he keeps going, kept off the sideline.
      // Take the angle: where I can meet him, but never letting him get to my outside shoulder (stay a yard in
      // front of him, so a cutback is still in front of me too).
      const [ix, iy] = intercept(p, c, 1.06, 2.5);
      const depth = Math.max((iy - c.y) * g, 1.2);
      steer(p, clamp(ix, -FIELD.half + 1, FIELD.half - 1), c.y + g * Math.min(depth, ahead_), dt, 1.06, false);
      return;
    }
    const [x, y] = intercept(p, c, 1.06);
    steer(p, x, y, dt, 1.06, false);
    // Close enough, and not going to get closer: he leaves his feet for the shoestring tackle.
    const d = dist(p, c);
    if (!p.act && d < 2.1 && d > c.r + p.r + 0.25 && rnd() < dt * 6 * (0.4 + p.a.tkl)) {
      p.act = 'dive'; p.actT = 0;
      const dx = c.x + c.vx * 0.15 - p.x, dy = c.y + c.vy * 0.15 - p.y, l = len(dx, dy) || 1;
      p.vx = (dx / l) * p.a.spd * 1.1; p.vy = (dy / l) * p.a.spd * 1.1;
      emit('dive', { who: p.id });
    }
  }

  // ——— the player's own man
  function userMove(p, input, dt) {
    const m = input?.move ?? [0, 0];
    const ml = len(m[0], m[1]);
    const sprint = !!input?.sprint && play.turbo > 0.02;
    if (sprint && ml > 0.1) play.turbo = Math.max(0, play.turbo - dt * 0.42); else play.turbo = Math.min(1, play.turbo + dt * 0.16);
    const frac = (sprint ? 1.02 : 0.86) * Math.min(1, ml);
    // The pass thrown to him: unless he is steered, he runs to where it comes down (the player does not have to know to);
    // steering him, the stick has the say and the ball a pull on it.
    const a = ball.mode === 'air' && ball.air.kind === 'pass' && p.chasing && ball.air.target === p ? ball.air : null;
    if (a) {
      const dx = a.x1 - p.x, dy = a.y1 - p.y, d = len(dx, dy) || 1;
      if (ml <= 0.1) { drive(p, dx / d, dy / d, dt, Math.min(1.02, 0.3 + d * 0.5), USER_PUSH); p.moved = true; return; }
      const sx = m[0] / ml + (dx / d) * 0.6, sy = m[1] / ml + (dy / d) * 0.6, sl = len(sx, sy) || 1;
      drive(p, sx / sl, sy / sl, dt, frac, USER_PUSH); p.moved = true; return;
    }
    if (ml > 0.1) {
      // The stick answers at once: his own man gets off the mark quickly, and a stop, a reversal or a cut bites (the
      // computer's players take the engine's slower acceleration; his top speed is the same).
      const speed = len(p.vx, p.vy), along = speed > 0.5 ? (p.vx * m[0] + p.vy * m[1]) / (speed * ml) : 1;
      drive(p, m[0] / ml, m[1] / ml, dt, frac, along < 0.6 ? USER_CUT : USER_PUSH);
    }
    // The quarterback takes his drop by himself, until the player moves him.
    else if (p.job?.job === 'qb' && p.job.drop && (p.di ?? 0) < p.job.drop.length && !p.moved) followPath(p, p.job.drop, dt, 0.8, 'di');
    else halt(p, dt, USER_STOP);
    if (ml > 0.1) p.moved = true;
  }

  function userAction(p, a) {
    if (!a) return;
    if (a.type === 'switch') { if (!(ball.carrier && ball.carrier.team === user)) switchToNearest(); return; }
    if (a.type === 'throw') {
      const q = ball.carrier;
      if (!q || q.team !== user || q.pos !== 'QB' || ball.thrown) return;
      const r = P(user, a.to);
      if (r && r.job.job !== 'block' && !(r.job.job === 'runner')) throwTo(q, r);
      return;
    }
    if (a.type === 'hike') return;
    if (a.type === 'dive' || a.type === 'jump' || a.type === 'spin' || a.type === 'stiff') {
      if (p.act && p.actT < 0.9) return;
      if (a.type === 'dive' && p === ball.carrier) { p.act = 'spin'; p.actT = 0; emit('spin', { who: p.id }); return; }
      if (a.type === 'dive') {
        // In the air: a jump for the ball; else a dive at the carrier.
        if (ball.mode === 'air' && ball.air.kind === 'pass') { p.act = 'jump'; p.actT = 0; emit('jump', { who: p.id }); return; }
        p.act = 'dive'; p.actT = 0;
        const c = ball.carrier;
        if (c) { const dx = c.x - p.x, dy = c.y - p.y, l = len(dx, dy) || 1; p.vx = (dx / l) * p.a.spd * 1.15; p.vy = (dy / l) * p.a.spd * 1.15; }
        emit('dive', { who: p.id });
        return;
      }
      p.act = a.type; p.actT = 0;
      emit(a.type, { who: p.id });
    }
  }

  // ——— the step
  play.stats = {};
  play.step = (dt, input = null) => {
    if (play.done) { stepAfter(dt); return; }
    const t0 = play.t;
    play.t += dt;
    if (t0 <= 0 && play.t > 0) snap();
    // Kneel and spike.
    if (kind === 'kneel' && play.t > 0.9) { const q = P(off, 'QB'); q.act = 'kneel'; q.actT = 0; return end({ kind: 'kneel', spot: dir > 0 ? Math.max(0.5, q.y) : Math.min(FIELD.goal - 0.5, q.y), stopClock: false }); }
    if (kind === 'spike' && play.t > 0.6) { const q = P(off, 'QB'); q.act = 'throw'; q.actT = 0; ball.mode = 'loose'; ball.carrier = null; ball.drop = { vx: 0, vy: dir, vh: -6, t: 0 }; ball.x = q.x; ball.y = q.y; ball.h = 1.6; emit('spike'); return end({ kind: 'incomplete', spot: los, stopClock: true, spike: true }); }

    for (const p of play.players) {
      p.stun = Math.max(0, p.stun - dt); p.slow = Math.max(0, p.slow - dt); p.down = Math.max(0, p.down - dt); p.cool = Math.max(0, (p.cool ?? 0) - dt);
      p.tackleCool = Math.max(0, p.tackleCool - dt); p.shed = Math.max(0, (p.shed ?? 0) - dt);
      if (p.act) { p.actT += dt; if (p.actT > 1.2 && p.act !== 'tackled') p.act = null; }
      p.hist.unshift([play.t, p.x, p.y]); if (p.hist.length > 50) p.hist.pop();
    }
    if (input?.action) userAction(play.controlled, input.action);

    for (const p of play.players) {
      if (p.down > 0 || p.stun > 0) { if (p.stun > 0) { p.vx *= 0.9; p.vy *= 0.9; } continue; }
      if (isUser(p) && p.job?.job === 'returner' && ball.carrier !== p) { returner(p, dt); continue; }
      if (isUser(p) && !(p.eng)) {
        userMove(p, input, dt);
        // A player who controls the quarterback in a run play still hands off (thinkQB does it).
        if (p.pos === 'QB' && p.team === off && kind === 'scrimmage' && offCall?.kind === 'run' && !offCall.sneak && ball.carrier === p) thinkQB(p, dt);
        if (kind === 'punt' && p.job?.job === 'punter') kickerThink(p, dt);
        continue;
      }
      if (p.team === (kind === 'kickoff' ? def : off)) thinkOffense(p, dt); else thinkDefense(p, dt);
    }
    stepEngagements(dt, input);
    integrate(play.players, dt);

    // The ball.
    if (ball.mode === 'air') {
      const a = ball.air;
      a.t += dt;
      const u = Math.min(1, a.t / a.T);
      ball.x = a.x0 + (a.x1 - a.x0) * u; ball.y = a.y0 + (a.y1 - a.y0) * u;
      ball.h = a.h0 + (a.h1 - a.h0) * u + 4 * a.peak * u * (1 - u);
      if (u >= 1) arrive();
    } else if (ball.mode === 'held' && ball.carrier) {
      ball.x = ball.carrier.x; ball.y = ball.carrier.y; ball.h = 1.1;
    } else if (ball.mode === 'fumble') stepFumble(dt);

    if (play.done) return;
    const c = ball.carrier;
    if (c && ball.mode === 'held') {
      const g = goalOf(c.team);
      // The quarterback over the line is a runner now.
      if (c.pos === 'QB' && c.team === off && !ball.thrown && !play.flags.run && (c.y - los) * dir > 0.5 && kind === 'scrimmage') {
        play.flags.scramble = true; play.flags.rusher = 'QB'; flagRun();
      }
      // Out of bounds, a score, or a tackle.
      if (!inBounds(c.x)) return downed('out');
      if ((g > 0 && c.y >= FIELD.goal) || (g < 0 && c.y <= 0)) {
        // Only in the field of play: the back of the end zone is out.
        return touchdown(c);
      }
      if (c.y > FIELD.goal + FIELD.endZone || c.y < -FIELD.endZone) return downed('out');
      tryTackles(dt);
    }
    // The player's man: back to the nearest if he has gone a long way from it (and he has nothing to do).
    if (user !== null && play.controlled && play.controlled.down > 0 && play.controlled !== ball.carrier) switchToNearest();
    if (play.t > 14) end({ kind: 'tackle', spot: ball.y, stopClock: false });
  };

  /** After the whistle: the ball bounces, everyone slows down. */
  function stepAfter(dt) {
    play.t += dt;
    for (const p of play.players) { p.down = Math.max(0, p.down - dt); halt(p, dt); if (p.act) p.actT += dt; }
    integrate(play.players, dt);
    if ((ball.mode === 'loose' || ball.mode === 'fumble') && ball.drop) {
      const f = ball.drop;
      ball.x += f.vx * dt; ball.y += f.vy * dt; f.vh -= 18 * dt; ball.h += f.vh * dt;
      if (ball.h < 0.12) { ball.h = 0.12; f.vh = Math.abs(f.vh) * 0.35; f.vx *= 0.7; f.vy *= 0.7; }
    } else if (ball.mode === 'air') {
      const a = ball.air; a.t += dt;
      const u = Math.min(1.3, a.t / a.T);
      ball.x = a.x0 + (a.x1 - a.x0) * u; ball.y = a.y0 + (a.y1 - a.y0) * u;
      ball.h = Math.max(0.12, a.h0 + (a.h1 - a.h0) * u + 4 * a.peak * u * (1 - u));
    } else if (ball.carrier) { ball.x = ball.carrier.x; ball.y = ball.carrier.y; ball.h = ball.carrier.down > 0 ? 0.35 : 1.1; }
  }

  play.P = P;
  play.switchToNearest = switchToNearest;
  return play;
}
