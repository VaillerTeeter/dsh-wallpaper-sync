import { buildState } from '../../state.js';
import { ignoreFailure } from '../../storage/atomic.js';
import { removeDesktopSnapshot } from '../../storage/desktopSnapshot.js';
import { setFollowMode } from '../../storage/preferences.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

function applyFollowMode(enqueue, mode, enabled) {
  return enqueue(async () => {
    await setFollowMode(mode, enabled);
    if (!enabled) {
      await ignoreFailure(removeDesktopSnapshot());
    }
    return buildState();
  });
}

async function dispatchFollowRequest(req, res, enqueue, mode) {
  const { method } = req;
  if (method === 'PUT') {
    sendJson(res, 200, await applyFollowMode(enqueue, mode, true));
    return;
  }
  if (method === 'DELETE') {
    sendJson(res, 200, await applyFollowMode(enqueue, mode, false));
    return;
  }
  sendMethodNotAllowed(res, 'PUT, DELETE');
}

function sendFollowFailure(res, method) {
  if (!res.headersSent) {
    sendJson(res, 500, { code: method === 'DELETE' ? 'delete-failed' : 'save-failed' });
  } else if (!res.writableEnded) {
    res.end();
  }
}

function createFollowHandler({ enqueue, mode }) {
  return async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    try {
      await dispatchFollowRequest(req, res, enqueue, mode);
    } catch {
      sendFollowFailure(res, req.method);
    }
  };
}

export function createDesktopFollowHandler({ enqueue }) {
  return createFollowHandler({ enqueue, mode: 'desktop' });
}

export function createWallpaperEngineFollowHandler({ enqueue }) {
  return createFollowHandler({ enqueue, mode: 'wallpaper-engine' });
}
