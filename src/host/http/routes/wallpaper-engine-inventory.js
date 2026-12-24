import { getWallpaperEngineInventory } from '../../../wpe/index.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

export function createWallpaperEngineInventoryHandler() {
  return async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET');
      return;
    }
    try {
      const inventory = await getWallpaperEngineInventory();
      sendJson(res, 200, inventory);
    } catch (error) {
      console.error('[background-skin] wallpaper engine inventory failed:', error);
      sendJson(res, 500, { code: 'inventory-failed' });
    }
  };
}
