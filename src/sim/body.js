/**
 * How a player moves: toward where he wants to be, as fast as he can get there (his top speed and his acceleration),
 * slowing to arrive, and never through anyone (bodies push each other apart, the stronger one moving less).
 */
export const RADIUS = 0.42; // yd: a body on the field
const TURN = 9; // rad/s: how fast a body turns to face where it goes

export const len = (x, y) => Math.hypot(x, y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Steers `p` toward (tx, ty) at up to `frac` of his top speed: sets his velocity for this step (acceleration limited),
 * slowing within a couple of yards of the spot. `arrive` false runs through it at speed.
 */
export function steer(p, tx, ty, dt, frac = 1, arrive = true) {
  const dx = tx - p.x, dy = ty - p.y, d = len(dx, dy);
  const top = p.a.spd * frac * (p.slow > 0 ? 0.6 : 1);
  const want = arrive ? Math.min(top, d * 3.2) : top;
  const wx = d > 1e-6 ? (dx / d) * want : 0, wy = d > 1e-6 ? (dy / d) * want : 0;
  accelerate(p, wx, wy, dt);
}

/** Steers `p` along the direction (ux, uy) (a unit vector, or shorter to go slower) at up to `frac` of top speed. */
export function drive(p, ux, uy, dt, frac = 1, boost = 1) {
  const top = p.a.spd * frac * (p.slow > 0 ? 0.6 : 1);
  accelerate(p, ux * top, uy * top, dt, boost);
}

/**
 * Changes `p`'s velocity toward (wx, wy) as fast as his acceleration allows (a cut costs more than a straight run).
 * `boost` multiplies the acceleration: the player's own man gets some, so the stick answers at once.
 */
export function accelerate(p, wx, wy, dt, boost = 1) {
  const dvx = wx - p.vx, dvy = wy - p.vy, dv = len(dvx, dvy);
  // Turning hard at speed is slower than speeding up in a straight line.
  const speed = len(p.vx, p.vy);
  const along = speed > 0.5 ? (p.vx * wx + p.vy * wy) / (speed * (len(wx, wy) || 1)) : 1;
  const acc = p.a.acc * boost * (along < 0.3 ? 0.75 : 1) * dt;
  if (dv <= acc) { p.vx = wx; p.vy = wy; } else { p.vx += (dvx / dv) * acc; p.vy += (dvy / dv) * acc; }
}

/** Stands `p` still (bleeding off speed). */
export function halt(p, dt, boost = 1) { accelerate(p, 0, 0, dt, boost); }

/** Moves everyone by their velocity, turns them to face it, and keeps them apart. */
export function integrate(players, dt) {
  for (const p of players) {
    if (p.down > 0) { p.vx *= 0.8; p.vy *= 0.8; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const s = len(p.vx, p.vy);
    if (s > 0.6 && !p.faceLock) {
      const want = Math.atan2(p.vx, p.vy);
      let d = want - p.face;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      p.face += Math.max(-TURN * dt, Math.min(TURN * dt, d));
    }
  }
  separate(players);
}

/** Pushes overlapping bodies apart (not two locked in a block, nor anyone on the ground). */
function separate(players) {
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (a.down > 0) continue;
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      if (b.down > 0 || (a.eng && a.eng === b.eng)) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = len(dx, dy), min = a.r + b.r;
      if (d >= min || d < 1e-6) continue;
      const push = min - d, wa = b.a.str / (a.a.str + b.a.str);
      a.x -= (dx / d) * push * wa; a.y -= (dy / d) * push * wa;
      b.x += (dx / d) * push * (1 - wa); b.y += (dy / d) * push * (1 - wa);
    }
  }
}

/** Where `q` will be in `t` seconds at his present velocity. */
export const ahead = (q, t) => [q.x + q.vx * t, q.y + q.vy * t];

/**
 * The point at which `p`, at his top speed, can meet `q` running as he is: the first t at which p could be where q is.
 * Falls back to q's spot a second ahead.
 */
export function intercept(p, q, frac = 1, horizon = 2.5) {
  const s = p.a.spd * frac;
  for (let t = 0.05; t <= horizon; t += 0.05) {
    const [x, y] = ahead(q, t);
    if (len(x - p.x, y - p.y) <= s * t + 0.6) return [x, y];
  }
  return ahead(q, Math.min(1, horizon));
}
