/**
 * A game: the score, the clock, the downs, who has the ball and which way he is going, and what comes next. The plays
 * themselves are sim/play.js; this takes each one's result and moves the game on by the rules.
 *
 * Four quarters, the ends changed after each; a kickoff to start each half and after every score; four downs to make
 * ten yards; a touchdown is six and then a kick for one (from the 15) or a try for two (from the 2); a field goal three;
 * a safety two, and the team that gave it up kicks off from its own 20. The clock runs through a play that ends in
 * bounds, and between plays (the huddle, `RUNOFF`); it stops on an incompletion, a score, a change of possession, a
 * timeout, at the two-minute warning, and in the last two minutes of a half when the carrier goes out of bounds. Three
 * timeouts a half. Tied after four, a sudden-death overtime period; still tied, a tie (but a playoff game goes on).
 */
import { FIELD, hashOf, toGo } from './field.js';
import { rosterOf } from './roster.js';

export const RUNOFF = 22; // game seconds between plays, the clock running
export const QUARTER_LENGTHS = Object.freeze([3, 5, 8]); // minutes

export function createMatch({ teams, user = null, quarter = 5, playoff = false, rnd = Math.random }) {
  const g = {
    teams, user, playoff, rosters: teams.map(rosterOf),
    quarterLength: quarter * 60,
    score: [0, 0], quarter: 1, clock: quarter * 60, period: 'regulation',
    possession: 0, dirOf: [1, -1], los: 35, ballX: 0, down: 1, firstAt: 45,
    timeouts: [3, 3], next: 'kickoff', kicker: 0, runoff: 0, warned: { 2: false, 4: false },
    over: false, winner: null, log: [], drive: null, receivedFirst: 0, rnd,
    box: [freshBox(), freshBox()],
  };
  // The toss: the winner takes the ball; the other kicks off.
  const receiver = rnd() < 0.5 ? 0 : 1;
  g.receivedFirst = receiver;
  g.kicker = 1 - receiver;
  setKickoff(g, g.kicker, 35);
  return g;
}

function freshBox() {
  return { passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, ints: 0, rushAtt: 0, rushYds: 0, rushTD: 0, sacks: 0, sacked: 0, firstDowns: 0, turnovers: 0, plays: 0, yards: 0, top: 0,
    fgMade: 0, fgAtt: 0, punts: 0, rec: {}, rush: {}, tackles: {}, bigPlays: 0, returnYds: 0 };
}

/** Kickoff by `team` from its own `from` yard line. */
function setKickoff(g, team, from) {
  g.next = 'kickoff';
  g.kicker = team;
  g.possession = team;
  const dir = g.dirOf[team];
  g.los = dir > 0 ? from : FIELD.goal - from;
  g.ballX = 0;
}

function firstDown(g, team, spot, x = 0) {
  g.possession = team;
  g.los = spot; g.ballX = hashOf(x);
  g.down = 1;
  const dir = g.dirOf[team];
  g.firstAt = dir > 0 ? Math.min(FIELD.goal, spot + 10) : Math.max(0, spot - 10);
  g.next = 'scrimmage';
}

/**
 * Practice: the ball put down for `team`, first and ten, at its own `own` yard line (0 to 100, from its own goal line).
 * Nothing else changes: the score, the clock and the quarter are the game's, and stay as they were.
 */
export function setPractice(g, team, own) {
  const dir = g.dirOf[team];
  firstDown(g, team, dir > 0 ? own : FIELD.goal - own, 0);
  g.runoff = 0;
}

const RUNNING = ['score', 'quarter', 'clock', 'period', 'timeouts', 'warned', 'box', 'log', 'drive', 'runoff', 'over', 'winner'];
/**
 * Practice: remembers what the game was keeping (the score, the clock, the stats); the function it returns puts all of
 * it back, so a play can be scored for its result (the text, the first down) and leave no mark.
 */
export function keepRunning(g) {
  const saved = JSON.stringify(Object.fromEntries(RUNNING.map((k) => [k, g[k]])));
  return () => Object.assign(g, JSON.parse(saved));
}

/** Yards to go for a first down (or to the goal line: "& goal"). */
export const distanceOf = (g) => Math.max(1, Math.round(Math.abs(g.firstAt - g.los) * 10) / 10);
export const goalToGo = (g) => g.firstAt === FIELD.goal || g.firstAt === 0;
export const yardsToGoal = (g) => toGo(g.los, g.dirOf[g.possession]);

/** "3rd & 4", "1st & Goal". */
export function downText(g) {
  const ord = ['', '1st', '2nd', '3rd', '4th'][g.down] ?? `${g.down}th`;
  return `${ord} & ${goalToGo(g) ? 'Goal' : Math.max(1, Math.round(distanceOf(g)))}`;
}
export function clockText(s) {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const quarterText = (g) => (g.period === 'overtime' ? 'OT' : ['', '1st', '2nd', '3rd', '4th'][g.quarter]);
/** In the last two minutes of a half (or in overtime). */
export const lateInHalf = (g) => (g.quarter === 2 || g.quarter === 4 || g.period === 'overtime') && g.clock <= 120;

/**
 * Before a snap: the huddle's time comes off the clock (unless a timeout stopped it), and the quarter may end there.
 * Returns true if the play can go; false if the quarter (or the game) ended instead.
 */
export function beforeSnap(g) {
  if (g.runoff > 0) {
    // The two-minute warning stops it.
    const warnAt = 120;
    const q = g.quarter;
    if ((q === 2 || q === 4) && g.period === 'regulation' && !g.warned[q] && g.clock > warnAt && g.clock - g.runoff <= warnAt) {
      g.clock = warnAt; g.warned[q] = true; g.runoff = 0;
      g.log.push({ type: 'warning', text: 'Two-minute warning' });
      return 'warning';
    }
    // The huddle's time is the offense's, in the time of possession.
    const used = Math.min(g.runoff, Math.max(0, g.clock));
    if (g.next === 'scrimmage') g.box[g.possession].top += used;
    g.clock -= g.runoff; g.runoff = 0;
    if (g.clock <= 0) { g.clock = 0; endQuarter(g); return false; }
  }
  return true;
}

/** A timeout by `team`: stops the clock before the next snap. */
export function callTimeout(g, team) {
  if (g.timeouts[team] <= 0 || g.over) return false;
  g.timeouts[team]--;
  g.runoff = 0;
  g.log.push({ type: 'timeout', team, text: `Timeout, ${g.teams[team].name}` });
  return true;
}

/**
 * Moves the game on by a play's result (sim/play.js). `call` is what was called ({ kind, id }).
 * Returns { text, big, score?, change? } for the broadcast.
 */
export function applyResult(g, r, call) {
  const off = g.possession, def = 1 - off;
  const dir = g.dirOf[off];
  const losBefore = g.los;
  const box = g.box[off], dbox = g.box[def];
  const T = (t) => g.teams[t].name;
  let text = '', big = false, scored = null, warning = false;

  // The clock: the play's own time; and between plays, the huddle, if the clock keeps running.
  if (g.next !== 'pat') {
    const was = g.clock;
    g.clock = Math.max(0, g.clock - r.time); box.top += r.time;
    // The two-minute warning, when the play itself runs the clock under two minutes: it stops after the play.
    const q = g.quarter;
    if ((q === 2 || q === 4) && g.period === 'regulation' && !g.warned[q] && was > 120 && g.clock <= 120 && g.clock > 0) {
      g.warned[q] = true; warning = true;
    }
  }
  if (g.next === 'scrimmage') box.plays++;

  // ——— the stats
  const gain = r.turnover ? null : (r.kind === 'touchdown' ? (dir > 0 ? FIELD.goal : 0) - losBefore : r.spot - losBefore) * dir;
  const ps = r.stats?.pass;
  if (g.next === 'scrimmage') {
    if (ps?.att) {
      box.passAtt++;
      if (ps.cmp) {
        box.passCmp++;
        const yds = Math.round(gain ?? ((r.flags.catchYds ?? 0)));
        box.passYds += yds;
        const rec = (box.rec[ps.catcher] ??= { n: 0, yds: 0, td: 0 });
        rec.n++; rec.yds += yds;
        if (r.kind === 'touchdown' && r.team === off) { box.passTD++; rec.td++; }
      }
      if (ps.int) { box.ints++; box.turnovers++; }
    } else if (r.flags.rusher && r.kind !== 'sack') {
      const yds = Math.round(gain ?? 0);
      box.rushAtt++; box.rushYds += yds;
      const ru = (box.rush[r.flags.rusher] ??= { n: 0, yds: 0, td: 0 });
      ru.n++; ru.yds += yds;
      if (r.kind === 'touchdown' && r.team === off) { box.rushTD++; ru.td++; }
    }
    if (r.kind === 'sack') { dbox.sacks++; box.sacked++; box.passYds += Math.round(gain ?? 0); }
    if (gain !== null) box.yards += Math.round(gain);
    if (r.flags.turnover === 'fumble') box.turnovers++;
    if (r.tackler && r.tacklerTeam === def) dbox.tackles[r.tackler] = (dbox.tackles[r.tackler] ?? 0) + 1;
    if ((gain ?? 0) >= 20) { big = true; box.bigPlays++; }
  }

  const stops = r.stopClock && (r.kind !== 'out' || lateInHalf(g));
  const runAfter = (seconds = RUNOFF) => { g.runoff = stops ? 0 : seconds; };
  const kickoffNext = (team, from = 35) => setKickoff(g, team, from);

  // ——— what happened
  switch (g.next) {
    case 'kickoff': {
      const recv = 1 - g.kicker;
      if (r.kind === 'touchdown') { scored = score(g, r.team, 6, 'TD'); text = `${T(r.team)} take it back for a touchdown!`; big = true; g.next = 'pat'; g.possession = r.team; break; }
      if (r.kind === 'touchback') { firstDown(g, recv, r.spot); text = 'Touchback'; break; }
      if (r.kind === 'safety') { scored = score(g, 1 - r.team, 2, 'Safety'); text = 'Safety!'; kickoffNext(r.team, 20); break; }
      const team = r.team;
      firstDown(g, team, r.spot, r.x);
      const ret = Math.round(Math.abs(r.spot - (r.flags.caughtIn ?? r.spot)));
      g.box[team].returnYds += ret;
      text = team === recv ? `Returned ${ret} yards` : 'Recovered by the kicking team!';
      if (ret >= 30) big = true;
      break;
    }
    case 'pat': {
      if (call?.kind === 'fieldGoal') {
        if (r.kind === 'fieldGoal') { scored = score(g, off, 1, 'PAT'); text = 'The kick is good'; }
        else text = 'The kick is no good';
      } else if (r.kind === 'touchdown' && r.team === off) { scored = score(g, off, 2, '2PT'); text = 'Two-point try is good!'; big = true; }
      else if (r.kind === 'touchdown') { scored = score(g, r.team, 2, 'DEF2'); text = 'Returned for two!'; }
      else text = 'Two-point try fails';
      kickoffNext(off);
      g.runoff = 0;
      break;
    }
    default: { // scrimmage, and the punts and field goals called from it
      if (call?.kind === 'punt') {
        box.punts++;
        if (r.kind === 'touchdown') { scored = score(g, r.team, 6, 'TD'); text = 'Punt returned for a touchdown!'; big = true; g.possession = r.team; g.next = 'pat'; break; }
        if (r.kind === 'safety') { scored = score(g, 1 - r.team, 2, 'Safety'); text = 'Safety!'; kickoffNext(r.team, 20); break; }
        firstDown(g, r.team, r.spot, r.x);
        text = r.kind === 'touchback' ? 'Touchback' : r.kind === 'fairCatch' ? 'Fair catch' : r.team === off ? 'Muffed! The punting team has it' : `Punt returned to the ${spotNameFor(g, r.spot, r.team)}`;
        g.runoff = 0;
        break;
      }
      if (call?.kind === 'fieldGoal') {
        box.fgAtt++;
        if (r.kind === 'fieldGoal') { box.fgMade++; scored = score(g, off, 3, 'FG'); text = `${r.distance}-yard field goal is good`; kickoffNext(off); }
        else {
          text = `${r.distance}-yard field goal is ${r.short ? 'short' : 'wide ' + ((r.wide * dir) > 0 ? 'right' : 'left')}`;
          // The other team takes over where it was kicked from (or at its 20, if that is better for it).
          const kickSpot = losBefore - dir * 7;
          const theirs = g.dirOf[def] > 0 ? Math.max(20, kickSpot) : Math.min(FIELD.goal - 20, kickSpot);
          firstDown(g, def, theirs);
        }
        g.runoff = 0;
        break;
      }
      if (r.kind === 'touchdown') {
        scored = score(g, r.team, 6, 'TD');
        text = r.team === off ? 'TOUCHDOWN!' : (r.flags.turnover === 'int' ? 'Pick six!' : 'Defensive touchdown!');
        big = true;
        g.possession = r.team; g.next = 'pat';
        g.runoff = 0;
        break;
      }
      if (r.kind === 'safety') {
        scored = score(g, 1 - r.team, 2, 'Safety');
        text = 'Safety!';
        kickoffNext(r.team, 20);
        g.runoff = 0;
        break;
      }
      if (r.turnover || r.team !== off) {
        // Picked off, or a fumble lost: theirs where it ended.
        text = r.flags.turnover === 'int' ? `Intercepted by the ${T(r.team)}!` : r.flags.turnover === 'fumble' ? `Fumble! ${T(r.team)} ball` : 'Turnover';
        if (r.kind === 'touchback') text += ' Touchback.';
        firstDown(g, r.team, r.spot, r.x);
        big = true;
        g.runoff = 0;
        break;
      }
      // A play from scrimmage: the downs.
      const y = r.kind === 'incomplete' ? losBefore : r.spot;
      const made = dir > 0 ? y >= g.firstAt : y <= g.firstAt;
      const yds = Math.round((y - losBefore) * dir);
      text = describe(g, r, yds, call);
      if (made && r.kind !== 'incomplete') {
        box.firstDowns++;
        firstDown(g, off, y, r.x);
        text += ' · First down';
        runAfter();
        break;
      }
      g.down++;
      g.los = y; g.ballX = r.kind === 'incomplete' ? g.ballX : hashOf(r.x);
      if (g.down > 4) {
        text += ' · Turnover on downs';
        firstDown(g, def, y, r.x);
        g.runoff = 0;
        big = true;
        break;
      }
      runAfter();
    }
  }

  g.log.push({ type: 'play', text, team: off, q: g.quarter, clock: g.clock });
  if (scored) g.runoff = 0;
  if (warning) { g.runoff = 0; g.log.push({ type: 'warning', text: 'Two-minute warning' }); }
  // Overtime: the first score wins.
  // Overtime is sudden death: the first score wins (no try after a touchdown).
  if (g.period === 'overtime' && scored && g.score[0] !== g.score[1]) {
    finish(g);
    return { text, big, scored };
  }
  if (g.clock <= 0 && g.next !== 'pat') { g.clock = 0; endQuarter(g); }
  return { text, big, scored, warning };
}

function spotNameFor(g, y, team) {
  const own = g.dirOf[team] > 0 ? y : FIELD.goal - y;
  const r = Math.round(own);
  return r === 50 ? '50' : r < 50 ? `${g.teams[team].name} ${Math.max(1, r)}` : `${g.teams[1 - team].name} ${Math.max(1, 100 - r)}`;
}

function describe(g, r, yds, call) {
  const ps = r.stats?.pass;
  if (r.kind === 'sack') return `Sacked for a loss of ${Math.abs(yds)}`;
  if (r.kind === 'kneel') return 'Kneel down';
  if (r.kind === 'incomplete') return r.spike ? 'Spiked to stop the clock' : r.flags.throwAway ? 'Thrown away' : 'Incomplete';
  const how = ps?.cmp ? 'Pass complete' : r.flags.rusher === 'QB' ? 'Quarterback keeps it' : 'Run';
  const out = r.kind === 'out' ? ', out of bounds' : '';
  if (yds === 0) return `${how}, no gain${out}`;
  return `${how}, ${yds > 0 ? 'gain of' : 'loss of'} ${Math.abs(yds)}${out}`;
}

function score(g, team, points, how) {
  g.score[team] += points;
  g.log.push({ type: 'score', team, points, how, text: `${g.teams[team].name} ${how}`, q: g.quarter, clock: g.clock });
  return { team, points, how };
}

function switchEnds(g) {
  g.dirOf = [-g.dirOf[0], -g.dirOf[1]];
  g.los = FIELD.goal - g.los;
  g.firstAt = FIELD.goal - g.firstAt;
  g.ballX = -g.ballX;
}

function endQuarter(g) {
  if (g.period === 'overtime') {
    if (g.score[0] !== g.score[1] || !g.playoff) return finish(g);
    // A playoff game goes on.
    g.clock = g.quarterLength; g.timeouts = [2, 2];
    g.log.push({ type: 'quarter', text: 'Another overtime period' });
    return;
  }
  if (g.quarter === 4) {
    if (g.score[0] !== g.score[1]) return finish(g);
    // Overtime: a new toss; the winner receives.
    g.period = 'overtime'; g.clock = g.quarterLength; g.timeouts = [2, 2];
    const recv = g.rnd() < 0.5 ? 0 : 1;
    setKickoff(g, 1 - recv, 35);
    g.log.push({ type: 'quarter', text: 'Overtime: next score wins' });
    return;
  }
  g.quarter++;
  g.clock = g.quarterLength;
  if (g.quarter === 3) {
    // Halftime: the team that kicked first receives; fresh timeouts.
    g.timeouts = [3, 3];
    switchEnds(g);
    setKickoff(g, g.receivedFirst, 35);
    g.log.push({ type: 'quarter', text: 'Halftime' });
    return;
  }
  switchEnds(g);
  g.log.push({ type: 'quarter', text: `End of the ${['', '1st', '2nd', '3rd'][g.quarter - 1]} quarter` });
}

function finish(g) {
  g.over = true;
  g.winner = g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : null;
  g.log.push({ type: 'final', text: 'Final' });
}

/** What the next play is from: the spot and the way, for createPlay. */
export function playSetup(g) {
  const off = g.possession;
  if (g.next === 'kickoff') return { kind: 'kickoff', off: g.kicker, dir: g.dirOf[g.kicker], los: g.los, ballX: 0 };
  if (g.next === 'pat') {
    const dir = g.dirOf[off];
    return { kind: 'pat', off, dir, los: dir > 0 ? FIELD.goal - 2 : 2, kickLos: dir > 0 ? FIELD.goal - 15 : 15, ballX: 0 };
  }
  return { kind: 'scrimmage', off, dir: g.dirOf[off], los: g.los, ballX: g.ballX };
}
