import { mkdir, rm } from 'node:fs/promises';

import { imagePath, preferencePath, statePath, storageDirectory } from '../config.js';

import { makeVersion, writeAtomic } from './atomic.js';
import { removeDesktopSnapshot } from './desktopSnapshot.js';
import { readMeta } from './records.js';

/**
 * Save an already validated custom image and retire the previous snapshot.
 * @param {object} root0 - Validated upload fields.
 * @param {Buffer} root0.body - Image bytes.
 * @param {string} root0.mime - Detected image MIME type.
 * @param {string} root0.name - Sanitized display filename.
 * @returns {Promise<object>} Stored image metadata.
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
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates the plugin-owned storage directory under DSH_HOME
  await mkdir(storageDirectory(), { recursive: true });
  const destination = imagePath(meta);
  await writeAtomic(destination, body);
  try {
    await writeAtomic(statePath(), JSON.stringify(meta));
  } catch (error) {
    await rm(destination, { force: true }).catch(() => null);
    throw error;
  }
  await rm(preferencePath(), { force: true });
  await removeDesktopSnapshot().catch(() => null);
  if (previous !== null && previous.version !== meta.version) {
    await rm(imagePath(previous), { force: true }).catch(() => null);
  }
  return meta;
}

/** Restore the plugin default: drop custom image, follow mode, and snapshots. */
export async function removeAllBackgrounds() {
  await rm(preferencePath(), { force: true });
  let previous = null;
  try {
    previous = await readMeta();
  } catch {
    // A missing or malformed previous record means there is no custom image to inspect.
  }
  await rm(statePath(), { force: true });
  if (previous !== null) {
    await rm(imagePath(previous), { force: true }).catch(() => null);
  }
  await removeDesktopSnapshot().catch(() => null);
}
