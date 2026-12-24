import { ACCEPTED_IMAGE_TYPES } from '../shared/limits.js';

export {
  APPEARANCE_PATH,
  DESKTOP_IMAGE_PATH,
  DESKTOP_PATH,
  EVENTS_PATH,
  IMAGE_PATH,
  STATE_PATH,
  WALLPAPER_ENGINE_ASSETS_PATH,
  WALLPAPER_ENGINE_PATH,
  WALLPAPER_ENGINE_VENDOR_PATH as WALLPAPER_ENGINE_RENDERER_PATH,
} from '../shared/endpoints.js';
export {
  DEFAULT_ACRYLIC,
  DEFAULT_APPEARANCE,
  DEFAULT_FADE,
  DEFAULT_OPACITY,
  MAX_FADE,
  MAX_OPACITY,
  MIN_FADE,
  MIN_OPACITY,
} from '../shared/appearance.js';
export { MAX_IMAGE_BYTES } from '../shared/limits.js';

export const PLUGIN_ID = '@local/background-skin';
export const NS = 'backgroundSkin';
export const DESKTOP_POLL_MS = 1000;
/** The in-scope surrounding bars and right sidebar are this many points more solid. */
export const REGION_OPACITY_OFFSET = 10;
export const ACRYLIC_FILTER = 'blur(24px) saturate(1.25)';
// Sticky table headers need a nearly solid tint so scrolling rows do not
// show through their small labels.
export const DATA_VIEW_HEAD_ALPHA = 0.94;
// Each assistant reply gets its own translucent reading card so its text
// palette stays readable while the wallpaper still shows between messages.
export const CHAT_MESSAGE_ALPHA = 0.62;
export const ACCEPTED_TYPES = new Set(ACCEPTED_IMAGE_TYPES);
export const THEME_SOURCE = '@local/background-skin';
export const WALLPAPER_ENGINE_RENDERER_REVISION = '3.4.0-dsh-quiet.1';
