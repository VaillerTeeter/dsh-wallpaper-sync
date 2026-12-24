import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { discoverWallpaperEngine } from './discovery.js';
import { resolveProjectById } from './projects.js';
import { fail } from './respond.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.pkg': 'application/octet-stream',
};

/**
 * Serve one file from a discovered WPE project. Paths are resolved through
 * realpath so a symlink cannot escape the project root. HTML/SVG get an extra
 * CSP sandbox because workshop assets are executable third-party content.
 * @param req
 * @param res
 * @param encodedRest
 * @param env
 */
export async function serveWallpaperEngineAsset(req, res, encodedRest, env = process.env) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    fail(res, 405, 'Method not allowed');
    return;
  }
  let segments;
  try {
    segments = encodedRest.split('/').map((part) => decodeURIComponent(part));
  } catch {
    fail(res, 400, 'Bad path');
    return;
  }
  if (
    segments.length < 2 ||
    segments.some(
      (part) =>
        part === '' ||
        part === '.' ||
        part === '..' ||
        part.includes('/') ||
        part.includes('\\') ||
        part.includes('\0'),
    )
  ) {
    fail(res, 400, 'Bad path');
    return;
  }
  const [id, ...relativeParts] = segments;
  const discovery = await discoverWallpaperEngine({ env });
  const dir = await resolveProjectById(id, discovery);
  if (!dir) {
    fail(res, 404, 'Wallpaper not found');
    return;
  }
  const candidate = path.resolve(dir, ...relativeParts);
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(dir), realpath(candidate)]);
    if (!realTarget.startsWith(realRoot + path.sep)) {
      fail(res, 403, 'Forbidden');
      return;
    }
    const info = await stat(realTarget);
    if (!info.isFile()) {
      fail(res, 404, 'Not found');
      return;
    }
    const ext = path.extname(realTarget).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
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
    let start = 0;
    let end = info.size - 1;
    let status = 200;
    const { range } = req.headers;
    if (range && info.size > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      let valid = Boolean(match) && !(match[1] === '' && match[2] === '');
      if (valid) {
        if (match[1] === '') {
          const suffix = Number(match[2]);
          valid = Number.isSafeInteger(suffix) && suffix > 0;
          start = Math.max(0, info.size - suffix);
        } else {
          start = Number(match[1]);
          end = match[2] === '' ? info.size - 1 : Number(match[2]);
          valid =
            Number.isSafeInteger(start) &&
            Number.isSafeInteger(end) &&
            start <= end &&
            start < info.size;
          if (end >= info.size) {
            end = info.size - 1;
          }
        }
      }
      if (!valid) {
        res.writeHead(416, {
          'content-range': `bytes */${info.size}`,
          'cache-control': 'no-store',
        });
        res.end();
        return;
      }
      status = 206;
      headers['content-range'] = `bytes ${start}-${end}/${info.size}`;
    }
    headers['content-length'] = String(info.size === 0 ? 0 : end - start + 1);
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || info.size === 0) {
      res.end();
      return;
    }
    const stream = createReadStream(realTarget, { start, end });
    stream.on('error', () => {
      if (!res.destroyed) {
        res.destroy();
      }
    });
    stream.pipe(res);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      fail(res, 404, 'Not found');
      return;
    }
    fail(res, 500, 'Asset read failed');
  }
}
