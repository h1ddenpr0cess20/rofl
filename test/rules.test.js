import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, applyResult, beforeSnap, callTimeout, downText, clockText, distanceOf } from '../src/rules.js';
import { TEAMS } from '../src/teams.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const game = () => {
  const g = createMatch({ teams: [TEAMS[0], TEAMS[1]], quarter: 5, rnd: seq(0.2) });
  // Team 0 won the toss and receives: a touchback to its 25.
  applyResult(g, { kind: 'touchback', team: 0, spot: 25, time: 4, stats: {}, flags: {}, stopClock: true, turnover: true }, null);
  return g;
};
const run = (g, spot, extra = {}) => applyResult(g, { kind: 'tackle', team: g.possession, spot, x: 0, time: 4, stats: {}, flags: { rusher: 'RB', run: true }, stopClock: false, ...extra }, { kind: 'run', id: 'power' });

test('the opening kickoff: the toss winner receives', () => {
  const g = game();
  assert.equal(g.possession, 0);
  assert.equal(g.los, 25);
  assert.equal(downText(g), '1st & 10');
});

test('downs: ten yards is a first down; four tries and it is theirs', () => {
  const g = game();
  run(g, 29);
  assert.equal(downText(g), '2nd & 6');
  run(g, 35.5);
  assert.equal(g.down, 1);
  assert.equal(g.firstAt, 45.5);
  run(g, 36); run(g, 37); run(g, 38);
  assert.equal(g.down, 4);
  run(g, 39);
  assert.equal(g.possession, 1);
  assert.equal(g.down, 1);
  assert.equal(g.los, 39);
  assert.equal(g.firstAt, 29); // team 1 goes the other way
});

test('a touchdown is six, the kick one more, then a kickoff', () => {
  const g = game();
  applyResult(g, { kind: 'touchdown', team: 0, spot: 100, time: 6, stats: {}, flags: { rusher: 'RB', run: true }, stopClock: true }, { kind: 'run' });
  assert.equal(g.score[0], 6);
  assert.equal(g.next, 'pat');
  applyResult(g, { kind: 'fieldGoal', team: 0, spot: 85, time: 2, stats: {}, flags: {}, stopClock: true, distance: 32 }, { kind: 'fieldGoal' });
  assert.equal(g.score[0], 7);
  assert.equal(g.next, 'kickoff');
  assert.equal(g.kicker, 0);
});

test('the clock runs between plays unless it stopped; the quarter ends and the ends change', () => {
  const g = game();
  const before = g.clock;
  run(g, 28);
  assert.equal(g.clock, before - 4);
  assert.ok(g.runoff > 0);
  assert.equal(beforeSnap(g), true);
  assert.ok(g.clock < before - 4);
  g.clock = 3; g.runoff = 0;
  run(g, 30);
  assert.equal(g.quarter, 2);
  assert.equal(g.dirOf[0], -1);
  assert.equal(g.los, 70); // the same spot, from the other end
  assert.equal(distanceOf(g), 5);
});

test('timeouts stop the runoff and run out', () => {
  const g = game();
  run(g, 28);
  assert.ok(callTimeout(g, 0));
  assert.equal(g.runoff, 0);
  callTimeout(g, 0); callTimeout(g, 0);
  assert.equal(g.timeouts[0], 0);
  assert.equal(callTimeout(g, 0), false);
});

test('a safety is two, and the team that gave it up kicks from its 20', () => {
  const g = game();
  applyResult(g, { kind: 'safety', team: 0, spot: -1, time: 3, stats: {}, flags: {}, stopClock: true }, { kind: 'pass' });
  assert.equal(g.score[1], 2);
  assert.equal(g.next, 'kickoff');
  assert.equal(g.kicker, 0);
  assert.equal(g.los, 20);
});

test('the clock reads like a scoreboard', () => {
  assert.equal(clockText(65), '1:05');
  assert.equal(clockText(0.2), '0:01');
  assert.equal(clockText(-3), '0:00');
});
