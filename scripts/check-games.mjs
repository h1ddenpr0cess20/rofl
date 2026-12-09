/**
 * Plays many computer-vs-computer games and checks the rules hold on every play: the spot in the field, the downs,
 * the clock, the scoring. `node scripts/check-games.mjs [games] [seed]`; prints each kind of problem it finds.
 */
import { createPlay } from '../src/sim/play.js';
import { callOffense, callDefense, wantsTimeout } from '../src/sim/coach.js';
import { createMatch, applyResult, beforeSnap, callTimeout, distanceOf, downText } from '../src/rules.js';
import { playOptions } from '../src/sim/game.js';
import { TEAMS } from '../src/teams.js';

const N = +(process.argv[2] ?? 60);
let seed = +(process.argv[3] ?? 11);
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const issues = {};
const bad = (k, info) => { (issues[k] ??= []).push(info); };
let longest = 0;
for (let i = 0; i < N; i++) {
  const teams = [TEAMS[i % 8], TEAMS[(i + 1 + (i >> 3)) % 8 === i % 8 ? (i + 2) % 8 : (i + 1 + (i >> 3)) % 8]];
  const g = createMatch({ teams, quarter: [3, 5, 8][i % 3], playoff: i % 5 === 0, rnd });
  let guard = 0, lastClock = g.clock, lastQ = 1, lastPeriod = g.period;
  while (!g.over && guard++ < 900) {
    for (const team of [0, 1]) if (wantsTimeout(g, team)) callTimeout(g, team);
    const go = beforeSnap(g);
    if (!go) continue;
    const before = { next: g.next, down: g.down, los: g.los, pos: g.possession, score: [...g.score], clock: g.clock, q: g.quarter, firstAt: g.firstAt };
    const kick = g.next === 'kickoff';
    const offCall = kick ? null : callOffense(g, rnd);
    const defCall = kick ? null : callDefense(g, rnd);
    if (!kick && !offCall) bad('noOffCall', before);
    if (before.next === 'scrimmage' && before.down === 4 && offCall?.kind === 'kneel' && g.clock > 30) bad('kneel4th', { ...before, lead: g.score[g.possession] - g.score[1 - g.possession] });
    const play = createPlay({ ...playOptions(g, offCall, defCall), rnd });
    let n = 0;
    while (!play.done && n++ < 3000) play.step(1 / 30);
    longest = Math.max(longest, play.t);
    if (!play.done) { bad('stuckPlay', { ...before, call: offCall?.name, kind: play.kind }); break; }
    const r = play.result;
    for (const k of ['spot', 'time']) if (r[k] !== undefined && !Number.isFinite(r[k])) bad('nanResult', { k, r: { ...r, stats: 0 }, call: offCall?.name });
    if (r.time > 25) bad('longPlay', { t: r.time, call: offCall?.name, kind: r.kind });
    const out = applyResult(g, r, offCall);
    if (/NaN|undefined|null/.test(out.text)) bad('badText', out.text);
    const d = [g.score[0] - before.score[0], g.score[1] - before.score[1]];
    for (const x of d) if (![0, 1, 2, 3, 6].includes(x)) bad('scoreJump', { d, out: out.text });
    if (!g.over) {
      if (g.next === 'scrimmage' && (g.los <= 0 || g.los >= 100)) bad('losInEndZone', { los: g.los, out: out.text, kind: r.kind, call: offCall?.name });
      if (g.down < 1 || g.down > 4) bad('down', g.down);
      if (!Number.isFinite(g.los) || !Number.isFinite(g.ballX) || !Number.isFinite(g.clock)) bad('nanState', { los: g.los, x: g.ballX, c: g.clock });
      if (g.clock < 0) bad('negClock', g.clock);
      if (g.quarter === lastQ && g.period === lastPeriod && g.period !== 'overtime' && g.clock > lastClock + 1e-6) bad('clockUp', { was: lastClock, now: g.clock });
      if (Math.abs(g.ballX) > 30) bad('ballX', g.ballX);
      if (g.next === 'scrimmage' && distanceOf(g) > 40) bad('farToGo', { dt: downText(g), los: g.los, firstAt: g.firstAt });
    }
    if (d[0] + d[1] === 6 && g.next !== 'pat' && !g.over) bad('noPat', out.text);
    if (before.next === 'pat' && g.next !== 'kickoff' && !g.over) bad('afterPat', g.next);
    lastClock = g.clock; lastQ = g.quarter; lastPeriod = g.period;
  }
  if (!g.over) bad('gameNotOver', { score: g.score, q: g.quarter, c: g.clock, guard });
  if (g.over && g.period === 'regulation' && g.score[0] === g.score[1]) bad('tieNoOT', g.score);
  if (g.over && g.playoff && g.winner === null) bad('playoffTie', g.score);
  const plays = g.box[0].plays + g.box[1].plays;
  if (plays < 20) bad('fewPlays', plays);
}
for (const [k, v] of Object.entries(issues)) console.log(k, v.length, JSON.stringify(v.slice(0, 3)));
console.log('done, longest play', longest.toFixed(1));
