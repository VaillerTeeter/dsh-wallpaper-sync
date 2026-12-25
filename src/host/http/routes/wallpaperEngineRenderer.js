import { serveWebWallGl } from '../../../wpe/renderer.js';
import { isOwner, sendJson } from '../respond.js';

export async function wallpaperEngineVendorHandler(req, res, peer) {
  if (!isOwner(peer)) {
    sendJson(res, 403, { code: 'forbidden' });
    return;
  }
  await serveWebWallGl(req, res);
}
