/**
 * The field, in yards. `x` runs across it (the sidelines at ±26⅔), `y` along it: the goal lines at 0 and 100, the end
 * zones out to −10 and 110, the goalposts' crossbars on the end lines. The world is in meters, y up: world x is field
 * x, world z is field y the other way round, centered on midfield.
 *
 * A team going one way or the other is `dir` +1 (toward y = 100) or −1. Plays are drawn for a team going +1: in a
 * play's own coordinates `r` is to the offense's right and `d` downfield from the ball; `toField` turns them round.
 */
export const YD = 0.9144;
export const FIELD = Object.freeze({
  half: 160 / 6, // 53⅓ yd wide
  goal: 100,
  endZone: 10,
  hashX: 37 / 12, // the hash marks: 18 ft 6 in apart, as the pros have them
  postWidth: 18.5 / 3, // between the uprights
  crossbar: 10 / 3, // 10 ft up
});

/** World meters for field (x, y). */
export const toWorld = (x, y, h = 0) => [x * YD, h, -(y - 50) * YD];
/** Field (x, y) for a play's (r, d) about a ball at `los` (field y) and `ballX`, for a team going `dir`. */
export const toField = (r, d, los, dir, ballX = 0) => [ballX + r * dir, los + d * dir];
/** A play's (r, d) for field (x, y). */
export const toPlay = (x, y, los, dir, ballX = 0) => [(x - ballX) * dir, (y - los) * dir];

/** How far a team going `dir` is from scoring, from field y. */
export const toGo = (y, dir) => (dir > 0 ? FIELD.goal - y : y);
/** "Own 25", "50", "Opp 30": the spot as the broadcast says it, for the team going `dir`. */
export function spotName(y, dir) {
  const own = dir > 0 ? y : FIELD.goal - y;
  const r = Math.round(own);
  if (r === 50) return '50';
  return r < 50 ? `Own ${Math.max(1, r)}` : `Opp ${Math.max(1, 100 - r)}`;
}
export const inBounds = (x) => Math.abs(x) <= FIELD.half;
/** The ball spotted between the hashes, where a play ended at `x`. */
export const hashOf = (x) => Math.max(-FIELD.hashX, Math.min(FIELD.hashX, x));
