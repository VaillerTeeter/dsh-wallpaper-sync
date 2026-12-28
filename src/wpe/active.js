import { discoverWallpaperEngine } from './discovery.js';
import { readPlaylistState } from './playlist.js';
import { findProjectDir, readProfileAndSelection } from './profiles.js';
import { inspectProject, publicEngine } from './projects.js';

/**
Wallpaper Engine records manual picks in config.json and playlist rotation
(timer or "next wallpaper") in bin/playliststate.bin. Remember which source
changed last, so a later rewrite of the other file, still carrying its older
path, cannot take over again.
*/
const selectionState = { last: null };

function createSelection(key, config, playlist) {
  const state = {
    key,
    configSelection: config.selection,
    playlistSelection: playlist === null ? null : playlist.selection,
    source: 'config',
  };
  if (
    playlist !== null &&
    (config.selection === null ||
      (config.selection !== playlist.selection && (playlist.mtimeMs ?? 0) > (config.mtimeMs ?? 0)))
  ) {
    state.source = 'playlist';
  }
  return state;
}

function pickWhenBothChanged(config, playlist) {
  if (config.selection === playlist.selection) {
    return 'config';
  }
  return playlist.mtimeMs > config.mtimeMs ? 'playlist' : 'config';
}

function nextSource(previous, config, playlist) {
  if (playlist === null || playlist.selection === null) {
    return 'config';
  }
  if (config.selection === null) {
    return 'playlist';
  }
  const isConfigChanged = config.selection !== previous.configSelection;
  const isPlaylistChanged = playlist.selection !== previous.playlistSelection;
  if (isConfigChanged && !isPlaylistChanged) {
    return 'config';
  }
  if (isPlaylistChanged && !isConfigChanged) {
    return 'playlist';
  }
  if (!isConfigChanged) {
    return previous.source;
  }
  return pickWhenBothChanged(config, playlist);
}

function nextObservation(prior, key, config, playlist) {
  if (prior === null || prior.key !== key) {
    return createSelection(key, config, playlist);
  }
  return {
    key,
    configSelection: config.selection,
    playlistSelection: playlist === null ? null : playlist.selection,
    source: nextSource(prior, config, playlist),
  };
}

function resolveSelection(key, config, playlist) {
  const current = nextObservation(selectionState.last, key, config, playlist);
  selectionState.last = current;
  return current.source === 'playlist'
    ? (current.playlistSelection ?? current.configSelection)
    : (current.configSelection ?? current.playlistSelection);
}

function selectionKey(discovery, selected) {
  return JSON.stringify([
    discovery.installDir || '',
    selected.profileName || '',
    selected.monitor || '',
  ]);
}

function emptyEngineResult(discovery, selected, monitor, selection) {
  return {
    discovery,
    engine: null,
    monitor,
    selection,
    profileName: selected.profileName,
  };
}

function pickMonitor(selected, playlist) {
  return selected.monitor ?? playlist?.monitor ?? null;
}

export async function getActiveWallpaper({ env = process.env, force = false } = {}) {
  const discovery = await discoverWallpaperEngine({ env, force });
  const selected = await readProfileAndSelection(discovery, env);
  const playlist = await readPlaylistState(discovery.installDir, selected.monitor);
  const key = selectionKey(discovery, selected);
  const config = { selection: selected.selection, mtimeMs: selected.configMtimeMs };
  const selection = resolveSelection(key, config, playlist);
  const monitor = pickMonitor(selected, playlist);
  if (!selection) {
    return emptyEngineResult(discovery, selected, monitor, null);
  }
  const dir = await findProjectDir(discovery, selection);
  if (!dir) {
    return emptyEngineResult(discovery, selected, monitor, selection);
  }
  const project = await inspectProject(dir, 'active', { ...discovery, env });
  return {
    discovery,
    engine: project ? publicEngine(project) : null,
    project,
    monitor,
    selection,
    profileName: selected.profileName,
  };
}
