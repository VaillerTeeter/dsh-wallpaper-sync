import { WALLPAPER_ENGINE_ASSETS_PATH } from '../../../shared/endpoints.js';
import { serveWallpaperEngineAsset } from '../../../wpe/index.js';
import { isOwner, sendJson } from '../respond.js';

export async function wallpaperEngineAssetsHandler(req, res, peer) {
  if (!isOwner(peer)) {
    sendJson(res, 403, { code: 'forbidden' });
    return;
  }
  try {
    const { pathname } = new URL(String(req.url), 'http://localhost');
    let encodedRest;
    if (pathname.startsWith(WALLPAPER_ENGINE_ASSETS_PATH)) {
      encodedRest = pathname.slice(WALLPAPER_ENGINE_ASSETS_PATH.length);
    } else if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { code: 'not-found' });
      return;
    } else {
      // Prefix routes may hand the handler the already-stripped remainder.
      encodedRest = pathname.replace(/^\/+/, '');
    }
    await serveWallpaperEngineAsset(req, res, encodedRest);
  } catch (error) {
    console.error('[background-skin] wallpaper engine asset request failed:', error);
    if (!res.headersSent) {
      sendJson(res, 500, { code: 'asset-failed' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
