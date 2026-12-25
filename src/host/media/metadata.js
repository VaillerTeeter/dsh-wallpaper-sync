import { readFile, stat } from 'node:fs/promises';

import { DESKTOP_IMAGE_PATH, IMAGE_PATH } from '../../shared/endpoints.js';
import { MAX_DESKTOP_BYTES, MAX_IMAGE_BYTES } from '../../shared/limits.js';

import { MIME_EXTENSIONS } from './imageFormat.js';

const VERSION_PATTERN = /^[\da-z-]{8,80}$/;
const FINGERPRINT_PATTERN = /^[\da-f]{64}$/;

function isMetaRecord(value) {
  return value !== null && typeof value === 'object';
}

function hasValidVersion(version) {
  return typeof version === 'string' && VERSION_PATTERN.test(version);
}

function hasValidMime(mime) {
  return typeof mime === 'string' && MIME_EXTENSIONS.has(mime);
}

function hasValidBytes(bytes, maxBytes) {
  return Number.isSafeInteger(bytes) && bytes > 0 && bytes <= maxBytes;
}

function stringOr(value, fallback) {
  return typeof value === 'string' ? value : fallback;
}

export function publicImage(meta, kind = 'custom') {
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

export function normalizeMeta(value, maxBytes = MAX_IMAGE_BYTES) {
  if (!isMetaRecord(value)) {
    return null;
  }
  const { version, mime, name, bytes, updatedAt } = value;
  if (!hasValidVersion(version)) {
    return null;
  }
  if (!hasValidMime(mime)) {
    return null;
  }
  if (!hasValidBytes(bytes, maxBytes)) {
    return null;
  }
  return {
    version,
    mime,
    name: stringOr(name, '').slice(0, 160),
    bytes,
    updatedAt: stringOr(updatedAt, ''),
  };
}

export function normalizeDesktopMeta(value) {
  const base = normalizeMeta(value, MAX_DESKTOP_BYTES);
  if (base === null) {
    return null;
  }
  if (typeof value.fingerprint !== 'string' || !FINGERPRINT_PATTERN.test(value.fingerprint)) {
    return null;
  }
  if (typeof value.sourceMtimeMs !== 'number' || !Number.isFinite(value.sourceMtimeMs)) {
    return null;
  }
  if (
    !Number.isSafeInteger(value.sourceSize) ||
    value.sourceSize <= 0 ||
    value.sourceSize > MAX_DESKTOP_BYTES
  ) {
    return null;
  }
  return {
    ...base,
    fingerprint: value.fingerprint,
    sourceMtimeMs: value.sourceMtimeMs,
    sourceSize: value.sourceSize,
  };
}

/**
 * Read metadata only when its backing image still exists and stays inside the
 * expected size. A missing/corrupt record behaves like an absent wallpaper.
 * @param {string} metaFile - Metadata JSON path.
 * @param {Function} resolveImage - Maps metadata to its backing image path.
 * @param {number} maxBytes - Maximum allowed image size.
 * @param {Function} parseMeta - Validates and normalizes parsed metadata.
 * @returns {Promise<object | null>} Stored metadata, or null when absent or invalid.
 */
export async function readStoredMeta(metaFile, resolveImage, maxBytes, parseMeta) {
  let source;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads metadata path supplied by trusted storage helpers
    source = await readFile(metaFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  const meta = parseMeta(parsed, maxBytes);
  if (meta === null) {
    return null;
  }
  let info;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- stats backing image path resolved from validated metadata
    info = await stat(resolveImage(meta));
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  if (!info.isFile() || info.size <= 0 || info.size > maxBytes) {
    return null;
  }
  return { ...meta, bytes: info.size };
}
