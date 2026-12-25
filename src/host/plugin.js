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

/**
 * Mount the wallpaper routes. The browser half reads state, uploads a custom
 * image, follows the static Windows desktop wallpaper, selects the dedicated
 * Wallpaper Engine sync mode, serves a stored image, or deletes the background.
 * @param ctx - plugin context providing webServer.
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

  const routes = [
    {
      kind: 'exact',
      path: STATE_PATH,
      handler: createStateHandler({ enqueue }),
      label: 'state route',
    },
    {
      kind: 'exact',
      path: IMAGE_PATH,
      handler: createImageHandler({ enqueue }),
      label: 'image route',
    },
    {
      kind: 'exact',
      path: DESKTOP_PATH,
      handler: createDesktopFollowHandler({ enqueue }),
      label: 'desktop follow route',
    },
    {
      kind: 'exact',
      path: WALLPAPER_ENGINE_PATH,
      handler: createWallpaperEngineFollowHandler({ enqueue }),
      label: 'wallpaper engine follow route',
    },
    {
      kind: 'exact',
      path: WALLPAPER_ENGINE_INVENTORY_PATH,
      handler: createWallpaperEngineInventoryHandler(),
      label: 'wallpaper engine inventory route',
    },
    {
      kind: 'prefix',
      path: WALLPAPER_ENGINE_ASSETS_PATH.slice(0, -1),
      handler: wallpaperEngineAssetsHandler,
      label: 'wallpaper engine assets route',
    },
    {
      kind: 'exact',
      path: WALLPAPER_ENGINE_VENDOR_PATH,
      handler: wallpaperEngineVendorHandler,
      label: 'wallpaper engine renderer asset route',
    },
    {
      kind: 'exact',
      path: DESKTOP_IMAGE_PATH,
      handler: desktopImageHandler,
      label: 'desktop image route',
    },
    {
      kind: 'exact',
      path: EVENTS_PATH,
      handler: createEventsHandler({ eventStreams }),
      label: 'desktop wallpaper events route',
    },
    {
      kind: 'exact',
      path: APPEARANCE_PATH,
      handler: createAppearanceHandler({ enqueue }),
      label: 'appearance route',
    },
  ];

  for (const route of routes) {
    ctx.effect(
      () =>
        ctx.webServer.register({
          kind: route.kind,
          path: route.path,
          auth: 'required',
          handler: route.handler,
        }),
      `background-skin: ${route.label}`,
    );
  }
}
