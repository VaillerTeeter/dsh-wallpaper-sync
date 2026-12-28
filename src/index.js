/**
Host entry for the Background image bundle.

Route paths and appearance constants remain re-exported for callers that
imported them from the old single-file entry.
*/
import { apply as applyPlugin, inject as pluginInject } from './host/plugin.js';
import { appearanceApi } from './shared/appearance.js';
import { API_PREFIX as apiPrefixValue, endpointApi } from './shared/endpoints.js';
import { limitsApi } from './shared/limits.js';

export function apply(ctx) {
  return applyPlugin(ctx);
}

export const inject = [...pluginInject];

/**
@public
*/
export const {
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
} = appearanceApi;

/**
@public
*/
export const {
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
} = endpointApi;
export const API_PREFIX = String(apiPrefixValue);

/**
@public
*/
export const { ACCEPTED_IMAGE_TYPES, MAX_DESKTOP_BYTES, MAX_IMAGE_BYTES } = limitsApi;
