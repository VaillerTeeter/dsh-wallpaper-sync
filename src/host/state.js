import { createHash } from 'node:crypto';
import path from 'node:path';

import { getActiveWallpaper } from '../wpe/index.js';

import { publicImage } from './media/metadata.js';
import { readAppearance } from './storage/appearance.js';
import { ensureDesktopSnapshot } from './storage/desktopSnapshot.js';
import { readPreferenceMode } from './storage/preferences.js';
import { readMeta } from './storage/records.js';

/** Assemble the single JSON document the browser uses as its source of truth. */
export async function buildState() {
  const appearance = await readAppearance();
  const preferred = await readPreferenceMode();
  if (preferred === 'wallpaper-engine') {
    const active = await getActiveWallpaper();
    const { engine } = active;
    const engineImageVersion =
      engine === null
        ? null
        : `wpe-${createHash('sha256').update(String(engine.id)).digest('hex').slice(0, 20)}`;
    const meta = await ensureDesktopSnapshot();
    let image = meta === null ? null : publicImage(meta, 'desktop');
    if (engine !== null && engine.staticImageUrl !== null) {
      const extension = path.extname(engine.file || '').toLowerCase();
      const mime =
        extension === '.png'
          ? 'image/png'
          : extension === '.webp'
            ? 'image/webp'
            : extension === '.gif'
              ? 'image/gif'
              : extension === '.avif'
                ? 'image/avif'
                : extension === '.bmp'
                  ? 'image/bmp'
                  : 'image/jpeg';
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
