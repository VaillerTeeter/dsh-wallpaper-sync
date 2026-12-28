import { getWallpaperEngineInventory } from '../../../wpe/inventory.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

async function handleWallpaperEngineInventory(req, res, peer) {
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
  } catch {
    sendJson(res, 500, { code: 'inventory-failed' });
  }
}

export function createWallpaperEngineInventoryHandler() {
  return handleWallpaperEngineInventory;
}
