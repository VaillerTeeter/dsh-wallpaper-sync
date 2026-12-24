import { isValidFade, isValidOpacity } from '../../../shared/appearance.js';
import { buildState } from '../../state.js';
import { writeAppearance } from '../../storage/appearance.js';
import { readSmallJsonBody } from '../bodies.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

export function createAppearanceHandler({ enqueue }) {
  const appearanceHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'PUT') {
      sendMethodNotAllowed(res, 'PUT');
      return;
    }
    try {
      let source;
      try {
        source = await readSmallJsonBody(req);
      } catch (error) {
        if (error.code === 'too-large') {
          req.resume();
          sendJson(res, 413, { code: 'too-large' });
          return;
        }
        throw error;
      }
      let parsed;
      try {
        parsed = JSON.parse(source);
      } catch {
        sendJson(res, 400, { code: 'invalid-appearance' });
        return;
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
        || !isValidOpacity(parsed.opacity) || !isValidFade(parsed.fade)
        || typeof parsed.acrylic !== 'boolean') {
        sendJson(res, 400, { code: 'invalid-appearance' });
        return;
      }
      const appearance = { opacity: parsed.opacity, fade: parsed.fade, acrylic: parsed.acrylic };
      const state = await enqueue(async () => {
        await writeAppearance(appearance);
        return buildState();
      });
      sendJson(res, 200, state);
    } catch (error) {
      console.error('[background-skin] appearance update failed:', error);
      if (!res.headersSent) {
        sendJson(res, 500, { code: 'save-failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
  return appearanceHandler;
}
