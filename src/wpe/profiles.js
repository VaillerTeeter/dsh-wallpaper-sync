import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { isFile, uniquePaths } from './paths.js';

async function readConfig(installDir) {
  const file = path.join(installDir, 'config.json');
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads config.json from a discovered Wallpaper Engine install directory
    const [info, text] = await Promise.all([stat(file), readFile(file, 'utf8')]);
    return { config: JSON.parse(text), mtimeMs: info.mtimeMs };
  } catch {
    return { config: null, mtimeMs: null };
  }
}

function isProfileEntry(value) {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    Boolean(value.general) &&
    typeof value.general === 'object'
  );
}

function profileEntries(config) {
  if (!config || typeof config !== 'object') {
    return [];
  }
  return Object.entries(config).filter(
    ([name, value]) => name !== '?installdirectory' && isProfileEntry(value),
  );
}

function findProfile(entries, requested) {
  if (!requested) {
    return null;
  }
  const wanted = requested.toLowerCase();
  return entries.find(([name]) => name.toLowerCase() === wanted) ?? null;
}

function profileChoice(found) {
  if (!found) {
    return { name: null, profile: null };
  }
  return { name: found[0], profile: found[1] };
}

function envUsername(env) {
  return env.USERNAME || env.USER || '';
}

function hasSelectedWallpapers(profile) {
  const selected = profile.general.wallpaperconfig?.selectedwallpapers;
  return Boolean(selected) && typeof selected === 'object';
}

function chooseProfile(config, env) {
  const entries = profileEntries(config);
  if (entries.length === 0) {
    return { name: null, profile: null };
  }
  const explicit = findProfile(entries, env.DSH_WPE_PROFILE?.trim());
  if (explicit) {
    return profileChoice(explicit);
  }
  const user = findProfile(entries, envUsername(env));
  if (user) {
    return profileChoice(user);
  }
  const withWallpaper = entries.find(([, profile]) => hasSelectedWallpapers(profile));
  return profileChoice(withWallpaper ?? entries[0]);
}

function trailingNumber(value) {
  let index = value.length;
  while (index > 0) {
    const code = value.codePointAt(index - 1);
    if (code < 48 || code > 57) {
      break;
    }
    index -= 1;
  }
  if (index === value.length) {
    return Number.MAX_SAFE_INTEGER;
  }
  return Number(value.slice(index));
}

function compareMonitorKeys(left, right) {
  return trailingNumber(left) - trailingNumber(right) || left.localeCompare(right);
}

function pickMonitor(selected) {
  const keys = Object.keys(selected).toSorted(compareMonitorKeys);
  return keys.find((key) => key.toLowerCase() === 'monitor0') || keys[0] || null;
}

function resolveSelectedPath(selected, monitor) {
  const entry = Object.entries(selected).find(([name]) => name === monitor)?.[1];
  const file = entry?.file ?? null;
  if (typeof file === 'string' && file.trim()) {
    return path.resolve(file.trim());
  }
  return null;
}

function selectionMap(profile) {
  const selected = profile?.general?.wallpaperconfig?.selectedwallpapers;
  return selected && typeof selected === 'object' ? selected : null;
}

function emptyProfileSelection() {
  return {
    config: null,
    configMtimeMs: null,
    profileName: null,
    profile: null,
    selection: null,
    monitor: null,
  };
}

export async function readProfileAndSelection(discovery, env) {
  if (!discovery.installDir) {
    return emptyProfileSelection();
  }
  const { config, mtimeMs: configMtimeMs } = await readConfig(discovery.installDir);
  const chosen = chooseProfile(config, env);
  const selected = selectionMap(chosen.profile);
  const monitor = selected ? pickMonitor(selected) : null;
  const selection = selected && monitor ? resolveSelectedPath(selected, monitor) : null;
  return {
    config,
    configMtimeMs,
    profileName: chosen.name,
    profile: chosen.profile,
    selection,
    monitor,
  };
}

function selectionId(selection) {
  const normalized = selection.replaceAll('\\', '/');
  const workshop = /\/431960\/([^/]+)\//i.exec(normalized);
  if (workshop) {
    return workshop[1];
  }
  const local = /\/projects\/(defaultprojects|myprojects)\/([^/]+)\//i.exec(normalized);
  if (local) {
    return `local:${local[1]}:${local[2]}`;
  }
  return null;
}

function directCandidate(selection) {
  const isManifest = path.basename(selection).toLowerCase() === 'project.json';
  return isManifest || !path.extname(selection) ? selection : path.dirname(selection);
}

function idCandidates(discovery, id) {
  const candidates = [];
  if (/^\d+$/.test(id)) {
    for (const root of discovery.workshopRoots) {
      candidates.push(path.join(root, id));
    }
  } else if (id.startsWith('local:') && discovery.installDir) {
    const [, scope, name] = id.split(':');
    candidates.push(path.join(discovery.installDir, 'projects', scope, name));
  }
  return candidates;
}

export async function findProjectDir(discovery, selection) {
  const id = selectionId(selection);
  const candidates = [directCandidate(selection)];
  if (id) {
    candidates.push(...idCandidates(discovery, id));
  }
  for (const dir of uniquePaths(candidates)) {
    if (await isFile(path.join(dir, 'project.json'))) {
      return dir;
    }
  }
  return null;
}
