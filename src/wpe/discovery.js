/**
 * Read-only Wallpaper Engine discovery.
 *
 * Nothing in the user's Wallpaper Engine installation is modified. Discovery
 * starts from Steam's registry path, then follows libraryfolders.vdf so a
 * second library or another machine works without hard-coded D:\ paths.
 * DSH_WPE_INSTALL_DIR / DSH_WPE_STEAM_ROOT / DSH_WPE_WORKSHOP_ROOTS may be used
 * as explicit overrides for unusual or portable setups.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { envList, isDirectory, isFile, uniquePaths } from './paths.js';

const execFileAsync = promisify(execFile);
const WE_APP_ID = '431960';
const DISCOVERY_TTL_MS = 30_000;

let discoveryCache = null;

async function steamFromRegistry(env) {
  if (process.platform !== 'win32') {
    return null;
  }
  const reg = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  const probes = [
    { key: 'HKCU\\Software\\Valve\\Steam', value: 'SteamPath' },
    { key: 'HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', value: 'InstallPath' },
    { key: 'HKLM\\SOFTWARE\\Valve\\Steam', value: 'InstallPath' },
  ];
  for (const probe of probes) {
    try {
      const { stdout } = await execFileAsync(reg, ['query', probe.key, '/v', probe.value], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
      });
      const match = new RegExp(`${probe.value}\\s+REG_SZ\\s+(.+)`, 'i').exec(stdout);
      if (match && match[1]) {
        return path.normalize(match[1].trim());
      }
    } catch {
      // Missing registry views are normal; try the next location.
    }
  }
  return null;
}

async function pathsFromLibraryFolders(vdfFile) {
  let text;
  try {
    text = await readFile(vdfFile);
  } catch {
    return [];
  }
  const out = [];
  const re = /^\s*"path"\s+"([^"]+)"\s*$/gm;
  let match;
  while ((match = re.exec(text)) !== null) {
    out.push(path.normalize(match[1].replaceAll('\\\\', '\\')));
  }
  return out;
}

async function discoverUncached(env) {
  const overrideInstall = env.DSH_WPE_INSTALL_DIR?.trim();
  const overrideRoot = env.DSH_WPE_STEAM_ROOT?.trim();
  const overrideWorkshop = envList(env.DSH_WPE_WORKSHOP_ROOTS || '');
  const steamProbes = [];
  if (overrideRoot) {
    steamProbes.push(overrideRoot);
  }
  const fromRegistry = await steamFromRegistry(env);
  if (fromRegistry) {
    steamProbes.push(fromRegistry);
  }
  if (process.platform === 'win32') {
    steamProbes.push(
      'C:\\Program Files (x86)\\Steam',
      'C:\\Program Files\\Steam',
      'D:\\SteamLibrary',
      'D:\\Steam',
      'E:\\SteamLibrary',
      'E:\\Steam',
    );
  } else if (process.platform === 'darwin') {
    steamProbes.push(path.join(homedir(), 'Library', 'Application Support', 'Steam'));
  }
  const libraries = [];
  for (const probe of uniquePaths(steamProbes)) {
    libraries.push(probe);
    libraries.push(
      ...(await pathsFromLibraryFolders(path.join(probe, 'steamapps', 'libraryfolders.vdf'))),
    );
  }
  const libraryDirs = uniquePaths(libraries);
  const workshopRoots = [];
  for (const dir of overrideWorkshop) {
    if (await isDirectory(dir)) {
      workshopRoots.push(path.resolve(dir));
    }
  }
  if (workshopRoots.length === 0) {
    for (const library of libraryDirs) {
      const root = path.join(library, 'steamapps', 'workshop', 'content', WE_APP_ID);
      if (await isDirectory(root)) {
        workshopRoots.push(root);
      }
    }
  }
  let installDir = null;
  const installCandidates = [];
  if (overrideInstall) {
    installCandidates.push(overrideInstall);
  }
  for (const library of libraryDirs) {
    installCandidates.push(path.join(library, 'steamapps', 'common', 'wallpaper_engine'));
  }
  for (const candidate of uniquePaths(installCandidates)) {
    if (
      (await isFile(path.join(candidate, 'config.json'))) &&
      ((await isDirectory(path.join(candidate, 'projects'))) ||
        (await isFile(path.join(candidate, 'wallpaper64.exe'))))
    ) {
      installDir = candidate;
      break;
    }
  }
  return { installDir, libraryDirs, workshopRoots };
}

export async function discoverWallpaperEngine({ env = process.env, force = false } = {}) {
  const key = JSON.stringify([
    env.DSH_WPE_INSTALL_DIR || '',
    env.DSH_WPE_STEAM_ROOT || '',
    env.DSH_WPE_WORKSHOP_ROOTS || '',
  ]);
  if (
    !force &&
    discoveryCache &&
    discoveryCache.key === key &&
    Date.now() - discoveryCache.at < DISCOVERY_TTL_MS
  ) {
    return discoveryCache.value;
  }
  const value = await discoverUncached(env);
  discoveryCache = { key, at: Date.now(), value };
  return value;
}
