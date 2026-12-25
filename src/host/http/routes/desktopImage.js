import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

import { desktopImagePath } from '../../config.js';
import { readDesktopMeta } from '../../storage/records.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

function isAllowedMethod(method) {
  return method === 'GET' || method === 'HEAD';
}

function hasFreshVersion(req, meta) {
  const requestedVersion = new URL(String(req.url), 'http://localhost').searchParams.get('v');
  return requestedVersion === null || requestedVersion === meta.version;
}

export async function desktopImageHandler(req, res, peer) {
  if (!isOwner(peer)) {
    sendJson(res, 403, { code: 'forbidden' });
    return;
  }
  if (!isAllowedMethod(req.method)) {
    sendMethodNotAllowed(res, 'GET, HEAD');
    return;
  }
  try {
    const meta = await readDesktopMeta();
    if (meta === null || !hasFreshVersion(req, meta)) {
      sendJson(res, 404, { code: 'no-image' });
      return;
    }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads metadata-derived path confined to plugin storage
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
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- streams metadata-derived path confined to plugin storage
    await pipeline(createReadStream(desktopImagePath(meta)), res);
  } catch {
    if (!res.headersSent) {
      sendJson(res, 500, { code: 'read-failed' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
