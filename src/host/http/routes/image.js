import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

import { imagePath } from '../../config.js';
import { detectMime, displayName, isAnimatedImage } from '../../media/imageFormat.js';
import { publicImage } from '../../media/metadata.js';
import { buildState } from '../../state.js';
import { readAppearance } from '../../storage/appearance.js';
import { removeAllBackgrounds, saveCustomImage } from '../../storage/customImage.js';
import { readMeta } from '../../storage/records.js';
import { readImageBody } from '../bodies.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

async function readImageBodyOrRespond(req, res) {
  try {
    return await readImageBody(req);
  } catch (error) {
    if (error.code !== 'too-large') {
      throw error;
    }
    req.resume();
    sendJson(res, 413, { code: 'too-large' });
    return null;
  }
}

async function sendStoredImage(req, res) {
  const meta = await readMeta();
  if (meta === null) {
    sendJson(res, 404, { code: 'no-image' });
    return;
  }
  const requestedVersion = new URL(String(req.url), 'http://localhost').searchParams.get('v');
  if (requestedVersion !== null && requestedVersion !== meta.version) {
    sendJson(res, 404, { code: 'no-image' });
    return;
  }
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- stats metadata-derived path confined to plugin storage
  const info = await stat(imagePath(meta));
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
  await pipeline(createReadStream(imagePath(meta)), res);
}

function invalidImageResponse(body) {
  if (body.length === 0) {
    return [400, { code: 'empty-image' }];
  }
  const mime = detectMime(body);
  if (mime === null) {
    return [415, { code: 'unsupported-format' }];
  }
  if (isAnimatedImage(body, mime)) {
    return [415, { code: 'animated-image' }];
  }
  return [mime, null];
}

async function saveUploadedImage(req, res, enqueue) {
  const body = await readImageBodyOrRespond(req, res);
  if (body === null) {
    return;
  }
  const [mime, problem] = invalidImageResponse(body);
  if (problem !== null) {
    sendJson(res, mime, problem);
    return;
  }
  const requestedName = new URL(String(req.url), 'http://localhost').searchParams.get('name');
  const saved = await enqueue(() =>
    saveCustomImage({
      body,
      mime,
      name: displayName(requestedName, mime),
    }),
  );
  sendJson(res, 200, {
    mode: 'custom',
    image: publicImage(saved, 'custom'),
    ...(await readAppearance()),
  });
}

async function deleteImage(res, enqueue) {
  const state = await enqueue(async () => {
    await removeAllBackgrounds();
    return buildState();
  });
  sendJson(res, 200, state);
}

function sendImageFailure(res, method) {
  if (!res.headersSent) {
    sendJson(res, 500, { code: method === 'DELETE' ? 'delete-failed' : 'save-failed' });
  } else if (!res.writableEnded) {
    res.end();
  }
}

async function dispatchImageRequest(method, req, res, enqueue) {
  switch (method) {
    case 'GET':
    case 'HEAD': {
      await sendStoredImage(req, res);
      return;
    }
    case 'PUT': {
      await saveUploadedImage(req, res, enqueue);
      return;
    }
    case 'DELETE': {
      await deleteImage(res, enqueue);
      return;
    }
    default: {
      sendMethodNotAllowed(res, 'GET, HEAD, PUT, DELETE');
    }
  }
}

export function createImageHandler({ enqueue }) {
  return async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    const { method } = req;
    try {
      await dispatchImageRequest(method, req, res, enqueue);
    } catch {
      sendImageFailure(res, method);
    }
  };
}
