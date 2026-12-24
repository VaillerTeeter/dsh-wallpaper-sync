import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { getActiveWallpaper } from './active.js';
import { discoverWallpaperEngine } from './discovery.js';
import { isDirectory } from './paths.js';
import { inspectProject } from './projects.js';

export async function getWallpaperEngineInventory({ env = process.env, force = false } = {}) {
  const discovery = await discoverWallpaperEngine({ env, force });
  const active = await getActiveWallpaper({ env, force });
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
  const byType = {};
  const byCategory = {};
  const byRenderType = {};
  let total = 0;
  for (const entry of roots) {
    let dirs;
    try {
      dirs = await readdir(entry.root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of dirs) {
      if (!child.isDirectory()) {
        continue;
      }
      const project = await inspectProject(path.join(entry.root, child.name), entry.source, {
        ...discovery,
        env,
      });
      if (!project) {
        continue;
      }
      total++;
      byType[project.type] = (byType[project.type] || 0) + 1;
      byCategory[project.category] = (byCategory[project.category] || 0) + 1;
      byRenderType[project.renderType] = (byRenderType[project.renderType] || 0) + 1;
    }
  }
  return {
    total,
    byType,
    byCategory,
    byRenderType,
    installFound: Boolean(discovery.installDir),
    workshopRoots: discovery.workshopRoots,
    libraryCount: discovery.libraryDirs.length,
    profile: active.profileName,
    active: active.engine,
    activeMonitor: active.monitor,
    roots: roots.map((entry) => entry.source),
  };
}
