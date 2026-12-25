import { readFile, mkdir, rm } from 'node:fs/promises';

import { preferencePath, storageDirectory } from '../config.js';

import { writeAtomic } from './atomic.js';

const DESKTOP_MODE = 'desktop';
const WALLPAPER_ENGINE_MODE = 'wallpaper-engine';

export async function readPreferenceMode() {
  let source;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the fixed preference path under plugin storage
    source = await readFile(preferencePath(), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  try {
    const preference = JSON.parse(source);
    if (
      preference !== null &&
      typeof preference === 'object' &&
      preference.schema === 1 &&
      (preference.mode === DESKTOP_MODE || preference.mode === WALLPAPER_ENGINE_MODE)
    ) {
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
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates the plugin-owned storage directory under DSH_HOME
  await mkdir(storageDirectory(), { recursive: true });
  await writeAtomic(preferencePath(), JSON.stringify({ schema: 1, mode }));
}

async function setFollowDesktop(enabled) {
  if (enabled) {
    await writePreferenceMode(DESKTOP_MODE);
  } else if ((await readPreferenceMode()) === DESKTOP_MODE) {
    await writePreferenceMode(null);
  }
}

async function setFollowWallpaperEngine(enabled) {
  if (enabled) {
    await writePreferenceMode(WALLPAPER_ENGINE_MODE);
  } else if ((await readPreferenceMode()) === WALLPAPER_ENGINE_MODE) {
    await writePreferenceMode(null);
  }
}

export async function setFollowMode(mode, enabled) {
  await (mode === DESKTOP_MODE ? setFollowDesktop(enabled) : setFollowWallpaperEngine(enabled));
}
