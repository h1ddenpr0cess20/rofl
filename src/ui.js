/**
 * Everything on screen that isn't the stadium. Out of a game: the title menu, the team picker, the season (the week,
 * your game, the table, the playoffs), the locker (the ball, your uniform, your touchdown dance), your numbers, the
 * settings and the help. In a game: the scorebug, the play-call screen with each play drawn, the banners, the kick
 * meter, the markers over the players' heads, the touch controls, the pause menu, and the final with the box score.
 */
import { FOOTBALL_PALETTES } from 'madness-engine/props/football';
import { el } from './dom.js';
import { TEAMS, teamName, overall, teamById } from './teams.js';
import { describe, LOCKER, progressOf, STATS, unlocked, finishFor, PRACTICE_SPOTS } from './progress.js';
import { OFFENSE_PLAYS, DEFENSE_PLAYS } from './playbook.js';
import { DIFFICULTY, DIFFICULTY_ORDER } from './sim/difficulty.js';
import { offenseArt, defenseArt } from './playart.js';
import { createMenuNav } from './menunav.js';
import { labelFor } from './input.js';
import { standings, recordText, WEEKS, userGame } from './league.js';

/** A football goalpost (not a net): the post up from the ground, the crossbar, and the two uprights. */
const GOALPOST = '<svg viewBox="0 0 64 64" width="52" height="52" fill="none" stroke="#ffd23a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-label="goalpost"><path d="M32 60V34M14 34h36M14 34V6M50 34V6"/></svg>';

const RATING_NAMES = { speed: 'Speed', power: 'Power', arm: 'Arm', iron: 'Iron' };
const FAMILY = { man: 'Man', zone: 'Zone', blitz: 'Blitz', run: 'Run stop' };

export function createUI(root, { save, handlers: h, project }) {
  const S = () => save.data;

  // ——— the scorebug
  const bug = {
    away: el('div', { class: 'bteam' }), home: el('div', { class: 'bteam' }),
    clock: el('div', { class: 'bclock' }), down: el('div', { class: 'bdown' }),
  };
  const scorebug = el('div', { class: 'scorebug', hidden: true }, bug.away, bug.home, el('div', { class: 'bmid' }, bug.clock, bug.down));
  const muteBtn = el('button', { class: 'icon', title: 'Sound (M)', onClick: () => h.onMute() }, '♪');
  const pauseBtn = el('button', { class: 'icon', title: 'Pause (Esc)', onClick: () => h.onPause() }, '❚❚');
  const topbar = el('div', { class: 'topbar' }, muteBtn, pauseBtn);

  const banner = el('div', { class: 'banner' });
  let bannerTimer = 0;
  const ticker = el('div', { class: 'ticker' });
  const hint = el('div', { class: 'hint', hidden: true });
  const toasts = el('div', { class: 'toasts' });
  const meter = el('div', { class: 'meter', hidden: true }, el('div', { class: 'mfill' }), el('div', { class: 'maim' }), el('span', {}, 'POWER'));
  const markers = el('div', { class: 'markers' });

  // ——— touch: a stick on the left, buttons on the right
  const knob = el('i', { class: 'knob' });
  const stickEl = el('div', { class: 'stick' }, knob);
  const buttons = el('div', { class: 'tbuttons' });
  const touchEl = el('div', { class: 'touch', hidden: true }, stickEl, buttons);
  let stickId = null, stickC = null;
  stickEl.addEventListener('pointerdown', (e) => { stickId = e.pointerId; const r = stickEl.getBoundingClientRect(); stickC = [r.left + r.width / 2, r.top + r.height / 2, r.width / 2]; stickEl.setPointerCapture(e.pointerId); moveStick(e); });
  stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
  const endStick = (e) => { if (e.pointerId !== stickId) return; stickId = null; knob.style.transform = ''; h.onStick(0, 0, false); };
  stickEl.addEventListener('pointerup', endStick); stickEl.addEventListener('pointercancel', endStick);
  function moveStick(e) {
    let dx = (e.clientX - stickC[0]) / stickC[2], dy = -(e.clientY - stickC[1]) / stickC[2];
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    knob.style.transform = `translate(${dx * 38}px, ${-dy * 38}px)`;
    h.onStick(dx, dy, true);
  }
  const isTouch = matchMedia('(pointer: coarse)').matches;

  // ——— the play-call screen
  const callEl = el('div', { class: 'call', hidden: true });
  const call = { opts: null, tab: null, focus: 0, cards: [] };

  /**
   * A button that asks before it acts: the first press turns it into the question (`ask`), a second within three
   * seconds does it. `part`: a selector for the label inside the button to change, if not the button itself.
   */
  function sure(ask, fn, part = null) {
    return (e) => {
      const b = e.currentTarget, label = part ? b.querySelector(part) : b;
      if (b.dataset.armed) { clearTimeout(+b.dataset.armed); fn(); return; }
      h.onClick?.();
      const was = label.textContent;
      label.textContent = ask; b.classList.add('armed');
      b.dataset.armed = String(setTimeout(() => { delete b.dataset.armed; label.textContent = was; b.classList.remove('armed'); }, 3000));
    };
  }

  // ——— the menus (title, teams, season, locker, stats, settings, help, pause, final)
  const screen = el('div', { class: 'screen', hidden: true });
  const pending = {};
  const nav = { page: null, args: null, back: null };
  // The menus from a controller or the arrow keys; and what the player is using, for the buttons' names on screen.
  const menu = createMenuNav(screen, { onBack: () => h.onBack?.() });
  const dev = { device: 'keyboard', family: 'xbox' };
  const L = (name) => labelFor(name, dev.device, dev.family);

  root.append(scorebug, topbar, banner, ticker, hint, meter, markers, touchEl, toasts, callEl, screen);

  // ———————————————————— the menus
  function go(page, args = {}) {
    nav.page = page; nav.args = args;
    for (const k in pending) delete pending[k];
    screen.hidden = !page;
    menu.reset();
    // A page over the game: the last banner goes, so it doesn't show through.
    if (page) { clearTimeout(bannerTimer); banner.classList.remove('show'); render(); }
    h.onPage?.(page, args);
  }
  function render() {
    const page = nav.page;
    const body = ({ title: titlePage, teams: teamsPage, practice: practicePage, season: seasonPage, locker: lockerPage, stats: statsPage, settings: settingsPage, help: helpPage, pause: pausePage, final: finalPage })[page]?.(nav.args);
    screen.className = `screen p-${page}`;
    screen.replaceChildren(body ?? el('div'));
    if (page && (dev.device === 'pad' || menu.active)) menu.show();
  }
  const back = (to = 'title', label = 'Back') => el('button', { class: 'pill back', onClick: () => { h.onClick?.(); go(to); } }, '‹ ', label);
  const head = (title, to) => el('div', { class: 'shead' }, to === null ? null : back(to), el('h2', {}, title));

  function titlePage() {
    const fresh = save.newItems().length;
    const s = S().season;
    const item = (label, sub, fn, cls = '') => el('button', { class: `mitem ${cls}`, onClick: () => { h.onClick?.(); fn(); } }, el('b', {}, label), el('small', {}, sub));
    return el('div', { class: 'title' },
      el('div', { class: 'logo' }, el('b', {}, 'ROFL'), el('span', {}, 'Robot Football League')),
      el('div', { class: 'mlist' },
        item('Play Now', 'Exhibition: pick two teams', () => go('teams', { mode: 'exhibition' }), 'go'),
        item('Practice', 'Run plays over and over: no clock, no score', () => go('practice')),
        item(s ? 'Season' : 'New Season', s ? seasonLine(s) : 'Seven weeks, the playoffs, the Gear Bowl', () => (s ? go('season') : go('teams', { mode: 'season' }))),
        item('Locker', fresh ? `${fresh} new` : 'The ball, your uniform, your dance', () => go('locker')),
        item('Stats', 'Your career numbers', () => go('stats')),
        item('Settings', `${DIFFICULTY[S().settings.difficulty].name} · ${S().settings.quarter}-minute quarters`, () => go('settings')),
        item('How to Play', 'Controls and the playbook', () => go('help'))),
      el('p', { class: 'foot' }, 'Eight on eight. Real plays. Heavy metal on defense.'));
  }
  function seasonLine(s) {
    if (s.champion) return `${teamById(s.champion).name} won the Gear Bowl`;
    const me = standings(s).find((r) => r.id === s.user);
    return `${teamById(s.user).name} ${recordText(me)} · ${s.playoffs ? 'Playoffs' : `Week ${s.week + 1}`}`;
  }

  const ratingBars = (t) => el('div', { class: 'ratings' }, ...Object.entries(RATING_NAMES).map(([k, n]) =>
    el('div', { class: 'rbar' }, el('span', {}, n), el('i', {}, el('i', { style: `width:${t.ratings[k]}%;background:${t.colors[0]}` })), el('b', {}, String(t.ratings[k])))));
  const teamCard = (t, on, onPick, extra = null) => el('button', { class: `tcard${on ? ' on' : ''}`, style: `--c1:${t.colors[0]};--c2:${t.colors[1]};--c3:${t.colors[2]}`, onClick: () => { h.onClick?.(); onPick(); } },
    el('div', { class: 'tstripe' }, el('b', {}, t.abbr), el('span', { class: 'ovr' }, String(overall(t)))),
    el('div', { class: 'tname' }, el('small', {}, t.city), el('b', {}, t.name)),
    ratingBars(t), el('p', { class: 'tstyle' }, t.style), extra);

  function teamsPage({ mode = 'exhibition', mine = S().team, theirs = null, home = true }) {
    const season = mode === 'season';
    const other = theirs ?? TEAMS.find((t) => t.id !== mine).id;
    const set = (change) => { nav.args = { mode, mine, theirs: other, home, ...change }; render(); };
    const picks = el('div', { class: 'tgrid' }, ...TEAMS.map((t) => teamCard(t, t.id === mine, () => set({ mine: t.id, theirs: t.id === other ? TEAMS.find((x) => x.id !== t.id).id : other }))));
    const opp = season ? null : el('div', {},
      el('h3', {}, 'Opponent'),
      el('div', { class: 'tchips' }, ...TEAMS.filter((t) => t.id !== mine).map((t) => el('button', { class: `chip${t.id === other ? ' on' : ''}`, style: `--c1:${t.colors[0]}`, onClick: () => set({ theirs: t.id }) }, t.abbr))),
      el('div', { class: 'seg' }, el('button', { class: home ? 'on' : '', onClick: () => set({ home: true }) }, 'Home'), el('button', { class: home ? '' : 'on', onClick: () => set({ home: false }) }, 'Away')));
    const goBtn = el('button', { class: 'pill go big', onClick: () => {
      S().team = mine; save.save();
      if (season) h.onNewSeason(mine);
      else h.onExhibition({ mine, theirs: other, home });
    } }, season ? 'Start the season' : 'Kick off');
    return el('div', { class: 'page' }, head(season ? 'Pick your team' : 'Exhibition', 'title'),
      el('div', { class: 'scroll body' }, el('h3', {}, 'Your team'), picks, opp,
        el('p', { class: 'dim' }, `Difficulty: ${DIFFICULTY[S().settings.difficulty].name} · ${S().settings.quarter}-minute quarters (Settings)`)),
      el('div', { class: 'sfoot' }, goBtn));
  }

  /** Practice: the team, offense or defense, where the ball goes, and (if wanted) what the computer runs against you. */
  function practicePage() {
    const P = S().practice, mine = teamById(S().team);
    const set = (change) => { h.onClick?.(); Object.assign(P, change); save.save(); render(); };
    const list = P.side === 'offense' ? DEFENSE_PLAYS : OFFENSE_PLAYS;
    const call = list.some((x) => x.id === P.call) ? P.call : null;
    const teams = el('div', { class: 'tchips' }, ...TEAMS.map((t) => el('button', { class: `chip${t.id === mine.id ? ' on' : ''}`, style: `--c1:${t.colors[0]}`, onClick: () => { h.onClick?.(); S().team = t.id; save.save(); render(); } }, t.name)));
    const side = el('div', { class: 'seg' }, ...[['offense', 'Offense'], ['defense', 'Defense']].map(([k, n]) => el('button', { class: P.side === k ? 'on' : '', onClick: () => set({ side: k, call: null }) }, n)));
    const spots = el('div', { class: 'seg' }, ...PRACTICE_SPOTS.map((x) => el('button', { class: P.spot === x.own ? 'on' : '', onClick: () => set({ spot: x.own }) }, x.label)));
    const calls = el('div', { class: 'tchips' }, ...[{ id: null, name: 'Computer\'s choice' }, ...list].map((x) => el('button', { class: `chip${(x.id ?? null) === call ? ' on' : ''}`, style: '--c1:#39d0ff', onClick: () => set({ call: x.id }) }, x.name)));
    const go = el('button', { class: 'pill go big', onClick: () => h.onPractice({ mine: mine.id, side: P.side, spot: P.spot, call }) }, 'Start practice');
    return el('div', { class: 'page' }, head('Practice', 'title'),
      el('div', { class: 'scroll body' },
        el('p', { class: 'dim' }, 'Every play starts first and ten from the spot you pick, over and over. No clock, no score, and nothing counts toward your stats.'),
        el('h3', {}, 'Your team'), teams,
        el('h3', {}, 'You play'), side,
        el('h3', {}, 'The ball starts at'), spots,
        el('h3', {}, P.side === 'offense' ? 'The defense runs' : 'The offense runs'), calls,
        el('p', { class: 'dim' }, 'Pick one play to run the same look every time, or leave it to the computer for a mix.')),
      el('div', { class: 'sfoot' }, go));
  }

  function seasonPage() {
    const s = S().season;
    if (!s) return titlePage();
    const rows = standings(s);
    const me = teamById(s.user);
    const g = userGame(s);
    const vs = g ? teamById(g.home === s.user ? g.away : g.home) : null;
    const table = el('table', { class: 'table' },
      el('tr', {}, el('th', {}, '#'), el('th', {}, 'Team'), el('th', {}, 'W-L'), el('th', {}, 'PF'), el('th', {}, 'PA')),
      ...rows.map((r, i) => el('tr', { class: `${r.id === s.user ? 'me' : ''}${i === 3 ? ' cut' : ''}` },
        el('td', {}, String(i + 1)), el('td', {}, el('i', { class: 'dot', style: `background:${teamById(r.id).colors[0]}` }), teamName(teamById(r.id))), el('td', {}, recordText(r)), el('td', {}, String(r.pf)), el('td', {}, String(r.pa)))));
    const lastWeek = s.results.filter((r) => r.week === (s.playoffs ? WEEKS - 1 : s.week - 1));
    const results = el('div', { class: 'results' }, ...lastWeek.map((r) => el('div', { class: `res${r.home === s.user || r.away === s.user ? ' me' : ''}` }, `${teamById(r.away).abbr} ${r.as} @ ${teamById(r.home).abbr} ${r.hs}`)));
    const playoffs = s.playoffs ? el('div', { class: 'bracket' }, ...[...s.playoffs.done.flat(), ...(s.champion ? [] : s.playoffs.round)].map((m) => el('div', { class: `res${m.home === s.user || m.away === s.user ? ' me' : ''}` },
      el('small', {}, m.name ?? 'Semifinal'), ` ${teamById(m.away).abbr}${m.result ? ' ' + m.result.away : ''} @ ${teamById(m.home).abbr}${m.result ? ' ' + m.result.home : ''}`))) : null;
    let status;
    if (s.champion) status = el('div', { class: 'next champ' }, el('b', {}, s.champion === s.user ? '🏆 Gear Bowl champions!' : `${teamName(teamById(s.champion))} won the Gear Bowl`), el('button', { class: 'pill go', onClick: () => h.onNewSeason(s.user, true) }, 'Next season'));
    else if (g) status = el('div', { class: 'next' },
      el('span', {}, s.playoffs ? (g.name ?? 'Playoffs') : `Week ${s.week + 1} of ${WEEKS}`),
      el('b', {}, `${g.home === s.user ? 'vs' : '@'} ${teamName(vs)}`, el('i', { class: 'ovr' }, ` ${overall(vs)}`)),
      el('div', { class: 'row2' },
        el('button', { class: 'pill', onClick: () => h.onSimGame() }, 'Sim it'),
        el('button', { class: 'pill go', onClick: () => h.onSeasonGame() }, 'Play')));
    else status = el('div', { class: 'next' }, el('b', {}, 'Out of the playoffs'), el('button', { class: 'pill', onClick: () => h.onSimGame() }, 'Sim to the end'));
    return el('div', { class: 'page' }, head(`${me.city} ${me.name} · Season ${s.year}`, 'title'),
      el('div', { class: 'scroll body' }, status, playoffs ? el('h3', {}, 'Playoffs') : null, playoffs,
        el('h3', {}, 'Standings'), table, el('p', { class: 'dim' }, 'The top four make the playoffs: 1 v 4, 2 v 3, then the Gear Bowl.'),
        lastWeek.length ? el('h3', {}, 'Last week') : null, results,
        el('div', { class: 'row' }, el('span', {}, 'Start over'), el('button', { class: 'pill danger', onClick: sure('Sure? Click again', () => { S().season = null; save.save(); go('teams', { mode: 'season' }); }) }, 'New season'))));
  }

  // ——— the locker
  function lockerPage({ tab = 'ball' }) {
    const tabs = { ball: 'Ball', uniform: 'Uniform', dance: 'Dance' };
    const seg = el('div', { class: 'seg' }, ...Object.entries(tabs).map(([k, n]) => el('button', { class: tab === k ? 'on' : '', onClick: () => { nav.args = { tab: k }; render(); h.onPage?.('locker', { tab: k }); } }, n)));
    const body = tab === 'ball' ? ballTab() : tab === 'uniform' ? uniformTab() : danceTab();
    return el('div', { class: 'page side' }, head('Locker', 'title'), seg, el('div', { class: 'scroll body' }, body));
  }
  const card = (slot, item, on, swatch, onPick) => {
    const open = unlocked(S().stats, item), fresh = open && item.req.value && !S().seen.includes(`${slot}:${item.id}`);
    const p = progressOf(S().stats, item);
    return el('button', { class: `card${on ? ' on' : ''}${open ? '' : ' locked'}${fresh ? ' new' : ''}`, disabled: !open, onClick: () => { h.onClick?.(); onPick(); } },
      swatch, el('span', { class: 'nm' }, item.name),
      open ? null : el('span', { class: 'rq' }, describe(item.req), el('i', { class: 'bar' }, el('i', { style: `width:${Math.round(p.fraction * 100)}%` }))));
  };
  const dots = (colors) => el('span', { class: 'dots' }, ...colors.filter(Boolean).map((c) => el('i', { style: `background:${c}` })));
  const color = (label, value, onInput) => el('label', { class: 'pick' }, el('input', { type: 'color', value, onInput: (e) => onInput(e.target.value) }), label);
  /** Undo and Apply for a change not made yet (a color picker's drag would remake the ball on every step). */
  const applyBar = (dirty, onUndo, onApply) => {
    const undo = el('button', { class: 'pill', onClick: onUndo }, 'Undo');
    const apply = el('button', { class: 'pill go', onClick: onApply }, 'Apply');
    const note = el('small', {}, 'Not applied yet');
    const sync = () => { const d = dirty(); undo.disabled = apply.disabled = !d; note.hidden = !d; };
    sync();
    return { bar: el('div', { class: 'apply' }, note, undo, apply), sync };
  };
  const BALL_KEYS = ['leather', 'leather2', 'laces', 'stripes', 'ink', 'stripeLayout', 'twoTone'];
  function ballTab() {
    const b = S().loadout.ball;
    const grid = el('div', { class: 'grid' }, ...LOCKER.ball.map((item) => {
      const p = FOOTBALL_PALETTES[item.id];
      return card('ball', item, !b.custom && b.palette === item.id, dots([p.leather, p.leather2, p.laces, p.stripeLayout !== 'none' ? p.stripes : null]),
        () => { delete pending.ball; h.onBall({ palette: item.id, custom: false, ...fromPalette(item.id) }); render(); });
    }));
    const d = pending.ball ?? Object.fromEntries(BALL_KEYS.map((k) => [k, b[k]]));
    const { bar, sync } = applyBar(() => BALL_KEYS.some((k) => d[k] !== b[k]),
      () => { delete pending.ball; render(); },
      () => { delete pending.ball; h.onBall({ ...d, custom: true }); render(); });
    const stage = (change) => { Object.assign(d, change); pending.ball = d; sync(); };
    const seg = (key, options) => el('div', { class: 'seg' }, ...options.map(([v, n]) => el('button', { class: d[key] === v ? 'on' : '', onClick: () => { stage({ [key]: v }); render(); } }, n)));
    return el('div', {},
      el('h3', {}, 'Looks'), grid,
      el('h3', {}, 'Your own ', b.custom ? el('span', { class: 'tagon' }, 'in use') : null),
      el('div', { class: 'custom' },
        color('Leather', d.leather, (v) => stage({ leather: v, ...(d.twoTone ? {} : { leather2: v }) })),
        d.twoTone ? color('Second panels', d.leather2, (v) => stage({ leather2: v })) : null,
        color('Laces', d.laces, (v) => stage({ laces: v })),
        color('Stripes', d.stripes, (v) => stage({ stripes: v })),
        color('Stamp', d.ink, (v) => stage({ ink: v }))),
      el('div', { class: 'row' }, el('span', {}, 'Panels', el('small', {}, 'One leather, or every other panel in a second color')), seg('twoTone', [[false, 'One'], [true, 'Two-tone']])),
      el('div', { class: 'row' }, el('span', {}, 'Stripes', el('small', {}, 'None (the pros), by the laces (college), or all round')), seg('stripeLayout', [['none', 'None'], ['laces', 'Laces'], ['around', 'Around']])),
      bar);
  }
  const fromPalette = (id) => {
    const p = FOOTBALL_PALETTES[id];
    return { leather: p.leather, leather2: p.leather2 ?? p.leather, laces: p.laces, stripes: p.stripes, ink: p.ink, stripeLayout: p.stripeLayout, twoTone: !!p.leather2 };
  };
  function uniformTab() {
    const lo = S().loadout, t = teamById(S().team);
    return el('div', {},
      el('p', { class: 'dim' }, `What the ${t.name} wear when you play. Pick your team on the Play Now screen.`),
      el('div', { class: 'grid' }, ...LOCKER.uniform.map((item) => {
        const f = finishFor(t, item.id);
        const sw = dots([f.shell === 'resin' ? f.color : f.shell === 'metal' ? ({ chrome: '#d8dde6', gold: '#d4a640', steel: '#8a9099' })[f.metal] ?? '#999' : '#6b4423', f.trim, f.accent]);
        return card('uniform', item, lo.uniform === item.id, sw, () => { h.onPick('uniform', item.id); render(); });
      })));
  }
  function danceTab() {
    const lo = S().loadout;
    return el('div', {}, el('p', { class: 'dim' }, 'Score, and the three nearest the ball do this in the end zone.'),
      el('div', { class: 'grid' }, ...LOCKER.dance.map((item) => card('dance', item, lo.dance === item.id, null, () => { h.onPick('dance', item.id); render(); }))));
  }

  function statsPage() {
    const st = S().stats;
    const tile = (k) => el('div', { class: 'tile' }, el('b', {}, String(st[k])), el('span', {}, STATS[k]));
    const pct = st.games ? Math.round((100 * (st.wins + st.ties / 2)) / st.games) : 0;
    return el('div', { class: 'page' }, head('Career', 'title'),
      el('div', { class: 'scroll body' },
        el('div', { class: 'next' }, el('b', {}, `${st.wins}-${st.losses}${st.ties ? '-' + st.ties : ''}`), el('span', {}, `${pct}% · ${st.titles} Gear Bowl${st.titles === 1 ? '' : 's'}`)),
        el('div', { class: 'tiles' }, ...Object.keys(STATS).filter((k) => !['wins', 'losses', 'ties'].includes(k)).map(tile))));
  }

  function settingsPage() {
    const st = S().settings;
    const seg = (key, options) => el('div', { class: 'seg' }, ...options.map(([v, n]) => el('button', { class: st[key] === v ? 'on' : '', onClick: () => { h.onSetting(key, v); render(); } }, n)));
    const range = (key, label) => el('label', { class: 'row' }, el('span', {}, label), el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st[key], onInput: (e) => h.onSetting(key, +e.target.value) }));
    const check = (key, label, note) => el('label', { class: 'row' }, el('span', {}, label, el('small', {}, note)), el('input', { type: 'checkbox', checked: st[key], onChange: () => h.onSetting(key, !st[key]) }));
    return el('div', { class: 'page' }, head('Settings', nav.args.from ?? 'title'),
      el('div', { class: 'scroll body' },
        el('div', { class: 'row' }, el('span', {}, 'Difficulty', el('small', {}, 'How quick and sure the computer is')), seg('difficulty', DIFFICULTY_ORDER.map((d) => [d, DIFFICULTY[d].name]))),
        el('div', { class: 'row' }, el('span', {}, 'Quarters', el('small', {}, 'Minutes of game clock (from the next game)')), seg('quarter', [[3, '3'], [5, '5'], [8, '8']])),
        el('div', { class: 'row' }, el('span', {}, 'Camera'), seg('camera', [['broadcast', 'Broadcast'], ['high', 'High'], ['tight', 'Tight']])),
        range('music', 'Music'), range('sfx', 'Effects'),
        check('hints', 'Hints', 'What the buttons do, at the bottom'),
        el('div', { class: 'row' }, el('span', {}, 'Reset progress', el('small', {}, 'Your numbers, the locker and the season')), el('button', { class: 'pill danger', onClick: sure('Sure? Click again', () => { h.onReset(); render(); }) }, 'Reset'))));
  }

  function helpPage() {
    // Each control on the keyboard and on a controller (with the names on the pad last used: A on an Xbox pad is ✕ on a
    // PlayStation one), side by side.
    const K = (n) => labelFor(n, 'keyboard'), P = (n) => labelFor(n, 'pad', dev.family);
    const faces = `${P('south')} ${P('east')} ${P('west')} ${P('north')}`;
    const row = (what, k, p) => el('tr', {}, el('td', {}, what), el('td', {}, el('kbd', {}, k)), el('td', {}, p ? el('kbd', {}, p) : '—'));
    const table = (...rows) => el('table', { class: 'controls' }, el('tr', {}, el('th', {}, ''), el('th', {}, 'Keyboard'), el('th', {}, 'Controller')), ...rows);
    return el('div', { class: 'page' }, head('How to play', nav.args.from ?? 'title'),
      el('div', { class: 'scroll body' },
        el('p', {}, 'Eight robots a side. Your offense plays in the standard build; your defense in the heavy, armored one. Pick a play before every snap: the computer picks the other side.'),
        el('h3', {}, 'Offense'),
        table(
          row('Hike', K('south'), P('south')),
          row('Throw to a receiver (his button is over his head)', '1 2 3 4', faces),
          row('Run (the QB drops back by himself until you move him)', K('move'), `${P('move')} / D-pad`),
          row('Sprint (the bar under your man)', K('sprint'), `${P('sprint')} or ${labelFor('rb', 'pad', dev.family)}`),
          row('Spin, with the ball', K('south'), P('south')),
          row('Stiff arm', K('east'), P('east'))),
        el('h3', {}, 'Defense'),
        table(
          row('Switch to the man nearest the ball', K('east'), P('east')),
          row('Dive tackle (jump if the ball is in the air)', K('south'), P('south')),
          row('Sprint', K('sprint'), P('sprint'))),
        el('h3', {}, 'Kicking'),
        table(
          row('Start the meter, then press again to kick', K('south'), P('south')),
          row('Aim', K('aim'), P('aim'))),
        el('h3', {}, 'Calling a play'),
        table(
          row('Choose a play', 'Arrows (or click)', `${P('move')} / D-pad`),
          row('Call it', 'Space / Enter', P('south')),
          row('Change the tab', 'R / E', `${P('west')} / ${P('east')}`)),
        el('h3', {}, 'Menus'),
        table(
          row('Move', 'Arrows', `${P('move')} / D-pad`),
          row('Choose', 'Enter / Space', P('south')),
          row('Back', 'Esc', P('east'))),
        el('h3', {}, 'Anytime'),
        table(
          row('Timeout (between plays)', K('timeout'), P('timeout')),
          row('Pause', K('pause'), P('pause')),
          row('Sound on or off', K('mute'), '')),
        el('h3', {}, 'Reading the defense'),
        el('p', {}, 'Man coverage (Cover 0, Cover 1, 2 Man) follows your receivers: crossing routes like Mesh and Slant Flat beat it. Zone (Cover 2, 3, 4, Tampa 2) sits in areas: throw between them with Smash, Flood, Curl Flat and Dagger. A blitz leaves someone open quick: the bubble and the screen punish it. Runs: zone runs read the line, power and counter pull a guard; the toss and outside zone go wide.'),
        el('p', {}, 'On defense, match the down: Goal Line Bear and Cover 0 for short yardage, Cover 3 and 4 on long downs, Prevent to protect a lead late.')));
  }

  function pausePage() {
    const item = (label, fn, cls = '') => el('button', { class: `mitem ${cls}`, onClick: () => { h.onClick?.(); fn(); } }, el('b', {}, label));
    const practice = !!h.practicing?.();
    return el('div', { class: 'title' }, el('div', { class: 'logo small' }, el('b', {}, practice ? 'PRACTICE' : 'PAUSED')),
      el('div', { class: 'mlist' },
        item('Resume', () => h.onResume(), 'go'),
        practice ? item('Change setup', () => h.onPracticeSetup()) : item('Timeout', () => { h.onTimeout(); h.onResume(); }),
        item('Settings', () => go('settings', { from: 'pause' })),
        item('How to Play', () => go('help', { from: 'pause' })),
        el('button', { class: 'mitem', onClick: practice ? () => { h.onClick?.(); h.onQuit(); } : sure('Quit? It won\'t count. Again to quit', () => h.onQuit(), 'b') }, el('b', {}, practice ? 'Quit practice' : 'Quit game'))));
  }

  function finalPage({ g, user, fresh = [], seasonNote = null }) {
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const [home, away] = g.teams;
    const line = (t, i) => el('div', { class: `fteam${g.winner === i ? ' won' : ''}`, style: `--c1:${t.colors[0]}` }, el('span', {}, t.abbr), el('b', {}, String(g.score[i])));
    const B = g.box;
    const row = (label, f) => el('tr', {}, el('td', {}, f(B[1])), el('th', {}, label), el('td', {}, f(B[0])));
    const top = (box, key) => Object.entries(box[key]).sort((a, b) => b[1].yds - a[1].yds)[0];
    const leaders = [0, 1].map((i) => {
      const r = top(B[i], 'rush'), c = top(B[i], 'rec');
      return el('div', { class: 'leaders' }, el('b', {}, g.teams[i].abbr),
        el('span', {}, `QB ${B[i].passCmp}/${B[i].passAtt}, ${B[i].passYds} yds, ${B[i].passTD} TD${B[i].ints ? `, ${B[i].ints} INT` : ''}`),
        r ? el('span', {}, `${r[0]} ${count(r[1].n, 'carry', 'carries')}, ${r[1].yds} yds${r[1].td ? `, ${r[1].td} TD` : ''}`) : null,
        c ? el('span', {}, `${c[0]} ${count(c[1].n, 'catch', 'catches')}, ${c[1].yds} yds${c[1].td ? `, ${c[1].td} TD` : ''}`) : null);
    });
    const result = user === null ? 'Final' : g.winner === user ? 'You win!' : g.winner === null ? 'A tie' : 'You lose';
    return el('div', { class: 'page final' },
      el('h2', {}, result, g.period === 'overtime' ? el('small', {}, ' (OT)') : null),
      el('div', { class: 'fscore' }, line(away, 1), el('span', { class: 'at' }, '@'), line(home, 0)),
      el('div', { class: 'scroll body' },
        el('table', { class: 'box' },
          el('tr', {}, el('td', {}, away.abbr), el('th', {}, ''), el('td', {}, home.abbr)),
          row('Total yards', (b) => String(b.yards)), row('Passing', (b) => `${b.passCmp}/${b.passAtt}, ${b.passYds}`), row('Rushing', (b) => `${b.rushAtt} for ${b.rushYds}`),
          row('First downs', (b) => String(b.firstDowns)), row('Turnovers', (b) => String(b.turnovers)), row('Sacks', (b) => String(b.sacks)),
          row('Field goals', (b) => `${b.fgMade}/${b.fgAtt}`), row('Time of possession', (b) => `${Math.floor(b.top / 60)}:${String(Math.round(b.top % 60)).padStart(2, '0')}`)),
        el('div', { class: 'lrow' }, leaders[1], leaders[0]),
        seasonNote ? el('p', { class: 'dim' }, seasonNote) : null,
        fresh.length ? el('h3', {}, 'New in the locker') : null, ...fresh.map((f) => el('div', { class: 'newitem' }, f))),
      el('div', { class: 'sfoot' }, el('button', { class: 'pill go big', onClick: () => h.onFinalDone() }, 'Continue')));
  }

  // ———————————————————— the play-call screen
  function showCall(o) {
    call.opts = o;
    const groups = callGroups(o);
    call.tab = call.tab && groups[call.tab] ? call.tab : Object.keys(groups)[0];
    call.focus = 0;
    renderCall();
    callEl.hidden = false;
    ticker.style.visibility = 'hidden';
    clearTimeout(bannerTimer); banner.classList.remove('show');
  }
  function callGroups(o) {
    if (o.side === 'offense') {
      const runs = o.offense.filter((p) => p.kind === 'run'), passes = o.offense.filter((p) => p.kind === 'pass');
      if (o.pat) return { special: o.special, passes, runs };
      return { runs, passes, special: o.special };
    }
    const fam = {};
    for (const p of o.defense) (fam[p.family] ??= []).push(p);
    return fam;
  }
  function renderCall() {
    const o = call.opts, groups = callGroups(o);
    const names = { runs: 'Runs', passes: 'Passes', special: o.pat ? 'Kick' : 'Special', ...FAMILY };
    const list = groups[call.tab] ?? [];
    call.cards = list.map((p, i) => el('button', { class: `pcard${i === call.focus ? ' focus' : ''}`, onClick: () => pick(p), onPointerenter: () => { call.focus = i; mark(); } },
      el('div', { class: 'art' }),
      el('b', {}, p.name),
      el('small', {}, p.family ? FAMILY[p.family] : p.kind === 'run' ? 'Run' : p.kind === 'pass' ? 'Pass' : ''),
      el('p', {}, p.tip ?? '')));
    list.forEach((p, i) => {
      const art = call.cards[i].querySelector('.art');
      art.innerHTML = o.side === 'offense' ? (p.formation && p.kind !== 'punt' && p.kind !== 'fieldGoal' ? offenseArt(p, p.kind === 'pass' ? o.receivers : {}) : `<div class="sp">${p.kind === 'punt' ? '🦶' : p.kind === 'fieldGoal' ? GOALPOST : p.kind === 'kneel' ? '⏱' : '⏹'}</div>`) : defenseArt(p);
    });
    callEl.replaceChildren(
      el('div', { class: 'chead' },
        el('div', { class: 'csit' }, el('b', {}, o.side === 'offense' ? 'Offense' : 'Defense'), el('span', {}, o.situation), o.last ? el('small', { class: 'clast' }, `Last play: ${o.last}`) : null),
        el('div', { class: 'seg' }, ...Object.keys(groups).map((k) => el('button', { class: k === call.tab ? 'on' : '', onClick: () => { call.tab = k; call.focus = 0; renderCall(); } }, names[k] ?? k))),
        el('button', { class: 'pill', disabled: !o.timeouts, onClick: () => { o.onTimeout(); o.timeouts--; renderCall(); } }, `Timeout (${o.timeouts})`)),
      el('div', { class: 'cgrid' }, ...call.cards),
      el('div', { class: 'cfoot' }, dev.device === 'pad' ? `Left stick: choose · ${L('south')}: call it · ${L('west')} / ${L('east')}: change the tab`
        : dev.device === 'touch' || matchMedia('(pointer: coarse)').matches ? 'Tap a play'
        : 'Click a play, or arrows to choose · Space or Enter: call it · R / E: change the tab'));
  }
  const mark = () => call.cards.forEach((c, i) => c.classList.toggle('focus', i === call.focus));
  function pick(p) { h.onClick?.(); call.opts.onPick(p); }

  // ———————————————————— the in-game pieces
  const teamBlock = (t, pts, has, tos) => [
    el('i', { class: 'bcol', style: `background:${t.colors[0]}` }),
    el('span', { class: 'babbr' }, t.abbr, has ? el('i', { class: 'poss' }, '◆') : null),
    el('b', { class: 'bpts' }, String(pts)),
    el('span', { class: 'tos' }, ...[0, 1, 2].map((k) => el('i', { class: k < tos ? 'on' : '' }))),
  ];

  const ui = {
    go, render,
    get page() { return nav.page; },
    get callOpen() { return !callEl.hidden; },
    get modalOpen() { return !screen.hidden; },
    refresh() { if (nav.page) render(); },
    hud(on) { scorebug.hidden = !on; pauseBtn.hidden = !on; hint.hidden = !on || !S().settings.hints || !hint.textContent; ticker.hidden = !on; },
    scorebug(s) {
      bug.away.replaceChildren(...teamBlock(s.away, s.score[1], s.ball === 1, s.timeouts[1]));
      bug.home.replaceChildren(...teamBlock(s.home, s.score[0], s.ball === 0, s.timeouts[0]));
      bug.clock.textContent = `${s.quarter} ${s.clock}`;
      bug.down.textContent = s.down;
    },
    banner(text, kind = 'info') {
      banner.textContent = text; banner.className = `banner show ${kind}`;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { banner.className = `banner ${kind}`; }, kind === 'big' ? 1900 : 1500);
    },
    ticker(text) { ticker.textContent = text; ticker.classList.remove('flash'); void ticker.offsetWidth; ticker.classList.add('flash'); },
    hint(text) { hint.textContent = text; hint.hidden = !text || !S().settings.hints || scorebug.hidden; },
    meter(m) {
      meter.hidden = !m;
      if (!m) return;
      meter.querySelector('.mfill').style.width = `${Math.round(m.power * 100)}%`;
      meter.querySelector('.maim').style.left = `${50 + m.aim * 45}%`;
      meter.classList.toggle('ready', m.state === 'ready');
    },
    /** Over-the-head markers: [{ id, x, y, kind: 'me' | 'target', label, turbo }] in field yards. */
    markers(list) {
      const have = new Map([...markers.children].map((m) => [m.dataset.id, m]));
      const keep = new Set();
      for (const m of list) {
        const key = `${m.kind}:${m.id}`;
        keep.add(key);
        let e = have.get(key);
        if (!e) {
          e = el('div', { class: `mk ${m.kind}`, 'data-id': key }, m.kind === 'target' ? el('b', {}, m.label) : el('i', { class: 'turbo' }, el('i')));
          markers.append(e);
        }
        const p = project(m.x, m.y, m.kind === 'target' ? 2.4 : 2.15);
        if (!p) { e.hidden = true; continue; }
        e.hidden = false;
        e.style.transform = `translate(${p[0]}px, ${p[1]}px)`;
        if (m.kind === 'me') e.querySelector('.turbo > i').style.width = `${Math.round((m.turbo ?? 1) * 100)}%`;
      }
      for (const [k, e] of have) if (!keep.has(k)) e.remove();
    },
    touch(list) {
      const show = isTouch && list !== null && !scorebug.hidden;
      touchEl.hidden = !show;
      if (!show) return;
      const key = list.map((b) => b.name + b.label).join();
      if (buttons.dataset.key === key) return;
      buttons.dataset.key = key;
      buttons.replaceChildren(...list.map((b) => el('button', { class: `tb${b.label.length <= 1 ? ' num' : ''}`, onPointerdown: (e) => { e.preventDefault(); h.onPress(b.name); } }, b.label)));
    },
    showCall, hideCall() { callEl.hidden = true; ticker.style.visibility = ''; },
    /** The menus from a controller or the arrow keys (menunav.js). */
    menu,
    /** What the player is using ('keyboard', 'pad', 'touch'; the pad's family): the buttons on screen are named for it. */
    setDevice(device, family) {
      if (dev.device === device && dev.family === family) return;
      dev.device = device; dev.family = family;
      if (!callEl.hidden) renderCall();
      if (nav.page === 'help') render();
      if (device === 'pad' && nav.page) menu.show();
    },
    /** The play-call screen from the controls: move the focus (dx, dy), pick, or change the tab. */
    callNav(dx, dy) {
      if (callEl.hidden) return;
      const cols = Math.max(1, Math.round(callEl.querySelector('.cgrid').clientWidth / 230));
      call.focus = Math.max(0, Math.min(call.cards.length - 1, call.focus + dx + dy * cols));
      mark();
      call.cards[call.focus]?.scrollIntoView({ block: 'nearest' });
    },
    callTab(step) {
      if (callEl.hidden) return;
      const keys = Object.keys(callGroups(call.opts));
      call.tab = keys[(keys.indexOf(call.tab) + step + keys.length) % keys.length];
      call.focus = 0; renderCall();
    },
    callPick() {
      if (callEl.hidden) return;
      const list = callGroups(call.opts)[call.tab] ?? [];
      if (list[call.focus]) pick(list[call.focus]);
    },
    toast(text) {
      const t = el('div', { class: 'toast' }, text);
      toasts.append(t);
      setTimeout(() => t.classList.add('out'), 3200);
      setTimeout(() => t.remove(), 3800);
    },
    setMuted(m) { muteBtn.classList.toggle('muted', m); },
  };
  ui.hud(false);
  return ui;
}
