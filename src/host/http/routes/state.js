import { buildState } from '../../state.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

export function createStateHandler({ enqueue }) {
  const stateHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET');
      return;
    }
    try {
      const state = await enqueue(buildState);
      sendJson(res, 200, state);
    } catch (error) {
      console.error('[background-skin] could not read state:', error);
      sendJson(res, 500, { code: 'read-failed' });
    }
  };
  return stateHandler;
}
