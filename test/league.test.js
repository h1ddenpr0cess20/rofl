import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSchedule, createSeason, finishWeek, standings, userGame, record, WEEKS } from '../src/league.js';
import { TEAMS } from '../src/teams.js';

const lcg = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

test('the schedule: everyone plays everyone once, once a week', () => {
  const ids = TEAMS.map((t) => t.id);
  const weeks = makeSchedule(ids, lcg(1));
  assert.equal(weeks.length, WEEKS);
  const met = new Set();
  for (const w of weeks) {
    const playing = w.flatMap((g) => [g.home, g.away]);
    assert.equal(new Set(playing).size, ids.length);
    for (const g of w) met.add([g.home, g.away].sort().join());
  }
  assert.equal(met.size, (ids.length * (ids.length - 1)) / 2);
});

test('a season goes through the playoffs to a champion', () => {
  const rnd = lcg(4);
  const s = createSeason('det', rnd);
  for (let w = 0; w < WEEKS; w++) {
    const g = userGame(s);
    assert.ok(g);
    record(s, g, g.home === 'det' ? [24, 10] : [10, 24]);
    finishWeek(s, rnd);
  }
  assert.equal(standings(s)[0].id, 'det');
  assert.ok(s.playoffs);
  let guard = 0;
  while (!s.champion && guard++ < 4) finishWeek(s, rnd);
  assert.ok(s.champion);
});
