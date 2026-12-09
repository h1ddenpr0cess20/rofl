import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as GFX from 'madness-engine/gfx';
import { createPlay } from '../src/sim/play.js';
import { rosterOf } from '../src/roster.js';
import { TEAMS } from '../src/teams.js';
import { OFFENSE_PLAYS, DEFENSE_PLAYS, offensePlay } from '../src/playbook.js';
import { FIELD } from '../src/field.js';
import { createReferee, signalFor, spotFor } from '../src/referee.js';

const lcg = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const rosters = [rosterOf(TEAMS[0]), rosterOf(TEAMS[1])];
const ref = createReferee(GFX, new GFX.Scene(), { detail: 0.4 });

/** Runs `play` to its end and a second past it, the referee working it; what he did. */
function work(play) {
  const dt = 1 / 30;
  let closest = Infinity, closeFor = 0, out = false, n = 0, upfield = false;
  const step = (after) => {
    ref.sync(play, dt, n * dt, { after });
    n++;
    // While the ball is still back with the offense, he stays back there too.
    const back = play.kind !== 'kickoff' && !play.done && play.ball.owner === play.off && (play.ball.y - play.los) * play.dir < 0;
    if (back && (ref.y - play.los) * play.dir > -5) upfield = true;
    const d = Math.min(...play.players.map((p) => Math.hypot(p.x - ref.x, p.y - ref.y)));
    closest = Math.min(closest, d);
    if (d < 1) closeFor += dt;
    if (Math.abs(ref.x) > FIELD.half || ref.y < -FIELD.endZone || ref.y > FIELD.goal + FIELD.endZone) out = true;
  };
  while (!play.done && n < 1200) { play.step(dt); step(null); }
  for (let i = 0; i < 45; i++) { play.step(dt); step({}); }
  return { closest, closeFor, out, upfield, signal: ref.signal };
}

test('before the snap the referee stands behind the offense, off to the quarterback\'s right', () => {
  for (const dir of [1, -1]) {
    const play = createPlay({ kind: 'scrimmage', rosters, off: 0, dir, los: 50, offCall: offensePlay('inside-zone'), defCall: DEFENSE_PLAYS[0], user: null, rnd: lcg(1) });
    const [x, y] = spotFor(play, { x: 0, y: 50 });
    assert.ok((y - 50) * dir < -10, `behind the line: ${y}`);
    assert.ok(x * dir > 0, `to the right: ${x}`);
  }
});

test('the referee works every play on the field and out of everybody\'s way', () => {
  const rnd = lcg(7);
  for (const oc of OFFENSE_PLAYS) {
    const dc = DEFENSE_PLAYS[Math.floor(rnd() * DEFENSE_PLAYS.length)];
    const play = createPlay({ kind: 'scrimmage', rosters, off: 0, dir: rnd() < 0.5 ? 1 : -1, los: 20 + rnd() * 60, offCall: oc, defCall: dc, user: null, rnd });
    const r = work(play);
    assert.ok(!r.out, `${oc.id}: off the field`);
    assert.ok(!r.upfield, `${oc.id}: up near the line while the ball was still behind it`);
    assert.ok(r.closeFor < 0.5, `${oc.id}: within a yard of a player for ${r.closeFor.toFixed(2)} s`);
  }
  for (const kind of ['kickoff', 'punt', 'fieldGoal']) {
    const play = createPlay({ kind, rosters, off: 0, dir: 1, los: kind === 'fieldGoal' ? 75 : 35, offCall: kind === 'punt' ? offensePlay('punt') : kind === 'fieldGoal' ? offensePlay('field-goal') : null, user: null, rnd });
    const r = work(play);
    assert.ok(!r.out, `${kind}: off the field`);
    assert.ok(!r.upfield, `${kind}: up near the line while the ball was still behind it`);
  }
});

test('after the whistle he signals what happened', () => {
  assert.equal(signalFor({ kind: 'touchdown' }), 'up');
  assert.equal(signalFor({ kind: 'fieldGoal' }), 'up');
  assert.equal(signalFor({ kind: 'incomplete' }), 'wave');
  assert.equal(signalFor({ kind: 'fieldGoalMiss' }), 'wave');
  assert.equal(signalFor({ kind: 'safety' }), 'safety');
  assert.equal(signalFor({ kind: 'tackle' }), null);
  // A real one: plays run until one ends incomplete, and he waves it off once he has stopped.
  const rnd = lcg(13);
  let seen = false;
  for (let i = 0; i < 60 && !seen; i++) {
    const play = createPlay({ kind: 'scrimmage', rosters, off: 0, dir: 1, los: 30, offCall: offensePlay('four-verts'), defCall: DEFENSE_PLAYS[i % DEFENSE_PLAYS.length], user: null, rnd });
    const r = work(play);
    if (play.result.kind === 'incomplete') { assert.equal(r.signal, 'wave'); seen = true; }
  }
  assert.ok(seen, 'no incomplete pass in 60 tries');
});
