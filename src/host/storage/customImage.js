import { mkdir, rm } from 'node:fs/promises';

import { imagePath, preferencePath, statePath, storageDirectory } from '../config.js';

import { makeVersion, writeAtomic } from './atomic.js';
import { removeDesktopSnapshot } from './desktopSnapshot.js';
import { readMeta } from './records.js';

/**
 * Save an already validated custom image and retire the previous snapshot.
 * @param root0
 * @param root0.body
 * @param root0.mime
 * @param root0.name
 */
export async function saveCustomImage({ body, mime, name }) {
  const previous = await readMeta();
  const meta = {
    schema: 1,
    version: makeVersion(),
    mime,
    bytes: body.length,
    name,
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
}

/** Restore the plugin default: drop custom image, follow mode, and snapshots. */
export async function removeAllBackgrounds() {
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
