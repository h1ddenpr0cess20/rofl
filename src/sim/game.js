/**
 * Ties the rules (rules.js) to the plays (play.js): what the next play is, set up from the game's state, and whole
 * games played computer against computer with nothing drawn (the league's other games, the tests, scripts/sim-games).
 */
import { createPlay } from './play.js';
import { callOffense, callDefense, wantsTimeout } from './coach.js';
import { createMatch, applyResult, beforeSnap, callTimeout, playSetup } from '../rules.js';
import { EVEN } from './difficulty.js';

/** What createPlay is for the call `offCall` (playbook.js), in the game's present state. */
export function playOptions(g, offCall, defCall, extra = {}) {
  const s = playSetup(g);
  const base = { rosters: g.rosters, off: s.off, dir: s.dir, ballX: s.ballX, user: g.user, diff: extra.diff ?? EVEN, ...extra };
  if (s.kind === 'kickoff') return { ...base, kind: 'kickoff', los: s.los, ballX: 0 };
  const k = offCall?.kind;
  if (s.kind === 'pat') {
    if (k === 'fieldGoal') return { ...base, kind: 'fieldGoal', los: s.kickLos, ballX: 0, offCall, defCall };
    return { ...base, kind: 'scrimmage', los: s.los, ballX: 0, offCall, defCall };
  }
  const kind = k === 'punt' || k === 'fieldGoal' || k === 'kneel' || k === 'spike' ? k : 'scrimmage';
  return { ...base, kind, los: s.los, offCall, defCall };
}

/** Plays a game out, the computer on both sides. Returns the finished game (rules.js). */
export function simGame(teams, { quarter = 5, playoff = false, rnd = Math.random, dt = 1 / 30, onPlay = null } = {}) {
  const g = createMatch({ teams, user: null, quarter, playoff, rnd });
  let guard = 0;
  while (!g.over && guard++ < 600) {
    // Timeouts, between plays.
    for (const team of [0, 1]) if (wantsTimeout(g, team)) callTimeout(g, team);
    const go = beforeSnap(g);
    if (!go) continue;
    const kick = g.next === 'kickoff';
    const offCall = kick ? null : callOffense(g, rnd);
    const defCall = kick ? null : callDefense(g, rnd);
    const play = createPlay({ ...playOptions(g, offCall, defCall), rnd });
    let n = 0;
    while (!play.done && n++ < 2000) play.step(dt);
    const out = applyResult(g, play.result, offCall);
    onPlay?.(g, play, offCall, defCall, out);
  }
  return g;
}
