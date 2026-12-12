/**
 * Keyboard and hold-pad throttle.
 *
 * The key and the pad are binary, so time-under-hold stands in for pedal travel.
 * The rise spends its first third in a partial-throttle band — a short tap lands
 * around 15–40% instead of jumping to wide open — then smoothsteps the rest of
 * the way to 100% over about three quarters of a second. Lift-off is a straight
 * decay, about a third of a second from wide open, so closing feels crisp
 * without a step back to zero.
 *
 * The slider does not use this. It writes a throttle position directly, and a
 * dyno pull never reads it: the sweep holds each point at the load the player set.
 */

/** Seconds of hold from closed to wide open. */
export const THROTTLE_RISE_S = 0.75;

/** Same curve, held with Shift: still featherable, just quicker to wide open. */
export const THROTTLE_RISE_SHIFT_S = 0.42;

/** Seconds to close from wide open after the key or the pad is released. */
export const THROTTLE_FALL_S = 0.30;

/** Share of the rise spent crossing the feather band, and where that band ends (0..1). */
const FEATHER_TIME = 0.34;
const FEATHER_THROTTLE = 0.40;

const THROTTLE_CODES = new Set(['Space', 'ArrowUp', 'KeyW']);

/**
 * @param {number} progress 0..1, fraction of the rise elapsed
 * @returns {number} throttle fraction 0..1
 */
export function throttleRiseShape(progress) {
  const t = Math.min(1, Math.max(0, progress));
  if (t <= FEATHER_TIME) {
    const u = t / FEATHER_TIME;
    // Ease-out inside the feather band: the first instants are gentle, and a
    // tap of roughly 80–250 ms still lands between about 15% and 40%.
    return FEATHER_THROTTLE * (1 - (1 - u) ** 1.35);
  }
  const u = (t - FEATHER_TIME) / (1 - FEATHER_TIME);
  const s = u * u * (3 - 2 * u);
  return FEATHER_THROTTLE + (1 - FEATHER_THROTTLE) * s;
}

/**
 * Close from `current` percent. A full opening reaches 0 in `fallS` seconds;
 * a partial opening closes in proportion, so a feathered tip lifts off quickly.
 *
 * @param {number} current percent, 0..100
 * @param {number} dt seconds
 * @param {number} [fallS]
 * @returns {number} percent, never negative
 */
export function throttleFall(current, dt, fallS = THROTTLE_FALL_S) {
  if (!(current > 0) || !(dt > 0)) return Math.max(0, current || 0);
  const next = current - (100 / fallS) * dt;
  return next <= 0 ? 0 : next;
}

/**
 * One step of a hold or a lift-off.
 *
 * Progress is the fraction of the rise elapsed, not the throttle itself, so
 * pressing Shift mid-hold speeds the rest of the travel without jumping the
 * pedal. Output while held runs from `origin` (where the hold began, so a
 * latched slider position keeps climbing) up to 100 along {@link throttleRiseShape}.
 *
 * @param {{holding: boolean, shift?: boolean, progress: number, origin: number, current: number}} state
 * @param {number} dt seconds
 * @returns {{progress: number, current: number}}
 */
export function stepThrottlePedal(state, dt) {
  if (state.holding) {
    const riseS = state.shift ? THROTTLE_RISE_SHIFT_S : THROTTLE_RISE_S;
    const progress = Math.min(1, state.progress + dt / riseS);
    const current = state.origin + (100 - state.origin) * throttleRiseShape(progress);
    return { progress, current };
  }
  return { progress: 0, current: throttleFall(state.current, dt) };
}

/**
 * Space, Up, and W open the throttle. Shift is not a throttle key; it only
 * shortens the rise while one of those is held.
 *
 * @param {KeyboardEvent|{code?: string, key?: string}} e
 * @returns {boolean}
 */
export function isThrottleKey(e) {
  if (!e) return false;
  if (e.code && THROTTLE_CODES.has(e.code)) return true;
  return e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W';
}

/**
 * Keys the throttle must leave alone: typing, the calibration grid's arrows,
 * buttons (Space activates them), the 3-D table, sliders, and the command palette.
 *
 * @param {KeyboardEvent|{
 *   key?: string, code?: string,
 *   metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean,
 *   target?: EventTarget|null
 * }} e
 * @param {{paletteOpen?: boolean, appView?: string}} [ctx]
 * @returns {boolean} true when this keystroke is not a throttle input
 */
export function throttleKeyIgnored(e, { paletteOpen = false, appView = 'app' } = {}) {
  if (appView !== 'app' || paletteOpen) return true;
  if (e.metaKey || e.ctrlKey || e.altKey) return true;
  const el = /** @type {HTMLElement|null} */ (e.target);
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS') return true;
  if (el.isContentEditable) return true;
  // The calibration grid owns the arrow keys, and a slider owns them too.
  if (el.closest?.('[data-testid="tuning-grid"]')) return true;
  if (el.getAttribute?.('role') === 'slider' || el.closest?.('[role="slider"]')) return true;
  // Space and Enter activate a focused button. W and Up still rev.
  const activates = tag === 'BUTTON' || tag === 'A' || el.getAttribute?.('role') === 'button';
  if (activates && (e.key === ' ' || e.key === 'Enter' || e.code === 'Space')) return true;
  return false;
}
