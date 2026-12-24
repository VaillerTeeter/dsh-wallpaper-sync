import { MAX_DESKTOP_BYTES, MAX_IMAGE_BYTES } from '../../shared/limits.js';
import { desktopImagePath, desktopMetaPath, imagePath, statePath } from '../config.js';
import { normalizeDesktopMeta, normalizeMeta, readStoredMeta } from '../media/metadata.js';

export function readMeta() {
  return readStoredMeta(statePath(), imagePath, MAX_IMAGE_BYTES, normalizeMeta);
}

export function readDesktopMeta() {
  return readStoredMeta(
    desktopMetaPath(),
    desktopImagePath,
    MAX_DESKTOP_BYTES,
    normalizeDesktopMeta,
  );
}
