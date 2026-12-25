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

async function optionalStat(file) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- stats the trusted Windows desktop wallpaper source
    return await stat(file);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function optionalRead(file) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the trusted Windows desktop wallpaper source
    return await readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function isCandidateFile(info) {
  if (!info?.isFile()) {
    return false;
  }
  return info.size > 0 && info.size <= MAX_DESKTOP_BYTES;
}

function hasValidImageLength(bytes) {
  return bytes !== null && bytes.length > 0 && bytes.length <= MAX_DESKTOP_BYTES;
}

function isStableSource(before, after) {
  return after !== null && after.mtimeMs === before.mtimeMs && after.size === before.size;
}

async function readDesktopSource() {
  const source = desktopSourcePath();
  if (source === null) {
    return null;
  }
  const before = await optionalStat(source);
  if (!isCandidateFile(before)) {
    return null;
  }
  const bytes = await optionalRead(source);
  if (!hasValidImageLength(bytes)) {
    return null;
  }
  const after = await optionalStat(source);
  // Windows was rewriting the wallpaper while it was read; retry on the next poll.
  if (!isStableSource(before, after)) {
    return null;
  }
  return {
    bytes,
    mtimeMs: after.mtimeMs,
    size: after.size,
    fingerprint: createHash('sha256').update(bytes).digest('hex'),
  };
}

function isUnchangingSource(existing, info) {
  return (
    existing !== null &&
    existing.sourceMtimeMs === info.mtimeMs &&
    existing.sourceSize === info.size
  );
}

async function refreshExistingSnapshot(existing, data) {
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

async function persistSnapshot(existing, data, mime) {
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
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates the plugin-owned storage directory under DSH_HOME
  await mkdir(storageDirectory(), { recursive: true });
  const destination = desktopImagePath(meta);
  await writeAtomic(destination, data.bytes);
  try {
    await writeAtomic(desktopMetaPath(), JSON.stringify(meta));
  } catch (error) {
    await rm(destination, { force: true }).catch(() => null);
    throw error;
  }
  if (existing !== null && existing.version !== meta.version) {
    await rm(desktopImagePath(existing), { force: true }).catch(() => null);
  }
  return meta;
}

/**
 * Keep a versioned snapshot of the static desktop wallpaper. Polling is cheap
 * when nothing changed: only mtime and size are inspected, not the bytes.
 * @returns {Promise<object | null>} Current snapshot metadata, or null when unavailable.
 */
export async function ensureDesktopSnapshot() {
  const existing = await readDesktopMeta();
  const source = desktopSourcePath();
  if (source === null) {
    return existing;
  }
  const info = await optionalStat(source);
  if (info === null || isUnchangingSource(existing, info)) {
    return existing;
  }
  const data = await readDesktopSource();
  if (data === null) {
    return existing;
  }
  if (existing !== null && existing.fingerprint === data.fingerprint) {
    return refreshExistingSnapshot(existing, data);
  }
  const mime = detectMime(data.bytes);
  if (mime === null) {
    return existing;
  }
  return persistSnapshot(existing, data, mime);
}

export async function removeDesktopSnapshot() {
  let existing = null;
  try {
    existing = await readDesktopMeta();
  } catch {
    existing = null;
  }
  if (existing !== null) {
    await rm(desktopImagePath(existing), { force: true }).catch(() => null);
  }
  await rm(desktopMetaPath(), { force: true });
  let names;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- lists the plugin-owned storage directory during snapshot cleanup
    names = await readdir(storageDirectory());
  } catch (error) {
    if (error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
  for (const name of names) {
    if (name.startsWith('desktop-wallpaper-')) {
      await rm(path.join(storageDirectory(), name), { force: true }).catch(() => null);
    }
  }
}
