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

function envUserName(env) {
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
  const user = findProfile(entries, envUserName(env));
  if (user) {
    return profileChoice(user);
  }
  const withWallpaper = entries.find(([, profile]) => hasSelectedWallpapers(profile));
  return profileChoice(withWallpaper ?? entries[0]);
}

export async function readProfileAndSelection(discovery, env) {
  if (!discovery.installDir) {
    return {
      config: null,
      configMtimeMs: null,
      profileName: null,
      profile: null,
      selection: null,
      monitor: null,
    };
  }
  const { config, mtimeMs: configMtimeMs } = await readConfig(discovery.installDir);
  const chosen = chooseProfile(config, env);
  const selected = chosen.profile?.general?.wallpaperconfig?.selectedwallpapers;
  let monitor = null;
  let selection = null;
  if (selected && typeof selected === 'object') {
    const keys = Object.keys(selected).sort((a, b) => {
      const na = Number(/(\d+)$/.exec(a)?.[1] ?? Number.MAX_SAFE_INTEGER);
      const nb = Number(/(\d+)$/.exec(b)?.[1] ?? Number.MAX_SAFE_INTEGER);
      return na - nb || a.localeCompare(b);
    });
    monitor = keys.find((key) => key.toLowerCase() === 'monitor0') || keys[0] || null;
    const entry = monitor ? Object.entries(selected).find(([name]) => name === monitor)?.[1] : null;
    const file = entry?.file ?? null;
    if (typeof file === 'string' && file.trim()) {
      selection = path.resolve(file.trim());
    }
  }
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
