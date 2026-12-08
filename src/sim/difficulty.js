/**
 * How good the computer is. The numbers bend the computer's team only (its speed, how quickly it reads the play,
 * how surely it tackles, catches and throws); the player's team plays at its own ratings, with a little help at Rookie.
 */
export const DIFFICULTY = Object.freeze({
  rookie: Object.freeze({ id: 'rookie', name: 'Rookie', cpuSpeed: 0.93, react: 0.3, cpuTackle: 0.7, cpuCover: 0.78, cpuArm: 0.8, cpuCatch: 0.85, userTackle: 1.18, userCatch: 1.08, userBreak: 1.2 }),
  pro: Object.freeze({ id: 'pro', name: 'Pro', cpuSpeed: 0.97, react: 0.16, cpuTackle: 0.86, cpuCover: 0.9, cpuArm: 0.92, cpuCatch: 0.95, userTackle: 1.06, userCatch: 1.0, userBreak: 1.05 }),
  allpro: Object.freeze({ id: 'allpro', name: 'All-Pro', cpuSpeed: 1, react: 0.06, cpuTackle: 1, cpuCover: 1, cpuArm: 1, cpuCatch: 1, userTackle: 1, userCatch: 0.96, userBreak: 1 }),
});
/** Even: the computer against itself (the league's other games, and the tests). */
export const EVEN = Object.freeze({ id: 'even', name: 'Even', cpuSpeed: 1, react: 0.12, cpuTackle: 1, cpuCover: 1, cpuArm: 1, cpuCatch: 1, userTackle: 1, userCatch: 1, userBreak: 1 });
export const DIFFICULTY_ORDER = Object.freeze(['rookie', 'pro', 'allpro']);
