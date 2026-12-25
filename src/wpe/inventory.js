import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { getActiveWallpaper } from './active.js';
import { discoverWallpaperEngine } from './discovery.js';
import { isDirectory } from './paths.js';
import { inspectProject } from './projects.js';

async function projectRoots(discovery) {
  const roots = [];
  if (discovery.installDir) {
    for (const scope of ['defaultprojects', 'myprojects']) {
      const dir = path.join(discovery.installDir, 'projects', scope);
      if (await isDirectory(dir)) {
        roots.push({ root: dir, source: `builtin-${scope}` });
      }
    }
  }
  for (const dir of discovery.workshopRoots) {
    roots.push({ root: dir, source: 'workshop' });
  }
  return roots;
}

async function projectsInRoot(entry, discovery, env) {
  let children;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- lists projects under a discovered WPE installation or workshop root
    children = await readdir(entry.root, { withFileTypes: true });
  } catch {
    return [];
  }
  const projects = [];
  for (const child of children) {
    if (!child.isDirectory()) {
      continue;
    }
    const project = await inspectProject(path.join(entry.root, child.name), entry.source, {
      ...discovery,
      env,
    });
    if (project) {
      projects.push(project);
    }
  }
  return projects;
}

function increment(counts, key) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

export async function getWallpaperEngineInventory({ env = process.env, force = false } = {}) {
  const discovery = await discoverWallpaperEngine({ env, force });
  const active = await getActiveWallpaper({ env, force });
  const roots = await projectRoots(discovery);
  const byType = new Map();
  const byCategory = new Map();
  const byRenderType = new Map();
  let total = 0;
  for (const entry of roots) {
    const projects = await projectsInRoot(entry, discovery, env);
    for (const project of projects) {
      total++;
      increment(byType, project.type);
      increment(byCategory, project.category);
      increment(byRenderType, project.renderType);
    }
  }
  return {
    total,
    byType: Object.fromEntries(byType),
    byCategory: Object.fromEntries(byCategory),
    byRenderType: Object.fromEntries(byRenderType),
    installFound: Boolean(discovery.installDir),
    workshopRoots: discovery.workshopRoots,
    libraryCount: discovery.libraryDirs.length,
    profile: active.profileName,
    active: active.engine,
    activeMonitor: active.monitor,
    roots: roots.map((entry) => entry.source),
  };
}
