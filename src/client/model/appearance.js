import {
  DEFAULT_ACRYLIC,
  DEFAULT_FADE,
  DEFAULT_OPACITY,
  MAX_FADE,
  MAX_OPACITY,
  MIN_FADE,
  MIN_OPACITY,
} from '../../shared/appearance.js';

/**
 * Coerce an appearance payload into valid integer/boolean values.
 * @param {unknown} source - Raw appearance payload from state or an API response.
 * @returns {{ opacity: number, fade: number, acrylic: boolean }} Normalized appearance values.
 */
export function normalizeAppearance(source) {
  const payload = source !== null && typeof source === 'object' ? source : {};
  return {
    opacity:
      Number.isInteger(payload.opacity) &&
      payload.opacity >= MIN_OPACITY &&
      payload.opacity <= MAX_OPACITY
        ? payload.opacity
        : DEFAULT_OPACITY,
    fade:
      Number.isInteger(payload.fade) && payload.fade >= MIN_FADE && payload.fade <= MAX_FADE
        ? payload.fade
        : DEFAULT_FADE,
    acrylic: typeof payload.acrylic === 'boolean' ? payload.acrylic : DEFAULT_ACRYLIC,
  };
}
