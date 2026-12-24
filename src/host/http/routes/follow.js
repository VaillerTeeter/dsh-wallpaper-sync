import { buildState } from '../../state.js';
import { removeDesktopSnapshot } from '../../storage/desktop-snapshot.js';
import { setFollowMode } from '../../storage/preferences.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

function createFollowHandler({ enqueue, mode, label }) {
  return async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    const method = req.method;
    try {
      if (method === 'PUT') {
        const state = await enqueue(async () => {
          await setFollowMode(mode, true);
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }
      if (method === 'DELETE') {
        const state = await enqueue(async () => {
          await setFollowMode(mode, false);
          await removeDesktopSnapshot().catch(() => {});
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }
      sendMethodNotAllowed(res, 'PUT, DELETE');
    } catch (error) {
      console.error(`[background-skin] ${label} ${method} request failed:`, error);
      if (!res.headersSent) {
        sendJson(res, 500, { code: method === 'DELETE' ? 'delete-failed' : 'save-failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
}

export function createDesktopFollowHandler({ enqueue }) {
  return createFollowHandler({ enqueue, mode: 'desktop', label: 'desktop' });
}

export function createWallpaperEngineFollowHandler({ enqueue }) {
  return createFollowHandler({ enqueue, mode: 'wallpaper-engine', label: 'wallpaper engine' });
}
