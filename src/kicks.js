/**
 * A football kick, with the right foot: the last step planted, the kicking leg drawn back with the knee bent, swung
 * through the ball low and straight, and up into the follow-through with the body leaning back and the arms out
 * for balance. `u` runs 0..1; the foot meets the ball at `CONTACT`. A punt meets it higher, off a drop from the hands.
 *
 * The sim launches the ball the instant it is kicked, so the wind-up is shown before that (from how close the kicker
 * is, or the clock) and the follow-through after: `phase` works out where in the kick a player is.
 */
export const CONTACT = 0.45;

const ease = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;

// [u, { bone: [x, y, z] }]: turns added over the clip. (A negative x on a thigh swings it forward; on the spine,
// positive leans forward.)
const KICK = [
  [0, {}],
  [0.3, { thighR: [0.6, 0, 0], shinR: [1.55, 0, 0], footR: [0.35, 0, 0], thighL: [-0.3, 0, 0], shinL: [0.45, 0, 0], footL: [-0.15, 0, 0], spine: [0.12, 0, 0], armL: [-0.3, 0, 0.9], armR: [0.5, 0, -0.35] }],
  [CONTACT, { thighR: [-0.35, 0, 0], shinR: [0.3, 0, 0], footR: [0.55, 0, 0], thighL: [-0.25, 0, 0], shinL: [0.35, 0, 0], footL: [-0.1, 0, 0], spine: [0.05, 0, 0], armL: [-0.2, 0, 1.2], armR: [-0.4, 0, -0.6] }],
  [0.65, { thighR: [-1.55, 0, 0], shinR: [0.1, 0, 0], footR: [0.5, 0, 0], thighL: [0.05, 0, 0], shinL: [0.15, 0, 0], spine: [-0.25, 0, 0], armL: [-0.5, 0, 1.15], armR: [-0.9, 0, -0.5] }],
  [0.85, { thighR: [-0.6, 0, 0], shinR: [0.4, 0, 0], spine: [-0.05, 0, 0], armL: [-0.2, 0, 0.5], armR: [-0.3, 0, -0.2] }],
  [1, {}],
];
// A punt: the leg swung higher through the ball, off the hands' drop.
const PUNT = KICK.map(([u, k]) => [u, u === CONTACT ? { ...k, thighR: [-0.95, 0, 0], shinR: [0.15, 0, 0], spine: [-0.05, 0, 0] } : u === 0.65 ? { ...k, thighR: [-1.9, 0, 0] } : k]);

/** Poses skeleton `k` `u` of the way through a kick (`punt` for a punt), over the clip. */
export function kick(k, u, punt = false) {
  if (!(u > 0) || u >= 1) return;
  const keys = punt ? PUNT : KICK;
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [u0, a] = keys[i], [u1, b] = keys[i + 1];
  const t = ease(clamp01((u - u0) / (u1 - u0)));
  for (const bone of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const from = a[bone] ?? [0, 0, 0], to = b[bone] ?? [0, 0, 0], r = k.bone(bone).rot;
    for (let j = 0; j < 3; j++) r[j] += lerp(from[j], to[j], t);
  }
}

/**
 * Where player `p` is in a kick in `play`, 0..1, or 0 if he is not kicking: the wind-up before the ball goes (by how
 * near the tee he is on a kickoff, by the clock on a punt or a field goal), the follow-through after.
 */
export function phase(p, play) {
  if (p.act === 'kick') return Math.min(1, CONTACT + (p.actT / 0.9) * (1 - CONTACT));
  const b = play.ball, j = p.job?.job;
  if (b.kicked) return 0;
  if (j === 'kickoff' && b.mode === 'tee') {
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    return d < 2.4 ? CONTACT * ease(clamp01((2.4 - d) / 1.5)) : 0;
  }
  if (j === 'punter' && b.carrier === p) return CONTACT * ease(clamp01((play.t - 1.0) / 0.35));
  if (j === 'kicker') return CONTACT * ease(clamp01((play.t - 0.7) / 0.35));
  return 0;
}
