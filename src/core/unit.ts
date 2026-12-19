/**
 * `--am-unit`: the length of one of the phone's pt in the Now Playing
 * controls (`<am-icon-button>`, `<am-progress>`, `<am-song-info>`,
 * `<am-cover>`). It is 1px by default, the phone's size. Set it once on a
 * container and every control inside scales with it, for example
 * `--am-unit: calc(100cqw / 338)` on a column that is as wide as the phone's
 * 338 pt progress bar.
 *
 * It is registered as a `<length>`, so it is computed where it is set (a
 * container query unit resolves against that element's containers) and
 * reaches the controls' shadow trees as plain px.
 */
export const UNIT = 'var(--am-unit, 1px)';

/** `v` pt of the phone, scaled by `--am-unit`. */
export const pt = (v: number) => `calc(${v} * ${UNIT})`;

let registered = false;
export function registerUnit(): void {
  if (registered) return;
  registered = true;
  try {
    if (typeof CSS !== 'undefined' && typeof CSS.registerProperty === 'function') {
      CSS.registerProperty({ name: '--am-unit', syntax: '<length>', inherits: true, initialValue: '1px' });
    }
  } catch {
    // Already registered by the page (or by another copy of this package).
  }
}
