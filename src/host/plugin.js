/**
 * Host half of the Background image bundle.
 *
 * Keeps an optional custom wallpaper and two follow modes in this computer's
 * DSH storage: following the Windows desktop wallpaper, or syncing the active
 * Wallpaper Engine item. Wallpaper Engine scenes, videos and web walls are
 * rendered from read-only local copies in the browser; Windows' own static
 * transcoded wallpaper is the fallback while loading or when unavailable. No
 * other plugin state or configuration is touched.
 */
import {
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
} from '../shared/endpoints.js';

import { createAppearanceHandler } from './http/routes/appearance.js';
import { desktopImageHandler } from './http/routes/desktopImage.js';
import { createEventsHandler } from './http/routes/events.js';
import {
  createDesktopFollowHandler,
  createWallpaperEngineFollowHandler,
} from './http/routes/follow.js';
import { createImageHandler } from './http/routes/image.js';
import { createStateHandler } from './http/routes/state.js';
import { wallpaperEngineAssetsHandler } from './http/routes/wallpaperEngineAssets.js';
import { createWallpaperEngineInventoryHandler } from './http/routes/wallpaperEngineInventory.js';
import { wallpaperEngineVendorHandler } from './http/routes/wallpaperEngineRenderer.js';
import { createQueue } from './storage/atomic.js';

export const inject = ['webServer'];

function route(kind, path, handler, label) {
  return { kind, path, handler, label };
}

function createRoutes(enqueue, eventStreams) {
  return [
    route('exact', STATE_PATH, createStateHandler({ enqueue }), 'state route'),
    route('exact', IMAGE_PATH, createImageHandler({ enqueue }), 'image route'),
    route('exact', DESKTOP_PATH, createDesktopFollowHandler({ enqueue }), 'desktop follow route'),
    route(
      'exact',
      WALLPAPER_ENGINE_PATH,
      createWallpaperEngineFollowHandler({ enqueue }),
      'wallpaper engine follow route',
    ),
    route(
      'exact',
      WALLPAPER_ENGINE_INVENTORY_PATH,
      createWallpaperEngineInventoryHandler(),
      'wallpaper engine inventory route',
    ),
    route(
      'prefix',
      WALLPAPER_ENGINE_ASSETS_PATH.slice(0, -1),
      wallpaperEngineAssetsHandler,
      'wallpaper engine assets route',
    ),
    route(
      'exact',
      WALLPAPER_ENGINE_VENDOR_PATH,
      wallpaperEngineVendorHandler,
      'wallpaper engine renderer asset route',
    ),
    route('exact', DESKTOP_IMAGE_PATH, desktopImageHandler, 'desktop image route'),
    route(
      'exact',
      EVENTS_PATH,
      createEventsHandler({ eventStreams }),
      'desktop wallpaper events route',
    ),
    route('exact', APPEARANCE_PATH, createAppearanceHandler({ enqueue }), 'appearance route'),
  ];
}

function registerRoutes(ctx, routes) {
  for (const entry of routes) {
    ctx.effect(
      () =>
        ctx.webServer.register({
          kind: entry.kind,
          path: entry.path,
          auth: 'required',
          handler: entry.handler,
        }),
      `background-skin: ${entry.label}`,
    );
  }
}

/**
 * Mount the wallpaper routes. The browser half reads state, uploads a custom
 * image, follows the static Windows desktop wallpaper, selects the dedicated
 * Wallpaper Engine sync mode, serves a stored image, or deletes the background.
 * @param {object} ctx - Plugin context providing webServer.
 */
export function apply(ctx) {
  const enqueue = createQueue();
  const eventStreams = new Set();

  function closeEventStreams() {
    for (const close of eventStreams) {
      close();
    }
    eventStreams.clear();
  }

  ctx.effect(() => closeEventStreams, 'background-skin: close desktop wallpaper streams');

  registerRoutes(ctx, createRoutes(enqueue, eventStreams));
}
