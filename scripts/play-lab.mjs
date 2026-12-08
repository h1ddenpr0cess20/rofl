/** Runs plays CPU against CPU and prints what they gain: `node scripts/play-lab.mjs [n]`. */
import { createPlay } from '../src/sim/play.js';
import { rosterOf } from '../src/roster.js';
import { TEAMS } from '../src/teams.js';
import { OFFENSE_PLAYS, DEFENSE_PLAYS } from '../src/playbook.js';

const n = +(process.argv[2] ?? 40);
const rosters = [rosterOf(TEAMS[6]), rosterOf(TEAMS[6])];
function run(offCall, defCall) {
  const play = createPlay({ kind: 'scrimmage', rosters, off: 0, dir: 1, los: 30, offCall, defCall, user: null });
  let guard = 0;
  while (!play.done && guard++ < 2000) play.step(1 / 60);
  const r = play.result;
  return { r, gain: r.turnover ? null : (r.spot - 30), events: play.events.map((e) => e.type) };
}
const rows = [];
for (const oc of OFFENSE_PLAYS) {
  const out = { kinds: {}, gains: [], ints: 0, t: 0 };
  for (let i = 0; i < n; i++) {
    const dc = DEFENSE_PLAYS[i % DEFENSE_PLAYS.length];
    const { r, gain } = run(oc, dc);
    out.kinds[r.kind] = (out.kinds[r.kind] ?? 0) + 1;
    if (r.flags.turnover) out.ints++;
    if (gain !== null) out.gains.push(r.kind === 'touchdown' ? 70 : gain);
    out.t += r.time;
  }
  const avg = out.gains.reduce((a, b) => a + b, 0) / Math.max(1, out.gains.length);
  rows.push([oc.name.padEnd(15), avg.toFixed(1).padStart(6), (out.t / n).toFixed(1).padStart(5) + 's', JSON.stringify(out.kinds), 'TO ' + out.ints]);
}
for (const r of rows) console.log(r.join('  '));
