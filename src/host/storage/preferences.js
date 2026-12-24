import { readFile, mkdir, rm } from 'node:fs/promises';

import { preferencePath, storageDirectory } from '../config.js';

import { writeAtomic } from './atomic.js';

export async function readPreferenceMode() {
  let source;
  try {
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
      (preference.mode === 'desktop' || preference.mode === 'wallpaper-engine')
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
  await mkdir(storageDirectory(), { recursive: true });
  await writeAtomic(preferencePath(), JSON.stringify({ schema: 1, mode }));
}

export async function setFollowDesktop(enabled) {
  if (enabled) {
    await writePreferenceMode('desktop');
  } else if ((await readPreferenceMode()) === 'desktop') {
    await writePreferenceMode(null);
  }
}

export async function setFollowWallpaperEngine(enabled) {
  if (enabled) {
    await writePreferenceMode('wallpaper-engine');
  } else if ((await readPreferenceMode()) === 'wallpaper-engine') {
    await writePreferenceMode(null);
  }
}

export async function setFollowMode(mode, enabled) {
  await (mode === 'desktop' ? setFollowDesktop(enabled) : setFollowWallpaperEngine(enabled));
}
