import { WALLPAPER_ENGINE_ASSETS_PATH } from '../constants.js';

/**
 * Normalize the active WPE descriptor while only trusting URLs under its asset base.
 * @param raw
 */
export function normalizeEngine(raw) {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (
    typeof raw !== 'object' ||
    typeof raw.id !== 'string' ||
    typeof raw.title !== 'string' ||
    typeof raw.baseUrl !== 'string' ||
    !raw.baseUrl.startsWith(WALLPAPER_ENGINE_ASSETS_PATH)
  ) {
    return null;
  }
  const url = (value) =>
    typeof value === 'string' && value.startsWith(raw.baseUrl) ? value : null;
  return {
    id: raw.id,
    title: raw.title,
    type: typeof raw.type === 'string' ? raw.type : 'unknown',
    category: typeof raw.category === 'string' ? raw.category : 'wallpaper',
    renderType: typeof raw.renderType === 'string' ? raw.renderType : 'unknown',
    live: raw.live === true,
    file: typeof raw.file === 'string' ? raw.file : null,
    dependency: typeof raw.dependency === 'string' ? raw.dependency : null,
    baseUrl: raw.baseUrl,
    previewUrl: url(raw.previewUrl),
    staticImageUrl: url(raw.staticImageUrl),
  };
}
