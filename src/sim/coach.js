/**
 * The computer's coach: what it calls on offense and defense, by the down, the distance, the field, the score and the
 * clock, and how its team likes to play (teams.js `run`). It also decides the fourth downs, the tries after a
 * touchdown, the kneels and the timeouts. The player's opponent uses it, and so does every game the league plays
 * without him.
 */
import { OFFENSE_PLAYS, DEFENSE_PLAYS, offensePlay, defensePlay } from '../playbook.js';
import { distanceOf, yardsToGoal, lateInHalf } from '../rules.js';

const pick = (rnd, weights) => {
  const total = Object.values(weights).reduce((a, b) => a + Math.max(0, b), 0);
  let r = rnd() * total;
  for (const [id, w] of Object.entries(weights)) { r -= Math.max(0, w); if (r <= 0) return id; }
  return Object.keys(weights)[0];
};

const RUNS = OFFENSE_PLAYS.filter((p) => p.kind === 'run' && !p.sneak).map((p) => p.id);
const PASSES = OFFENSE_PLAYS.filter((p) => p.kind === 'pass' && p.id !== 'hail-mary').map((p) => p.id);
const SHORT = ['slant-flat', 'stick', 'bubble', 'mesh', 'curl-flat', 'hb-screen'];
const DEEP = ['four-verts', 'dagger', 'smash', 'flood', 'pa-boot'];

/** The field goal's length from here (the kick is from seven yards back, and the posts are at the back of the end zone). */
export const fieldGoalLength = (g) => yardsToGoal(g) + 17;

/** The longest kick the coach will try. */
const longest = (g, team) => 44 + Math.round(18 * (g.rosters[team].kick - 0.72) / 0.2);

/** Seconds left in the half (the game, in the second half). */
const leftInHalf = (g) => (g.period === 'overtime' ? g.clock : (g.quarter === 1 || g.quarter === 3 ? g.quarterLength : 0) + g.clock);
const leftInGame = (g) => (g.period === 'overtime' ? g.clock : (4 - g.quarter) * g.quarterLength + g.clock);

/** The offense's call: a play from the book (playbook.js), or a special one (punt, field goal, kneel, spike). */
export function callOffense(g, rnd = Math.random) {
  const team = g.possession, t = g.teams[team];
  const lead = g.score[team] - g.score[1 - team];
  const togo = distanceOf(g), ytg = yardsToGoal(g), down = g.down;
  const half = leftInHalf(g), game = leftInGame(g);
  const secondHalf = g.quarter >= 3 || g.period === 'overtime';

  if (g.next === 'pat') return offensePlay(goForTwo(g, team) ? pickTwo(rnd) : 'field-goal');

  // Run out the clock: ahead, late, and the other team can't get it back.
  const canKneelOut = secondHalf && lead > 0 && game <= (5 - down) * 40 - g.timeouts[1 - team] * 38 && (down < 4 || game <= 5);
  if (canKneelOut && g.period !== 'overtime') return offensePlay('kneel');
  if (!secondHalf && half <= 30 && ytg > 70 && lead >= 0 && down < 4) return offensePlay('kneel');

  // The end of a half: a field goal on the last play if it is in range, a hail mary if not.
  const lastPlay = lateInHalf(g) && half <= 7;
  if (lastPlay) {
    const needTD = secondHalf && lead < 0 && lead < -3;
    if (fieldGoalLength(g) <= longest(g, team) + 3 && !needTD) return offensePlay('field-goal');
    if (ytg > 25) return offensePlay('hail-mary');
    return offensePlay(pick(rnd, { 'four-verts': 2, flood: 1, smash: 1, 'pa-boot': 1 }));
  }

  if (down === 4) {
    const d = fourthDown(g, team, rnd);
    if (d !== 'go') return offensePlay(d);
  }

  // Short yardage at the goal line: the sneak, or power.
  if (togo <= 1 && (down >= 3 || ytg <= 2) && rnd() < 0.45) return offensePlay('sneak');

  // How likely a run, from the team's own lean, moved by the situation.
  let run = t.run + 0.1;
  if (togo <= 2) run += 0.25;
  else if (togo >= 8 && down >= 2) run -= down >= 3 ? 0.4 : 0.15;
  if (down === 1 && togo >= 10) run += 0.05;
  if (secondHalf && lead > 7 && game < 420) run += 0.25; // protect the lead, run the clock
  if (lead < 0 && game < 300) run -= 0.25 + Math.min(0.3, -lead / 40);
  if (lateInHalf(g) && lead <= 0) run -= 0.3;
  run = Math.max(0.05, Math.min(0.9, run));

  if (rnd() < run) {
    const w = Object.fromEntries(RUNS.map((id) => [id, 1]));
    if (t.ratings.speed >= 84) { w['outside-zone'] += 1; w.toss += 0.8; }
    if (t.ratings.power >= 84) { w.power += 1.2; w['inside-zone'] += 1; w.counter += 0.6; }
    if (togo <= 2) { w.power += 1.5; w['inside-zone'] += 1; w.toss = 0.2; w.draw = 0.2; }
    if (togo >= 7) { w.draw += 1.2; }
    return offensePlay(pick(rnd, w));
  }
  const w = Object.fromEntries(PASSES.map((id) => [id, 1]));
  if (togo <= 5) for (const id of SHORT) w[id] += 1.2;
  if (togo >= 12) for (const id of DEEP) w[id] += 1.4;
  if (t.ratings.arm >= 86) for (const id of DEEP) w[id] += 0.6;
  if (ytg <= 12) { w['four-verts'] = 0.3; w['hb-screen'] = 0.3; w.flood += 0.6; w.smash += 0.8; w['slant-flat'] += 0.8; }
  if (down === 1 && !lateInHalf(g)) w['pa-boot'] += 0.8;
  if (lateInHalf(g)) { w['hb-screen'] = 0.2; w.mesh += 0.3; w.flood += 0.6; } // to the sideline
  return offensePlay(pick(rnd, w));
}

/** On fourth down: 'punt', 'field-goal' or 'go'. */
export function fourthDown(g, team, rnd = Math.random) {
  const togo = distanceOf(g), ytg = yardsToGoal(g);
  const lead = g.score[team] - g.score[1 - team];
  const game = leftInGame(g);
  const secondHalf = g.quarter >= 3 || g.period === 'overtime';
  const fg = fieldGoalLength(g);
  const inRange = fg <= longest(g, team);
  // Desperate: behind late, the kick won't do.
  const desperate = secondHalf && lead < 0 && (game < 150 || (game < 300 && lead < -8));
  if (desperate && !(inRange && lead >= -3)) return 'go';
  if (g.period === 'overtime' && inRange) return 'field-goal';
  // The modern chart, roughly: go for it on short yardage across midfield, and on fourth and inches anywhere past
  // your own 40.
  const go = (togo <= 1 && ytg <= 60) || (togo <= 2 && ytg <= 45) || (togo <= 4 && ytg <= 38 && !inRange) || (togo <= 3 && ytg <= 5);
  if (go && !(secondHalf && lead > 0 && game < 120)) return 'go';
  if (inRange) return 'field-goal';
  if (ytg <= 36) return togo <= 5 ? 'go' : 'punt'; // too close to punt, too far to kick: no man's land
  return 'punt';
}

/** Two points rather than one, by the usual chart (late in the game, behind by the right number). */
export function goForTwo(g, team) {
  const lead = g.score[team] - g.score[1 - team]; // after the six
  const secondHalf = g.quarter >= 3;
  if (!secondHalf || g.period === 'overtime') return false;
  if (g.quarter === 3 && g.clock > g.quarterLength / 2) return false;
  return [-2, -5, -10, 1, 5, 12].includes(lead);
}
const pickTwo = (rnd) => pick(rnd, { 'slant-flat': 1.2, stick: 1.2, flood: 1, mesh: 1, power: 0.8, 'inside-zone': 0.6 });

/** The defense's call. */
export function callDefense(g, rnd = Math.random) {
  const team = 1 - g.possession, t = g.teams[team];
  const lead = g.score[team] - g.score[g.possession];
  const togo = distanceOf(g), ytg = yardsToGoal(g), down = g.down;
  const half = leftInHalf(g), game = leftInGame(g);
  const w = Object.fromEntries(DEFENSE_PLAYS.map((p) => [p.id, 1]));
  w.prevent = 0; w['run-commit'] = 0.3; w['cover-0'] = 0.4;
  // Aggressive defenses blitz more; ball-hawks play zone.
  if (t.ratings.iron >= 88) { w['cover-1'] += 0.6; w['fire-zone'] += 0.6; w['cover-1-robber'] += 0.5; }
  if (t.ratings.speed >= 86) { w['cover-3'] += 0.4; w['tampa-2'] += 0.5; }
  if (togo <= 2) { w['run-commit'] += 2; w['cover-0'] += 0.8; w['cover-1-robber'] += 0.6; w['cover-4'] = 0.4; }
  if (togo >= 10 && down >= 2) { w['cover-4'] += 1; w['cover-3'] += 0.8; w['2-man'] += 0.6; w['cover-0'] = 0.1; w['run-commit'] = 0; }
  if (down === 3 && togo >= 4 && togo <= 8) { w['fire-zone'] += 0.8; w['cover-1'] += 0.6; w['2-man'] += 0.5; }
  if (ytg <= 8) { w['cover-1'] += 0.6; w['cover-0'] += 0.6; w['cover-4'] = 0.3; w['run-commit'] += ytg <= 3 ? 1.5 : 0.3; }
  // Protecting a lead late: keep everything in front.
  if (lead > 0 && (half < 60 || (lead > 8 && game < 120)) && ytg > 25) { w.prevent += 2.5; w['cover-4'] += 1; w['cover-0'] = 0; }
  if (g.next === 'pat' || ytg <= 2) { w['run-commit'] += 1; w['cover-0'] += 0.8; w.prevent = 0; }
  return defensePlay(pick(rnd, w));
}

/**
 * Whether the computer's `team` calls a timeout now, between plays: when it is behind late and the clock is running
 * (on offense, to save time; on defense, to get the ball back). Not with the clock already stopped.
 */
export function wantsTimeout(g, team) {
  if (g.timeouts[team] <= 0 || g.runoff <= 0 || g.next !== 'scrimmage') return false;
  const lead = g.score[team] - g.score[1 - team];
  const secondHalf = g.quarter >= 3 || g.period === 'overtime';
  const half = leftInHalf(g);
  if (half > 120) return false;
  const onOffense = g.possession === team;
  if (onOffense) {
    // Driving at the end of a half, with points to get.
    if (secondHalf ? lead <= 0 : yardsToGoal(g) < 60) return true;
    return false;
  }
  // On defense: behind or tied late in the game, and the other team is trying to run it out.
  return secondHalf && lead <= 0 && leftInGame(g) < 150;
}
