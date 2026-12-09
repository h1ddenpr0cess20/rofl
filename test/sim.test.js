import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlay } from '../src/sim/play.js';
import { simGame } from '../src/sim/game.js';
import { rosterOf } from '../src/roster.js';
import { TEAMS } from '../src/teams.js';
import { OFFENSE_PLAYS, DEFENSE_PLAYS, offensePlay } from '../src/playbook.js';

const lcg = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const rosters = [rosterOf(TEAMS[0]), rosterOf(TEAMS[1])];
const finish = (p) => { let n = 0; while (!p.done && n++ < 3000) p.step(1 / 60); return p; };

test('every offensive play against every defense ends, with a result the rules can read', () => {
  const rnd = lcg(3);
  for (const oc of OFFENSE_PLAYS) for (const dc of DEFENSE_PLAYS) {
    const p = finish(createPlay({ kind: 'scrimmage', rosters, off: 0, dir: 1, los: 30, offCall: oc, defCall: dc, user: null, rnd }));
    assert.ok(p.done, `${oc.id} v ${dc.id} never ended`);
    assert.ok(Number.isFinite(p.result.spot), `${oc.id} v ${dc.id}: no spot`);
    assert.ok(p.result.time > 0 && p.result.time <= 14.1);
  }
});

test('both directions: a play going the other way mirrors', () => {
  const rnd = lcg(5);
  const p = finish(createPlay({ kind: 'scrimmage', rosters, off: 1, dir: -1, los: 70, offCall: offensePlay('power'), user: null, rnd }));
  assert.ok(p.result.spot < 75 && p.result.spot > 20);
});

test('kicks: a kickoff, a punt and a field goal all end', () => {
  const rnd = lcg(9);
  for (const kind of ['kickoff', 'punt', 'fieldGoal']) {
    const p = finish(createPlay({ kind, rosters, off: 0, dir: 1, los: kind === 'fieldGoal' ? 80 : 35, offCall: kind === 'punt' ? offensePlay('punt') : kind === 'fieldGoal' ? offensePlay('field-goal') : null, user: null, rnd }));
    assert.ok(p.done, kind);
  }
});

test('a punt is kicked, not run', () => {
  const rnd = lcg(11);
  for (let i = 0; i < 10; i++) {
    const p = finish(createPlay({ kind: 'punt', rosters, off: 0, dir: 1, los: 30, offCall: offensePlay('punt'), user: null, rnd }));
    assert.ok(p.events.some((e) => e.type === 'kick'));
  }
});

test('a whole game plays out to a final with a sane score', () => {
  const g = simGame([TEAMS[2], TEAMS[5]], { quarter: 3, rnd: lcg(21) });
  assert.ok(g.over);
  assert.ok(g.score.every((s) => s >= 0 && s < 80));
  assert.ok(g.box[0].plays + g.box[1].plays > 30);
});

test('a receiver slows into his break instead of running past it, so the ball is thrown to where he is', () => {
  const rnd = lcg(5);
  const curl = offensePlay('curl-flat');
  let worst = 0, thrown = 0;
  for (const dc of DEFENSE_PLAYS) {
    const p = createPlay({ kind: 'scrimmage', rosters, off: 0, dir: 1, los: 30, offCall: curl, defCall: dc, user: null, rnd });
    let target = null, a = null, n = 0;
    while (!p.done && n++ < 3000) {
      const was = p.ball.air;
      p.step(1 / 60);
      if (p.ball.air?.kind === 'pass' && p.ball.air.target) { a = p.ball.air; target = a.target; }
      // The step it lands: where the target is against where the ball came down.
      if (a && was === a && (a.t >= a.T || p.ball.air !== a)) { worst = Math.max(worst, Math.hypot(target.x - a.x1, target.y - a.y1)); thrown++; a = null; }
    }
  }
  assert.ok(thrown > 3, 'the play was thrown');
  // (The throw's own aim is off by a yard or two on purpose; a receiver who overshot his curl was 6 to 9 yards away.)
  assert.ok(worst < 4.5, `a pass came down ${worst.toFixed(1)} yd from its receiver`);
});
