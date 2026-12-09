/**
 * The menus from a controller (and the arrow keys): a highlight on one control at a time, moved by the stick or the
 * d-pad to the nearest control that way on screen; the south button (A on an Xbox pad, ✕ on a PlayStation one) presses
 * it, the east button goes back. A slider under the highlight is moved by left and right instead.
 *
 * `root` is the element the menus are drawn in; `onBack` is called to go back when the page has no Back button of its
 * own (the pause menu: back to the game).
 */
const FOCUSABLE = 'button:not([disabled]), input[type=range], input[type=checkbox]';

export function createMenuNav(root, { onBack } = {}) {
  // `active`: the menus are being worked from the controller or the keys (not the mouse), so a new page opens with its
  // main button highlighted.
  let cur = null, active = false;

  const shown = (e) => {
    if (e.closest('[hidden]')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const all = () => [...root.querySelectorAll(FOCUSABLE)].filter(shown);
  const center = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  function set(e) {
    cur?.classList.remove('padfocus');
    cur = e ?? null;
    if (!cur) return;
    cur.classList.add('padfocus');
    cur.focus({ preventScroll: true });
    cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** The highlight on the page as it is now: where it was, or the page's main button, or its first control. */
  function ensure() {
    if (cur && root.contains(cur) && shown(cur)) return;
    const list = all();
    set(list.find((e) => e.classList.contains('go')) ?? list.find((e) => !e.classList.contains('back')) ?? list[0]);
  }

  // The mouse or a finger takes over: the highlight goes until the controller or the keys are used again.
  const drop = () => { cur?.classList.remove('padfocus'); cur = null; active = false; };
  root.addEventListener('pointerdown', drop);
  root.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) drop(); });

  return {
    /** Moves the highlight one step: `dx`, `dy` are −1, 0 or 1, y down the screen. */
    step(dx, dy) {
      active = true;
      if (!cur || !root.contains(cur) || !shown(cur)) { ensure(); return; }
      if (cur.type === 'range' && dx) {
        const step = +cur.step || 0.05;
        cur.value = String(Math.max(+cur.min, Math.min(+cur.max, +cur.value + dx * step)));
        cur.dispatchEvent(new Event('input', { bubbles: true }));
        cur.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const [ax, ay] = center(cur);
      let best = null, bestScore = Infinity;
      for (const e of all()) {
        if (e === cur) continue;
        const [x, y] = center(e), vx = x - ax, vy = y - ay;
        const along = vx * dx + vy * dy;
        if (along <= 4) continue;
        // Straight that way is better than off to the side.
        const across = Math.abs(dx ? vy : vx);
        const score = along + across * 2.5;
        if (score < bestScore) { bestScore = score; best = e; }
      }
      if (best) set(best);
    },
    /** Presses the highlighted control. */
    press() {
      active = true;
      if (!cur || !root.contains(cur) || !shown(cur)) { ensure(); return; }
      // Pages redraw when pressed: keep the highlight where it was, by its place in the page.
      const before = all().indexOf(cur);
      cur.click();
      if (!root.contains(cur)) { cur = null; const list = all(); set(list[Math.min(before, list.length - 1)]); }
    },
    /** Back: the page's own Back button, or `onBack`. */
    back() {
      active = true;
      const b = [...root.querySelectorAll('.back')].find(shown);
      if (b) { b.click(); cur = null; ensure(); } else onBack?.();
    },
    /** Shows the highlight (a page was opened from the controller or the keys). */
    show() { active = true; ensure(); },
    /** Whether the menus are being worked from the controller or the keys. */
    get active() { return active; },
    /** Forgets the highlight (a new page). */
    reset() { cur?.classList.remove('padfocus'); cur = null; },
  };
}
