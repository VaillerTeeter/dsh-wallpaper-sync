import { createHash } from 'node:crypto';
import path from 'node:path';

import { getActiveWallpaper } from '../wpe/index.js';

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

/** Assemble the single JSON document the browser uses as its source of truth. */
export async function buildState() {
  const appearance = await readAppearance();
  const preferred = await readPreferenceMode();
  if (preferred === WALLPAPER_ENGINE_MODE) {
    const active = await getActiveWallpaper();
    const { engine } = active;
    const engineImageVersion =
      engine === null
        ? null
        : `wpe-${createHash('sha256').update(String(engine.id)).digest('hex').slice(0, 20)}`;
    const meta = await ensureDesktopSnapshot();
    let image = meta === null ? null : publicImage(meta, DESKTOP_MODE);
    if (engine !== null && engine.staticImageUrl !== null) {
      const extension = path.extname(engine.file || '').toLowerCase();
      const mime = imageMime(extension);
      image = {
        kind: WALLPAPER_ENGINE_MODE,
        version: engineImageVersion,
        url: engine.staticImageUrl,
        mime,
        name: engine.title,
        bytes: 0,
      };
    } else if (image === null && engine !== null && engine.previewUrl !== null) {
      image = {
        kind: WALLPAPER_ENGINE_MODE,
        version: `${engineImageVersion}-preview`,
        url: engine.previewUrl,
        mime: 'image/jpeg',
        name: engine.title,
        bytes: 0,
      };
    }
    return {
      mode: WALLPAPER_ENGINE_MODE,
      image,
      engine,
      ...appearance,
    };
  }
  if (preferred === DESKTOP_MODE) {
    const meta = await ensureDesktopSnapshot();
    return {
      mode: DESKTOP_MODE,
      image: meta === null ? null : publicImage(meta, DESKTOP_MODE),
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
