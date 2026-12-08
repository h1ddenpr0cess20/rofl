/**
 * The season: every team plays every other once (seven weeks), the top four go to the playoffs (1 v 4, 2 v 3), and
 * the two winners meet in the Gear Bowl. The player's games are played; the rest are decided from the teams' ratings
 * (a quick model of drives, not the full sim, so a week goes by at once).
 */
import { TEAMS, teamById, overall } from './teams.js';

export const WEEKS = TEAMS.length - 1;

/** The round-robin schedule (the circle method): WEEKS weeks of TEAMS/2 games, home and away alternating. */
export function makeSchedule(ids, rnd = Math.random) {
  const list = [...ids];
  // Shuffle so each season is different.
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const n = list.length, weeks = [];
  for (let w = 0; w < n - 1; w++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      games.push((w + i) % 2 ? { home: a, away: b } : { home: b, away: a });
    }
    weeks.push(games);
    // Keep the first fixed, rotate the rest.
    list.splice(1, 0, list.pop());
  }
  return weeks;
}

export function createSeason(userTeam, rnd = Math.random) {
  return { year: 1, user: userTeam, week: 0, schedule: makeSchedule(TEAMS.map((t) => t.id), rnd), results: [], playoffs: null, champion: null };
}

/** The user's game this week (or in the playoff round now), or null. */
export function userGame(s) {
  if (s.champion) return null;
  if (s.playoffs) return s.playoffs.round.find((g) => !g.result && (g.home === s.user || g.away === s.user)) ?? null;
  return s.schedule[s.week]?.find((g) => g.home === s.user || g.away === s.user) ?? null;
}

/** A quick game from the ratings: each team gets its drives, and scores on them by its offense against their defense. */
export function quickGame(homeId, awayId, rnd = Math.random, playoff = false) {
  const h = teamById(homeId), a = teamById(awayId);
  const score = [0, 0];
  const offense = (t) => (t.ratings.speed + t.ratings.power + 2 * t.ratings.arm) / 4;
  const defense = (t) => (t.ratings.iron * 2 + t.ratings.speed + t.ratings.power) / 4;
  const drives = 8 + Math.floor(rnd() * 3);
  for (let i = 0; i < drives; i++) {
    for (const [k, o, d] of [[0, h, a], [1, a, h]]) {
      const edge = (offense(o) - defense(d)) / 100 + (k === 0 ? 0.02 : 0);
      const r = rnd();
      if (r < 0.21 + edge) score[k] += rnd() < 0.94 ? 7 : rnd() < 0.5 ? 8 : 6;
      else if (r < 0.34 + edge * 1.4) score[k] += 3;
      else if (r < 0.345) score[1 - k] += 2;
    }
  }
  // Tied: overtime, or a tie in the regular season now and then.
  if (score[0] === score[1]) {
    if (playoff || rnd() < 0.8) score[rnd() < 0.5 + (overall(h) - overall(a)) / 100 ? 0 : 1] += 3;
  }
  return score;
}

/** Records a game's score (the user's, or a quick one). */
export function record(s, game, score) {
  game.result = { home: score[0], away: score[1] };
  if (!s.playoffs) s.results.push({ week: s.week, home: game.home, away: game.away, hs: score[0], as: score[1] });
}

/** Finishes the week: every game not played yet is decided quickly; then the next week, or the playoffs. */
export function finishWeek(s, rnd = Math.random) {
  if (s.champion) return;
  if (s.playoffs) {
    for (const g of s.playoffs.round) if (!g.result) record(s, g, quickGame(g.home, g.away, rnd, true));
    const winners = s.playoffs.round.map((g) => (g.result.home > g.result.away ? g.home : g.away));
    s.playoffs.done.push(s.playoffs.round);
    if (winners.length === 1) { s.champion = winners[0]; return; }
    // The final at the better seed's place.
    const seed = (id) => s.playoffs.seeds.indexOf(id);
    const [x, y] = winners.sort((p, q) => seed(p) - seed(q));
    s.playoffs.round = [{ home: x, away: y, name: 'Gear Bowl' }];
    return;
  }
  for (const g of s.schedule[s.week]) if (!g.result) record(s, g, quickGame(g.home, g.away, rnd));
  s.week++;
  if (s.week >= WEEKS) {
    const seeds = standings(s).slice(0, 4).map((r) => r.id);
    s.playoffs = { seeds, round: [{ home: seeds[0], away: seeds[3], name: 'Semifinal' }, { home: seeds[1], away: seeds[2], name: 'Semifinal' }], done: [] };
  }
}

/** The table: wins, losses, ties, points for and against; sorted by winning percentage, then head to head, then point difference. */
export function standings(s) {
  const rows = new Map(TEAMS.map((t) => [t.id, { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0 }]));
  for (const r of s.results) {
    const h = rows.get(r.home), a = rows.get(r.away);
    h.pf += r.hs; h.pa += r.as; a.pf += r.as; a.pa += r.hs;
    if (r.hs > r.as) { h.w++; a.l++; } else if (r.as > r.hs) { a.w++; h.l++; } else { h.t++; a.t++; }
  }
  const pct = (r) => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t);
  const beat = (x, y) => s.results.some((r) => (r.home === x && r.away === y && r.hs > r.as) || (r.away === x && r.home === y && r.as > r.hs));
  return [...rows.values()].sort((x, y) => pct(y) - pct(x) || (beat(x.id, y.id) ? -1 : beat(y.id, x.id) ? 1 : 0) || (y.pf - y.pa) - (x.pf - x.pa) || overall(teamById(y.id)) - overall(teamById(x.id)));
}

export const recordText = (r) => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`;
