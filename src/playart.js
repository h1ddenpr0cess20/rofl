/**
 * Play art, as the coaches draw it: an SVG of a play from above, the offense going up. Receivers' routes with their
 * arrowheads, the back's path, the blockers' stubs, the quarterback's drop; on defense, the zones (deep in blue,
 * underneath in yellow), the man assignments as dotted lines, the rushers' arrows.
 */
import { FORMATIONS, routeOf, routePoints } from './playbook.js';
import { OFFENSE, DEFENSE } from './roster.js';

const VIEW = { x0: -21, x1: 21, d0: -12, d1: 24 };
const X = (r) => r.toFixed(2);
const Y = (d) => (-Math.min(VIEW.d1, d)).toFixed(2);
const clip = (pts) => {
  // Cut a route where it leaves the drawing (the top), so its arrow is at the edge.
  const out = [];
  for (const p of pts) {
    if (out.length && p[1] > VIEW.d1) {
      const a = out[out.length - 1], k = (VIEW.d1 - a[1]) / (p[1] - a[1]);
      out.push([a[0] + (p[0] - a[0]) * k, VIEW.d1]);
      return out;
    }
    out.push([Math.max(VIEW.x0, Math.min(VIEW.x1, p[0])), p[1]]);
  }
  return out;
};
const HEADS = { route: '#ffd23a', carry: '#ff6a3a', rush: '#ff5a4a', fake: '#ffffff' };
const poly = (pts, cls, arrow = true) => `<polyline class="${cls}" points="${pts.map(([r, d]) => `${X(r)},${Y(d)}`).join(' ')}"${arrow ? ` marker-end="url(#a-${HEADS[cls] ? cls : 'fake'})"` : ''}/>`;

function frame(inner) {
  return `<svg class="playart" viewBox="${VIEW.x0} ${-VIEW.d1} ${VIEW.x1 - VIEW.x0} ${VIEW.d1 - VIEW.d0}" preserveAspectRatio="xMidYMid meet">
<defs>${Object.entries(HEADS).map(([k, c]) => `<marker id="a-${k}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('')}</defs>
<line class="los" x1="${VIEW.x0}" y1="0" x2="${VIEW.x1}" y2="0"/>${inner}</svg>`;
}

/** The SVG for offensive play `play` (playbook.js). `labels`: { pos: '1' } marks receivers with their buttons. */
export function offenseArt(play, labels = {}) {
  const f = FORMATIONS[play.formation ?? 'spread'];
  if (!f) return frame('');
  let lines = '', marks = '';
  for (const pos of OFFENSE) {
    const at = f[pos];
    const a = play[pos];
    const rt = routeOf(play, pos);
    if (rt) lines += poly(clip([at, ...routePoints(rt, at)]), 'route');
    else if (a === 'block' || (['C', 'LG', 'RG'].includes(pos))) {
      // A blocker's stub: forward, or toward the play side, or the pull.
      if (play.pull === pos) lines += poly([at, [at[0], at[1] - 1.2], [at[0] + 4 * (play.side ?? 1), at[1] - 1], [at[0] + 6 * (play.side ?? 1), at[1] + 1.4]], 'block', false);
      else {
        const dx = play.kind === 'run' && play.line === 'zone' ? 1 * (play.side ?? 1) : 0;
        const fwd = play.kind === 'pass' || play.line === 'pass' ? -1 : 1.4;
        const end = [at[0] + dx, at[1] + fwd];
        lines += `<path class="block" d="M${X(at[0])},${Y(at[1])} L${X(end[0])},${Y(end[1])} M${X(end[0] - 0.7)},${Y(end[1])} L${X(end[0] + 0.7)},${Y(end[1])}"/>`;
      }
    }
    if (a?.carry) lines += poly(clip([at, ...a.carry]), pos === 'QB' ? 'carry' : 'carry');
    if (a?.fake) lines += poly([at, ...a.fake], 'fake');
    if (a?.type === 'check') lines += `<circle class="check" cx="${X(at[0])}" cy="${Y(at[1] + 0.2)}" r="1.1"/>`;
    if (pos === 'QB' && a?.drop && play.kind === 'pass') lines += poly([at, ...a.drop.map(([r, d]) => [r, d])], 'drop', false);
    const label = labels[pos];
    marks += `<circle class="o${label ? ' target' : ''}" cx="${X(at[0])}" cy="${Y(at[1])}" r="${label ? 1.45 : 1.05}"/>`;
    if (label) marks += `<text class="lbl" x="${X(at[0])}" y="${Y(at[1] - 0.05)}">${label}</text>`;
  }
  return frame(lines + marks);
}

/** Where defender `pos` lines up for call `j`, against a spread look (for the drawing only). */
function align(pos, j, f) {
  const naturally = { LCB: 'X', RCB: 'Z', NB: 'Y', MLB: 'RB', FS: null }[pos];
  if (['LE', 'DT', 'RE'].includes(pos) && j.job !== 'zone') return { LE: [-4.4, 1.2], DT: [0, 1.2], RE: [4.4, 1.2] }[pos];
  if (j.job === 'man') { const m = f[j.on] ?? [0, 0]; return [m[0] + (m[0] > 0 ? -0.8 : 0.8), j.press ? 1.3 : j.on === 'RB' ? 5 : 6]; }
  if (j.job === 'rush') return [j.lane * 2.2, pos === 'NB' ? 3.5 : 4];
  if (j.job === 'fit') return [j.gap * 2, j.depth ?? 4.5];
  if (j.job === 'zone') {
    if (['LE', 'DT', 'RE'].includes(pos)) return { LE: [-4.4, 1.2], DT: [0, 1.2], RE: [4.4, 1.2] }[pos];
    const deep = j.at[1] >= 14;
    if (pos === 'FS' || pos === 'MLB') return deep ? [j.at[0] * 0.6, 12] : [j.at[0] * 0.6, 5];
    const m = naturally ? f[naturally] : [j.at[0], 0];
    return [m[0] + (m[0] > 0 ? -0.6 : 0.6), deep ? 7.5 : 4];
  }
  return [0, 5];
}

/** The SVG for defensive call `call` (playbook.js), drawn against a spread offense. */
export function defenseArt(call) {
  const f = FORMATIONS.spread;
  let zones = '', lines = '', marks = '';
  for (const pos of OFFENSE) marks += `<circle class="o ghost" cx="${X(f[pos][0])}" cy="${Y(f[pos][1])}" r="0.8"/>`;
  for (const pos of DEFENSE) {
    const j = call[pos] ?? { job: 'rush', lane: 0 };
    const at = align(pos, j, f);
    if (j.job === 'zone') {
      const deep = j.at[1] >= 14;
      zones += `<ellipse class="zone ${deep ? 'deep' : 'under'}" cx="${X(j.at[0])}" cy="${Y(j.at[1])}" rx="${deep ? 6.5 : 4.6}" ry="${deep ? 3.6 : 2.6}"/>`;
      lines += poly([at, j.at], 'drop', false);
    } else if (j.job === 'man') {
      const m = f[j.on] ?? [0, 0];
      lines += poly([at, m], 'man', false);
    } else if (j.job === 'rush') {
      lines += poly([at, [at[0] + (j.lane ?? 0) * 1.6, -2.5], [0, -4.4]], 'rush');
    } else if (j.job === 'fit') {
      lines += poly([at, [j.gap * 1.8, 0.4]], 'rush');
    } else if (j.job === 'spy') {
      lines += `<circle class="spy" cx="${X(0)}" cy="${Y(4)}" r="1.6"/>`;
    }
    marks += `<text class="d" x="${X(at[0])}" y="${Y(at[1])}">${pos === 'FS' ? 'S' : pos === 'MLB' ? 'M' : pos === 'NB' ? 'N' : pos.endsWith('CB') ? 'C' : pos === 'DT' ? 'T' : 'E'}</text>`;
  }
  return frame(zones + lines + marks);
}
