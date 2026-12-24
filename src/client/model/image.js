import { DESKTOP_IMAGE_PATH, IMAGE_PATH, WALLPAPER_ENGINE_ASSETS_PATH } from '../constants.js';

/**
 * Normalize the image descriptor returned by the Host; reject malformed versions.
 * @param raw
 */
export function normalizeImage(raw) {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  if (typeof raw.version !== 'string' || !/^[\da-z-]{8,80}$/.test(raw.version)) {
    return null;
  }
  const route = raw.kind === 'desktop' ? DESKTOP_IMAGE_PATH : IMAGE_PATH;
  const direct =
    raw.kind === 'wallpaper-engine' &&
    typeof raw.url === 'string' &&
    raw.url.startsWith(WALLPAPER_ENGINE_ASSETS_PATH);
  return {
    version: raw.version,
    url: direct ? raw.url : `${route}?v=${encodeURIComponent(raw.version)}`,
    mime: typeof raw.mime === 'string' ? raw.mime : '',
    name: typeof raw.name === 'string' ? raw.name : '',
    bytes: typeof raw.bytes === 'number' && Number.isFinite(raw.bytes) ? raw.bytes : 0,
  };
}
