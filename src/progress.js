/**
 * What you have done and what it has opened: the lifetime numbers (games, wins, yards, touchdowns, sacks, picks,
 * championships), the locker (the ball's looks, your team's alternate finishes, the touchdown dances), the settings,
 * and the season in progress. The ball's own colors are yours to set from the start, with Apply.
 */
import { saveSlot, pickSettings, SETTINGS } from 'madness-engine/storage';
import { TEAMS } from './teams.js';
import { DIFFICULTY } from './sim/difficulty.js';

export const SAVE_KEY = 'rofl.save';

/** Where practice can start the ball: yards from the team's own goal line, and what to call it. */
export const PRACTICE_SPOTS = Object.freeze([
  { own: 25, label: 'Own 25' }, { own: 50, label: 'Midfield' }, { own: 65, label: 'Field goal range' },
  { own: 85, label: 'Red zone' }, { own: 97, label: 'Goal line' },
]);

/** The lifetime numbers, and how the stats page says them. */
export const STATS = Object.freeze({
  games: 'Games played', wins: 'Wins', losses: 'Losses', ties: 'Ties',
  passYds: 'Passing yards', passTD: 'Passing touchdowns', rushYds: 'Rushing yards', rushTD: 'Rushing touchdowns',
  points: 'Points scored', sacks: 'Sacks', ints: 'Interceptions made', fgMade: 'Field goals',
  bigWin: 'Biggest win (points)', titles: 'Gear Bowl titles', seasons: 'Seasons finished',
});

const at = (stat, value) => ({ stat, value });
const free = at('games', 0);

export function describe(req) {
  const { stat, value } = req;
  if (!value) return 'Open from the start';
  const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  switch (stat) {
    case 'games': return `Play ${s(value, 'game', 'games')}`;
    case 'wins': return `Win ${s(value, 'game', 'games')}`;
    case 'passYds': return `Throw for ${value} yards`;
    case 'rushYds': return `Run for ${value} yards`;
    case 'passTD': return `Throw ${s(value, 'touchdown', 'touchdowns')}`;
    case 'rushTD': return `Run in ${s(value, 'touchdown', 'touchdowns')}`;
    case 'sacks': return `Make ${s(value, 'sack', 'sacks')}`;
    case 'ints': return `Pick off ${s(value, 'pass', 'passes')}`;
    case 'fgMade': return `Kick ${s(value, 'field goal', 'field goals')}`;
    case 'bigWin': return `Win one by ${value}`;
    case 'titles': return `Win ${s(value, 'Gear Bowl', 'Gear Bowls')}`;
    default: return `${stat} ${value}`;
  }
}

/** The locker: each slot's choices, and what opens each. */
export const LOCKER = Object.freeze({
  /** The ball's looks: the engine's palettes (FOOTBALL_PALETTES), or your own colors. */
  ball: [
    { id: 'pro', name: 'Pro', req: free },
    { id: 'college', name: 'College', req: free },
    { id: 'vintage', name: 'Vintage', req: at('games', 2) },
    { id: 'youth', name: 'Youth', req: at('wins', 1) },
    { id: 'night', name: 'Night Game', req: at('passTD', 5) },
    { id: 'white', name: 'All-Star', req: at('rushYds', 300) },
    { id: 'neon', name: 'Neon', req: at('sacks', 8) },
    { id: 'chrome', name: 'Chrome', req: at('titles', 1) },
  ],
  /** Your team's finish: its own, or an alternate. Each is a robot finish (shell, color/metal/wood, trim, frame, accent). */
  uniform: [
    { id: 'home', name: 'Team colors', req: free },
    { id: 'alt', name: 'Alternate', req: free },
    { id: 'blackout', name: 'Blackout', req: at('wins', 2), finish: { shell: 'resin', color: '#141416', trim: '#2a2a30', frame: 'iron' } },
    { id: 'steel', name: 'Brushed Steel', req: at('passYds', 1000), finish: { shell: 'metal', metal: 'steel', frame: 'titanium' } },
    { id: 'walnut', name: 'Throwback Walnut', req: at('games', 6), finish: { shell: 'wood', wood: 'walnut', frame: 'brass' } },
    { id: 'chrome', name: 'Chrome', req: at('bigWin', 21), finish: { shell: 'metal', metal: 'chrome', frame: 'titanium' } },
    { id: 'gold', name: 'Gold', req: at('titles', 1), finish: { shell: 'metal', metal: 'gold', frame: 'gold' } },
  ],
  /** The dance after a touchdown (the engine's dances). */
  dance: [
    { id: 'robot', name: 'The Robot', req: free },
    { id: 'bounce', name: 'Bounce', req: free },
    { id: 'disco', name: 'Disco', req: at('rushTD', 3) },
    { id: 'twist', name: 'The Twist', req: at('passTD', 10) },
    { id: 'sidestep', name: 'Sidestep', req: at('ints', 3) },
    { id: 'moonwalk', name: 'Moonwalk', req: at('wins', 5) },
  ],
});

export const unlocked = (stats, item) => (stats[item.req.stat] ?? 0) >= item.req.value;
export function progressOf(stats, item) {
  const need = item.req.value, have = Math.min(need, stats[item.req.stat] ?? 0);
  return { have, need, fraction: need ? have / need : 1 };
}

/** The ball's own colors, as the locker's customizer sets them. */
export const DEFAULT_BALL = Object.freeze({ palette: 'pro', custom: false, leather: '#6e3a1c', leather2: '#6e3a1c', laces: '#f4f1e8', stripes: '#f4f1e8', ink: '#d9b44a', stripeLayout: 'none', twoTone: false });

/** A team's alternate: its trim as the shell and its shell color as the trim. */
export function alternateOf(team) {
  const f = team.finish;
  return { ...f, shell: 'resin', color: team.colors[1], trim: team.colors[0], accent: team.colors[2] ?? f.accent };
}

/** The finish `team` wears with `uniform` (a LOCKER.uniform id). */
export function finishFor(team, uniform = 'home') {
  if (uniform === 'home' || !uniform) return team.finish;
  if (uniform === 'alt') return alternateOf(team);
  const u = LOCKER.uniform.find((x) => x.id === uniform);
  return u?.finish ? { ...team.finish, ...u.finish, accent: team.finish.accent } : team.finish;
}

export const DEFAULT_SETTINGS = Object.freeze({ ...SETTINGS, difficulty: 'pro', quarter: 5, camera: 'broadcast', hints: true });

export function fresh() {
  return {
    v: 1,
    stats: Object.fromEntries(Object.keys(STATS).map((k) => [k, 0])),
    team: TEAMS[0].id,
    loadout: { ball: { ...DEFAULT_BALL }, uniform: 'home', dance: 'robot' },
    settings: { ...DEFAULT_SETTINGS },
    season: null,
    seen: [],
    practice: { side: 'offense', spot: 25, call: null },
  };
}

const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
/** Mends what was saved: anything missing or the wrong kind is put back as it starts. */
export function mend(raw) {
  const f = fresh();
  if (!raw || typeof raw !== 'object') return f;
  const out = { ...f };
  for (const k of Object.keys(f.stats)) if (Number.isFinite(raw.stats?.[k])) out.stats[k] = raw.stats[k];
  if (TEAMS.some((t) => t.id === raw.team)) out.team = raw.team;
  const lo = { ...f.loadout, ...(raw.loadout ?? {}) };
  lo.ball = { ...DEFAULT_BALL, ...(raw.loadout?.ball ?? {}) };
  for (const k of ['leather', 'leather2', 'laces', 'stripes', 'ink']) if (!hex(lo.ball[k])) lo.ball[k] = DEFAULT_BALL[k];
  if (!['none', 'laces', 'around'].includes(lo.ball.stripeLayout)) lo.ball.stripeLayout = 'none';
  if (!LOCKER.ball.some((b) => b.id === lo.ball.palette)) lo.ball.palette = 'pro';
  lo.ball.custom = !!lo.ball.custom; lo.ball.twoTone = !!lo.ball.twoTone;
  for (const slot of ['uniform', 'dance']) if (!LOCKER[slot].some((x) => x.id === lo[slot])) lo[slot] = f.loadout[slot];
  out.loadout = lo;
  const s = raw.settings ?? {};
  out.settings = { ...f.settings, ...pickSettings(s, DEFAULT_SETTINGS) };
  if (!DIFFICULTY[out.settings.difficulty]) out.settings.difficulty = 'pro';
  if (![3, 5, 8].includes(out.settings.quarter)) out.settings.quarter = 5;
  if (!['broadcast', 'high', 'tight'].includes(out.settings.camera)) out.settings.camera = 'broadcast';
  out.season = raw.season && typeof raw.season === 'object' && Array.isArray(raw.season.schedule) ? raw.season : null;
  const pr = raw.practice ?? {};
  out.practice = { side: pr.side === 'defense' ? 'defense' : 'offense', spot: PRACTICE_SPOTS.some((x) => x.own === pr.spot) ? pr.spot : 25, call: typeof pr.call === 'string' ? pr.call : null };
  out.seen = Array.isArray(raw.seen) ? raw.seen.filter((x) => typeof x === 'string') : [];
  return out;
}

/** A finished game, into the lifetime numbers: `box` is the user's team's box score (rules.js), `margin` his. */
export function addGame(stats, { box, margin, title = false }) {
  const s = { ...stats };
  s.games++;
  if (margin > 0) s.wins++; else if (margin < 0) s.losses++; else s.ties++;
  s.passYds += Math.max(0, box.passYds); s.passTD += box.passTD; s.rushYds += Math.max(0, box.rushYds); s.rushTD += box.rushTD;
  s.sacks += box.sacksMade ?? 0; s.ints += box.intsMade ?? 0; s.fgMade += box.fgMade; s.points += box.points ?? 0;
  s.bigWin = Math.max(s.bigWin, margin);
  if (title) s.titles++;
  return s;
}

/** Everything in the locker that `stats` opens, as `slot:id`. */
export const openItems = (stats) => Object.entries(LOCKER).flatMap(([slot, items]) => items.filter((it) => it.req.value && unlocked(stats, it)).map((it) => `${slot}:${it.id}`));

/** The save: `data`, and `save()`, `reset()`. With no storage (a private window), it plays the same and keeps nothing. */
export function createSave(store) {
  const slot = saveSlot(SAVE_KEY, store);
  const save = {
    data: mend(slot.read()),
    save() { slot.write(save.data); },
    reset() { const settings = save.data.settings; save.data = fresh(); save.data.settings = settings; save.save(); },
    newItems: () => openItems(save.data.stats).filter((k) => !save.data.seen.includes(k)),
    markSeen() { save.data.seen = [...new Set([...save.data.seen, ...openItems(save.data.stats)])]; save.save(); },
  };
  return save;
}
