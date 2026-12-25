import { isValidFade, isValidOpacity } from '../../../shared/appearance.js';
import { buildState } from '../../state.js';
import { writeAppearance } from '../../storage/appearance.js';
import { readSmallJsonBody } from '../bodies.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

async function readAppearanceBody(req, res) {
  try {
    return await readSmallJsonBody(req);
  } catch (error) {
    if (error.code !== 'too-large') {
      throw error;
    }
    req.resume();
    sendJson(res, 413, { code: 'too-large' });
    return null;
  }
}

function parseAppearance(source) {
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !isValidOpacity(parsed.opacity) ||
    !isValidFade(parsed.fade) ||
    typeof parsed.acrylic !== 'boolean'
  ) {
    return null;
  }
  return { opacity: parsed.opacity, fade: parsed.fade, acrylic: parsed.acrylic };
}

export function createAppearanceHandler({ enqueue }) {
  return async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'PUT') {
      sendMethodNotAllowed(res, 'PUT');
      return;
    }
    try {
      const source = await readAppearanceBody(req, res);
      if (source === null) {
        return;
      }
      const appearance = parseAppearance(source);
      if (appearance === null) {
        sendJson(res, 400, { code: 'invalid-appearance' });
        return;
      }
      const state = await enqueue(async () => {
        await writeAppearance(appearance);
        return buildState();
      });
      sendJson(res, 200, state);
    } catch {
      if (!res.headersSent) {
        sendJson(res, 500, { code: 'save-failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
}
