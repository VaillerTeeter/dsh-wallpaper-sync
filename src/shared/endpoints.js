/** HTTP routes shared by the Host handlers and the browser client. */
export const API_PREFIX = '/api/background-skin';
export const STATE_PATH = `${API_PREFIX}/state`;
export const IMAGE_PATH = `${API_PREFIX}/image`;
export const DESKTOP_PATH = `${API_PREFIX}/desktop`;
export const WALLPAPER_ENGINE_PATH = `${API_PREFIX}/wallpaper-engine`;
export const WALLPAPER_ENGINE_ASSETS_PATH = `${API_PREFIX}/wallpaper-engine/assets/`;
export const WALLPAPER_ENGINE_VENDOR_PATH = `${API_PREFIX}/wallpaper-engine/webwallgl.js`;
export const WALLPAPER_ENGINE_INVENTORY_PATH = `${API_PREFIX}/wallpaper-engine/inventory`;
export const DESKTOP_IMAGE_PATH = `${API_PREFIX}/desktop-image`;
export const EVENTS_PATH = `${API_PREFIX}/events`;
export const APPEARANCE_PATH = `${API_PREFIX}/appearance`;

export const endpointApi = Object.fromEntries([
  ['API_PREFIX', API_PREFIX],
  ['APPEARANCE_PATH', APPEARANCE_PATH],
  ['DESKTOP_IMAGE_PATH', DESKTOP_IMAGE_PATH],
  ['DESKTOP_PATH', DESKTOP_PATH],
  ['EVENTS_PATH', EVENTS_PATH],
  ['IMAGE_PATH', IMAGE_PATH],
  ['STATE_PATH', STATE_PATH],
  ['WALLPAPER_ENGINE_ASSETS_PATH', WALLPAPER_ENGINE_ASSETS_PATH],
  ['WALLPAPER_ENGINE_INVENTORY_PATH', WALLPAPER_ENGINE_INVENTORY_PATH],
  ['WALLPAPER_ENGINE_PATH', WALLPAPER_ENGINE_PATH],
  ['WALLPAPER_ENGINE_VENDOR_PATH', WALLPAPER_ENGINE_VENDOR_PATH],
]);
