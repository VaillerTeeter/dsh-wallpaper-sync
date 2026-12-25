import { WALLPAPER_ENGINE_ASSETS_PATH } from '../../shared/endpoints.js';

function stringOr(value, fallback) {
  return typeof value === 'string' ? value : fallback;
}

function trustedUrl(value, baseUrl) {
  return typeof value === 'string' && value.startsWith(baseUrl) ? value : null;
}

function isEngineRecord(raw) {
  return (
    raw !== null &&
    raw !== undefined &&
    typeof raw === 'object' &&
    typeof raw.id === 'string' &&
    typeof raw.title === 'string' &&
    typeof raw.baseUrl === 'string' &&
    raw.baseUrl.startsWith(WALLPAPER_ENGINE_ASSETS_PATH)
  );
}

/**
 * Normalize the active WPE descriptor while only trusting URLs under its asset base.
 * @param {unknown} raw - Raw engine descriptor from the Host.
 * @returns {object | null} Normalized engine descriptor, or null when invalid.
 */
export function normalizeEngine(raw) {
  if (!isEngineRecord(raw)) {
    return null;
  }
  return {
    id: raw.id,
    title: raw.title,
    type: stringOr(raw.type, 'unknown'),
    category: stringOr(raw.category, 'wallpaper'),
    renderType: stringOr(raw.renderType, 'unknown'),
    live: raw.live === true,
    file: stringOr(raw.file, null),
    dependency: stringOr(raw.dependency, null),
    baseUrl: raw.baseUrl,
    previewUrl: trustedUrl(raw.previewUrl, raw.baseUrl),
    staticImageUrl: trustedUrl(raw.staticImageUrl, raw.baseUrl),
  };
}
