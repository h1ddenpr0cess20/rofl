/**
 * How a robot holds the ball. The engine's clips pose the body (running, falling, diving); on top of them the arms
 * are put where a football player's are, and the ball is put where those arms have it:
 *
 *   tuck   high and tight: the upper arm at the side, the forearm folded up across the ribs, the ball in the crook of
 *          the elbow and its nose cupped in the hand ('tuck' the right arm, 'tuckL' the left, for a stiff arm with the right)
 *   ready  the quarterback's: in both hands at the chest, as he drops and reads
 *   throw  in the throwing hand, up by the ear, until it is let go
 *   snap   the center's hand on it, on the ground
 *   catch  (not yet his) the hands out to meet it; secure, both hands on it just after
 *   pocket (not yet his) the back's arms open for the handoff
 *   toss   (no longer his) the quarterback's arms following a pitch out toward the back
 *   spike  (no longer his) the quarterback's hand driving it down into the turf
 *   block  (no ball at all) a lineman's hands on the man he is blocking
 *
 * `pose` runs inside the engine's pose (its `after` hook), `frame` after it, from the bones where they are.
 */
import { JOINTS, FINGERS, mirror } from 'madness-engine/people/human/skeleton';
import { handFrame, reach } from 'madness-engine/people/human/carry';

/** The fingers closed round the ball's nose (a loose grip, the ball is fat), and open on it with both hands. */
export const HANDS = {
  tuck: { curl: [0.55, 0.7, 0.45], thumb: 0.6, spread: 0.1 },
  tuckL: { curl: [0.55, 0.7, 0.45], thumb: 0.6, spread: 0.1 },
  ready: { curl: [0.32, 0.4, 0.25], thumb: 0.3, spread: 0.35 },
  secure: { curl: [0.4, 0.5, 0.3], thumb: 0.4, spread: 0.3 },
  catch: { curl: [0.12, 0.15, 0.1], thumb: 0.15, spread: 0.55 },
  toss: { curl: [0.08, 0.1, 0.08], thumb: 0.1, spread: 0.45 },
  spike: { curl: [0.25, 0.3, 0.25], thumb: 0.25, spread: 0.2 },
  snap: { curl: [0.3, 0.4, 0.25], thumb: 0.3, spread: 0.4 },
  pocket: { curl: [0.15, 0.2, 0.12], thumb: 0.2, spread: 0.2 },
  hold: { curl: [0.1, 0.15, 0.1], thumb: 0.1, spread: 0.3 },
  block: { curl: [0.35, 0.45, 0.3], thumb: 0.3, spread: 0.15 },
  throw: { curl: [0.45, 0.55, 0.35], thumb: 0.5, spread: 0.3 },
};

/**
 * Puts skeleton `k`'s arms where `how` holds the ball (after the clip has posed the rest of him), with the engine's
 * reach: each hand brought to a place set from the chest, turned as it holds the ball. `ball` is where the ball is in
 * his own space, for the hands that go to it (a catch, the center's); `mem` keeps each arm's last turns, to start from.
 */
export function pose(k, how, ball = null, mem = {}) {
  if (!how) return;
  const solve = (S, aim) => { mem[how + S] = reach(k, S, aim, mem[how + S] ?? null); };
  if (how === 'tuck' || how === 'tuckL') {
    // High and tight: the hand at the front of the ribs on its own side, palm up and in round the ball's nose, the
    // fingers forward; the elbow falls in at the side, behind the ball.
    const S = how === 'tuck' ? 'R' : 'L', m = S === 'L' ? 1 : -1;
    k.compute();
    const C = chestOf(k);
    solve(S, {
      point: HAND[S].center, to: C.at([m * 0.19, 1.1, 0.24]),
      dirs: [[HAND[S].palm, norm(add(C.dir([-m, 0, 0]), C.dir([0, 1, 0]), 1.2)), 0.02], [HAND[S].along, norm(add(C.dir([0, 0, 1]), C.dir([-m, 0, 0]), 0.35)), 0.015]],
    });
    return;
  }
  if (how === 'ready' || how === 'secure') {
    // In both hands at the chest, a palm on each side of it, the fingers up and forward (just caught, farther out).
    k.compute();
    const C = chestOf(k), mid = C.at([0, how === 'secure' ? 1.2 : 1.24, how === 'secure' ? 0.4 : 0.32]);
    for (const [S, m] of [['R', -1], ['L', 1]]) {
      solve(S, {
        point: HAND[S].center, to: add(mid, C.dir([1, 0, 0]), m * 0.095),
        dirs: [[HAND[S].palm, C.dir([-m, 0, 0]), 0.02], [HAND[S].along, norm(add(C.dir([0, 0, 1]), C.dir([0, 1, 0]), 0.6)), 0.012]],
      });
    }
    return;
  }
  if (how === 'spike') {
    // The spike: bent over it, the right hand driving it down from the chest into the turf in front of him.
    const u = ball?.u ?? 1;
    k.turn('spine', 0.35 * u, 0, 0); k.turn('neck', -0.2 * u, 0, 0);
    k.compute();
    const C = chestOf(k), down = C.dir([0, -1, 0]);
    const from = [-0.12, 1.25, 0.35], to = [-0.15, 0.7, 0.45];
    solve('R', { point: HAND.R.center, to: C.at(from.map((v, i) => v + (to[i] - v) * u)), dirs: [[HAND.R.palm, down, 0.02]] });
    return;
  }
  if (how === 'pocket') {
    // The handoff's pocket: the right forearm across the chest, palm down; the left across the belly, palm up; the
    // ball to go between them.
    k.compute();
    const C = chestOf(k), across = C.dir([1, 0, 0]), up = C.dir([0, 1, 0]);
    solve('R', { point: HAND.R.center, to: C.at([0.1, 1.33, 0.2]), dirs: [[HAND.R.palm, up.map((v) => -v), 0.02], [HAND.R.along, across, 0.012]] });
    solve('L', { point: HAND.L.center, to: C.at([-0.06, 1.04, 0.26]), dirs: [[HAND.L.palm, up, 0.02], [HAND.L.along, across.map((v) => -v), 0.012]] });
    return;
  }
  if (how === 'toss' && ball) {
    // A pitch goes out to the side or behind him: he pivots toward the back, the hips and then the body turning, so
    // that the arms follow the ball out rather than reaching away from it.
    const turn = Math.max(-2, Math.min(2, Math.atan2(ball[0], ball[2])));
    k.turn('hips', 0, turn * 0.55, 0); k.turn('spine', 0, turn * 0.25, 0); k.turn('chest', 0, turn * 0.2, 0);
  }
  if ((how === 'catch' || how === 'toss') && ball) {
    // The hands out to the ball, open, a ball's width apart, palms to it: as far as the arms go toward it. (A toss: the
    // same, following the ball out toward the man it was pitched to.)
    k.compute();
    const C = chestOf(k), chest = C.at([0, 1.3, 0.05]);
    let d = sub(ball, chest);
    const n = Math.hypot(...d) || 1;
    d = d.map((v) => v / n);
    // Never back over his head: a ball from behind is taken out in front and to the side, as it comes over the shoulder,
    // and no higher than the arms go up comfortably.
    const fwd = C.dir([0, 0, 1]), ahead = dot(d, fwd);
    if (ahead < 0.35) d = norm(add(d, fwd, 0.35 - ahead + 0.2));
    if (d[1] > 0.7) d = norm([d[0], 0.7, d[2]]);
    const to = add(chest, d, Math.min(n, 0.52));
    const across = norm(cross([0, 1, 0], d));
    for (const [S, m] of [['R', -1], ['L', 1]]) {
      solve(S, { point: HAND[S].center, to: add(to, across, m * 0.1), dirs: [[HAND[S].palm, d.map((v) => -v), 0.02]] });
    }
    return;
  }
  if (how === 'block') {
    // Locked in a block: knees bent, leaning into him, both hands on his chest, shoving. (`ball` here is how hard,
    // 0..1, and where the other man is in his own space, if known.)
    const shove = ball?.shove ?? 0, them = ball?.at;
    k.turn('thighL', -0.45, 0, 0.06); k.turn('thighR', -0.45, 0, -0.06); k.turn('shinL', 0.75, 0, 0); k.turn('shinR', 0.75, 0, 0);
    k.turn('footL', -0.3, 0, 0); k.turn('footR', -0.3, 0, 0);
    k.move('hips', 0, -0.1, -0.05);
    k.turn('spine', 0.3 + 0.08 * shove, 0, 0); k.turn('chest', 0.08, 0, 0); k.turn('neck', -0.25, 0, 0); k.turn('head', -0.15, 0, 0);
    k.compute();
    const C = chestOf(k), fwd = C.dir([0, 0, 1]), across = C.dir([1, 0, 0]);
    // His chest's front (a fifth of a meter in from his middle), no farther than the arms go.
    const mid = C.at([0, 1.33, 0]);
    let to = them ? sub(them, mid) : C.dir([0, 0, 1]).map((v) => v * 0.45);
    const n = Math.hypot(...to) || 1;
    to = add(mid, to.map((v) => v / n), Math.min(0.55, Math.max(0.3, n - 0.2)) + 0.05 * shove);
    for (const [S, m] of [['R', -1], ['L', 1]]) {
      solve(S, { point: HAND[S].center, to: add(to, across, m * 0.16), dirs: [[HAND[S].palm, fwd.map((v) => -v), 0.02], [HAND[S].along, C.dir([0, 1, 0.3]), 0.01]] });
    }
    return;
  }
  if (how === 'hold') {
    // On his knees, leaning over the ball stood on its tip on the turf in front of him, one finger on top of it.
    k.turn('spine', 0.4, 0.25, 0.15); k.turn('chest', 0.2, 0.15, 0); k.turn('neck', -0.3, 0, 0);
    k.compute();
    solve('L', { point: HAND.L.center, to: HOLD_TOP, dirs: [[HAND.L.palm, [0, -1, 0], 0.03], [HAND.L.along, [0, 0, 1], 0.01]] });
    return;
  }
  if (how === 'snap' && ball) {
    // Over the ball, the back flat, the eyes up the field; the right hand on it.
    const B = [1.15, 0.45, 0.25, -1.1, -0.6]; k.turn('hips', B[0], 0, 0); k.turn('thighL', -B[0], 0, 0); k.turn('thighR', -B[0], 0, 0); k.turn('spine', B[1], 0, 0); k.turn('chest', B[2], 0, 0); k.turn('neck', B[3], 0, 0); k.turn('head', B[4], 0, 0);
    k.compute();
    solve('R', { point: HAND.R.center, to: add(ball, [0, 1, 0], 0.1), dirs: [[HAND.R.palm, [0, -1, 0], 0.03]] });
  }
}

/** The chest's frame, as posed: a rest point `at` and a rest direction `dir` through it, in his own space. */
function chestOf(k) {
  const M = k.matrices, i = k.index.get('chest') * 12;
  return {
    at: (p) => [M[i] * p[0] + M[i + 1] * p[1] + M[i + 2] * p[2] + M[i + 3], M[i + 4] * p[0] + M[i + 5] * p[1] + M[i + 6] * p[2] + M[i + 7], M[i + 8] * p[0] + M[i + 9] * p[1] + M[i + 10] * p[2] + M[i + 11]],
    dir: (d) => norm([M[i] * d[0] + M[i + 1] * d[1] + M[i + 2] * d[2], M[i + 4] * d[0] + M[i + 5] * d[1] + M[i + 6] * d[2], M[i + 8] * d[0] + M[i + 9] * d[1] + M[i + 10] * d[2]]),
  };
}

// The hands at rest, and the elbows and wrists, by side.
const HAND = { R: handFrame(JOINTS, FINGERS, -1), L: handFrame(JOINTS, FINGERS, 1) };
const ELBOW = { R: mirror(JOINTS.elbow, -1), L: JOINTS.elbow };
const WRIST = { R: mirror(JOINTS.wrist, -1), L: JOINTS.wrist };

/** Where the ball sits before the snap, in the center's own space: on the ground in front of him, under his hand. */
export const SNAP = [-0.06, 0.09, 0.38];
// Where the holder's hand is, in his own space: on top of the ball stood up in front of him and a little to his left.
const HOLD_TOP = [0.4, 0.33, 0.36];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Where the ball is in `bot`'s own space as he holds it `how`: { at, axis, up }, its middle, the way its nose points
 * and which way is up across its laces. Null when he holds it some way of no arm's (a snap's ball sits on the ground).
 */
export function frame(bot, how) {
  if (how === 'tuck' || how === 'tuckL') {
    const S = how === 'tuck' ? 'R' : 'L';
    const e = bot.point(`fore${S}`, ELBOW[S]), w = bot.point(`fore${S}`, WRIST[S]);
    const hand = bot.point(`hand${S}`, HAND[S].center);
    const along = norm(sub(hand, e));
    // In toward his middle from the forearm, and up off it: the ball rides on the forearm's inside, against the ribs.
    const chest = bot.point('chest', [0, JOINTS.elbow[1], 0]);
    let inward = sub(chest, e);
    inward = norm(sub(inward, along.map((v) => v * dot(inward, along))));
    const up = norm(cross(along, cross([0, 1, 0], along)));
    // Its nose in the hand, its tail at the elbow (the forearm about as long as the ball).
    const mid = add(e, sub(w, e), 0.55);
    return { at: add(add(mid, inward, 0.055), up, 0.045), axis: along, up };
  }
  if (how === 'ready' || how === 'secure' || how === 'catch') {
    // Between the two palms, pointing ahead and a little up.
    const r = bot.point('handR', HAND.R.center), l = bot.point('handL', HAND.L.center);
    const across = norm(sub(l, r));
    const mid = add(r, sub(l, r), 0.5);
    const ahead = norm(cross(across, [0, 1, 0]));
    const axis = norm(add(ahead, [0, 1, 0], 0.35));
    return { at: add(mid, ahead, 0.02), axis, up: norm(cross(axis, across)) };
  }
  if (how === 'hold') {
    // Stood on its tip under his finger, leaning back a touch.
    const h = bot.point('handL', HAND.L.center);
    return { at: [h[0], 0.15, h[2]], axis: norm([0, 1, -0.15]), up: [0, 0, -1] };
  }
  if (how === 'snap') {
    // On the ground under his hand, pointing up the field.
    const h = bot.point('handR', HAND.R.center);
    return { at: [h[0], SNAP[1], h[2]], axis: [0, 0, 1], up: [0, 1, 0] };
  }
  if (how === 'throw') {
    // Off the palm, on the fingers, its nose ahead and a little up: a quarterback's ball cocked by his ear.
    const c = bot.point('handR', HAND.R.center), palmTip = bot.point('handR', add(HAND.R.center, HAND.R.palm, 0.08));
    const palm = norm(sub(palmTip, c));
    return { at: add(c, palm, 0.07), axis: norm([0, 0.3, 1]), up: [0, 1, 0] };
  }
  return null;
}
