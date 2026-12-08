/**
 * The players. A team dresses eight on offense (in the robot's standard build) and eight on defense (in the heavy,
 * armored build):
 *
 *   offense  QB, C, LG, RG (the line), RB, X and Z (the wide receivers), Y (the slot, or the tight end in close)
 *   defense  LE, DT, RE (the line), MLB, LCB, RCB, NB (the nickel), FS
 *
 * Each player's numbers come from his position and his team's ratings:
 *   spd  top speed, yd/s          acc  how fast he gets there, yd/s²
 *   str  strength 0..1 (blocking, shedding, breaking tackles)
 *   hands  catching 0..1         tkl  tackling 0..1        cov  coverage 0..1
 *   arm  throwing 0..1 (QB)      elu  elusiveness 0..1 (making them miss)
 */
export const OFFENSE = Object.freeze(['QB', 'C', 'LG', 'RG', 'RB', 'X', 'Z', 'Y']);
export const DEFENSE = Object.freeze(['LE', 'DT', 'RE', 'MLB', 'LCB', 'RCB', 'NB', 'FS']);
export const LINE = Object.freeze(['C', 'LG', 'RG']);
export const DLINE = Object.freeze(['LE', 'DT', 'RE']);
export const RECEIVERS = Object.freeze(['X', 'Y', 'Z', 'RB']);

/** The base numbers by position (for a team rated 80 across). */
const BASE = Object.freeze({
  QB: { spd: 8.4, acc: 8.5, str: 0.45, hands: 0.5, tkl: 0.2, cov: 0.1, arm: 0.82, elu: 0.55 },
  C: { spd: 6.6, acc: 6.0, str: 0.86, hands: 0.2, tkl: 0.4, cov: 0.1, arm: 0.1, elu: 0.1 },
  LG: { spd: 6.5, acc: 6.0, str: 0.88, hands: 0.2, tkl: 0.4, cov: 0.1, arm: 0.1, elu: 0.1 },
  RG: { spd: 6.5, acc: 6.0, str: 0.88, hands: 0.2, tkl: 0.4, cov: 0.1, arm: 0.1, elu: 0.1 },
  RB: { spd: 9.3, acc: 10.0, str: 0.62, hands: 0.72, tkl: 0.3, cov: 0.2, arm: 0.2, elu: 0.8 },
  X: { spd: 9.7, acc: 9.5, str: 0.4, hands: 0.86, tkl: 0.25, cov: 0.3, arm: 0.2, elu: 0.7 },
  Z: { spd: 9.8, acc: 9.6, str: 0.38, hands: 0.84, tkl: 0.25, cov: 0.3, arm: 0.2, elu: 0.72 },
  Y: { spd: 8.9, acc: 9.0, str: 0.62, hands: 0.82, tkl: 0.3, cov: 0.3, arm: 0.2, elu: 0.55 },
  LE: { spd: 7.9, acc: 7.8, str: 0.8, hands: 0.25, tkl: 0.78, cov: 0.2, arm: 0.1, elu: 0.2 },
  DT: { spd: 6.9, acc: 6.8, str: 0.94, hands: 0.2, tkl: 0.76, cov: 0.1, arm: 0.1, elu: 0.1 },
  RE: { spd: 7.9, acc: 7.8, str: 0.8, hands: 0.25, tkl: 0.78, cov: 0.2, arm: 0.1, elu: 0.2 },
  MLB: { spd: 8.6, acc: 8.8, str: 0.72, hands: 0.45, tkl: 0.86, cov: 0.62, arm: 0.1, elu: 0.3 },
  LCB: { spd: 9.6, acc: 9.8, str: 0.4, hands: 0.55, tkl: 0.62, cov: 0.84, arm: 0.1, elu: 0.5 },
  RCB: { spd: 9.6, acc: 9.8, str: 0.4, hands: 0.55, tkl: 0.62, cov: 0.84, arm: 0.1, elu: 0.5 },
  NB: { spd: 9.3, acc: 9.5, str: 0.48, hands: 0.5, tkl: 0.68, cov: 0.78, arm: 0.1, elu: 0.45 },
  FS: { spd: 9.3, acc: 9.2, str: 0.55, hands: 0.6, tkl: 0.74, cov: 0.8, arm: 0.1, elu: 0.4 },
});

/** Which of the team's ratings each number follows. */
const FOLLOWS = { spd: 'speed', acc: 'speed', str: 'power', hands: 'arm', arm: 'arm', tkl: 'iron', cov: 'iron', elu: 'speed' };

/** −1 at a rating of 60, 0 at 80, +1 at 100. */
const lean = (rating) => (rating - 80) / 20;

/** The numbers for `pos` on team `team`. */
export function playerFor(team, pos) {
  const b = BASE[pos];
  if (!b) throw new RangeError(`rofl: no position ${pos}`);
  const side = DEFENSE.includes(pos) ? 'D' : 'O';
  const out = { pos, side };
  for (const [k, v] of Object.entries(b)) {
    const l = lean(team.ratings[FOLLOWS[k]]);
    // Speed moves least (a fast team is a few percent faster); the rest by up to a fifth either way.
    out[k] = k === 'spd' || k === 'acc' ? v * (1 + 0.045 * l) : Math.max(0.05, Math.min(0.99, v * (1 + 0.14 * l)));
  }
  // The defense's push follows the defense's rating too.
  if (side === 'D') out.str = Math.max(0.05, Math.min(0.99, b.str * (1 + 0.07 * lean(team.ratings.power) + 0.07 * lean(team.ratings.iron))));
  return out;
}

/** A team's sixteen: { O: { QB: {...}, ... }, D: { LE: {...}, ... } }. */
export function rosterOf(team) {
  return {
    O: Object.fromEntries(OFFENSE.map((p) => [p, playerFor(team, p)])),
    D: Object.fromEntries(DEFENSE.map((p) => [p, playerFor(team, p)])),
    kick: 0.72 + 0.2 * ((team.ratings.arm + team.ratings.iron) / 2 - 60) / 40, // the kicker's leg and aim
  };
}

/** Jersey numbers, by position, so the broadcast can name them. */
export const NUMBERS = Object.freeze({ QB: 12, C: 62, LG: 66, RG: 71, RB: 22, X: 11, Z: 88, Y: 84, LE: 94, DT: 99, RE: 91, MLB: 54, LCB: 24, RCB: 21, NB: 31, FS: 32 });
export const POSITION_NAMES = Object.freeze({
  QB: 'quarterback', C: 'center', LG: 'left guard', RG: 'right guard', RB: 'running back', X: 'X receiver', Z: 'Z receiver', Y: 'slot',
  LE: 'left end', DT: 'tackle', RE: 'right end', MLB: 'linebacker', LCB: 'corner', RCB: 'corner', NB: 'nickel', FS: 'safety',
});
