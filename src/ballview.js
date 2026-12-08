/**
 * The football on the field: the engine's ball at its real size, where the play says it is. In the air it points
 * along its flight and spins (a spiral on a pass; end over end on a kick); in a player's arms it is tucked at his
 * side; loose, it tumbles. A soft shadow under it says how high it is.
 */
import { createFootball } from 'madness-engine/props/football';
import { toWorld, YD } from './field.js';

const SCALE = 1; // real size: 11 in long, next to a 1.76 m robot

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

  let spin = 0, last = null;
  const v = new GFX.Vector3(), q = new GFX.Quaternion(), fwd = new GFX.Vector3(0, 0, 1);

  /** Puts the ball where `play.ball` is. */
  function sync(play, dt) {
    const b = play.ball;
    let [x, y, z] = toWorld(b.x, b.y, b.h * YD);
    const c = b.carrier;
    if (b.mode === 'held' && c) {
      // Tucked at his right side, pointing the way he faces.
      const f = c.face, side = 0.26, ahead = 0.12;
      const fx = Math.sin(f), fy = Math.cos(f);
      // His front on the field is (sin f, cos f); his right, (cos f, −sin f).
      const [wx, , wz] = toWorld(c.x + (fx * ahead + fy * side) / YD, c.y + (fy * ahead - fx * side) / YD);
      x = wx; z = wz;
      y = c.down > 0 ? 0.25 : c.pos === 'C' && play.t <= 0 ? 0.16 : 1.0;
      holder.rotation.set(0, Math.PI - f, 0);
      holder.rotateX(-0.5);
      if (c.pos === 'C' && play.t <= 0) holder.rotation.set(0, Math.PI - f, 0);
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
    } else {
      // Loose: tumbling as it bounces.
      spin += dt * 8;
      holder.rotation.set(spin * 0.7, spin * 0.3, 0);
      y = Math.max(y, 0.14);
    }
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
    /** The ball's look (progress.js `loadout.ball`). */
    restyle(lo) {
      if (lo.custom) {
        ball.setColors({ leather: lo.leather, leather2: lo.twoTone ? lo.leather2 : lo.leather, laces: lo.laces, stripes: lo.stripes, ink: lo.ink });
        ball.setStyle({ stripes: lo.stripeLayout });
      } else ball.setPalette(lo.palette);
    },
    show(on) { holder.visible = on; blob.visible = on; },
  };
}
