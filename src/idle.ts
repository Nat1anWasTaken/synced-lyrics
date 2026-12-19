/**
 * Idle detection for a full-screen player, as Apple Music does it on desktop:
 * after a few seconds without the pointer moving, or as soon as the pointer
 * leaves the player or the window loses focus, the controls fade away and the
 * artwork and song name settle into the middle of their column.
 *
 * `watchIdle` only decides *when* the player is idle. It sets the `idle`
 * attribute on the element (and calls `onChange`), and your CSS decides what
 * hides and what moves, for example:
 *
 * ```css
 * .player[idle] .controls { opacity: 0; visibility: hidden; }
 * ```
 */

export interface IdleOptions {
  /** Milliseconds without pointer movement or a key press before going idle. Default 3000. */
  timeout?: number;
  /** Attribute toggled on the element while idle. Default `"idle"`; `null` sets none. */
  attribute?: string | null;
  /** Called whenever the idle state changes. */
  onChange?: (idle: boolean) => void;
}

/** What `watchIdle` returns: the current state, a way to wake it up, and a way to stop watching. */
export interface IdleWatcher {
  readonly idle: boolean;
  /** Treat this moment as activity (shows the controls and restarts the timer). */
  wake(): void;
  /** Stop listening and clear the attribute. */
  stop(): void;
}

export function watchIdle(element: HTMLElement, options: IdleOptions = {}): IdleWatcher {
  const timeout = options.timeout ?? 3000;
  const attribute = options.attribute === undefined ? 'idle' : options.attribute;
  let idle = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // While a button or the progress bar is held (a scrub), the player never goes idle.
  let held = false;
  let inside = false;

  const set = (next: boolean) => {
    if (next === idle) return;
    idle = next;
    if (attribute) element.toggleAttribute(attribute, idle);
    options.onChange?.(idle);
  };
  const arm = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!held) timer = setTimeout(() => set(true), timeout);
  };
  const wake = () => {
    set(false);
    arm();
  };
  // Keyboard focus inside the player keeps the controls visible, so a focused button never vanishes.
  const focusedInside = () => element.matches(':focus-within') && element.querySelector(':focus-visible') !== null;
  const sleep = () => {
    if (held || focusedInside()) return;
    clearTimeout(timer);
    timer = undefined;
    set(true);
  };

  const onMove = (e: PointerEvent) => {
    // Touch has no hover: a tap wakes the player through pointerdown instead.
    if (e.pointerType === 'touch') return;
    inside = true;
    wake();
  };
  const onDown = () => {
    held = true;
    wake();
  };
  const onUp = () => {
    if (!held) return;
    held = false;
    if (inside) arm();
    else sleep();
  };
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    inside = false;
    sleep();
  };
  const onKey = () => wake();
  const onBlur = () => sleep();
  const onFocus = () => {
    if (inside) wake();
  };
  const onVisibility = () => {
    if (document.hidden) sleep();
  };

  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointerleave', onLeave);
  element.addEventListener('keydown', onKey);
  element.addEventListener('focusin', onKey);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  addEventListener('blur', onBlur);
  addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibility);

  // Start awake, so the controls are seen at first, and go idle after the timeout like any other pause.
  arm();

  return {
    get idle() {
      return idle;
    },
    wake,
    stop() {
      clearTimeout(timer);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointerleave', onLeave);
      element.removeEventListener('keydown', onKey);
      element.removeEventListener('focusin', onKey);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      removeEventListener('blur', onBlur);
      removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      if (attribute) element.removeAttribute(attribute);
      idle = false;
    },
  };
}
