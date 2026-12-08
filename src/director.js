/**
 * The camera. Between plays and at the snap, the broadcast's view: up behind the team the player has (behind the
 * offense when the computer plays both), looking down the field. In the play it follows the ball, a little ahead of
 * it, higher for a deep pass, and drifts with it across the field. A kick is followed from behind the kicker. After a
 * touchdown it comes down close on the scorer. The menus get a slow turn round the stadium.
 */
import { toWorld, YD } from './field.js';
import { damp } from './util.js';

const SHOTS = {
  broadcast: { back: 12, up: 8.5, ahead: 9 },
  high: { back: 15, up: 15, ahead: 8 },
  tight: { back: 8.5, up: 5, ahead: 8 },
};

export function createDirector(GFX, stage) {
  const cam = { pos: new GFX.Vector3(0, 40, 80), look: new GFX.Vector3(0, 0, 0) };
  const want = { pos: new GFX.Vector3(), look: new GFX.Vector3(), rate: 3 };
  const d = { mode: 'menu', view: 'broadcast', defense: false, facing: 1, focus: [0, 50], ball: null, deep: 0, close: null, orbit: 0 };

  function shot(dt) {
    const s = SHOTS[d.view] ?? SHOTS.broadcast;
    const f = d.facing; // the field direction the camera looks
    switch (d.mode) {
      case 'menu': {
        d.orbit += dt * 0.05;
        const r = 62;
        want.pos.set(Math.sin(d.orbit) * r * 0.75, 22, Math.cos(d.orbit) * r);
        want.look.set(0, 2, 0);
        want.rate = 2;
        break;
      }
      case 'locker': { // a robot at midfield, the menu on the right
        want.pos.set(0.9, 1.45, 4.4); want.look.set(1.5, 1.0, 0); want.rate = 3;
        break;
      }
      case 'lockerBall': {
        want.pos.set(1.25, 1.45, 1.85); want.look.set(1.3, 1.33, 0.7); want.rate = 3;
        break;
      }
      case 'close': {
        const [x, , z] = toWorld(d.close[0], d.close[1]);
        const [bx, , bz] = toWorld(d.close[0], d.close[1] - f * 6);
        want.pos.set(bx + 3, 3.2, bz);
        want.look.set(x, 1.2, z);
        want.rate = 2.2;
        break;
      }
      case 'kick': {
        const [fx, fy] = d.focus;
        const [x, , z] = toWorld(fx * 0.6, fy - f * s.back * 1.5, 0);
        const [lx, , lz] = toWorld(fx * 0.8, fy + f * 16);
        want.pos.set(x, s.up * 1.5, z);
        want.look.set(lx, 2, lz);
        want.rate = 2.4;
        break;
      }
      default: { // 'field': at the ball
        const [fx, fy] = d.focus;
        const deep = d.deep;
        // On defense the camera is behind the defense: further back, looking at the line rather than past it.
        const back = d.defense ? s.back + 3 : s.back, ahead = d.defense ? 2.5 : s.ahead;
        const [x, , z] = toWorld(fx * 0.55, fy - f * (back + deep * 4), 0);
        const [lx, , lz] = toWorld(fx * 0.75, fy + f * (ahead + deep * 6));
        want.pos.set(x, s.up + deep * 4, z);
        want.look.set(lx, 0.5, lz);
        want.rate = 3.2;
      }
    }
  }

  const baseLook = stage.look;
  stage.look = () => {
    baseLook();
    stage.camera.position.copy(cam.pos);
    if (stage.shake > 0.002) stage.camera.position.addScalar((Math.random() - 0.5) * stage.shake);
    stage.camera.lookAt(cam.look);
    stage.camera.updateMatrixWorld();
  };

  d.update = (dt) => {
    shot(dt);
    const k = damp(want.rate, dt);
    cam.pos.lerp(want.pos, k);
    cam.look.lerp(want.look, k);
    // The shadows follow what is looked at.
    stage.target.set(cam.look.x, 0, cam.look.z);
  };
  d.cut = () => { shot(0); cam.pos.copy(want.pos); cam.look.copy(want.look); };
  /** Looks at field spot (x, y), the camera facing `facing` (+1 or −1). */
  d.at = (x, y, facing = d.facing) => { d.focus = [x, y]; d.facing = facing; };
  d.YD = YD;
  return d;
}
