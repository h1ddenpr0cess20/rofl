/**
 * The stadium: the field painted as the pros have it (the grass mown in five-yard bands, the yard lines, the numbers,
 * the hash marks, the end zones in the teams' colors with their names), the goalposts on the end lines, the bowl of
 * stands all round with a crowd of robots in it, the light towers, and the scoreboard over the south end. Also the
 * lines the broadcast draws on the field: the line of scrimmage (blue) and the line to gain (yellow).
 */
import { YD, FIELD, toWorld } from './field.js';

const PX = 20; // canvas pixels a yard
const LENGTH = 120, WIDTH = FIELD.half * 2; // yards, end line to end line, sideline to sideline

export function createStadium(GFX, scene) {
  const group = new GFX.Group();
  scene.add(group);

  // ——— the field
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(WIDTH * PX); canvas.height = LENGTH * PX;
  const map = new GFX.CanvasTexture(canvas);
  map.colorSpace = GFX.SRGBColorSpace;
  map.anisotropy = 8;
  const turf = new GFX.MeshStandardMaterial({ name: 'field', map, roughness: 0.92, metalness: 0 });
  const field = new GFX.Mesh(new GFX.PlaneGeometry(WIDTH * YD, LENGTH * YD), turf);
  field.rotation.x = -Math.PI / 2;
  field.receiveShadow = true;
  group.add(field);

  // The apron round it: grass out to the wall, the team areas along the sidelines.
  const apron = new GFX.Mesh(new GFX.PlaneGeometry((WIDTH + 22) * YD, (LENGTH + 18) * YD), new GFX.MeshStandardMaterial({ name: 'apron', color: '#1f5a2a', roughness: 0.95 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.01; apron.receiveShadow = true;
  group.add(apron);

  /** Paints the field for these two teams: home's end zone at the south (y < 0), away's at the north. */
  function paint(home, away) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const Y = (y) => (110 - y) * PX; // field y to canvas row
    const X = (x) => (x + FIELD.half) * PX;
    // The grass: five-yard bands, a little noise.
    for (let y = -10; y < 110; y += 5) {
      g.fillStyle = Math.floor((y + 10) / 5) % 2 ? '#2f7a37' : '#2a6f32';
      g.fillRect(0, Y(y + 5), W, 5 * PX);
    }
    const noise = g.getImageData(0, 0, W, H);
    for (let i = 0; i < noise.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      noise.data[i] += n; noise.data[i + 1] += n * 1.2; noise.data[i + 2] += n * 0.6;
    }
    g.putImageData(noise, 0, 0);
    // The end zones.
    const zone = (team, y0, flip) => {
      g.fillStyle = team.colors[0];
      g.fillRect(0, Y(y0 + 10), W, 10 * PX);
      // Diagonal stripes in the paint, darker, and a shade toward the end line, so it reads as painted turf.
      g.save();
      g.beginPath(); g.rect(0, Y(y0 + 10), W, 10 * PX); g.clip();
      g.fillStyle = 'rgba(0,0,0,0.14)';
      for (let k = -12; k < WIDTH + 12; k += 3) {
        g.beginPath();
        g.moveTo(k * PX, Y(y0 + 10)); g.lineTo((k + 1.5) * PX, Y(y0 + 10));
        g.lineTo((k + 11.5) * PX, Y(y0)); g.lineTo((k + 10) * PX, Y(y0));
        g.fill();
      }
      const shade = g.createLinearGradient(0, Y(flip ? y0 : y0 + 10), 0, Y(flip ? y0 + 10 : y0));
      shade.addColorStop(0, 'rgba(0,0,0,0.28)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = shade; g.fillRect(0, Y(y0 + 10), W, 10 * PX);
      g.restore();
      g.save();
      g.translate(W / 2, Y(y0 + 5));
      if (flip) g.rotate(Math.PI);
      g.font = `900 ${PX * 5.4}px "Arial Black", Impact, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = PX * 0.5; g.strokeStyle = team.colors[2] ?? '#ffffff';
      g.fillStyle = team.colors[1];
      const name = team.name.toUpperCase();
      g.strokeText(name, 0, 0, W * 0.86);
      g.fillText(name, 0, 0, W * 0.86);
      g.restore();
    };
    zone(home, -10, true);
    zone(away, 100, false);
    // The lines.
    g.fillStyle = '#f4f4ef';
    const line = (y, w = 0.12) => g.fillRect(0, Y(y) - (w * PX) / 2, W, w * PX);
    g.fillRect(0, 0, W, 0.12 * PX * 2); g.fillRect(0, H - 0.25 * PX, W, 0.25 * PX); // end lines
    g.fillRect(0, 0, 0.25 * PX, H); g.fillRect(W - 0.25 * PX, 0, 0.25 * PX, H); // sidelines
    for (let y = 0; y <= 100; y += 5) line(y, y % 50 === 0 ? 0.22 : 0.12);
    // The goal lines, a little wider.
    line(0, 0.22); line(100, 0.22);
    // The one-yard marks along the sidelines and the hashes.
    for (let y = 1; y < 100; y++) {
      if (y % 5 === 0) continue;
      for (const x of [-FIELD.half + 0.3, FIELD.half - 1, -FIELD.hashX - 0.66, FIELD.hashX]) g.fillRect(X(x), Y(y) - 0.06 * PX, 0.66 * PX, 0.12 * PX);
    }
    // The two-point line.
    for (const y of [2, 98]) g.fillRect(X(-0.5), Y(y) - 0.06 * PX, PX, 0.12 * PX);
    // The numbers, nine yards in from each sideline, their bottoms toward it; arrows toward the nearer goal.
    g.font = `700 ${PX * 2}px "Arial Narrow", "Arial", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let y = 10; y <= 90; y += 10) {
      const n = String(y <= 50 ? y : 100 - y);
      for (const side of [-1, 1]) {
        g.save();
        g.translate(X(side * (FIELD.half - 10)), Y(y));
        g.rotate(side < 0 ? Math.PI / 2 : -Math.PI / 2);
        g.fillText(n.split('').join(' '), 0, 0);
        if (y !== 50) {
          // The arrow, by the number, toward the goal it counts to.
          const toSouth = y < 50; // toward y = 0
          const a = (toSouth ? 1 : -1) * side * PX * 1.7;
          g.beginPath(); g.moveTo(a * 1.25, -PX * 0.25); g.lineTo(a, -PX * 0.55); g.lineTo(a, PX * 0.05); g.closePath(); g.fill();
        }
        g.restore();
      }
    }
    // Midfield: the league's shield, in the home team's colors.
    g.save();
    g.translate(W / 2, Y(50));
    g.fillStyle = home.colors[1]; g.strokeStyle = home.colors[2] ?? '#fff'; g.lineWidth = PX * 0.35;
    g.beginPath(); g.arc(0, 0, PX * 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = home.colors[0];
    g.font = `900 ${PX * 2.6}px "Arial Black", Impact, sans-serif`;
    g.fillText(home.abbr, 0, -PX * 0.2);
    g.fillStyle = '#f4f4ef'; g.font = `700 ${PX * 0.9}px Arial, sans-serif`;
    g.fillText('R · O · F · L', 0, PX * 2);
    g.restore();
    map.needsUpdate = true;
    // The sideline paint and the wall's padding.
    for (const m of padding) m.material.color.set(home.colors[0]);
  }

  // ——— the goalposts: a gooseneck behind each end line
  const yellow = new GFX.MeshStandardMaterial({ name: 'goalpost', color: '#f2cc1c', roughness: 0.4, metalness: 0.1 });
  const pad = new GFX.MeshStandardMaterial({ name: 'post pad', color: '#1d2a6a', roughness: 0.8 });
  for (const end of [-10, 110]) {
    const back = end < 0 ? -1 : 1;
    const [x0, , z0] = toWorld(0, end);
    const z = z0 - back * 1.8 * YD; // the base is behind the line; the neck brings the bar over it
    const bar = FIELD.crossbar * YD; // in meters: 10 ft
    const post = new GFX.Mesh(new GFX.CylinderGeometry(0.11, 0.13, bar, 14), yellow);
    post.position.set(x0, bar / 2, z); post.castShadow = true;
    const cushion = new GFX.Mesh(new GFX.CylinderGeometry(0.28, 0.28, 2, 14), pad);
    cushion.position.set(x0, 1, z);
    const neck = new GFX.Mesh(new GFX.CylinderGeometry(0.09, 0.09, Math.abs(z - z0), 10), yellow);
    neck.rotation.x = Math.PI / 2; neck.position.set(x0, bar, (z + z0) / 2);
    const width = FIELD.postWidth * YD;
    const cross = new GFX.Mesh(new GFX.CylinderGeometry(0.08, 0.08, width, 12), yellow);
    cross.rotation.z = Math.PI / 2; cross.position.set(x0, bar, z0); cross.castShadow = true;
    group.add(post, cushion, neck, cross);
    for (const s of [-1, 1]) {
      const up = new GFX.Mesh(new GFX.CylinderGeometry(0.06, 0.07, 9.1, 10), yellow);
      up.position.set(x0 + (s * width) / 2, bar + 4.55, z0); up.castShadow = true;
      const ribbon = new GFX.Mesh(new GFX.BoxGeometry(0.1, 1.1, 0.02), new GFX.MeshStandardMaterial({ color: '#ff3a2a', roughness: 0.7 }));
      ribbon.position.set(x0 + (s * width) / 2, bar + 9.6, z0);
      group.add(up, ribbon);
    }
  }

  // ——— the wall, and the stands behind it
  const padding = [];
  const wallMat = new GFX.MeshStandardMaterial({ name: 'wall', color: '#1d2a6a', roughness: 0.7 });
  const halfW = (WIDTH / 2 + 11) * YD, halfL = (LENGTH / 2 + 9) * YD;
  const wall = (w, x, z, rot) => {
    const m = new GFX.Mesh(new GFX.BoxGeometry(w, 1.3, 0.4), wallMat);
    m.position.set(x, 0.65, z); m.rotation.y = rot;
    padding.push(m); group.add(m);
  };
  wall(halfL * 2, -halfW, 0, Math.PI / 2); wall(halfL * 2, halfW, 0, Math.PI / 2);
  wall(halfW * 2, 0, -halfL, 0); wall(halfW * 2, 0, halfL, 0);

  const ROWS = 26, RISE = 0.5, DEPTH = 0.95;
  const stepsShape = () => {
    const s = new GFX.Shape();
    s.moveTo(0, 0);
    for (let i = 0; i < ROWS; i++) { s.lineTo(i * DEPTH, (i + 1) * RISE + 1.4); s.lineTo((i + 1) * DEPTH, (i + 1) * RISE + 1.4); }
    s.lineTo(ROWS * DEPTH, 0);
    return s;
  };
  const concrete = new GFX.MeshStandardMaterial({ name: 'stands', color: '#4a4f5e', roughness: 0.9 });
  const seats = new GFX.MeshStandardMaterial({ name: 'seats', color: '#2a3550', roughness: 0.7 });
  const sections = [];
  /** A run of stands `len` long, its front at `(x, z)`, rising away from the field along `out` (a unit [x, z]). */
  function stand(len, x, z, out) {
    const geo = new GFX.ExtrudeGeometry(stepsShape(), { depth: len, bevelEnabled: false });
    const m = new GFX.Mesh(geo, concrete);
    // The profile is drawn in its x (out) and y (up); the run goes along its z. Turned so its x points `out`.
    const yaw = Math.atan2(out[1], out[0]); // angle of `out` in x→z
    m.rotation.y = -yaw;
    // Its z (the run) is now along the perpendicular; centered on (x, z).
    const along = [-out[1], out[0]];
    m.position.set(x - (along[0] * len) / 2, 0, z - (along[1] * len) / 2);
    m.receiveShadow = true;
    group.add(m);
    sections.push({ len, x, z, out, along });
    const top = new GFX.Mesh(new GFX.BoxGeometry(len, 6, 0.6), seats);
    const r = ROWS * DEPTH + 0.3;
    top.position.set(x + out[0] * r, ROWS * RISE + 1.4 + 3, z + out[1] * r);
    top.rotation.y = Math.atan2(along[0], along[1]) + Math.PI / 2;
    group.add(top);
  }
  stand(halfL * 2, -halfW - 0.4, 0, [-1, 0]);
  stand(halfL * 2, halfW + 0.4, 0, [1, 0]);
  stand(halfW * 2, 0, -halfL - 0.4, [0, -1]);
  stand(halfW * 2, 0, halfL + 0.4, [0, 1]);

  // ——— the crowd: a robot fan in every seat (two boxes: a body and a head, one instanced mesh each)
  const fanBody = new GFX.InstancedMesh(new GFX.BoxGeometry(0.46, 0.62, 0.32), new GFX.MeshStandardMaterial({ name: 'fans', color: '#ffffff', roughness: 0.55, metalness: 0.2 }), 20000);
  const fanHead = new GFX.InstancedMesh(new GFX.BoxGeometry(0.26, 0.24, 0.24), new GFX.MeshStandardMaterial({ name: 'fan heads', color: '#cfd3da', roughness: 0.4, metalness: 0.6 }), 20000);
  const fans = [];
  for (const s of sections) {
    const yaw = Math.atan2(-s.out[0], -s.out[1]); // facing the field
    for (let r = 0; r < ROWS; r++) {
      const d = r * DEPTH + DEPTH * 0.55, h = (r + 1) * RISE + 1.4;
      for (let a = -s.len / 2 + 0.4; a < s.len / 2 - 0.4; a += 0.62) {
        if (Math.random() < 0.08) continue; // an empty seat
        const x = s.x + s.out[0] * d + s.along[0] * a, z = s.z + s.out[1] * d + s.along[1] * a;
        fans.push({ x, y: h, z, yaw, k: Math.random(), team: Math.random() < 0.62 ? 0 : 1, shade: 0.75 + Math.random() * 0.35 });
      }
    }
  }
  const tint = (hex, k) => { const c = new GFX.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
  let crowdColors = [['#888', '#666'], ['#777', '#555']];
  let lastFans = -1;
  function placeFans(time = 0, cheer = 0) {
    for (let i = 0; i < fans.length; i++) {
      const f = fans[i];
      const hop = cheer > 0 ? Math.max(0, Math.sin(time * 9 + f.k * 20)) * 0.25 * cheer : Math.sin(time * 1.3 + f.k * 30) * 0.012;
      const col = crowdColors[f.team][f.k < 0.5 ? 0 : 1];
      fanBody.setInstance(i, f.x, f.y + 0.31 + hop, f.z, f.yaw, 1, tint(col, f.shade));
      fanHead.setInstance(i, f.x, f.y + 0.76 + hop, f.z, f.yaw, 1, null);
    }
    fanBody.count = fanHead.count = fans.length;
    fanBody.update(); fanHead.update();
  }
  group.add(fanBody, fanHead);

  // ——— the light towers, at the corners
  const lamp = new GFX.MeshStandardMaterial({ name: 'lamps', color: '#ffffff', emissive: new GFX.Color('#fff6dc'), emissiveIntensity: 3.2 });
  const steel = new GFX.MeshStandardMaterial({ name: 'tower', color: '#6a6f7a', roughness: 0.5, metalness: 0.8 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (halfW + ROWS * DEPTH + 4), z = sz * (halfL - 8);
    const mast = new GFX.Mesh(new GFX.CylinderGeometry(0.5, 0.8, 44, 10), steel);
    mast.position.set(x, 22, z);
    const bank = new GFX.Mesh(new GFX.BoxGeometry(9, 4.5, 0.6), lamp);
    bank.position.set(x, 45, z);
    bank.rotation.y = Math.atan2(-x, -z);
    bank.rotation.x = -0.35;
    group.add(mast, bank);
  }

  // ——— the scoreboard, over the south stands
  const board = document.createElement('canvas');
  board.width = 1024; board.height = 400;
  const boardMap = new GFX.CanvasTexture(board);
  boardMap.colorSpace = GFX.SRGBColorSpace;
  const screen = new GFX.Mesh(new GFX.PlaneGeometry(26, 10.2), new GFX.MeshBasicMaterial({ name: 'scoreboard', map: boardMap }));
  const boardZ = halfL + ROWS * DEPTH + 2;
  screen.position.set(0, ROWS * RISE + 14, boardZ);
  screen.rotation.y = Math.PI;
  const frame = new GFX.Mesh(new GFX.BoxGeometry(27.5, 11.6, 1), steel);
  frame.position.set(0, ROWS * RISE + 14, boardZ + 0.55);
  const legs = new GFX.Mesh(new GFX.BoxGeometry(1.2, ROWS * RISE + 9, 1.2), steel);
  legs.position.set(0, (ROWS * RISE + 9) / 2, boardZ + 0.6);
  group.add(screen, frame, legs);
  // The north end gets one too, facing the other way.
  const screen2 = new GFX.Mesh(screen.geometry, screen.material); screen2.position.set(0, screen.position.y, -boardZ);
  const frame2 = new GFX.Mesh(frame.geometry, frame.material); frame2.position.set(0, frame.position.y, -boardZ - 0.55);
  const legs2 = new GFX.Mesh(legs.geometry, legs.material); legs2.position.set(0, legs.position.y, -boardZ - 0.6);
  group.add(screen2, frame2, legs2);

  /** The scoreboard: { home, away, score, quarter, clock, down, ball, flash } */
  function scoreboard(s) {
    const g = board.getContext('2d');
    g.fillStyle = '#05070d'; g.fillRect(0, 0, board.width, board.height);
    const team = (t, x, pts, has) => {
      g.fillStyle = t.colors[0]; g.fillRect(x, 26, 360, 210);
      g.fillStyle = '#ffffff'; g.font = '900 64px "Arial Black", Impact, sans-serif'; g.textAlign = 'center';
      g.fillText(t.abbr, x + 180, 100);
      g.font = '900 120px "Arial Black", Impact, sans-serif'; g.fillStyle = '#ffd23a';
      g.fillText(String(pts), x + 180, 222);
      if (has) { g.fillStyle = '#ffd23a'; g.beginPath(); g.ellipse(x + 330, 52, 18, 11, 0, 0, Math.PI * 2); g.fill(); }
    };
    team(s.home, 26, s.score[0], s.ball === 0);
    team(s.away, 638, s.score[1], s.ball === 1);
    g.fillStyle = '#ff5a3a'; g.font = '700 86px "Courier New", monospace'; g.textAlign = 'center';
    g.fillText(s.clock, 512, 130);
    g.fillStyle = '#ffffff'; g.font = '700 44px Arial, sans-serif';
    g.fillText(s.quarter, 512, 200);
    g.fillStyle = s.flash ? '#ffd23a' : '#9fe0ff'; g.font = '900 54px "Arial Black", Impact, sans-serif';
    g.fillText(s.flash ?? s.down ?? '', 512, 330, 980);
    boardMap.needsUpdate = true;
  }

  // ——— the lines on the field
  const lineMat = (c) => new GFX.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false });
  const losLine = new GFX.Mesh(new GFX.PlaneGeometry(WIDTH * YD, 0.16), lineMat('#2f7dff'));
  const gainLine = new GFX.Mesh(new GFX.PlaneGeometry(WIDTH * YD, 0.16), lineMat('#ffd800'));
  for (const l of [losLine, gainLine]) { l.rotation.x = -Math.PI / 2; l.position.y = 0.012; l.renderOrder = 2; group.add(l); }
  function lines(los, gain) {
    losLine.visible = los !== null;
    gainLine.visible = gain !== null && gain > 0 && gain < 100;
    if (los !== null) losLine.position.z = toWorld(0, los)[2];
    if (gain !== null) gainLine.position.z = toWorld(0, gain)[2];
  }

  return {
    group, paint, scoreboard, lines,
    setCrowd(home, away) { crowdColors = [[home.colors[0], home.colors[1]], [away.colors[0], away.colors[1]]]; placeFans(); },
    /** The crowd stands and jumps (`cheer` 0..1), or sits and sways. */
    update(time, cheer = 0) {
      if (time - lastFans < (cheer > 0.01 ? 1 / 30 : 0.25)) return;
      lastFans = time;
      placeFans(time, cheer);
    },
  };
}
