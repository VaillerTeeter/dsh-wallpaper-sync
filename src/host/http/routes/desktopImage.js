import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

import { desktopImagePath } from '../../config.js';
import { readDesktopMeta } from '../../storage/records.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

export async function desktopImageHandler(req, res, peer) {
  if (!isOwner(peer)) {
    sendJson(res, 403, { code: 'forbidden' });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendMethodNotAllowed(res, 'GET, HEAD');
    return;
  }
  try {
    const meta = await readDesktopMeta();
    if (meta === null) {
      sendJson(res, 404, { code: 'no-image' });
      return;
    }
    const requestedVersion = new URL(String(req.url), 'http://localhost').searchParams.get('v');
    if (requestedVersion !== null && requestedVersion !== meta.version) {
      sendJson(res, 404, { code: 'no-image' });
      return;
    }
    const info = await stat(desktopImagePath(meta));
    res.statusCode = 200;
    res.setHeader('content-type', meta.mime);
    res.setHeader('content-length', String(info.size));
    res.setHeader('cache-control', 'private, max-age=31536000, immutable');
    res.setHeader('x-content-type-options', 'nosniff');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    await pipeline(createReadStream(desktopImagePath(meta)), res);
  } catch (error) {
    console.error('[background-skin] desktop image request failed:', error);
    if (!res.headersSent) {
      sendJson(res, 500, { code: 'read-failed' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
