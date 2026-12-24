import { homedir } from 'node:os';
import path from 'node:path';

import { MIME_EXTENSIONS } from './media/imageFormat.js';

/** Files live under DSH's own data directory, never in the bundle directory. */
export function storageDirectory() {
  const home = process.env.DSH_HOME || path.join(homedir(), '.dsh');
  return path.join(home, 'storages', 'background-skin');
}

export function statePath() {
  return path.join(storageDirectory(), 'state.json');
}

export function preferencePath() {
  return path.join(storageDirectory(), 'preference.json');
}

export function appearancePath() {
  return path.join(storageDirectory(), 'appearance.json');
}

export function desktopMetaPath() {
  return path.join(storageDirectory(), 'desktop.json');
}

export function imagePath(meta) {
  return path.join(storageDirectory(), `wallpaper-${meta.version}.${MIME_EXTENSIONS[meta.mime]}`);
}

export function desktopImagePath(meta) {
  return path.join(
    storageDirectory(),
    `desktop-wallpaper-${meta.version}.${MIME_EXTENSIONS[meta.mime]}`,
  );
}

/**
 * Windows stores what it currently paints as the desktop wallpaper here. The
 * same file updates when Windows or Wallpaper Engine changes the static
 * wallpaper, and needs no process or registry access.
 */
export function desktopSourcePath() {
  if (process.platform !== 'win32') {
    return null;
  }
  const appData = process.env.APPDATA || path.join(homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
}
