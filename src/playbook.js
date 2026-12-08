/**
 * The playbook: real formations, run schemes and pass concepts, and real coverages, drawn for eight a side.
 *
 * Coordinates are a play's own (field.js): `r` to the offense's right, `d` downfield from the ball, in yards.
 * A receiver's route is a list of points from where he lines up, `[o, d]`, with `o` toward his own sideline (so a
 * route run from the left mirrors itself); a back's or a quarterback's path is in the play's coordinates.
 */

/** Where everyone lines up. The line is the same in every formation: the center over the ball, a guard each side. */
const LINE_SET = { C: [0, -0.8], LG: [-1.7, -0.9], RG: [1.7, -0.9] };
export const FORMATIONS = Object.freeze({
  spread: { name: 'Gun Spread', ...LINE_SET, QB: [0, -5], RB: [1.6, -5.2], X: [-17, -0.7], Z: [17, -1.4], Y: [-9, -1.4] },
  trips: { name: 'Gun Trips Right', ...LINE_SET, QB: [0, -5], RB: [-1.6, -5.2], X: [-17, -0.7], Y: [6, -1.4], Z: [12, -1.4] },
  bunch: { name: 'Gun Bunch Right', ...LINE_SET, QB: [0, -5], RB: [-1.6, -5.2], X: [8.5, -0.7], Y: [10, -2.1], Z: [11.5, -1.0] },
  empty: { name: 'Empty Five Wide', ...LINE_SET, QB: [0, -5], RB: [-9, -1.4], X: [-17, -0.7], Y: [8, -1.4], Z: [17, -1.4] },
  pistol: { name: 'Pistol', ...LINE_SET, QB: [0, -3.8], RB: [0, -7], X: [-16, -0.7], Z: [16, -1.4], Y: [3.4, -0.9] },
  single: { name: 'Singleback Tight', ...LINE_SET, QB: [0, -1.2], RB: [0, -6.5], X: [-15, -0.7], Z: [15, -1.4], Y: [3.4, -0.9] },
  goal: { name: 'Goal Line', ...LINE_SET, QB: [0, -1.2], RB: [0, -5.5], X: [-3.4, -0.9], Z: [6, -1.4], Y: [3.4, -0.9] },
  victory: { name: 'Victory', ...LINE_SET, QB: [0, -1.4], RB: [0, -4.5], X: [-3.4, -0.9], Z: [-1.5, -4], Y: [3.4, -0.9] },
  punt: { name: 'Punt', ...LINE_SET, QB: [0, -13], RB: [0, -6], X: [-20, -0.7], Z: [20, -0.7], Y: [3.4, -0.9] },
  kick: { name: 'Field Goal', ...LINE_SET, QB: [0, -7], RB: [-3.4, -0.9], X: [-5, -1.1], Z: [3.4, -0.9], Y: [-1.6, -10] }, // QB holds, Y kicks
});
/** Under center, the snap is a handoff; from the gun it flies back. */
export const underCenter = (f) => FORMATIONS[f].QB[1] > -2;

/** Route points `[o, d]` from the alignment; `sit` settles at the end, facing the passer. */
const route = (pts, { sit = false } = {}) => ({ type: 'route', pts, sit });
const ROUTES = {
  go: route([[0.3, 45]]),
  seam: route([[-0.5, 45]]),
  fade: route([[1.5, 10], [3, 45]]),
  slant: route([[0, 1.5], [-10, 11], [-22, 18]]),
  quickOut: route([[0, 4], [12, 3.5]]),
  out: route([[0, 9], [14, 8.5]]),
  hitch: route([[0, 5.5], [0.3, 4.6]], { sit: true }),
  stick: route([[0, 6], [-0.5, 5.6]], { sit: true }),
  curl: route([[0, 11], [-1.2, 9.6]], { sit: true }),
  comeback: route([[0, 15], [2.5, 12.5]], { sit: true }),
  dig: route([[0, 14], [-22, 14.5], [-36, 15]]),
  post: route([[0, 11], [-9, 28], [-14, 45]]),
  corner: route([[0, 10], [9, 22], [12, 40]]),
  sail: route([[0, 10], [9, 16], [16, 18]]),
  drag: route([[0, 1], [-18, 5.5], [-36, 6]]),
  shallow: route([[0, 1], [-18, 4.5], [-36, 5]]),
  flat: route([[3, 1], [11, 3], [16, 4]]),
  arrow: route([[6, 3], [14, 5]]),
  bubble: route([[3, -1.5], [7, -1], [9, 2]]),
  wheel: route([[5, 0], [8, 4], [9, 40]]),
  clear: route([[0.5, 45]]),
};

/** A back's path (play coordinates), and when and how he gets the ball. */
const path = (pts) => pts;

/**
 * The offense's plays. Each names its formation; what the line does (`pass` sets, `zone` steps to the play side,
 * `power` and `counter` pull the left guard, `screen` lets the rush through and leaks out); each receiver's route or
 * `block`; the back's job; the quarterback's drop; and for the passes, the read, in order.
 */
export const OFFENSE_PLAYS = Object.freeze([
  // ——— runs
  { id: 'inside-zone', name: 'Inside Zone', kind: 'run', formation: 'pistol', line: 'zone', side: 1,
    tip: 'The line steps right together; the back presses the B gap and cuts where it opens.',
    X: 'block', Z: 'block', Y: 'block', RB: { carry: path([[0.5, -4.6], [2, -1], [2.5, 3]]), handoff: 0.55 }, QB: { drop: [[0, -4.4]] } },
  { id: 'outside-zone', name: 'Outside Zone', kind: 'run', formation: 'spread', line: 'zone', side: 1,
    tip: 'Stretch to the edge: the back runs for the sideline and turns up the first crease.',
    X: 'block', Z: 'block', Y: 'block', RB: { carry: path([[4, -5.4], [9, -3], [11.5, 1.5]]), handoff: 0.75 }, QB: { drop: [[0.6, -5.4]] } },
  { id: 'power', name: 'Power O', kind: 'run', formation: 'single', line: 'power', side: 1, pull: 'LG',
    tip: 'Gap scheme: the backside guard pulls and kicks out; the back follows him through the hole.',
    X: 'block', Z: 'block', Y: 'block', RB: { carry: path([[0.6, -4.5], [3, -1.6], [3.6, 3]]), handoff: 0.45 }, QB: { drop: [[0, -2.6]] } },
  { id: 'counter', name: 'Counter Trey', kind: 'run', formation: 'pistol', line: 'counter', side: -1, pull: 'RG',
    tip: 'A jab step right to pull the linebacker, then back left behind the pulling guard.',
    X: 'block', Z: 'block', Y: 'block', RB: { carry: path([[1, -6.6], [0.4, -5.2], [-2.6, -1.6], [-3.4, 3]]), handoff: 0.6 }, QB: { drop: [[0.4, -4.4]] } },
  { id: 'toss', name: 'Toss Sweep', kind: 'run', formation: 'single', line: 'zone', side: 1, pitch: true,
    tip: 'A pitch to the back going wide; the slot and the receiver block the edge.',
    X: 'block', Z: 'block', Y: 'block', RB: { carry: path([[6, -6], [12, -3.5], [15, 1]]), handoff: 0.35 }, QB: { drop: [[0, -1.6]] } },
  { id: 'draw', name: 'HB Draw', kind: 'run', formation: 'spread', line: 'pass', side: 1,
    tip: 'Looks like a pass: the line sets, the rush comes up the field, and the back runs right under it.',
    X: ROUTES.go, Z: ROUTES.go, Y: ROUTES.go, RB: { carry: path([[0.8, -5.2], [0.4, -3.5], [0.3, 3]]), handoff: 1.1 }, QB: { drop: [[0, -6.6]] } },
  { id: 'sneak', name: 'QB Sneak', kind: 'run', formation: 'goal', line: 'zone', side: 0, sneak: true,
    tip: 'For a yard: the quarterback follows the center straight ahead.',
    X: 'block', Z: 'block', Y: 'block', RB: 'block', QB: { carry: path([[0, 0.3], [0.2, 3]]) } },
  // ——— passes
  { id: 'four-verts', name: 'Four Verticals', kind: 'pass', formation: 'empty', line: 'pass',
    tip: 'Everybody deep: stretch the safeties and throw it to the one they leave.',
    X: ROUTES.go, Z: ROUTES.go, Y: ROUTES.seam, RB: ROUTES.seam, QB: { drop: [[0, -7.2]] }, read: ['Y', 'RB', 'X', 'Z'] },
  { id: 'mesh', name: 'Mesh', kind: 'pass', formation: 'spread', line: 'pass',
    tip: 'Two shallow crossers rub past each other; man coverage gets picked in the traffic.',
    X: ROUTES.drag, Z: ROUTES.shallow, Y: ROUTES.corner, RB: ROUTES.wheel, QB: { drop: [[0, -6.8]] }, read: ['X', 'Z', 'Y', 'RB'] },
  { id: 'smash', name: 'Smash', kind: 'pass', formation: 'trips', line: 'pass',
    tip: 'A hitch under a corner route: the cornerback cannot cover both.',
    Z: ROUTES.hitch, Y: ROUTES.corner, X: ROUTES.dig, RB: ROUTES.flat, QB: { drop: [[0, -7]] }, read: ['Y', 'Z', 'X', 'RB'] },
  { id: 'flood', name: 'Flood', kind: 'pass', formation: 'trips', line: 'pass',
    tip: 'Three levels to one side: a go to clear, a sail in the middle, the back in the flat.',
    Z: ROUTES.clear, Y: ROUTES.sail, RB: { ...ROUTES.flat, side: 1 }, X: ROUTES.dig, QB: { drop: [[0.6, -7]] }, read: ['Y', 'RB', 'X', 'Z'] },
  { id: 'slant-flat', name: 'Slant Flat', kind: 'pass', formation: 'spread', line: 'pass', quick: true,
    tip: 'Quick game: three steps and out on the slant, or the flat if the linebacker sinks.',
    X: ROUTES.slant, Z: ROUTES.slant, Y: ROUTES.arrow, RB: ROUTES.flat, QB: { drop: [[0, -6]] }, read: ['Z', 'X', 'Y', 'RB'] },
  { id: 'stick', name: 'Stick', kind: 'pass', formation: 'trips', line: 'pass', quick: true,
    tip: 'The slot sits down at six; the back runs to the flat behind him. Easy yards.',
    Y: ROUTES.stick, Z: ROUTES.fade, RB: { ...ROUTES.flat, side: 1 }, X: ROUTES.slant, QB: { drop: [[0, -6]] }, read: ['Y', 'RB', 'X', 'Z'] },
  { id: 'curl-flat', name: 'Curl Flat', kind: 'pass', formation: 'pistol', line: 'pass',
    tip: 'Both outside receivers curl at eleven; the tight end runs to the flat.',
    X: ROUTES.curl, Z: ROUTES.curl, Y: ROUTES.flat, RB: { type: 'check', then: { ...ROUTES.flat, side: -1 } }, QB: { drop: [[0, -6.8]] }, read: ['Z', 'X', 'Y', 'RB'] },
  { id: 'dagger', name: 'Dagger', kind: 'pass', formation: 'spread', line: 'pass',
    tip: 'The slot clears the middle on a seam; the dig comes in right under him.',
    Y: ROUTES.seam, X: ROUTES.dig, Z: ROUTES.go, RB: { type: 'check', then: ROUTES.flat }, QB: { drop: [[0, -7.4]] }, read: ['X', 'Y', 'Z', 'RB'] },
  { id: 'pa-boot', name: 'PA Boot', kind: 'pass', formation: 'single', line: 'pass', side: 1, playAction: true,
    tip: 'Fake the zone right, roll left: the tight end drags across into the flat, the receivers run deep.',
    X: ROUTES.comeback, Z: ROUTES.dig, Y: ROUTES.drag, RB: { fake: path([[1.5, -4], [3, -1]]) },
    QB: { drop: [[0, -3.2], [-3.5, -6], [-7.5, -6.5]] }, read: ['Y', 'X', 'Z'] },
  { id: 'hb-screen', name: 'HB Screen', kind: 'pass', formation: 'spread', line: 'screen', screen: true,
    tip: 'Let them rush. The line leaks out to the right; the back catches behind it with blockers in front.',
    X: ROUTES.go, Z: ROUTES.go, Y: ROUTES.go, RB: { type: 'screen', pts: [[0, 0.4], [4.5, -0.8], [6.5, -3]], wait: 1.1 }, QB: { drop: [[0, -9.5]] }, read: ['RB'] },
  { id: 'bubble', name: 'WR Bubble', kind: 'pass', formation: 'trips', line: 'pass', quick: true,
    tip: 'Catch it behind the line with two receivers blocking for you. Throw it now.',
    Y: ROUTES.bubble, Z: 'block', X: ROUTES.slant, RB: { type: 'check', then: ROUTES.flat }, QB: { drop: [[0, -5.6]] }, read: ['Y', 'X'] },
  { id: 'hail-mary', name: 'Hail Mary', kind: 'pass', formation: 'empty', line: 'pass', deep: true,
    tip: 'Everyone to the end zone. Throw it up and pray.',
    X: ROUTES.go, Z: ROUTES.go, Y: ROUTES.go, RB: ROUTES.go, QB: { drop: [[0, -10]] }, read: ['Y', 'X', 'Z', 'RB'] },
]);

/** The special teams and the clock plays, called from the same screen. */
export const SPECIAL_PLAYS = Object.freeze([
  { id: 'punt', name: 'Punt', kind: 'punt', formation: 'punt', tip: 'Kick it away and pin them deep.' },
  { id: 'field-goal', name: 'Field Goal', kind: 'fieldGoal', formation: 'kick', tip: 'Three points. Time the kick.' },
  { id: 'kneel', name: 'Kneel', kind: 'kneel', formation: 'victory', tip: 'Take a knee and run the clock.' },
  { id: 'spike', name: 'Spike', kind: 'spike', formation: 'spread', tip: 'Stop the clock. Costs a down.' },
]);

/** The coverage landmarks, in the play's coordinates. */
const Z = {
  deepL: [-14, 18], deepM: [0, 21], deepR: [14, 18], halfL: [-11, 18], halfR: [11, 18],
  q1: [-17, 15], q2: [-6, 17], q3: [6, 17], q4: [17, 15], hole: [0, 14],
  flatL: [-15, 4.5], flatR: [15, 4.5], hookL: [-6, 8], hookR: [6, 8], hook: [0, 8], curlL: [-11, 9], curlR: [11, 9],
  preventL: [-12, 28], preventM: [0, 34], preventR: [12, 28],
};

/**
 * The defense's calls. Each defender has a job: `rush` (with a lane), `man` on a receiver (`press` at the line or
 * off), `zone` at a landmark, `spy` the quarterback, `fit` a run gap. The line rushes unless it is told otherwise.
 */
const man = (on, press = false) => ({ job: 'man', on, press });
const zone = (at) => ({ job: 'zone', at: Z[at], name: at });
const rush = (lane = 0) => ({ job: 'rush', lane });
const LINE_RUSH = { LE: rush(-1), DT: rush(0), RE: rush(1) };

export const DEFENSE_PLAYS = Object.freeze([
  { id: 'cover-1', name: 'Cover 1', family: 'man', tip: 'Man across the board, one safety deep in the middle.',
    ...LINE_RUSH, LCB: man('X'), RCB: man('Z'), NB: man('Y'), MLB: man('RB'), FS: zone('deepM') },
  { id: 'cover-1-robber', name: 'Cover 1 Robber', family: 'man', tip: 'Press man; the safety drops down to rob the crossing routes.',
    ...LINE_RUSH, LCB: man('X', true), RCB: man('Z', true), NB: man('Y', true), MLB: man('RB'), FS: zone('hole') },
  { id: '2-man', name: '2 Man Under', family: 'man', tip: 'Trail man underneath with two safeties over the top.',
    LE: { job: 'spy' }, DT: rush(0), RE: rush(1), LCB: man('X'), RCB: man('Z'), MLB: man('Y'), NB: zone('halfR'), FS: zone('halfL') },
  { id: 'cover-2', name: 'Cover 2', family: 'zone', tip: 'Corners squat in the flats, two safeties split the deep field.',
    ...LINE_RUSH, LCB: zone('flatL'), RCB: zone('flatR'), MLB: zone('hook'), NB: zone('halfR'), FS: zone('halfL') },
  { id: 'tampa-2', name: 'Tampa 2', family: 'zone', tip: 'Cover 2, but the linebacker runs to the deep middle hole.',
    ...LINE_RUSH, LCB: zone('flatL'), RCB: zone('flatR'), MLB: zone('hole'), NB: zone('halfR'), FS: zone('halfL') },
  { id: 'cover-3', name: 'Cover 3', family: 'zone', tip: 'Three deep: the corners take the outside thirds, the safety the middle.',
    ...LINE_RUSH, LCB: zone('deepL'), RCB: zone('deepR'), FS: zone('deepM'), NB: zone('curlR'), MLB: zone('hookL') },
  { id: 'cover-4', name: 'Cover 4', family: 'zone', tip: 'Quarters: four deep, nothing gets behind you.',
    ...LINE_RUSH, LCB: zone('q1'), FS: zone('q2'), NB: zone('q3'), RCB: zone('q4'), MLB: zone('hook') },
  { id: 'fire-zone', name: 'Fire Zone', family: 'blitz', tip: 'Zone blitz: the nickel comes off the slot, the end drops into the flat.',
    LE: rush(-1), DT: rush(0), RE: zone('flatR'), NB: rush(1.6), LCB: zone('deepL'), RCB: zone('deepR'), FS: zone('deepM'), MLB: zone('hook') },
  { id: 'cover-0', name: 'Cover 0 Blitz', family: 'blitz', tip: 'Everybody comes. Man with no help: get there or get burned.',
    ...LINE_RUSH, MLB: rush(0.6), LCB: man('X', true), RCB: man('Z', true), NB: man('Y', true), FS: man('RB') },
  { id: 'run-commit', name: 'Goal Line Bear', family: 'run', tip: 'Stack the box: the linebacker and the safety fill the gaps.',
    ...LINE_RUSH, MLB: { job: 'fit', gap: 1 }, FS: { job: 'fit', gap: -1, depth: 5 }, LCB: man('X', true), RCB: man('Z', true), NB: man('Y') },
  { id: 'prevent', name: 'Prevent', family: 'zone', tip: 'Give them the short stuff. Nothing deep, keep everything in front.',
    LE: rush(-1), DT: rush(0), RE: zone('hookR'), LCB: zone('preventL'), FS: zone('preventM'), RCB: zone('preventR'), NB: zone('curlR'), MLB: zone('hookL') },
]);

export const offensePlay = (id) => OFFENSE_PLAYS.find((p) => p.id === id) ?? SPECIAL_PLAYS.find((p) => p.id === id);
export const defensePlay = (id) => DEFENSE_PLAYS.find((p) => p.id === id);

/** The route a receiver runs in `play`, or null (blocking, or the back's other jobs). */
export function routeOf(play, pos) {
  const a = play[pos];
  if (!a || typeof a !== 'object') return null;
  if (a.type === 'route' || a.type === 'screen') return a;
  if (a.type === 'check') return a.then;
  return null;
}

/** The points of a route as the play has them (`[r, d]` from the ball), for the receiver at alignment `at`. */
export function routePoints(rt, at) {
  const side = rt.side ?? (at[0] === 0 ? 1 : Math.sign(at[0]));
  return rt.pts.map(([o, d]) => [at[0] + o * side, at[1] + d]);
}
