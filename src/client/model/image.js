import {
  DESKTOP_IMAGE_PATH,
  IMAGE_PATH,
  WALLPAPER_ENGINE_ASSETS_PATH,
} from '../../shared/endpoints.js';

function stringOr(value, fallback) {
  return typeof value === 'string' ? value : fallback;
}

function hasValidVersion(raw) {
  return (
    raw !== null &&
    typeof raw === 'object' &&
    typeof raw.version === 'string' &&
    /^[\da-z-]{8,80}$/.test(raw.version)
  );
}

function hasTrustedUrl(raw) {
  return (
    raw.kind === 'wallpaper-engine' &&
    typeof raw.url === 'string' &&
    raw.url.startsWith(WALLPAPER_ENGINE_ASSETS_PATH)
  );
}

function byteCount(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Normalize the image descriptor returned by the Host; reject malformed versions.
 * @param {unknown} raw - Raw image descriptor from the Host.
 * @returns {object | null} Normalized image descriptor, or null when invalid.
 */
export function normalizeImage(raw) {
  if (!hasValidVersion(raw)) {
    return null;
  }
  const route = raw.kind === 'desktop' ? DESKTOP_IMAGE_PATH : IMAGE_PATH;
  const direct = hasTrustedUrl(raw);
  return {
    version: raw.version,
    url: direct ? raw.url : `${route}?v=${encodeURIComponent(raw.version)}`,
    mime: stringOr(raw.mime, ''),
    name: stringOr(raw.name, ''),
    bytes: byteCount(raw.bytes),
  };
}
