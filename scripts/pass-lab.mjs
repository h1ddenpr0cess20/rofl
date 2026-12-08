import { createPlay } from '../src/sim/play.js';
import { rosterOf } from '../src/roster.js';
import { TEAMS } from '../src/teams.js';
import { OFFENSE_PLAYS, DEFENSE_PLAYS } from '../src/playbook.js';
const n = +(process.argv[2] ?? 200);
const rosters = [rosterOf(TEAMS[6]), rosterOf(TEAMS[6])];
const passes = OFFENSE_PLAYS.filter((p) => p.kind === 'pass');
let att = 0, cmp = 0, air = 0, yac = 0, ints = 0, sacks = 0, broken = 0, tackles = 0, tds = 0, plays = 0, sep = 0, sepN = 0, throwT = 0;
for (let i = 0; i < n; i++) {
  const oc = passes[i % passes.length], dc = DEFENSE_PLAYS[i % DEFENSE_PLAYS.length];
  const play = createPlay({ kind: 'scrimmage', rosters, off: 0, dir: 1, los: 30, offCall: oc, defCall: dc, user: null });
  let g = 0; let catchY = null;
  while (!play.done && g++ < 2000) {
    play.step(1 / 60);
    if (play.events.at(-1)?.type === 'catch' && catchY === null) catchY = play.ball.y;
  }
  const r = play.result; plays++;
  const ev = play.events.map((e) => e.type);
  if (ev.includes('throw')) { att++; throwT += play.events.find((e) => e.type === 'throw').t; }
  if (ev.includes("catch")) { cmp++; air += catchY - 30; const y = (r.kind === "touchdown" ? 100 : r.spot) - catchY; yac += y; (globalThis.Y ??= []).push(Math.round(y)); }
  if (ev.includes('interception')) ints++;
  if (r.kind === 'sack') sacks++;
  if (r.kind === 'touchdown') tds++;
  broken += ev.filter((e) => e === 'broken').length; tackles += ev.filter((e) => e === 'tackle').length;
}
console.log({ plays, att, cmpPct: (cmp / att * 100).toFixed(0), airPerCmp: (air / cmp).toFixed(1), yacPerCmp: (yac / cmp).toFixed(1), ints, sacks, tds, brokenPerTackle: (broken / Math.max(1, tackles)).toFixed(2), throwT: (throwT / att).toFixed(2) });
const Ys = globalThis.Y.sort((a, b) => a - b); console.log("yac pctl", [0.25, 0.5, 0.75, 0.9].map((q) => Ys[Math.floor(q * Ys.length)]));
