/**
 * The football on the field: the engine's ball at its real size, where the play says it is. In the air it points
 * along its flight and spins (a spiral on a pass; end over end on a kick); in a player's arms it is where his arms
 * have it (carry.js); loose, it tumbles. A soft shadow under it says how high it is.
 */
import { createFootball } from 'madness-engine/props/football';
import { toWorld, YD } from './field.js';

const SCALE = 1; // real size: 11 in long, next to a 1.76 m robot
const FLOOR = 0.09; // the ball's middle, lying on its side on the turf
const HALF = 0.142, TEE_H = 0.03; // half the ball's length; how high the kicking tee holds its tip

export function createBallView(GFX, scene) {
  const ball = createFootball(GFX, { palette: 'pro', detail: 0.8 });
  const holder = new GFX.Group();
  holder.add(ball.group);
  ball.group.scale.setScalar(SCALE);
  scene.add(holder);
  ball.group.traverse?.((o) => { if (o.isMesh) o.castShadow = true; });

  const blob = new GFX.Mesh(new GFX.CircleGeometry(0.15, 20), new GFX.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  scene.add(blob);

  // The kicking tee: a little orange cup on a stand.
  const tee = new GFX.Mesh(new GFX.CylinderGeometry(0.03, 0.055, TEE_H + 0.012, 16), new GFX.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.6 }));
  tee.visible = false;
  scene.add(tee);

  let spin = 0, last = null;
  const v = new GFX.Vector3(), q = new GFX.Quaternion(), fwd = new GFX.Vector3(0, 0, 1);

  const m4 = new GFX.Matrix4(), side = new GFX.Vector3(), up = new GFX.Vector3();
  // When the ball changes hands (a snap, a throw, a catch, a handoff) it does not jump: it carries on from where it was
  // shown, and the difference melts away in a moment. `gap` is that difference; `shownQ` the way it was turned.
  const gap = new GFX.Vector3(), shownQ = new GFX.Quaternion();
  let was = null, easeT = 0, teeAt = null, dropped = null;
  const yAxis = new GFX.Vector3(0, 1, 0);

  /**
   * Puts the ball where `play.ball` is: in its carrier's arms where his arms have it (`squad.holding`), and in the air
   * coming down into the hands that reach for it.
   */
  function sync(play, dt, squad = null) {
    const b = play.ball;
    const holding = squad?.holding;
    let [x, y, z] = toWorld(b.x, b.y, b.h * YD);
    const c = b.carrier;
    const arms = b.mode === 'held' && c ? holding?.(c) : null;
    if (arms || b.mode !== 'held') dropped = null;
    if (arms) {
      // Its long axis (the ball's own +z) along the way he has it pointing, its laces up.
      side.crossVectors(arms.up, arms.axis).normalize();
      up.crossVectors(arms.axis, side).normalize();
      m4.makeBasis(side, up, arms.axis);
      holder.quaternion.setFromRotationMatrix(m4);
      ({ x, y, z } = arms.at);
      spin = 0;
    } else if (b.mode === 'held' && c) {
      // In no arms (he is celebrating): he flips it away from his hand. It tumbles to the turf off to his side, bounces,
      // rolls a little, settles on its side and stays there, whatever he does next.
      if (!dropped) {
        const h = squad?.handOf?.(c), from = h ? [h.x, h.y, h.z] : last ?? [x, FLOOR, z];
        const fx = Math.sin(c.face), fy = Math.cos(c.face);
        const [ax, , az] = toWorld(c.x, c.y), [bx, , bz] = toWorld(c.x + (fx * 0.5 + fy) / YD, c.y + (fy * 0.5 - fx) / YD);
        const n = Math.hypot(bx - ax, bz - az) || 1;
        dropped = { x: from[0], y: Math.max(FLOOR, from[1]), z: from[2], vx: (bx - ax) / n * 1.3, vz: (bz - az) / n * 1.3, vy: 1.6, spin: 0, yaw: Math.atan2(bx - ax, bz - az) };
      }
      const d = dropped;
      d.vy -= 9.8 * dt; d.y += d.vy * dt; d.x += d.vx * dt; d.z += d.vz * dt;
      if (d.y <= FLOOR) {
        d.y = FLOOR;
        d.vy = d.vy < -1.2 ? -d.vy * 0.3 : 0;
        const roll = Math.exp(-dt * 4); d.vx *= roll; d.vz *= roll;
      }
      const moving = Math.hypot(d.vx, d.vz) > 0.05 || d.y > FLOOR;
      if (moving) d.spin += dt * 9;
      x = d.x; y = d.y; z = d.z;
      holder.quaternion.setFromAxisAngle(yAxis, d.yaw);
      // Tumbling end over end in the air and rolling on the turf, then still, on its side.
      holder.rotateX(d.spin);
      if (!moving) { const r = ((d.spin % Math.PI) + Math.PI) % Math.PI; if (r > 0.01) { d.spin += (r < Math.PI / 2 ? -r : Math.PI - r) * Math.min(1, dt * 8); holder.quaternion.setFromAxisAngle(yAxis, d.yaw); holder.rotateX(d.spin); } }
      spin = 0;
    } else if (b.mode === 'air' && b.air) {
      const a = b.air;
      // Along the flight, nose following the arc.
      const [x0, , z0] = toWorld(a.x0, a.y0), [x1, , z1] = toWorld(a.x1, a.y1);
      const u = Math.min(1, a.t / a.T), dh = ((a.h1 - a.h0) + 4 * a.peak * (1 - 2 * u)) * YD / a.T;
      v.set((x1 - x0) / a.T, dh, (z1 - z0) / a.T).normalize();
      q.setFromUnitVectors(fwd, v);
      holder.quaternion.copy(q);
      const kick = a.kind === 'kickoff' || a.kind === 'fg' || (a.kind === 'punt' && a.t > a.T * 0.5);
      if (a.kind === 'pass' || a.kind === 'punt' || a.kind === 'snap') { spin += dt * 30; holder.rotateZ(spin); }
      if (kick && a.kind !== 'punt') { spin += dt * 9; holder.rotateX(spin); }
      // Its last moments: into the hands reaching for it.
      const to = squad?.catcher && holding?.(squad.catcher);
      const left = a.T - a.t;
      if (to && left < 0.3) {
        const w = 1 - left / 0.3, k = w * w * (3 - 2 * w);
        // (Not far: if the catch is not made it drops where it was coming down, not out of the hands it was pulled to.
        // A catch that is made is eased in the rest of the way once it is his.)
        let dx = (to.at.x - x) * k, dy = (to.at.y - y) * k, dz = (to.at.z - z) * k;
        const m = Math.hypot(dx, dy, dz);
        if (m > 0.4) { dx *= 0.4 / m; dy *= 0.4 / m; dz *= 0.4 / m; }
        x += dx; y += dy; z += dz;
      }
    } else if (b.mode === 'tee') {
      // On the kicking tee: stood on its tip, leaning back a touch, laces away from the kicker.
      // (Its tip up; its top leaning toward the kicker, who comes from behind it: field −y, world +z when dir > 0.)
      holder.rotation.set(-Math.PI / 2 + 0.15 * ((play.dir ?? 1) > 0 ? 1 : -1), 0, 0);
      y = TEE_H + HALF;
      spin = 0;
    } else {
      // Loose: tumbling as it bounces.
      spin += dt * 8;
      holder.rotation.set(spin * 0.7, spin * 0.3, 0);
      y = Math.max(y, 0.14);
    }
    tee.visible = holder.visible && (b.mode === 'tee' || (b.air?.kind === 'kickoff' && b.air.t < 2));
    if (b.mode === 'tee') { teeAt = [x, z]; }
    if (teeAt) tee.position.set(teeAt[0], (TEE_H + 0.012) / 2, teeAt[1]);
    // Changed hands: carry on from where it was shown (a kick, from the kicking foot).
    const now = `${b.mode}:${c?.id ?? ''}:${b.air?.kind ?? ''}`;
    if (was !== null && now !== was && last) {
      const kicker = b.air && (b.air.kind === 'punt' || b.air.kind === 'kickoff' || b.air.kind === 'fg') ? play.players.find((p) => p.act === 'kick') : null;
      const foot = kicker && b.air.kind === 'punt' ? squad?.footOf?.(kicker) : null;
      if (foot) last = [foot.x, foot.y + 0.1, foot.z];
      gap.set(last[0] - x, last[1] - y, last[2] - z);
      if (gap.length() > 8) gap.set(0, 0, 0);
      easeT = 0.3;
    }
    was = now;
    const target = holder.quaternion.clone();
    if (easeT > 0) {
      easeT = Math.max(0, easeT - dt);
      const k = 1 - Math.exp(-dt / 0.06);
      gap.multiplyScalar(1 - k);
      x += gap.x; y += gap.y; z += gap.z;
      holder.quaternion.copy(shownQ).slerp(target, easeT > 0 ? k : 1);
    } else gap.set(0, 0, 0);
    shownQ.copy(holder.quaternion);
    holder.position.set(x, y, z);
    blob.position.set(x, 0.015, z);
    const s = 1 / (1 + y * 0.25);
    blob.scale.setScalar(s * SCALE);
    blob.material.opacity = 0.35 * s;
    last = [x, y, z];
  }

  return {
    ball, holder, sync,
    get at() { return last; },
    /** A new play: the ball is put down where it is, not slid there. */
    reset() { was = null; easeT = 0; gap.set(0, 0, 0); teeAt = null; dropped = null; },
    /** The ball's look (progress.js `loadout.ball`). */
    restyle(lo) {
      if (lo.custom) {
        ball.setColors({ leather: lo.leather, leather2: lo.twoTone ? lo.leather2 : lo.leather, laces: lo.laces, stripes: lo.stripes, ink: lo.ink });
        ball.setStyle({ stripes: lo.stripeLayout });
      } else ball.setPalette(lo.palette);
    },
    show(on) { holder.visible = on; blob.visible = on; if (!on) tee.visible = false; },
  };
}
