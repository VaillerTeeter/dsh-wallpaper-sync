import { createHash } from 'node:crypto';
import path from 'node:path';

import { getActiveWallpaper } from '../wpe/active.js';

import { publicImage } from './media/metadata.js';
import { readAppearance } from './storage/appearance.js';
import { ensureDesktopSnapshot } from './storage/desktopSnapshot.js';
import { readPreferenceMode } from './storage/preferences.js';
import { readMeta } from './storage/records.js';

const DESKTOP_MODE = 'desktop';
const WALLPAPER_ENGINE_MODE = 'wallpaper-engine';

function imageMime(extension) {
  if (extension === '.png') {
    return 'image/png';
  }
  if (extension === '.webp') {
    return 'image/webp';
  }
  if (extension === '.gif') {
    return 'image/gif';
  }
  if (extension === '.avif') {
    return 'image/avif';
  }
  if (extension === '.bmp') {
    return 'image/bmp';
  }
  return 'image/jpeg';
}

function engineImageVersion(engine) {
  if (engine === null) {
    return null;
  }
  const id = createHash('sha256').update(String(engine.id)).digest('hex').slice(0, 20);
  return `wpe-${id}`;
}

function staticEngineImage(engine, version) {
  const extension = path.extname(engine.file || '').toLowerCase();
  return {
    kind: WALLPAPER_ENGINE_MODE,
    version,
    url: engine.staticImageUrl,
    mime: imageMime(extension),
    name: engine.title,
    bytes: 0,
  };
}

function previewEngineImage(engine, version) {
  return {
    kind: WALLPAPER_ENGINE_MODE,
    version: `${version}-preview`,
    url: engine.previewUrl,
    mime: 'image/jpeg',
    name: engine.title,
    bytes: 0,
  };
}

function wallpaperEngineImage(engine, version, meta) {
  if (engine !== null && engine.staticImageUrl !== null) {
    return staticEngineImage(engine, version);
  }
  if (meta !== null) {
    return publicImage(meta, DESKTOP_MODE);
  }
  if (engine !== null && engine.previewUrl !== null) {
    return previewEngineImage(engine, version);
  }
  return null;
}

async function wallpaperEngineState(appearance) {
  const active = await getActiveWallpaper();
  const { engine } = active;
  const version = engineImageVersion(engine);
  const meta = await ensureDesktopSnapshot();
  return {
    mode: WALLPAPER_ENGINE_MODE,
    image: wallpaperEngineImage(engine, version, meta),
    engine,
    ...appearance,
  };
}

async function desktopState(appearance) {
  const meta = await ensureDesktopSnapshot();
  return {
    mode: DESKTOP_MODE,
    image: meta === null ? null : publicImage(meta, DESKTOP_MODE),
    engine: null,
    ...appearance,
  };
}

async function customState(appearance) {
  const meta = await readMeta();
  return {
    mode: meta === null ? 'none' : 'custom',
    image: meta === null ? null : publicImage(meta, 'custom'),
    engine: null,
    ...appearance,
  };
}

/**
 * Assemble the single JSON document the browser uses as its source of truth.
 * @returns {Promise<object>} Current wallpaper state for the client.
 */
export async function buildState() {
  const appearance = await readAppearance();
  const preferred = await readPreferenceMode();
  if (preferred === WALLPAPER_ENGINE_MODE) {
    return wallpaperEngineState(appearance);
  }
  if (preferred === DESKTOP_MODE) {
    return desktopState(appearance);
  }
  return customState(appearance);
}
