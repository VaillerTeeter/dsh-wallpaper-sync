import { normalizeAppearance } from './appearance.js';
import { normalizeEngine } from './engine.js';
import { normalizeImage } from './image.js';

const BUSY_PHASES = new Set(['saving', 'clearing', 'following', 'unfollowing']);
const UNSUPPORTED_ERROR_CODES = new Set(['unsupported-format', 'empty-image', 'invalid-image']);

function parseImage(payload) {
  if (payload.image === null || payload.image === undefined) {
    return null;
  }
  const image = normalizeImage(payload.image);
  if (image === null) {
    const error = new Error('Background image payload was malformed');
    error.code = 'bad-response';
    throw error;
  }
  return image;
}

function normalizeMode(mode, image) {
  if (mode !== 'desktop' && mode !== 'wallpaper-engine' && mode !== 'custom' && mode !== 'none') {
    return image === null ? 'none' : 'custom';
  }
  if (mode === 'none' && image !== null) {
    return 'custom';
  }
  return mode;
}

/**
 * Parse one state payload from /state or a mutation response.
 * @param {object} payload - Parsed state payload.
 * @returns {object} Normalized state fields.
 */
export function parsePayload(payload) {
  const image = parseImage(payload);
  const mode = normalizeMode(payload.mode, image);
  return {
    mode,
    image,
    engine: normalizeEngine(payload.engine),
    ...normalizeAppearance(payload),
  };
}

export function isBusyPhase(phase) {
  return BUSY_PHASES.has(phase);
}

export function errorKey(error, fallback) {
  const code = error && typeof error === 'object' ? error.code : undefined;
  if (code === 'too-large') {
    return 'tooLarge';
  }
  if (code === 'animated-image') {
    return 'animated';
  }
  if (UNSUPPORTED_ERROR_CODES.has(code)) {
    return 'unsupported';
  }
  return fallback;
}
