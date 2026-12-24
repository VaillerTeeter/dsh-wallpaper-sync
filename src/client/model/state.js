import { normalizeAppearance } from './appearance.js';
import { normalizeEngine } from './engine.js';
import { normalizeImage } from './image.js';

/**
 * Parse one state payload from /state or a mutation response.
 * @param payload
 */
export function parsePayload(payload) {
  let image = null;
  if (payload.image !== null && payload.image !== undefined) {
    image = normalizeImage(payload.image);
    if (image === null) {
      const error = new Error('Background image payload was malformed');
      error.code = 'bad-response';
      throw error;
    }
  }
  let { mode } = payload;
  if (mode !== 'desktop' && mode !== 'wallpaper-engine' && mode !== 'custom' && mode !== 'none') {
    mode = image === null ? 'none' : 'custom';
  }
  if (mode === 'none' && image !== null) {
    mode = 'custom';
  }
  return {
    mode,
    image,
    engine: normalizeEngine(payload.engine),
    ...normalizeAppearance(payload),
  };
}

export function isBusyPhase(phase) {
  return (
    phase === 'saving' || phase === 'clearing' || phase === 'following' || phase === 'unfollowing'
  );
}

export function errorKey(error, fallback) {
  const code = error && typeof error === 'object' ? error.code : undefined;
  if (code === 'too-large') {
    return 'tooLarge';
  }
  if (code === 'animated-image') {
    return 'animated';
  }
  if (code === 'unsupported-format' || code === 'empty-image' || code === 'invalid-image') {
    return 'unsupported';
  }
  return fallback;
}
