/**
 * Host entry for the Background image bundle.
 *
 * Route paths and appearance constants remain re-exported for callers that
 * imported them from the old single-file entry.
 */
export { apply, inject } from './host/plugin.js';
export {
  API_PREFIX,
  APPEARANCE_PATH,
  DESKTOP_IMAGE_PATH,
  DESKTOP_PATH,
  EVENTS_PATH,
  IMAGE_PATH,
  STATE_PATH,
  WALLPAPER_ENGINE_ASSETS_PATH,
  WALLPAPER_ENGINE_INVENTORY_PATH,
  WALLPAPER_ENGINE_PATH,
  WALLPAPER_ENGINE_VENDOR_PATH,
} from './shared/endpoints.js';
export {
  DEFAULT_ACRYLIC,
  DEFAULT_APPEARANCE,
  DEFAULT_FADE,
  DEFAULT_OPACITY,
  MAX_FADE,
  MAX_OPACITY,
  MIN_FADE,
  MIN_OPACITY,
  appearanceEquals,
  defaultAppearance,
  isValidFade,
  isValidOpacity,
  pickAppearance,
} from './shared/appearance.js';
export { ACCEPTED_IMAGE_TYPES, MAX_DESKTOP_BYTES, MAX_IMAGE_BYTES } from './shared/limits.js';
