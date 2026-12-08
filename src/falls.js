/**
 * Going down and getting up again. A tackled man falls the way he was hit: hit from behind or the side he pitches
 * forward onto his front, an arm out to break it; hit head-on he is driven back onto his seat and then his back. The
 * tackler goes down forward with him, arms wrapped. Getting up is the fall run backward, slower.
 *
 * `fall(k, how, f)` poses skeleton `k` (over whatever the clip did) `f` of the way down (0 standing, 1 on the ground),
 * in his own space: his front is +z, and a positive x turn of the hips pitches him forward.
 */
const ease = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const set = (k, bone, x, y = 0, z = 0) => { const r = k.bone(bone).rot; r[0] = x; r[1] = y; r[2] = z; };

// How high his hips ride (meters) lying on his front or his back, and how far they end up from where his feet were.
const HIPS = 0.96, LYING = 0.17, REACH = 0.95;

export function fall(k, how, f) {
  if (!(f > 0)) return;
  const a = ease(clamp01(f));
  // The knees give first (most at the middle of the fall), then he goes over.
  const buckle = Math.sin(Math.PI * clamp01(f * 1.15));
  const over = ease(clamp01((f - 0.12) / 0.88));
  if (how === 'back') {
    // Driven back: down onto his seat, then over onto his back, the arms thrown out.
    set(k, 'hips', -1.45 * over);
    set(k, 'thighL', -0.9 * buckle - 0.15 * over, 0, 0.12 * over); set(k, 'thighR', -0.7 * buckle - 0.5 * over, 0, -0.12 * over);
    set(k, 'shinL', 1.3 * buckle + 0.2 * over); set(k, 'shinR', 1.1 * buckle + 0.9 * over);
    set(k, 'spine', 0.25 * buckle); set(k, 'head', 0.3 * buckle + 0.15 * over);
    k.bone('armL').rot[2] += 0.8 * over; k.bone('armR').rot[2] -= 0.8 * over;
    const m = k.bone('hips').move;
    m[1] += -(HIPS - LYING) * a; m[2] += -0.55 * a;
    return;
  }
  // Forward: pitched over from the feet, the knees bending as he goes, the head up, an arm out ahead to land on.
  const lunge = how === 'tackle';
  set(k, 'hips', 1.5 * over);
  set(k, 'thighL', -0.35 * buckle - (lunge ? 0.25 : 0) * over); set(k, 'thighR', -0.2 * buckle + 0.15 * over);
  set(k, 'shinL', 0.9 * buckle + 0.15 * over); set(k, 'shinR', 0.7 * buckle + 0.35 * over);
  set(k, 'footL', 0.4 * over); set(k, 'footR', 0.4 * over);
  set(k, 'spine', -0.1 * over); set(k, 'neck', -0.45 * over); set(k, 'head', -0.35 * over);
  if (lunge) {
    // The tackler: both arms forward and in, round the man he hit.
    set(k, 'armL', -1.55 * over, 0, -0.25 * over); set(k, 'foreL', -0.9 * over, -0.5 * over);
    set(k, 'armR', -1.55 * over, 0, 0.25 * over); set(k, 'foreR', -0.9 * over, 0.5 * over);
  } else {
    // The man hit: his free (left) arm out ahead to break the fall.
    set(k, 'armL', -2.3 * over, 0, 0.25 * over); set(k, 'foreL', -0.3 * over);
  }
  const m = k.bone('hips').move;
  m[1] += -(HIPS - LYING) * a; m[2] += REACH * a;
}

/** How a down player falls ('front', 'back', or 'tackle' for the tackler), from what the play says happened. */
export function fallOf(p) {
  if (p.act === 'tackle') return 'tackle';
  const by = p.tackledBy;
  if (p.act === 'tackled' && by) {
    // Hit from in front (the tackler ahead of the way he faces): driven back.
    const fx = Math.sin(p.face), fy = Math.cos(p.face);
    const dx = by.x - p.x, dy = by.y - p.y, d = Math.hypot(dx, dy) || 1;
    if ((dx * fx + dy * fy) / d > 0.45) return 'back';
  }
  return 'front';
}

/**
 * Down on one knee (the victory formation's kneel), `f` of the way: the left foot planted ahead with the shin upright,
 * the right knee on the turf with the shin back along it, the body upright over them.
 */
export function kneel(k, f) {
  if (!(f > 0)) return;
  const a = ease(clamp01(f));
  set(k, 'thighL', -1.45 * a, 0, 0.05 * a); set(k, 'shinL', 1.45 * a); set(k, 'footL', 0);
  set(k, 'thighR', 0.15 * a, 0, -0.05 * a); set(k, 'shinR', 1.6 * a); set(k, 'footR', -0.6 * a);
  set(k, 'spine', 0.08 * a);
  k.bone('hips').move[1] += -0.44 * a;
}
