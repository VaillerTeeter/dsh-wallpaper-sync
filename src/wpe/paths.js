import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export async function isFile(file) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- probes a trusted WPE discovery candidate for file existence
    const info = await stat(file);
    return info.isFile();
  } catch {
    return false;
  }
}

export async function isDirectory(file) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- probes a trusted WPE discovery candidate for directory existence
    const info = await stat(file);
    return info.isDirectory();
  } catch {
    return false;
  }
}

export async function readJson(file) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads a project manifest from a verified WPE project root
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

export function uniquePaths(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    if (typeof value !== 'string' || value.trim() === '') {
      continue;
    }
    const resolved = path.resolve(value);
    const key = resolved.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(resolved);
  }
  return out;
}

export function envList(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return [];
  }
  return value
    .split(process.platform === 'win32' ? ';' : ',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Resolve a declared project-relative path without allowing an escape.
 * @param {string} root - Project root directory.
 * @param {unknown} relative - Declared relative path.
 * @returns {{ absolute: string, relative: string } | null} Safe path pair, or null when invalid.
 */
export function safeRelative(root, relative) {
  if (typeof relative !== 'string' || relative.trim() === '' || relative.includes('\0')) {
    return null;
  }
  const normalized = relative.replaceAll('\\', '/');
  const absolute = path.resolve(root, normalized);
  const relativeCheck = path.relative(root, absolute);
  if (relativeCheck === '' || relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) {
    return null;
  }
  return { absolute, relative: normalized.replace(/^\.\/+/, '') };
}

export function normalizeDeclaredFile(file) {
  return typeof file === 'string' ? file.trim().replaceAll('\\', '/') : '';
}
