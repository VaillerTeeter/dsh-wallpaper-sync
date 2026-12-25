import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { discoverWallpaperEngine } from './discovery.js';
import { resolveProjectById } from './projects.js';
import { fail } from './respond.js';

const JAVASCRIPT_MIME = 'text/javascript; charset=utf-8';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.htm', 'text/html; charset=utf-8'],
  ['.xhtml', 'application/xhtml+xml; charset=utf-8'],
  ['.js', JAVASCRIPT_MIME],
  ['.mjs', JAVASCRIPT_MIME],
  ['.cjs', JAVASCRIPT_MIME],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.xml', 'application/xml; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.bmp', 'image/bmp'],
  ['.ico', 'image/x-icon'],
  ['.avif', 'image/avif'],
  ['.mp4', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mkv', 'video/x-matroska'],
  ['.mov', 'video/quicktime'],
  ['.m4v', 'video/mp4'],
  ['.mp3', 'audio/mpeg'],
  ['.ogg', 'audio/ogg'],
  ['.wav', 'audio/wav'],
  ['.m4a', 'audio/mp4'],
  ['.flac', 'audio/flac'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
  ['.wasm', 'application/wasm'],
  ['.glb', 'model/gltf-binary'],
  ['.gltf', 'model/gltf+json'],
  ['.pkg', 'application/octet-stream'],
]);

function suffixRange(text, size) {
  const suffix = Number(text);
  if (!Number.isSafeInteger(suffix) || suffix <= 0) {
    return null;
  }
  return { start: Math.max(0, size - suffix), end: size - 1 };
}

function explicitRange(startText, endText, size) {
  const start = Number(startText);
  const end = endText === '' ? size - 1 : Number(endText);
  if (!Number.isSafeInteger(start) || start >= size || !Number.isSafeInteger(end) || start > end) {
    return null;
  }
  return { start, end: Math.min(end, size - 1) };
}

function parseByteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(value).trim());
  if (!match || (match[1] === '' && match[2] === '')) {
    return null;
  }
  if (match[1] === '') {
    return suffixRange(match[2], size);
  }
  return explicitRange(match[1], match[2], size);
}

function decodeSegments(encodedRest) {
  try {
    return encodedRest.split('/').map((part) => decodeURIComponent(part));
  } catch {
    return null;
  }
}

function isUnsafeSegment(part) {
  return (
    part === '' ||
    part === '.' ||
    part === '..' ||
    part.includes('/') ||
    part.includes('\\') ||
    part.includes('\0')
  );
}

async function resolveAsset(encodedRest, env) {
  const segments = decodeSegments(encodedRest);
  if (!segments || segments.length < 2 || segments.some((part) => isUnsafeSegment(part))) {
    return { error: [400, 'Bad path'] };
  }
  const [id, ...relativeParts] = segments;
  const discovery = await discoverWallpaperEngine({ env });
  const dir = await resolveProjectById(id, discovery);
  if (!dir) {
    return { error: [404, 'Wallpaper not found'] };
  }
  const candidate = path.resolve(dir, ...relativeParts);
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- realpath-validates the project root and candidate before serving
    const [realRoot, realTarget] = await Promise.all([realpath(dir), realpath(candidate)]);
    if (!realTarget.startsWith(realRoot + path.sep)) {
      return { error: [403, 'Forbidden'] };
    }
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- stats the realpath-verified asset inside the project root
    const info = await stat(realTarget);
    if (!info.isFile()) {
      return { error: [404, 'Not found'] };
    }
    return { info, realTarget };
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return { error: [404, 'Not found'] };
    }
    return { error: [500, 'Asset read failed'] };
  }
}

function baseAssetHeaders(type) {
  const headers = {
    'content-type': type,
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'cross-origin-resource-policy': 'cross-origin',
    'x-content-type-options': 'nosniff',
  };
  // Workshop assets are executable third-party content. Even when opened
  // directly as a top-level same-origin URL (outside WebWallGL's iframe),
  // HTML and SVG must not receive the owner's DSH origin or APIs.
  if (type.startsWith('text/html') || type === 'application/xhtml+xml') {
    headers['content-security-policy'] = 'sandbox allow-scripts';
  } else if (type === 'image/svg+xml') {
    headers['content-security-policy'] = 'sandbox';
  }
  return headers;
}

function selectedRange(req, res, size, headers) {
  const { range } = req.headers;
  if (!range || size === 0) {
    return { start: 0, end: size - 1, status: 200 };
  }
  const parsed = parseByteRange(range, size);
  if (parsed === null) {
    res.writeHead(416, {
      'content-range': `bytes */${size}`,
      'cache-control': 'no-store',
    });
    res.end();
    return null;
  }
  headers['content-range'] = `bytes ${parsed.start}-${parsed.end}/${size}`;
  return { ...parsed, status: 206 };
}

function streamAsset(req, res, realTarget, info) {
  const ext = path.extname(realTarget).toLowerCase();
  const headers = baseAssetHeaders(MIME.get(ext) || 'application/octet-stream');
  const range = selectedRange(req, res, info.size, headers);
  if (range === null) {
    return;
  }
  headers['content-length'] = String(info.size === 0 ? 0 : range.end - range.start + 1);
  res.writeHead(range.status, headers);
  if (req.method === 'HEAD' || info.size === 0) {
    res.end();
    return;
  }
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- streams the realpath-verified asset inside the project root
  const stream = createReadStream(realTarget, { start: range.start, end: range.end });
  stream.on('error', () => {
    if (!res.destroyed) {
      res.destroy();
    }
  });
  stream.pipe(res);
}

/**
 * Serve one file from a discovered WPE project. Paths are resolved through
 * realpath so a symlink cannot escape the project root. HTML/SVG get an extra
 * CSP sandbox because workshop assets are executable third-party content.
 * @param {object} req - Incoming HTTP request.
 * @param {object} res - Outgoing HTTP response.
 * @param {string} encodedRest - URL-encoded relative asset path.
 * @param {object} env - Environment variables used for WPE discovery.
 */
export async function serveWallpaperEngineAsset(req, res, encodedRest, env = process.env) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    fail(res, 405, 'Method not allowed');
    return;
  }
  const result = await resolveAsset(encodedRest, env);
  if (result.error) {
    fail(res, ...result.error);
    return;
  }
  streamAsset(req, res, result.realTarget, result.info);
}
