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

function registryValuePattern(value) {
  if (value === 'SteamPath') {
    return /steampath\s+reg_sz\s+(.+)/i;
  }
  return /installpath\s+reg_sz\s+(.+)/i;
}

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
      const match = registryValuePattern(probe.value).exec(stdout);
      if (match?.[1]) {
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
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads libraryfolders.vdf from a discovered Steam library root
    text = await readFile(vdfFile);
  } catch {
    return [];
  }
  const out = [];
  const re = /^\s*"path"\s+"([^"]+)"\s*$/gm;
  for (let match = re.exec(text); match !== null; match = re.exec(text)) {
    out.push(path.normalize(match[1].replaceAll('\\\\', '\\')));
  }
  return out;
}

function defaultSteamProbes() {
  if (process.platform === 'win32') {
    return [
      'C:\\Program Files (x86)\\Steam',
      'C:\\Program Files\\Steam',
      'D:\\SteamLibrary',
      'D:\\Steam',
      'E:\\SteamLibrary',
      'E:\\Steam',
    ];
  }
  if (process.platform === 'darwin') {
    return [path.join(homedir(), 'Library', 'Application Support', 'Steam')];
  }
  return [];
}

function steamProbes(overrideRoot, fromRegistry) {
  const probes = [];
  if (overrideRoot) {
    probes.push(overrideRoot);
  }
  if (fromRegistry) {
    probes.push(fromRegistry);
  }
  probes.push(...defaultSteamProbes());
  return probes;
}

async function steamLibraries(probes) {
  const libraries = [];
  for (const probe of uniquePaths(probes)) {
    libraries.push(
      probe,
      ...(await pathsFromLibraryFolders(path.join(probe, 'steamapps', 'libraryfolders.vdf'))),
    );
  }
  return uniquePaths(libraries);
}

async function workshopRootsFrom(overrideWorkshop, libraryDirs) {
  const roots = [];
  for (const dir of overrideWorkshop) {
    if (await isDirectory(dir)) {
      roots.push(path.resolve(dir));
    }
  }
  if (roots.length === 0) {
    for (const library of libraryDirs) {
      const root = path.join(library, 'steamapps', 'workshop', 'content', WE_APP_ID);
      if (await isDirectory(root)) {
        roots.push(root);
      }
    }
  }
  return roots;
}

function installCandidates(overrideInstall, libraryDirs) {
  const candidates = [];
  if (overrideInstall) {
    candidates.push(overrideInstall);
  }
  for (const library of libraryDirs) {
    candidates.push(path.join(library, 'steamapps', 'common', 'wallpaper_engine'));
  }
  return uniquePaths(candidates);
}

async function looksLikeInstallation(dir) {
  const hasConfig = await isFile(path.join(dir, 'config.json'));
  if (!hasConfig) {
    return false;
  }
  return (
    (await isDirectory(path.join(dir, 'projects'))) ||
    (await isFile(path.join(dir, 'wallpaper64.exe')))
  );
}

async function findInstallDir(overrideInstall, libraryDirs) {
  for (const candidate of installCandidates(overrideInstall, libraryDirs)) {
    if (await looksLikeInstallation(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function discoverUncached(env) {
  const overrideInstall = env.DSH_WPE_INSTALL_DIR?.trim();
  const overrideRoot = env.DSH_WPE_STEAM_ROOT?.trim();
  const overrideWorkshop = envList(env.DSH_WPE_WORKSHOP_ROOTS || '');
  const fromRegistry = await steamFromRegistry(env);
  const libraryDirs = await steamLibraries(steamProbes(overrideRoot, fromRegistry));
  const workshopRoots = await workshopRootsFrom(overrideWorkshop, libraryDirs);
  const installDir = await findInstallDir(overrideInstall, libraryDirs);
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
