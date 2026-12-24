import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

import { MAX_DESKTOP_BYTES } from '../../shared/limits.js';
import {
  desktopImagePath,
  desktopMetaPath,
  desktopSourcePath,
  storageDirectory,
} from '../config.js';
import { detectMime } from '../media/imageFormat.js';

import { makeVersion, writeAtomic } from './atomic.js';
import { readDesktopMeta } from './records.js';

async function readDesktopSource() {
  const source = desktopSourcePath();
  if (source === null) {
    return null;
  }
  let before;
  try {
    before = await stat(source);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  if (!before.isFile() || before.size <= 0 || before.size > MAX_DESKTOP_BYTES) {
    return null;
  }
  let bytes;
  try {
    bytes = await readFile(source);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  if (bytes.length === 0 || bytes.length > MAX_DESKTOP_BYTES) {
    return null;
  }
  let after;
  try {
    after = await stat(source);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  // Windows was rewriting the wallpaper while it was read; retry on the next poll.
  if (after.mtimeMs !== before.mtimeMs || after.size !== before.size) {
    return null;
  }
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
export async function ensureDesktopSnapshot() {
  const existing = await readDesktopMeta();
  const source = desktopSourcePath();
  if (source === null) {
    return existing;
  }
  let info;
  try {
    info = await stat(source);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return existing;
    }
    throw error;
  }
  if (
    existing !== null &&
    existing.sourceMtimeMs === info.mtimeMs &&
    existing.sourceSize === info.size
  ) {
    return existing;
  }
  const data = await readDesktopSource();
  if (data === null) {
    return existing;
  }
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
  if (mime === null) {
    return existing;
  }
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

export async function removeDesktopSnapshot() {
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
    if (error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
  for (const name of names) {
    if (name.startsWith('desktop-wallpaper-')) {
      await rm(path.join(storageDirectory(), name), { force: true }).catch(() => {});
    }
  }
}
