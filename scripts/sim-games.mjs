/**
 * Plays whole games, computer against computer, and prints the scores and what the averages look like:
 * `node scripts/sim-games.mjs [games] [quarter minutes] [--log]`.
 */
import { simGame } from '../src/sim/game.js';
import { TEAMS } from '../src/teams.js';
import { clockText, quarterText } from '../src/rules.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const n = +(args[0] ?? 12), quarter = +(args[1] ?? 5);
const log = process.argv.includes('--log');

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

const sum = { pts: 0, plays: 0, td: 0, fg: 0, fga: 0, punts: 0, to: 0, passYds: 0, rushYds: 0, att: 0, cmp: 0, rush: 0, sacks: 0, ties: 0, ot: 0, safeties: 0, ms: 0 };
const wins = Object.fromEntries(TEAMS.map((t) => [t.id, [0, 0]]));
for (let i = 0; i < n; i++) {
  const a = TEAMS[i % TEAMS.length], b = TEAMS[(i * 3 + 1 + Math.floor(i / TEAMS.length)) % TEAMS.length];
  const teams = [a, b === a ? TEAMS[(i + 1) % TEAMS.length] : b];
  const t0 = performance.now();
  const g = simGame(teams, { quarter, rnd, onPlay: log && i === 0 ? (g, p, oc, dc, out) => console.log(`  ${quarterText(g)} ${clockText(g.clock)}  ${g.teams[g.possession].abbr}  ${(oc?.name ?? 'Kickoff').padEnd(15)} vs ${(dc?.name ?? '').padEnd(15)} ${out.text}  [${g.score.join('-')}]`) : null });
  sum.ms += performance.now() - t0;
  console.log(`${teams[0].abbr} ${String(g.score[0]).padStart(2)} - ${String(g.score[1]).padStart(2)} ${teams[1].abbr}${g.period === 'overtime' ? ' (OT)' : ''}   plays ${g.box[0].plays + g.box[1].plays}`);
  for (const k of [0, 1]) {
    const b = g.box[k];
    sum.pts += g.score[k]; sum.plays += b.plays; sum.td += b.passTD + b.rushTD; sum.fg += b.fgMade; sum.fga += b.fgAtt; sum.punts += b.punts; sum.to += b.turnovers;
    sum.passYds += b.passYds; sum.rushYds += b.rushYds; sum.att += b.passAtt; sum.cmp += b.passCmp; sum.rush += b.rushAtt; sum.sacks += b.sacks;
  }
  sum.safeties += g.log.filter((e) => e.how === 'Safety').length;
  if (g.winner === null) sum.ties++; else wins[teams[g.winner].id][0]++;
  if (g.winner !== null) wins[teams[1 - g.winner].id][1]++;
  if (g.period === 'overtime') sum.ot++;
}
const per = (v) => (v / (2 * n)).toFixed(1);
console.log(`\nper team per game: points ${per(sum.pts)}, plays ${per(sum.plays)}, TDs ${per(sum.td)}, FG ${per(sum.fg)}/${per(sum.fga)}, punts ${per(sum.punts)}, turnovers ${per(sum.to)}, sacks ${per(sum.sacks)}`);
console.log(`passing ${per(sum.cmp)}/${per(sum.att)} for ${per(sum.passYds)} (${(100 * sum.cmp / Math.max(1, sum.att)).toFixed(0)}%), rushing ${per(sum.rush)} for ${per(sum.rushYds)} (${(sum.rushYds / Math.max(1, sum.rush)).toFixed(1)} a carry)`);
console.log(`ties ${sum.ties}, overtime ${sum.ot}, safeties ${sum.safeties}, ${(sum.ms / n).toFixed(0)} ms a game`);
console.log(Object.entries(wins).map(([k, [w, l]]) => `${k} ${w}-${l}`).join('  '));
