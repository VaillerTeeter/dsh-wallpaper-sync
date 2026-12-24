import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { isFile, uniquePaths } from './paths.js';

async function readConfig(installDir) {
  const file = path.join(installDir, 'config.json');
  try {
    const [info, text] = await Promise.all([stat(file), readFile(file, 'utf8')]);
    return { config: JSON.parse(text), mtimeMs: info.mtimeMs };
  } catch {
    return { config: null, mtimeMs: null };
  }
}

export function chooseProfile(config, env) {
  if (!config || typeof config !== 'object') {
    return { name: null, profile: null };
  }
  const entries = Object.entries(config).filter(
    ([name, value]) =>
      name !== '?installdirectory' &&
      value &&
      typeof value === 'object' &&
      value.general &&
      typeof value.general === 'object',
  );
  if (entries.length === 0) {
    return { name: null, profile: null };
  }
  const explicit = env.DSH_WPE_PROFILE?.trim();
  if (explicit) {
    const found = entries.find(([name]) => name.toLowerCase() === explicit.toLowerCase());
    if (found) {
      return { name: found[0], profile: found[1] };
    }
  }
  const user = env.USERNAME || env.USER || '';
  if (user) {
    const found = entries.find(([name]) => name.toLowerCase() === user.toLowerCase());
    if (found) {
      return { name: found[0], profile: found[1] };
    }
  }
  const withWallpaper = entries.find(
    ([, profile]) =>
      profile.general.wallpaperconfig?.selectedwallpapers &&
      typeof profile.general.wallpaperconfig.selectedwallpapers === 'object',
  );
  return withWallpaper
    ? { name: withWallpaper[0], profile: withWallpaper[1] }
    : { name: entries[0][0], profile: entries[0][1] };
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
    const file = monitor ? selected[monitor]?.file : null;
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

export async function findProjectDir(discovery, selection) {
  const candidates = [];
  const direct =
    path.basename(selection).toLowerCase() === 'project.json' || !path.extname(selection)
      ? selection
      : path.dirname(selection);
  candidates.push(direct);
  const id = selectionId(selection);
  if (id && /^\d+$/.test(id)) {
    for (const root of discovery.workshopRoots) {
      candidates.push(path.join(root, id));
    }
  } else if (id && id.startsWith('local:') && discovery.installDir) {
    const [, scope, name] = id.split(':');
    candidates.push(path.join(discovery.installDir, 'projects', scope, name));
  }
  for (const dir of uniquePaths(candidates)) {
    if (await isFile(path.join(dir, 'project.json'))) {
      return dir;
    }
  }
  return null;
}
