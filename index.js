/**
 * Host half of the Background image bundle.
 *
 * Keeps an optional custom wallpaper and two follow modes in this computer's
 * DSH storage: following the Windows desktop wallpaper, or syncing the active
 * Wallpaper Engine item. Wallpaper Engine scenes, videos and web walls are
 * rendered from read-only local copies in the browser; Windows' own static
 * transcoded wallpaper is the fallback while loading or when unavailable. No
 * other plugin state or configuration is touched.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, watch } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import {
  getActiveWallpaper,
  getWallpaperEngineInventory,
  serveWallpaperEngineAsset,
  serveWebWallGl,
} from './wpe.js';

/** Server routes consumed by client.js. */
export const STATE_PATH = '/api/background-skin/state';
export const IMAGE_PATH = '/api/background-skin/image';
export const DESKTOP_PATH = '/api/background-skin/desktop';
export const WALLPAPER_ENGINE_PATH = '/api/background-skin/wallpaper-engine';
export const WALLPAPER_ENGINE_ASSETS_PATH = '/api/background-skin/wallpaper-engine/assets/';
export const WALLPAPER_ENGINE_VENDOR_PATH = '/api/background-skin/wallpaper-engine/webwallgl.js';
export const WALLPAPER_ENGINE_INVENTORY_PATH = '/api/background-skin/wallpaper-engine/inventory';
export const DESKTOP_IMAGE_PATH = '/api/background-skin/desktop-image';
export const EVENTS_PATH = '/api/background-skin/events';
export const APPEARANCE_PATH = '/api/background-skin/appearance';

/** Keep in sync with MAX_IMAGE_BYTES in client.js. */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_DESKTOP_BYTES = 50 * 1024 * 1024;
const SSE_FALLBACK_MS = 2000;

/** Keep in sync with the appearance constants in client.js. */
export const MIN_OPACITY = 10;
export const MAX_OPACITY = 100;
export const DEFAULT_OPACITY = 70;
export const MIN_FADE = 0;
export const MAX_FADE = 100;
export const DEFAULT_FADE = 40;
export const DEFAULT_ACRYLIC = true;

export const inject = ['webServer'];

const MIME_EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};
const VERSION_PATTERN = /^[a-z0-9-]{8,80}$/;
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/;

function storageDirectory() {
  const home = process.env.DSH_HOME || path.join(homedir(), '.dsh');
  return path.join(home, 'storages', 'background-skin');
}

function statePath() {
  return path.join(storageDirectory(), 'state.json');
}

function preferencePath() {
  return path.join(storageDirectory(), 'preference.json');
}

function appearancePath() {
  return path.join(storageDirectory(), 'appearance.json');
}

function desktopMetaPath() {
  return path.join(storageDirectory(), 'desktop.json');
}

function imagePath(meta) {
  return path.join(storageDirectory(), `wallpaper-${meta.version}.${MIME_EXTENSIONS[meta.mime]}`);
}

function desktopImagePath(meta) {
  return path.join(storageDirectory(), `desktop-wallpaper-${meta.version}.${MIME_EXTENSIONS[meta.mime]}`);
}

/**
 * Windows stores what it currently paints as the desktop wallpaper here. The
 * same file updates when Windows or Wallpaper Engine changes the static
 * wallpaper, and needs no process or registry access.
 */
function desktopSourcePath() {
  if (process.platform !== 'win32') return null;
  const appData = process.env.APPDATA || path.join(homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(JSON.stringify(payload));
}

function sendMethodNotAllowed(res, allow) {
  res.setHeader('allow', allow);
  sendJson(res, 405, { code: 'method-not-allowed' });
}

function isOwner(peer) {
  return peer?.principal?.kind === 'owner';
}

function publicImage(meta, kind = 'custom') {
  const route = kind === 'desktop' ? DESKTOP_IMAGE_PATH : IMAGE_PATH;
  return {
    kind,
    version: meta.version,
    url: `${route}?v=${encodeURIComponent(meta.version)}`,
    mime: meta.mime,
    name: meta.name,
    bytes: meta.bytes,
    updatedAt: meta.updatedAt,
  };
}

function normalizeMeta(value, maxBytes = MAX_IMAGE_BYTES) {
  if (value === null || typeof value !== 'object') return null;
  const { version, mime, name, bytes, updatedAt } = value;
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) return null;
  if (typeof mime !== 'string' || MIME_EXTENSIONS[mime] === undefined) return null;
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > maxBytes) return null;
  return {
    version,
    mime,
    name: typeof name === 'string' ? name.slice(0, 160) : '',
    bytes,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : '',
  };
}

function normalizeDesktopMeta(value) {
  const base = normalizeMeta(value, MAX_DESKTOP_BYTES);
  if (base === null) return null;
  if (typeof value.fingerprint !== 'string' || !FINGERPRINT_PATTERN.test(value.fingerprint)) return null;
  if (typeof value.sourceMtimeMs !== 'number' || !Number.isFinite(value.sourceMtimeMs)) return null;
  if (!Number.isSafeInteger(value.sourceSize) || value.sourceSize <= 0 || value.sourceSize > MAX_DESKTOP_BYTES) return null;
  return {
    ...base,
    fingerprint: value.fingerprint,
    sourceMtimeMs: value.sourceMtimeMs,
    sourceSize: value.sourceSize,
  };
}

async function readStoredMeta(metaFile, resolveImage, maxBytes, parseMeta) {
  let source;
  try {
    source = await readFile(metaFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  const meta = parseMeta(parsed, maxBytes);
  if (meta === null) return null;
  let info;
  try {
    info = await stat(resolveImage(meta));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!info.isFile() || info.size <= 0 || info.size > maxBytes) return null;
  return { ...meta, bytes: info.size };
}

function readMeta() {
  return readStoredMeta(statePath(), imagePath, MAX_IMAGE_BYTES, normalizeMeta);
}

function readDesktopMeta() {
  return readStoredMeta(desktopMetaPath(), desktopImagePath, MAX_DESKTOP_BYTES, normalizeDesktopMeta);
}

function detectMime(buffer) {
  if (buffer.length >= 8
    && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

function isAnimatedPng(buffer) {
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    const next = offset + 12 + length;
    if (next <= offset || next > buffer.length) return false;
    offset = next;
  }
  return false;
}

function isAnimatedWebp(buffer) {
  if (buffer.length >= 21 && buffer.toString('ascii', 12, 16) === 'VP8X' && (buffer[20] & 0x02) !== 0) {
    return true;
  }
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString('ascii', offset, offset + 4);
    if (fourcc === 'ANIM' || fourcc === 'ANMF') return true;
    const size = buffer.readUInt32LE(4 + offset);
    const next = offset + 8 + size + (size & 1);
    if (next <= offset || next > buffer.length) break;
    offset = next;
  }
  return false;
}

function isAnimatedImage(buffer, mime) {
  if (mime === 'image/png') return isAnimatedPng(buffer);
  if (mime === 'image/webp') return isAnimatedWebp(buffer);
  return false;
}

async function readImageBody(req) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) {
    const error = new Error('Image is too large');
    error.code = 'too-large';
    throw error;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_IMAGE_BYTES) {
      const error = new Error('Image is too large');
      error.code = 'too-large';
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

async function readSmallJsonBody(req) {
  const limit = 4096;
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    const error = new Error('Request body is too large');
    error.code = 'too-large';
    throw error;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) {
      const error = new Error('Request body is too large');
      error.code = 'too-large';
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

function displayName(input, mime) {
  const fallback = `background.${MIME_EXTENSIONS[mime]}`;
  if (typeof input !== 'string') return fallback;
  const base = input.split(/[\\/]/).pop() || '';
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 160);
  return clean || fallback;
}

function makeVersion() {
  return `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
}

function createQueue() {
  let tail = Promise.resolve();
  return (task) => {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };
}

async function writeAtomic(target, data) {
  const temporary = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let written = false;
  try {
    await writeFile(temporary, data, { flag: 'wx' });
    written = true;
    await rename(temporary, target);
  } catch (error) {
    if (written && (error.code === 'EPERM' || error.code === 'EACCES' || error.code === 'EEXIST')) {
      await rm(target, { force: true });
      await rename(temporary, target);
    } else {
      throw error;
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

async function readPreferenceMode() {
  let source;
  try {
    source = await readFile(preferencePath(), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  try {
    const preference = JSON.parse(source);
    if (preference !== null && typeof preference === 'object' && preference.schema === 1
      && (preference.mode === 'desktop' || preference.mode === 'wallpaper-engine')) {
      return preference.mode;
    }
  } catch {
    // A malformed preference behaves like no preference.
  }
  return null;
}

async function writePreferenceMode(mode) {
  if (mode === null) {
    await rm(preferencePath(), { force: true });
    return;
  }
  await mkdir(storageDirectory(), { recursive: true });
  await writeAtomic(preferencePath(), JSON.stringify({ schema: 1, mode }));
}

async function setFollowDesktop(enabled) {
  if (enabled) {
    await writePreferenceMode('desktop');
  } else if (await readPreferenceMode() === 'desktop') {
    await writePreferenceMode(null);
  }
}

async function setFollowWallpaperEngine(enabled) {
  if (enabled) {
    await writePreferenceMode('wallpaper-engine');
  } else if (await readPreferenceMode() === 'wallpaper-engine') {
    await writePreferenceMode(null);
  }
}

function isValidOpacity(value) {
  return Number.isInteger(value) && value >= MIN_OPACITY && value <= MAX_OPACITY;
}

function isValidFade(value) {
  return Number.isInteger(value) && value >= MIN_FADE && value <= MAX_FADE;
}

function defaultAppearance() {
  return { opacity: DEFAULT_OPACITY, fade: DEFAULT_FADE, acrylic: DEFAULT_ACRYLIC };
}

async function readAppearance() {
  let source;
  try {
    source = await readFile(appearancePath(), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return defaultAppearance();
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return defaultAppearance();
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return defaultAppearance();
  let opacity = DEFAULT_OPACITY;
  if (isValidOpacity(parsed.opacity)) {
    opacity = parsed.opacity;
  } else if (Number.isInteger(parsed.transparency) && parsed.transparency >= 10 && parsed.transparency <= 70) {
    // v1.4 and earlier called this "transparency" and used the opposite direction.
    opacity = 100 - parsed.transparency;
  }
  return {
    opacity,
    fade: isValidFade(parsed.fade) ? parsed.fade : DEFAULT_FADE,
    acrylic: typeof parsed.acrylic === 'boolean' ? parsed.acrylic : DEFAULT_ACRYLIC,
  };
}

async function writeAppearance(appearance) {
  await mkdir(storageDirectory(), { recursive: true });
  await writeAtomic(appearancePath(), JSON.stringify({
    schema: 2,
    opacity: appearance.opacity,
    fade: appearance.fade,
    acrylic: appearance.acrylic,
  }));
}

async function readDesktopSource() {
  const source = desktopSourcePath();
  if (source === null) return null;
  let before;
  try {
    before = await stat(source);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!before.isFile() || before.size <= 0 || before.size > MAX_DESKTOP_BYTES) return null;
  let bytes;
  try {
    bytes = await readFile(source);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (bytes.length === 0 || bytes.length > MAX_DESKTOP_BYTES) return null;
  let after;
  try {
    after = await stat(source);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  // Windows was rewriting the wallpaper while it was read; retry on the next poll.
  if (after.mtimeMs !== before.mtimeMs || after.size !== before.size) return null;
  return {
    bytes,
    mtimeMs: after.mtimeMs,
    size: after.size,
    fingerprint: createHash('sha256').update(bytes).digest('hex'),
  };
}

/**
 * Keep a versioned snapshot of the static desktop wallpaper. Polling is cheap
 * when nothing changed: only mtime and size are inspected, not the bytes.
 */
async function ensureDesktopSnapshot() {
  const existing = await readDesktopMeta();
  const source = desktopSourcePath();
  if (source === null) return existing;
  let info;
  try {
    info = await stat(source);
  } catch (error) {
    if (error.code === 'ENOENT') return existing;
    throw error;
  }
  if (existing !== null && existing.sourceMtimeMs === info.mtimeMs && existing.sourceSize === info.size) {
    return existing;
  }
  const data = await readDesktopSource();
  if (data === null) return existing;
  if (existing !== null && existing.fingerprint === data.fingerprint) {
    const updated = {
      schema: 1,
      version: existing.version,
      mime: existing.mime,
      bytes: existing.bytes,
      name: existing.name,
      updatedAt: existing.updatedAt,
      fingerprint: data.fingerprint,
      sourceMtimeMs: data.mtimeMs,
      sourceSize: data.size,
    };
    await writeAtomic(desktopMetaPath(), JSON.stringify(updated));
    return { ...existing, sourceMtimeMs: data.mtimeMs, sourceSize: data.size };
  }
  const mime = detectMime(data.bytes);
  if (mime === null) return existing;
  const meta = {
    schema: 1,
    version: makeVersion(),
    mime,
    bytes: data.bytes.length,
    name: 'Windows desktop wallpaper',
    updatedAt: new Date().toISOString(),
    fingerprint: data.fingerprint,
    sourceMtimeMs: data.mtimeMs,
    sourceSize: data.size,
  };
  await mkdir(storageDirectory(), { recursive: true });
  const destination = desktopImagePath(meta);
  await writeAtomic(destination, data.bytes);
  try {
    await writeAtomic(desktopMetaPath(), JSON.stringify(meta));
  } catch (error) {
    await rm(destination, { force: true }).catch(() => {});
    throw error;
  }
  if (existing !== null && existing.version !== meta.version) {
    await rm(desktopImagePath(existing), { force: true }).catch(() => {});
  }
  return meta;
}

async function removeDesktopSnapshot() {
  let existing = null;
  try {
    existing = await readDesktopMeta();
  } catch {
    existing = null;
  }
  if (existing !== null) {
    await rm(desktopImagePath(existing), { force: true }).catch(() => {});
  }
  await rm(desktopMetaPath(), { force: true });
  let names;
  try {
    names = await readdir(storageDirectory());
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const name of names) {
    if (name.startsWith('desktop-wallpaper-')) {
      await rm(path.join(storageDirectory(), name), { force: true }).catch(() => {});
    }
  }
}

async function removeAllBackgrounds() {
  await rm(preferencePath(), { force: true });
  let previous = null;
  try {
    previous = await readMeta();
  } catch (error) {
    console.error('[background-skin] could not inspect the custom image during reset:', error);
  }
  await rm(statePath(), { force: true });
  if (previous !== null) {
    await rm(imagePath(previous), { force: true }).catch(() => {});
  }
  await removeDesktopSnapshot().catch(() => {});
}

async function buildState() {
  const appearance = await readAppearance();
  const preferred = await readPreferenceMode();
  if (preferred === 'wallpaper-engine') {
    const active = await getActiveWallpaper();
    const engine = active.engine;
    const engineImageVersion = engine === null ? null
      : `wpe-${createHash('sha256').update(String(engine.id)).digest('hex').slice(0, 20)}`;
    const meta = await ensureDesktopSnapshot();
    let image = meta === null ? null : publicImage(meta, 'desktop');
    if (engine !== null && engine.staticImageUrl !== null) {
      const extension = path.extname(engine.file || '').toLowerCase();
      const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp'
        : extension === '.gif' ? 'image/gif' : extension === '.avif' ? 'image/avif'
          : extension === '.bmp' ? 'image/bmp' : 'image/jpeg';
      image = {
        kind: 'wallpaper-engine',
        version: engineImageVersion,
        url: engine.staticImageUrl,
        mime,
        name: engine.title,
        bytes: 0,
      };
    } else if (image === null && engine !== null && engine.previewUrl !== null) {
      image = {
        kind: 'wallpaper-engine',
        version: `${engineImageVersion}-preview`,
        url: engine.previewUrl,
        mime: 'image/jpeg',
        name: engine.title,
        bytes: 0,
      };
    }
    return {
      mode: 'wallpaper-engine',
      image,
      engine,
      ...appearance,
    };
  }
  if (preferred === 'desktop') {
    const meta = await ensureDesktopSnapshot();
    return {
      mode: 'desktop',
      image: meta === null ? null : publicImage(meta, 'desktop'),
      engine: null,
      ...appearance,
    };
  }
  const meta = await readMeta();
  return {
    mode: meta === null ? 'none' : 'custom',
    image: meta === null ? null : publicImage(meta, 'custom'),
    engine: null,
    ...appearance,
  };
}

/**
 * Mount the wallpaper routes. The browser half reads state, uploads a custom
 * image, follows the static Windows desktop wallpaper, selects the dedicated
 * Wallpaper Engine sync mode, serves a stored image, or deletes the background.
 * @param ctx - plugin context providing webServer.
 */
export function apply(ctx) {
  const enqueue = createQueue();
  const eventStreams = new Set();

  ctx.effect(() => () => {
    for (const close of [...eventStreams]) close();
    eventStreams.clear();
  }, 'background-skin: close desktop wallpaper streams');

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

  const imageHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    const method = req.method;
    try {
      if (method === 'GET' || method === 'HEAD') {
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
        const info = await stat(imagePath(meta));
        res.statusCode = 200;
        res.setHeader('content-type', meta.mime);
        res.setHeader('content-length', String(info.size));
        res.setHeader('cache-control', 'private, max-age=31536000, immutable');
        res.setHeader('x-content-type-options', 'nosniff');
        if (method === 'HEAD') {
          res.end();
          return;
        }
        await pipeline(createReadStream(imagePath(meta)), res);
        return;
      }

      if (method === 'PUT') {
        let body;
        try {
          body = await readImageBody(req);
        } catch (error) {
          if (error.code === 'too-large') {
            req.resume();
            sendJson(res, 413, { code: 'too-large' });
            return;
          }
          throw error;
        }
        if (body.length === 0) {
          sendJson(res, 400, { code: 'empty-image' });
          return;
        }
        const mime = detectMime(body);
        if (mime === null) {
          sendJson(res, 415, { code: 'unsupported-format' });
          return;
        }
        if (isAnimatedImage(body, mime)) {
          sendJson(res, 415, { code: 'animated-image' });
          return;
        }
        const requestedName = new URL(String(req.url), 'http://localhost').searchParams.get('name');
        const saved = await enqueue(async () => {
          const previous = await readMeta();
          const meta = {
            schema: 1,
            version: makeVersion(),
            mime,
            bytes: body.length,
            name: displayName(requestedName, mime),
            updatedAt: new Date().toISOString(),
          };
          await mkdir(storageDirectory(), { recursive: true });
          const destination = imagePath(meta);
          await writeAtomic(destination, body);
          try {
            await writeAtomic(statePath(), JSON.stringify(meta));
          } catch (error) {
            await rm(destination, { force: true }).catch(() => {});
            throw error;
          }
          await rm(preferencePath(), { force: true });
          await removeDesktopSnapshot().catch(() => {});
          if (previous !== null && previous.version !== meta.version) {
            await rm(imagePath(previous), { force: true }).catch(() => {});
          }
          return meta;
        });
        sendJson(res, 200, {
          mode: 'custom',
          image: publicImage(saved, 'custom'),
          ...(await readAppearance()),
        });
        return;
      }

      if (method === 'DELETE') {
        const state = await enqueue(async () => {
          await removeAllBackgrounds();
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }

      sendMethodNotAllowed(res, 'GET, HEAD, PUT, DELETE');
    } catch (error) {
      console.error(`[background-skin] ${method} request failed:`, error);
      if (!res.headersSent) {
        sendJson(res, 500, { code: method === 'DELETE' ? 'delete-failed' : 'save-failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };

  const desktopHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    const method = req.method;
    try {
      if (method === 'PUT') {
        const state = await enqueue(async () => {
          await setFollowDesktop(true);
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }
      if (method === 'DELETE') {
        const state = await enqueue(async () => {
          await setFollowDesktop(false);
          await removeDesktopSnapshot().catch(() => {});
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }
      sendMethodNotAllowed(res, 'PUT, DELETE');
    } catch (error) {
      console.error(`[background-skin] desktop ${method} request failed:`, error);
      if (!res.headersSent) {
        sendJson(res, 500, { code: method === 'DELETE' ? 'delete-failed' : 'save-failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };

  const wallpaperEngineHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    const method = req.method;
    try {
      if (method === 'PUT') {
        const state = await enqueue(async () => {
          await setFollowWallpaperEngine(true);
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }
      if (method === 'DELETE') {
        const state = await enqueue(async () => {
          await setFollowWallpaperEngine(false);
          await removeDesktopSnapshot().catch(() => {});
          return buildState();
        });
        sendJson(res, 200, state);
        return;
      }
      sendMethodNotAllowed(res, 'PUT, DELETE');
    } catch (error) {
      console.error(`[background-skin] wallpaper engine ${method} request failed:`, error);
      if (!res.headersSent) {
        sendJson(res, 500, { code: method === 'DELETE' ? 'delete-failed' : 'save-failed' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };

  const wallpaperEngineInventoryHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET');
      return;
    }
    try {
      const inventory = await getWallpaperEngineInventory();
      sendJson(res, 200, inventory);
    } catch (error) {
      console.error('[background-skin] wallpaper engine inventory failed:', error);
      sendJson(res, 500, { code: 'inventory-failed' });
    }
  };

  const wallpaperEngineAssetsHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    try {
      const pathname = new URL(String(req.url), 'http://localhost').pathname;
      let encodedRest;
      if (pathname.startsWith(WALLPAPER_ENGINE_ASSETS_PATH)) {
        encodedRest = pathname.slice(WALLPAPER_ENGINE_ASSETS_PATH.length);
      } else if (!pathname.startsWith('/api/')) {
        // Prefix routes may hand the handler the already-stripped remainder.
        encodedRest = pathname.replace(/^\/+/, '');
      } else {
        sendJson(res, 404, { code: 'not-found' });
        return;
      }
      await serveWallpaperEngineAsset(req, res, encodedRest);
    } catch (error) {
      console.error('[background-skin] wallpaper engine asset request failed:', error);
      if (!res.headersSent) sendJson(res, 500, { code: 'asset-failed' });
      else if (!res.writableEnded) res.end();
    }
  };

  const wallpaperEngineVendorHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    await serveWebWallGl(req, res);
  };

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

  const desktopImageHandler = async (req, res, peer) => {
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
  };

  /**
   * Long-lived Server-Sent Events stream for desktop wallpaper changes. The
   * directory watcher normally wakes the client within a fraction of a second;
   * a stat fallback catches missed events, and the client keeps its own fast
   * polling fallback for reconnects.
   */
  const eventsHandler = async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET');
      return;
    }
    res.statusCode = 200;
    res.setHeader('content-type', 'text/event-stream; charset=utf-8');
    res.setHeader('cache-control', 'no-cache, no-transform');
    res.setHeader('connection', 'keep-alive');
    res.setHeader('x-accel-buffering', 'no');
    res.setHeader('x-content-type-options', 'nosniff');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    res.write('retry: 2000\n\n');

    let closed = false;
    let watcher = null;
    let debounce = null;
    let followUp = null;
    let fallback = null;
    let keepAlive = null;
    let lastMtimeMs = null;
    let lastSize = null;

    const sendUpdate = () => {
      if (closed || res.writableEnded) return;
      res.write(`event: update\ndata: ${Date.now()}\n\n`);
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (debounce !== null) clearTimeout(debounce);
      if (followUp !== null) clearTimeout(followUp);
      if (fallback !== null) clearInterval(fallback);
      if (keepAlive !== null) clearInterval(keepAlive);
      if (watcher !== null) {
        try {
          watcher.close();
        } catch {
          // The watcher may already have been closed by its own error handler.
        }
        watcher = null;
      }
      eventStreams.delete(cleanup);
      if (!res.writableEnded) res.end();
    };

    eventStreams.add(cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
    req.on('aborted', cleanup);

    const notify = () => {
      if (closed || res.writableEnded) return;
      sendUpdate();
    };
    const scheduleNotify = (delay = 70) => {
      if (closed || res.writableEnded) return;
      if (debounce !== null) clearTimeout(debounce);
      if (followUp !== null) {
        clearTimeout(followUp);
        followUp = null;
      }
      debounce = setTimeout(() => {
        debounce = null;
        notify();
        // A second notification catches a wallpaper file that was still being replaced.
        followUp = setTimeout(() => {
          followUp = null;
          notify();
        }, 350);
      }, delay);
    };

    // Ask a newly connected client to refresh once, so a change made while the
    // stream was disconnected is picked up immediately after reconnect.
    sendUpdate();

    const source = desktopSourcePath();
    if (source !== null) {
      const sourceName = path.basename(source).toLowerCase();
      try {
        watcher = watch(path.dirname(source), { persistent: false }, (_event, filename) => {
          if (filename !== null && filename !== undefined && String(filename).toLowerCase() !== sourceName) {
            return;
          }
          scheduleNotify(60);
        });
        watcher.on('error', () => {
          try {
            watcher?.close();
          } catch {
            // Already closed.
          }
          watcher = null;
        });
      } catch {
        watcher = null;
      }

      const checkSource = async () => {
        if (closed || res.writableEnded) return;
        try {
          const info = await stat(source);
          if (info.mtimeMs !== lastMtimeMs || info.size !== lastSize) {
            const initialObservation = lastMtimeMs === null && lastSize === null;
            lastMtimeMs = info.mtimeMs;
            lastSize = info.size;
            if (!initialObservation) scheduleNotify(30);
          }
        } catch {
          // A missing or transient wallpaper is retried by the next stat tick.
        }
      };
      void checkSource();
      fallback = setInterval(() => { void checkSource(); }, SSE_FALLBACK_MS);
    }

    keepAlive = setInterval(() => {
      if (!closed && !res.writableEnded) res.write(': keep-alive\n\n');
    }, 15000);
  };

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: STATE_PATH,
    auth: 'required',
    handler: stateHandler,
  }), 'background-skin: state route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: IMAGE_PATH,
    auth: 'required',
    handler: imageHandler,
  }), 'background-skin: image route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DESKTOP_PATH,
    auth: 'required',
    handler: desktopHandler,
  }), 'background-skin: desktop follow route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: WALLPAPER_ENGINE_PATH,
    auth: 'required',
    handler: wallpaperEngineHandler,
  }), 'background-skin: wallpaper engine follow route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: WALLPAPER_ENGINE_INVENTORY_PATH,
    auth: 'required',
    handler: wallpaperEngineInventoryHandler,
  }), 'background-skin: wallpaper engine inventory route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: WALLPAPER_ENGINE_ASSETS_PATH.slice(0, -1),
    auth: 'required',
    handler: wallpaperEngineAssetsHandler,
  }), 'background-skin: wallpaper engine assets route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: WALLPAPER_ENGINE_VENDOR_PATH,
    auth: 'required',
    handler: wallpaperEngineVendorHandler,
  }), 'background-skin: wallpaper engine renderer asset route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DESKTOP_IMAGE_PATH,
    auth: 'required',
    handler: desktopImageHandler,
  }), 'background-skin: desktop image route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: EVENTS_PATH,
    auth: 'required',
    handler: eventsHandler,
  }), 'background-skin: desktop wallpaper events route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: APPEARANCE_PATH,
    auth: 'required',
    handler: appearanceHandler,
  }), 'background-skin: appearance route');
}
