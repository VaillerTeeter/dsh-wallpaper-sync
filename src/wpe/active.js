import { discoverWallpaperEngine } from './discovery.js';
import { findProjectDir, readProfileAndSelection } from './profiles.js';
import { inspectProject, publicEngine } from './projects.js';

export async function getActiveWallpaper({ env = process.env, force = false } = {}) {
  const discovery = await discoverWallpaperEngine({ env, force });
  const selected = await readProfileAndSelection(discovery, env);
  if (!selected.selection) {
    return { discovery, engine: null, monitor: null, selection: null, profileName: selected.profileName };
  }
  const dir = await findProjectDir(discovery, selected.selection);
  if (!dir) return { discovery, engine: null, monitor: selected.monitor, selection: selected.selection, profileName: selected.profileName };
  const project = await inspectProject(dir, 'active', { ...discovery, env });
  return {
    discovery, engine: project ? publicEngine(project) : null, project,
    monitor: selected.monitor, selection: selected.selection, profileName: selected.profileName,
  };
}
