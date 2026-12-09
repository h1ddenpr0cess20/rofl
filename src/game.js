/**
 * A game as it is played: the rules (rules.js) between plays, the play (sim/play.js) during them, and everything the
 * player sees and does in between: calling the play, the snap, the kick meter, the live play under his control, the
 * whistle, the banner, the scorebug, the camera, the sounds. The computer calls the other side (sim/coach.js). Behind
 * the menus the computer plays itself (`demo`).
 *
 * Phases: 'idle' (nothing), 'call' (the play-call screen), 'presnap' (lined up), 'kick' (the meter), 'live', 'after'
 * (the whistle has gone), 'break' (a quarter ends, a timeout, the two-minute warning), 'over' (the final).
 */
import { createPlay } from './sim/play.js';
import { playOptions } from './sim/game.js';
import { callOffense, callDefense, wantsTimeout } from './sim/coach.js';
import { createMatch, applyResult, beforeSnap, callTimeout, downText, clockText, quarterText, yardsToGoal, setPractice, keepRunning } from './rules.js';
import { OFFENSE_PLAYS, DEFENSE_PLAYS, SPECIAL_PLAYS, offensePlay, defensePlay, routeOf } from './playbook.js';
import { DIFFICULTY } from './sim/difficulty.js';
import { spotName, FIELD } from './field.js';
import { finishFor } from './progress.js';

const AFTER = 1.7; // seconds of the whistle before the next play
const THROW_KEYS = { south: 'X', t1: 'X', east: 'Y', t2: 'Y', west: 'Z', t3: 'Z', north: 'RB', t4: 'RB' };
export const RECEIVER_KEYS = Object.freeze({ X: '1', Y: '2', Z: '3', RB: '4' });

export function createGame(ctx) {
  const { squad, ballView, stadium, director, sfx, ui, input } = ctx;
  const G = {
    phase: 'idle', g: null, play: null, opts: null, calls: null, user: null, mode: 'demo', season: null,
    practice: null, t: 0, seenEvents: 0, banner: null, after: null, meter: null, cheer: 0, onFinal: null, cpuSnapAt: 0, paused: false, then: null,
  };

  const userTeam = () => G.user;
  const teamOf = (i) => G.g.teams[i];
  /** A banner, except in the demo behind the menus. */
  const say = (text, kind) => { if (G.user !== null) ui.banner(text, kind); };
  const facing = () => {
    const g = G.g;
    if (G.user !== null) return g.dirOf[G.user];
    return G.opts ? (G.opts.kind === 'kickoff' ? G.opts.dir : G.opts.dir) : g.dirOf[g.possession];
  };

  /** Starts a game. `teams` [home, away]; `user` the index of the player's team, or null for the computer on both. */
  function start({ teams, user = null, mode = 'exhibition', playoff = false, season = null, practice = null }) {
    const s = ctx.save.data.settings;
    G.g = createMatch({ teams, user, quarter: mode === 'demo' ? 3 : s.quarter, playoff });
    G.user = user; G.mode = mode; G.season = season;
    // Practice: the ball is put down on the same spot, first and ten, after every play; no clock, no score, no stats.
    G.practice = mode === 'practice' && user !== null ? { side: practice?.side === 'defense' ? 'defense' : 'offense', spot: practice?.spot ?? 25, call: practice?.call ?? null } : null;
    G.diff = user === null ? undefined : DIFFICULTY[s.difficulty];
    G.paused = false; G.then = null; G.lastText = '';
    ballView.show(true);
    stadium.paint(teams[0], teams[1]);
    stadium.setCrowd(teams[0], teams[1]);
    ui.hud(true);
    director.mode = 'field';
    nextPlay();
    director.cut();
  }

  // ——— between plays
  /** Practice: the ball back on the spot, the player's side with it (or the other's, when he is practicing his defense). */
  function practiceSpot() {
    setPractice(G.g, G.practice.side === 'offense' ? G.user : 1 - G.user, G.practice.spot);
  }

  function nextPlay() {
    const g = G.g;
    if (G.practice) practiceSpot();
    if (g.over) return final();
    // The computer's timeouts.
    for (const team of [0, 1]) {
      if (team === G.user) continue;
      if (wantsTimeout(g, team) && callTimeout(g, team)) return pauseFor(`Timeout, ${teamOf(team).name}`, 1.4);
    }
    const q = g.quarter;
    const go = beforeSnap(g);
    if (go === 'warning') return pauseFor('Two-minute warning', 1.6);
    if (!go) {
      if (g.over) return final();
      return pauseFor(breakText(q, g), 2.2);
    }
    hudUpdate();
    if (g.next === 'kickoff') return setup(null, null);
    const off = g.possession;
    // The calls: the computer's side now; the player's on the call screen.
    const cpuOff = off !== G.user, cpuDef = 1 - off !== G.user;
    // (In practice the computer can be told what to run: the play the player picked to practice against.)
    const offCall = cpuOff ? (G.practice && offensePlay(G.practice.call)) || callOffense(g) : null;
    const defCall = cpuDef ? (G.practice && defensePlay(G.practice.call)) || callDefense(g) : null;
    if (G.user === null) return setup(offCall, defCall);
    G.phase = 'call';
    G.calls = { off: offCall, def: defCall };
    const side = off === G.user ? 'offense' : 'defense';
    ui.showCall({
      side, pat: g.next === 'pat', situation: situation(), last: G.lastText,
      offense: OFFENSE_PLAYS, defense: DEFENSE_PLAYS, special: specialsFor(),
      receivers: receiverLabels(),
      timeouts: G.practice ? 0 : g.timeouts[G.user],
      onTimeout: () => { if (callTimeout(g, G.user)) { sfx.whistle(); hudUpdate(); say(`Timeout, ${teamOf(G.user).name}`, 'info'); } },
      onPick: (play) => {
        ui.hideCall();
        if (side === 'offense') setup(play, G.calls.def);
        else setup(G.calls.off, play);
      },
    });
  }

  /** The special plays the player may call now. */
  function specialsFor() {
    const g = G.g;
    if (g.next === 'pat') return [{ ...offensePlay('field-goal'), name: 'Extra Point', tip: 'Kick it through for one. Or call any play to go for two.' }];
    return SPECIAL_PLAYS.filter((p) => p.id !== 'spike' || g.clock < 120);
  }

  function situation() {
    const g = G.g, off = g.possession;
    if (G.practice) return `Practice · ${downText(g)} at the ${spotName(g.los, g.dirOf[off])}`;
    if (g.next === 'pat') return `${teamOf(off).name}: try after the touchdown`;
    return `${downText(g)} at the ${spotName(g.los, g.dirOf[off])} · ${quarterText(g)} ${clockText(g.clock)}`;
  }

  function pauseFor(text, seconds) {
    G.phase = 'break';
    G.t = 0; G.breakFor = seconds;
    say(text, 'info');
    sfx.whistle(seconds > 2);
    hudUpdate();
  }

  /** Lines up the next play. */
  function setup(offCall, defCall) {
    const g = G.g;
    const opts = playOptions(g, offCall, defCall, { diff: G.diff });
    if (opts.kind === 'kickoff') { opts.offCall = null; opts.defCall = null; }
    G.opts = opts;
    G.play = createPlay(opts);
    ballView.reset();
    G.seenEvents = 0; G.tdShown = false;
    G.calls = { off: offCall, def: defCall };
    dressUnits();
    G.after = null;
    G.t = 0;
    G.phase = 'presnap';
    G.cpuSnapAt = 1.1 + Math.random() * 0.8;
    G.meter = null;
    const userKicks = G.user !== null && G.user === opts.off && (opts.kind === 'kickoff' || opts.kind === 'punt' || opts.kind === 'fieldGoal');
    if (userKicks) { G.phase = 'kick'; G.meter = { state: 'ready', power: 0, t: 0, aim: 0 }; }
    ui.meter(G.meter);
    stadium.lines(opts.kind === 'kickoff' ? null : opts.los, opts.kind === 'scrimmage' && g.next === 'scrimmage' ? g.firstAt : null);
    director.mode = opts.kind === 'kickoff' || opts.kind === 'punt' || opts.kind === 'fieldGoal' ? 'kick' : 'field';
    director.deep = 0;
    director.defense = G.user !== null && opts.off !== G.user && opts.kind !== 'kickoff';
    // A new side of the ball, or a long way from the last play: cut, as the broadcast does, rather than swing across.
    const [fx, fy] = director.focus;
    const view = viewDir(G.play);
    const cut = director.facing !== view || Math.hypot(fx - opts.ballX, fy - opts.los) > 25;
    director.at(opts.ballX, opts.los, view);
    if (cut) director.cut();
    hudUpdate();
    G.hinted = true; ui.hint(hintFor());
    ui.touch(touchFor());
  }

  /** Dresses the units: O is whoever plays the standard robots (the offense; on a kickoff, the receiving team). */
  function dressUnits() {
    const opts = G.opts;
    if (!opts) return;
    const oTeam = opts.kind === 'kickoff' ? 1 - opts.off : opts.off;
    const lo = ctx.save.data.loadout;
    const finishOf = (i) => (i === G.user ? finishFor(teamOf(i), lo.uniform) : teamOf(i).finish);
    squad.dress('O', teamOf(oTeam), finishOf(oTeam));
    squad.dress('D', teamOf(1 - oTeam), finishOf(1 - oTeam));
  }

  /** What the buttons do now, named for what the player is using (the keys, or his pad's own names). */
  function hintFor() {
    const p = G.play, opts = G.opts, L = (n) => input.label(n);
    if (G.user === null || !p) return '';
    // (On a touch screen the buttons say what they do.)
    if (input.device === 'touch') return '';
    if (G.phase === 'kick') return G.meter.state === 'ready' ? `${L('south')}: start the kick meter · ${L('aim')}: aim` : `${L('south')}: kick!`;
    if (opts.off === G.user && opts.kind === 'scrimmage') return `${L('south')}: hike${G.calls?.off?.kind === 'pass' ? ' · then throw to a receiver' : ''}`;
    if (opts.off !== G.user && opts.kind !== 'kickoff') return `${L('east')}: switch player · ${L('south')}: dive or jump`;
    return '';
  }
  /** The receivers' buttons, as shown over their heads and on the play cards: 1-4 on the keys, the face buttons on a pad. */
  function receiverLabels() {
    if (input.device !== 'pad') return RECEIVER_KEYS;
    return { X: input.label('t1'), Y: input.label('t2'), Z: input.label('t3'), RB: input.label('t4') };
  }

  /** The touch buttons for the moment: [{ name, label }]. */
  function touchFor() {
    const p = G.play;
    if (G.user === null || !p) return [];
    if (G.phase === 'kick') return [{ name: 'south', label: 'KICK' }];
    if (G.phase === 'presnap' && G.opts.off === G.user && G.opts.kind === 'scrimmage') return [{ name: 'south', label: 'HIKE' }];
    if (G.phase !== 'live') return [];
    const c = p.ball.carrier, me = p.controlled;
    if (me && c === me && me.pos === 'QB' && !p.ball.thrown && !p.flags.run && G.calls.off?.kind === 'pass') {
      return ['X', 'Y', 'Z', 'RB'].filter((pos) => routeOf(G.calls.off, pos)).map((pos) => ({ name: `t${RECEIVER_KEYS[pos]}`, label: RECEIVER_KEYS[pos] }));
    }
    if (me && c === me) return [{ name: 'south', label: 'SPIN' }, { name: 'east', label: 'STIFF' }];
    return [{ name: 'south', label: 'DIVE' }, { name: 'east', label: 'SWITCH' }];
  }

  /**
   * Runs the play `dt` forward in steps no longer than 1/30 s, as the games are checked at: a long frame is not one
   * big step (a robot would cross half a yard in it, through a tackle or past the spot a pass is thrown at). A button
   * pressed is acted on in the first of them.
   */
  function stepPlay(p, dt, input) {
    const n = Math.max(1, Math.ceil(dt * 30 - 1e-6)), h = dt / n;
    for (let i = 0; i < n && !(i > 0 && p.done && input); i++) p.step(h, i === 0 ? input : input && { ...input, action: null });
  }

  // ——— the frame
  function update(dt, time) {
    const g = G.g;
    if (!g || G.paused) { if (G.play) squad.sync(G.play, 0, time, { me: G.user !== null ? G.play.controlled?.id : null }); return; }
    G.t += dt;
    const controls = input.read();
    // The stick is read the way the camera looks.
    const f = director.facing;
    const move = [controls.move[0] * f, controls.move[1] * f];

    switch (G.phase) {
      case 'break':
        if (G.t > G.breakFor) {
          if (G.then) { const text = G.then; G.then = null; pauseFor(text, text === 'Two-minute warning' ? 1.6 : 2.2); }
          else nextPlay();
        }
        break;
      case 'call': {
        // The play-call screen, from the keys or the pad: the focus moves once a push.
        const [mx, my] = controls.move;
        const dx = Math.abs(mx) > 0.5 ? Math.sign(mx) : 0, dy = Math.abs(my) > 0.5 ? -Math.sign(my) : 0;
        const key = `${dx},${dy}`;
        if (key !== G.navWas && (dx || dy)) ui.callNav(dx, dy);
        G.navWas = key;
        for (const b of controls.pressed) {
          if (b === 'south') ui.callPick();
          else if (b === 'east') ui.callTab(1);
          else if (b === 'west') ui.callTab(-1);
        }
        break;
      }
      case 'kick': {
        const m = G.meter;
        m.aim = Math.max(-1, Math.min(1, m.aim + controls.move[0] * dt * 1.6));
        if (m.state === 'swing') { m.t += dt; m.power = 1 - Math.abs(1 - ((m.t * 1.35) % 2)); }
        for (const b of controls.pressed) {
          if (b !== 'south') continue;
          if (m.state === 'ready') { m.state = 'swing'; m.t = 0; sfx.click(); }
          else if (m.state === 'swing') {
            m.state = 'done';
            G.opts.kickInput = { power: Math.max(0.05, m.power), aim: m.aim + (Math.random() - 0.5) * 0.12 };
            G.phase = 'live';
            ui.touch(touchFor());
            G.hinted = false; ui.hint('');
            setTimeout(() => ui.meter(null), 500);
          }
        }
        ui.meter(m);
        break;
      }
      case 'presnap': {
        const userOff = G.user !== null && G.opts.off === G.user;
        let hike = !userOff && G.t > G.cpuSnapAt;
        if (G.opts.kind === 'kickoff' && G.t > 0.8) hike = true;
        if (userOff && G.opts.kind !== 'scrimmage' && G.opts.kind !== 'kickoff' && G.t > 0.9) hike = true; // kneel, spike
        for (const b of controls.pressed) {
          if (b === 'south' && userOff) hike = true;
          if (b === 'east' && !userOff && G.play.controlled) G.play.switchToNearest();
        }
        if (G.t > 0.4 && G.t - dt <= 0.4 && G.opts.kind === 'scrimmage') sfx.hut(0);
        if (hike) {
          if (G.opts.kind === 'scrimmage') sfx.hut(1);
          G.phase = 'live'; G.t = 0;
          G.hinted = false; ui.hint('');
          // A pass: say how to throw it, until it is thrown (the numbers are over the receivers' heads).
          G.throwHint = userOff && G.opts.kind === 'scrimmage' && G.calls.off?.kind === 'pass' && input.device !== 'touch';
          if (G.throwHint) ui.hint(`${input.label('t1')} ${input.label('t2')} ${input.label('t3')} ${input.label('t4')}: throw to that receiver (the button over his head) · he runs to the ball, ${input.label('move')} to steer`);
          ui.meter(null);
        }
        break;
      }
      case 'live': {
        const p = G.play;
        let action = null;
        for (const b of controls.pressed) action = actionFor(b) ?? action;
        stepPlay(p, dt, { move, sprint: controls.sprint, action });
        events();
        if (G.throwHint && (p.ball.thrown || p.flags.run || p.done)) { G.throwHint = false; ui.hint(''); }
        if (p.done) { G.phase = 'after'; G.t = 0; whistle(); }
        ui.touch(touchFor());
        break;
      }
      case 'after': {
        stepPlay(G.play, dt, null);
        events();
        const long = G.after?.long ?? 0;
        if (G.t > AFTER + long) finishPlay();
        break;
      }
      default:
    }

    // The view.
    const p = G.play;
    if (p) {
      const focus = [p.ball.carrier?.id, p.controlled?.id].filter(Boolean);
      squad.sync(p, dt, time, { focus, after: G.after, me: G.user !== null && G.phase !== 'call' ? p.controlled?.id : null });
      ballView.sync(p, dt, squad);
      follow(p, dt);
      ui.markers(markersFor(p));
    }
    G.cheer = Math.max(0, G.cheer - dt * 0.35);
    stadium.update(time, G.cheer);
    sfx.update(dt);
  }

  /** What button `b` does now. */
  function actionFor(b) {
    const p = G.play, me = p.controlled, c = p.ball.carrier;
    if (!me) return null;
    if (c === me && me.pos === 'QB' && !p.ball.thrown && !p.flags.run && G.calls.off?.kind === 'pass') {
      const to = THROW_KEYS[b];
      return to && routeOf(G.calls.off, to) ? { type: 'throw', to } : null;
    }
    if (b.startsWith('t')) return null;
    if (c === me) return b === 'east' ? { type: 'stiff' } : { type: 'spin' };
    if (b === 'east' || b === 'north') return { type: 'switch' };
    return { type: 'dive' };
  }

  /** The camera, after the ball. */
  function follow(p, dt) {
    const b = p.ball;
    let x = b.x, y = b.y;
    if (b.mode === 'air' && b.air) {
      const u = Math.min(1, b.air.t / b.air.T);
      // Lead toward where it lands.
      x = b.x * (1 - u * 0.4) + b.air.x1 * u * 0.4; y = b.y * (1 - u * 0.5) + b.air.y1 * u * 0.5;
      const long = Math.abs(b.air.y1 - b.air.y0);
      director.deep += ((long > 18 ? 1 : 0) - director.deep) * Math.min(1, dt * 1.5);
    } else director.deep += (0 - director.deep) * Math.min(1, dt * 0.8);
    if (G.phase === 'presnap' || G.phase === 'call' || G.phase === 'kick') { x = G.opts.ballX; y = G.opts.los; }
    // On defense, keep the player's man in the picture: if he is between the camera and the ball, back off to him.
    const me = p.controlled, f = viewDir(p);
    if (director.defense && me && G.phase === 'live') {
      const behind = (y - me.y) * f;
      if (behind > 2) { y -= f * Math.min(behind - 2, 16); x = x * 0.7 + me.x * 0.3; }
    }
    // Covering a kick of his own: once it is away, the camera runs with the player's man rather than the ball, the
    // ball at most a few yards ahead of him, so he is never left behind the picture.
    const covering = me && G.phase === 'live' && G.user === p.off && (p.kind === 'kickoff' || p.kind === 'punt') && b.kicked && b.carrier !== me;
    if (covering) {
      const lead = Math.max(-4, Math.min(3, (y - me.y) * f));
      y = me.y + f * lead; x = me.x * 0.6 + x * 0.4;
      director.mode = 'field'; director.defense = true;
    }
    if (director.mode === 'kick' && (b.mode === 'held' && b.carrier && p.t > 1.5)) director.mode = 'field';
    // The ball changing ends on a kick: cut round to behind the player's side.
    const turned = f !== director.facing && G.phase === 'live';
    director.at(x, y, f);
    if (turned) director.cut();
  }

  /**
   * The way the camera looks: behind the player's team; but a kick is watched from behind the kicker until the other
   * side has the ball (so a returner sees his blockers and the coverage coming), and a field goal all the way.
   */
  function viewDir(p) {
    const kind = p?.kind ?? G.opts?.kind;
    const dir = G.opts?.dir ?? facing();
    if (kind === 'fieldGoal') return dir;
    if (kind === 'kickoff' || kind === 'punt') {
      // The player who is to return it watches from behind his own team the whole way. (From behind the kicker until
      // he caught it, the camera then swung 180 degrees and the stick, which goes the way the camera looks, with it:
      // a direction held through the catch sent him back the way he came.) The one who kicks it, and the demo, watch
      // from behind the kicker.
      const off = p?.off ?? G.opts?.off;
      return G.user !== null && off !== G.user ? facing() : dir;
    }
    return facing();
  }

  /** Markers over heads: the player's man (a ring), and, with the quarterback in his hands, the receivers' keys. */
  function markersFor(p) {
    const out = [];
    const me = p.controlled;
    if (G.user === null) return out;
    if (me && G.phase !== 'after') out.push({ id: me.id, x: me.x, y: me.y, kind: 'me', turbo: p.turbo });
    const c = p.ball.carrier;
    if (me && c === me && me.pos === 'QB' && !p.ball.thrown && !p.flags.run && G.calls.off?.kind === 'pass' && (G.phase === 'live' || G.phase === 'presnap')) {
      for (const pos of ['X', 'Y', 'Z', 'RB']) {
        if (!routeOf(G.calls.off, pos)) continue;
        const r = p.P(p.off, pos);
        if (r) out.push({ id: r.id, x: r.x, y: r.y, kind: 'target', label: receiverLabels()[pos] });
      }
    }
    return out;
  }

  /** The play's new events: sounds, the crowd, a banner. */
  function events() {
    const p = G.play;
    for (; G.seenEvents < p.events.length; G.seenEvents++) {
      const e = p.events[G.seenEvents];
      switch (e.type) {
        case 'snap': sfx.snap(); break;
        case 'throw': sfx.throw(); break;
        case 'catch': sfx.catch(); G.cheer = Math.max(G.cheer, 0.3); sfx.roar(0.2); break;
        case 'interception': sfx.catch(); sfx.turnover(); say('INTERCEPTED!', 'big'); G.cheer = 1; sfx.roar(0.9); shake(0.05); break;
        case 'incomplete': sfx.drop(); break;
        case 'pop': sfx.clank(0.7); break;
        case 'tackle': sfx.clank(1); shake(0.04); break;
        case 'sack': say('SACK!', 'big'); sfx.roar(0.6); G.cheer = 0.7; break;
        case 'fumble': say('FUMBLE!', 'big'); sfx.roar(0.7); break;
        case 'kick': sfx.kick(); break;
        case 'broken': sfx.roar(0.3); break;
        case 'touchdown': sfx.touchdown(); sfx.roar(1.2); G.cheer = 1; shake(0.06); say('TOUCHDOWN!', 'big'); G.tdShown = true; { const sc = [...G.g.score]; const who = G.play.byId.get(e.who)?.team; if (who !== undefined) { sc[who] += 6; hudUpdate(sc); } } break;
        case 'fgGood': sfx.fieldGoal(); sfx.roar(0.8); G.cheer = 0.8; break;
        case 'fgMiss': sfx.bad(); break;
        default:
      }
    }
  }
  const shake = (k) => { ctx.stage.shake = Math.max(ctx.stage.shake, k); };

  function whistle() {
    const p = G.play, r = p.result;
    sfx.whistle();
    G.after = { long: 0 };
    if (r.kind === 'touchdown') {
      // The scorer's team dances; the camera comes down close.
      const team = r.team;
      const lo = ctx.save.data.loadout;
      const dance = team === G.user ? lo.dance : ['robot', 'bounce', 'disco'][Math.floor(Math.random() * 3)];
      const near = p.players.filter((q) => q.team === team).sort((a, b) => Math.hypot(a.x - p.ball.x, a.y - p.ball.y) - Math.hypot(b.x - p.ball.x, b.y - p.ball.y)).slice(0, 3);
      G.after = { long: 1.6, celebrate: new Set(near.map((q) => q.id)), dance };
      director.close = [p.ball.x, p.ball.y];
      director.mode = 'close';
      director.facing = p.ball.y > 50 ? 1 : -1;
    }
  }

  function finishPlay() {
    const g = G.g;
    const p = G.play;
    const wasNext = g.next;
    const before = { off: g.possession, down: g.down, score: [...g.score], quarter: g.quarter, period: g.period };
    const unscored = G.practice ? keepRunning(g) : null;
    const out = applyResult(g, p.result, p.kind === 'kickoff' ? null : G.calls.off);
    // Practice: the play is read for its result (the text, the first down) and then un-scored: the ball goes back on the
    // spot, and the score, the clock and the stats are as they were.
    if (unscored) { unscored(); practiceSpot(); }
    director.mode = 'field';
    const kind = out.scored?.how;
    if (kind === 'TD') { if (!G.tdShown) say('TOUCHDOWN!', 'big'); }
    else if (kind === 'FG') say('FIELD GOAL IS GOOD!', 'big');
    else if (kind === 'Safety') say('SAFETY!', 'big');
    else if (kind === 'PAT' || kind === '2PT') say(out.text, 'info');
    else if (out.text) say(out.text, out.big && out.text.length <= 18 ? 'big' : 'info');
    if (out.text.includes('First down')) { sfx.roar(0.45); G.cheer = Math.max(G.cheer, 0.4); }
    if (out.text.includes('Fumble!') || out.text.includes('Turnover on downs')) sfx.turnover();
    // Third down, the home side on defense: the organ, and the crowd gets up.
    if (g.down === 3 && g.next === 'scrimmage' && wasNext === 'scrimmage' && before.down !== 3 && g.possession === 1) { sfx.charge(); sfx.roar(0.3); }
    const late = (g.quarter >= 4 || g.period === 'overtime' ? 0.5 : g.quarter === 2 && g.clock < 120 ? 0.25 : 0) + (Math.abs(g.score[0] - g.score[1]) <= 8 ? 0.3 : 0);
    sfx.tension(late);
    ui.ticker(out.text);
    G.lastText = out.text;
    hudUpdate();
    // Give the banner its moment, then the next play: the call screen (or the next snap) must not come up over it, so the
    // wait is as long as the banner is up (ui.js: 1.9 s for a big one, 1.5 for the rest) and a beat to read it. The
    // demo behind the menus shows none.
    const bannerFor = out.scored || (out.big && out.text.length <= 18) ? 2.1 : 1.7;
    G.phase = 'break'; G.t = 0; G.breakFor = G.user === null ? 0.25 : bannerFor;
    // The play ran the clock out (or under two minutes): say so before the next one.
    if (!g.over && (g.quarter !== before.quarter || g.period !== before.period || (g.period === 'overtime' && g.clock === g.quarterLength))) G.then = breakText(before.quarter, g);
    else if (out.warning) G.then = 'Two-minute warning';
  }

  function breakText(q, g) {
    if (q === 2 && g.quarter === 3) return 'Halftime';
    if (g.period === 'overtime' && q === 4) return 'Overtime! Next score wins';
    if (g.period === 'overtime') return 'Another overtime period';
    return `End of the ${quarterText({ ...g, quarter: q, period: 'regulation' })} quarter`;
  }

  function hudUpdate(score = null) {
    const g = G.g;
    if (!g) return;
    score ??= g.score;
    const home = teamOf(0), away = teamOf(1);
    const flag = g.next === 'pat' ? 'Try' : g.next === 'kickoff' ? 'Kickoff' : `${downText(g)} · ${spotName(g.los, g.dirOf[g.possession])}`;
    const quarter = G.practice ? 'Practice' : quarterText(g), clock = G.practice ? '' : clockText(g.clock);
    ui.scorebug({ home, away, score, quarter, clock, down: flag, ball: g.possession, timeouts: G.practice ? [0, 0] : g.timeouts, user: G.user });
    stadium.scoreboard({ home, away, score, quarter, clock, down: flag, ball: g.possession });
  }

  function final() {
    const g = G.g;
    G.phase = 'over';
    stadium.lines(null, null);
    ui.hud(false);
    ui.touch([]);
    ui.markers([]);
    if (G.user === null) { // the demo plays again
      G.onFinal?.(g);
      return;
    }
    const won = g.score[G.user] > g.score[1 - G.user];
    sfx.final(won);
    G.cheer = 1;
    G.onFinal?.(g);
  }

  return {
    G, start, update,
    get phase() { return G.phase; },
    get match() { return G.g; },
    get practicing() { return !!G.practice; },
    /** Stops the game where it is (the menus over it). */
    pause(on) { G.paused = on; },
    /** The hint at the bottom again (the player picked up the pad, or put it down). */
    refreshHint() { if (G.hinted) ui.hint(hintFor()); },
    quit() { G.g = null; G.play = null; G.phase = 'idle'; squad.hide(); ballView.show(false); stadium.lines(null, null); ui.hud(false); ui.touch([]); ui.markers([]); ui.hideCall(); ui.meter(null); },
    timeout() {
      const g = G.g;
      if (!g || G.user === null || G.practice || G.phase === 'live' || G.phase === 'after' || g.over) return;
      if (callTimeout(g, G.user)) { sfx.whistle(); hudUpdate(); say(`Timeout, ${teamOf(G.user).name}`, 'info'); }
    },
    set onFinal(fn) { G.onFinal = fn; },
    redress: () => { if (G.g) dressUnits(); },
    yardsToGoal: () => (G.g ? yardsToGoal(G.g) : 0),
    FIELD,
  };
}
