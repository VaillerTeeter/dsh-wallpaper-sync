import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { getActiveWallpaper } from '../src/wpe/active.js';
import { parsePlaylistState } from '../src/wpe/playlist.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const BASE_SECONDS = Date.parse('2026-01-01T00:00:00Z') / 1000;
const at = (seconds) => new Date((BASE_SECONDS + seconds) * 1000);

function encodePlaylistState(monitors, magic = 'PLPV0008') {
  const parts = [];
  const u32 = (value) => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32LE(value);
    parts.push(bytes);
  };
  const text = (value) => {
    const bytes = Buffer.from(value, 'utf8');
    u32(bytes.length);
    parts.push(bytes);
  };
  text(magic);
  u32(1);
  text('wallpaperconfig');
  u32(monitors.length);
  for (const { monitor, current, pool = [] } of monitors) {
    text(monitor);
    text(current);
    for (const counter of [0, 0, 1, 0, 0]) {
      u32(counter);
    }
    u32(pool.length);
    for (const item of pool) {
      text(item);
      u32(0);
    }
  }
  return Buffer.concat(parts);
}

async function createFixture(t) {
  const tmp = await mkdtemp(path.join(testDir, '.tmp-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const install = path.join(tmp, 'wallpaper_engine');
  const workshop = path.join(tmp, 'workshop', 'content', '431960');
  // Discovery only accepts an install directory that also looks like WPE.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates a fixture under the per-test mkdtemp directory
  await mkdir(path.join(install, 'projects', 'defaultprojects'), { recursive: true });
  for (const [id, title] of [
    ['10001', 'Alpha'],
    ['10002', 'Beta'],
    ['10003', 'Gamma'],
    ['10004', 'Delta'],
  ]) {
    const dir = path.join(workshop, id);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates a scenario directory under the per-test mkdtemp directory
    await mkdir(dir, { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- writes a fixture project under the per-test mkdtemp directory
    await writeFile(
      path.join(dir, 'project.json'),
      JSON.stringify({ title, type: 'scene', file: 'scene.pkg' }),
      'utf8',
    );
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- writes a scene package fixture under the per-test mkdtemp directory
    await writeFile(path.join(dir, 'scene.pkg'), `scene-${id}`, 'utf8');
  }
  const project = (id) => path.join(workshop, id, 'project.json');
  const wpeRoot = workshop.split(path.sep).join('/');
  const wpePath = (id) => `${wpeRoot}/${id}/project.json`;
  const env = Object.fromEntries([
    ['DSH_WPE_INSTALL_DIR', install],
    ['DSH_WPE_STEAM_ROOT', path.join(tmp, 'no-steam')],
    ['DSH_WPE_WORKSHOP_ROOTS', workshop],
    ['DSH_WPE_PROFILE', 'tester'],
    ['USERNAME', 'tester'],
    ['SystemRoot', path.join(tmp, 'no-windows')],
  ]);
  const configPath = path.join(install, 'config.json');
  const playlistPath = path.join(install, 'bin', 'playliststate.bin');
  const writeConfig = async (file, when, monitor = 'Monitor0') => {
    const config = {
      tester: { general: { wallpaperconfig: { selectedwallpapers: { [monitor]: { file } } } } },
    };
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates the config parent directory under the per-test mkdtemp directory
    await mkdir(path.dirname(configPath), { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- writes config.json under the per-test mkdtemp directory
    await writeFile(configPath, JSON.stringify(config), 'utf8');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- sets mtime on the config fixture under the per-test mkdtemp directory
    await utimes(configPath, when, when);
  };
  const writePlaylist = async (when, monitors) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates the playlist parent directory under the per-test mkdtemp directory
    await mkdir(path.dirname(playlistPath), { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- writes playliststate.bin under the per-test mkdtemp directory
    await writeFile(playlistPath, encodePlaylistState(monitors));
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- sets mtime on the playlist fixture under the per-test mkdtemp directory
    await utimes(playlistPath, when, when);
  };
  const active = () => getActiveWallpaper({ env, force: true });
  return { project, wpePath, writeConfig, writePlaylist, active, playlistPath };
}

test('WPE playlist rotation, manual pick, and unrelated config rewrites keep the right wallpaper', async (t) => {
  const fixture = await createFixture(t);
  const { project, wpePath, writeConfig, writePlaylist, active } = fixture;
  const round = (id) => [
    { monitor: 'Monitor0', current: wpePath(id), pool: [wpePath('10003'), wpePath('10004')] },
  ];

  // DSH starts after a timer rotation: the playlist state is newer than the
  // last manually chosen wallpaper in config.json and must win.
  await writeConfig(project('10001'), at(100));
  await writePlaylist(at(200), round('10002'));
  const initial = await active();
  assert.equal(initial.engine.id, '10002');
  assert.equal(initial.engine.title, 'Beta');
  assert.equal(initial.selection, project('10002'));
  assert.equal(initial.profileName, 'tester');
  assert.equal(initial.monitor, 'Monitor0');

  // Timer-driven rotation only rewrites bin/playliststate.bin.
  await writePlaylist(at(300), round('10003'));
  const rotated = await active();
  assert.equal(rotated.engine.id, '10003');
  assert.equal(rotated.selection, project('10003'));

  // WPE later rewrites config.json with the same, older manual path. It did
  // not change its selection, so the rotated wallpaper stays active.
  await writeConfig(project('10001'), at(400));
  const afterConfigRewrite = await active();
  assert.equal(afterConfigRewrite.engine.id, '10003');

  // A manual pick writes config.json and wins even though playliststate.bin
  // still holds the previous rotated wallpaper.
  await writeConfig(project('10004'), at(500));
  const manual = await active();
  assert.equal(manual.engine.id, '10004');
  assert.equal(manual.selection, project('10004'));

  // Rewriting playliststate.bin without changing its active entry (for
  // example a queue reshuffle) must not undo the manual pick.
  await writePlaylist(at(600), [{ monitor: 'Monitor0', current: wpePath('10003'), pool: [] }]);
  const afterPoolRewrite = await active();
  assert.equal(afterPoolRewrite.engine.id, '10004');

  // The next timer rotation only changes playliststate.bin and takes over.
  await writePlaylist(at(700), round('10001'));
  const nextRotation = await active();
  assert.equal(nextRotation.engine.id, '10001');

  // Both files changing to the same path between two polls stays consistent.
  await writeConfig(project('10002'), at(800));
  await writePlaylist(at(801), round('10002'));
  const bothSame = await active();
  assert.equal(bothSame.engine.id, '10002');

  // Two different changes between polls: the later write wins.
  await writeConfig(project('10003'), at(900));
  await writePlaylist(at(901), round('10004'));
  const laterPlaylist = await active();
  assert.equal(laterPlaylist.engine.id, '10004');
  await writeConfig(project('10002'), at(1000));
  await writePlaylist(at(999), round('10001'));
  const laterConfig = await active();
  assert.equal(laterConfig.engine.id, '10002');
});

test('playlist state parser reads the active entry per monitor and rejects malformed data', () => {
  const current = 'D:/SteamLibrary/steamapps/workshop/content/431960/3341497849/scene.pkg';
  const pool = [
    'D:/SteamLibrary/steamapps/workshop/content/431960/3340796436/scene.pkg',
    'D:/SteamLibrary/steamapps/workshop/content/431960/3382423376/粽叶仙 -yuuhui玉汇.mp4',
  ];
  const bytes = encodePlaylistState([{ monitor: 'Monitor0', current, pool }]);
  assert.deepEqual(parsePlaylistState(bytes), {
    monitors: [{ monitor: 'Monitor0', selection: current }],
  });

  const multi = encodePlaylistState([
    { monitor: 'Monitor0', current, pool },
    { monitor: 'Monitor1', current: 'D:/wallpapers/local/project.json', pool: [] },
  ]);
  assert.deepEqual(parsePlaylistState(multi), {
    monitors: [
      { monitor: 'Monitor0', selection: current },
      { monitor: 'Monitor1', selection: 'D:/wallpapers/local/project.json' },
    ],
  });

  assert.equal(parsePlaylistState(bytes.subarray(0, -1)), null);
  assert.equal(parsePlaylistState(Buffer.concat([bytes, Buffer.from([0])])), null);
  assert.equal(parsePlaylistState(Buffer.from('not a playlist state file')), null);
  assert.equal(
    parsePlaylistState(encodePlaylistState([{ monitor: 'Monitor0', current }], 'PLPV9999')),
    null,
  );
  assert.equal(parsePlaylistState(null), null);
});

test('multi-monitor playlist state follows the config monitor and unusable state falls back to config.json', async (t) => {
  const fixture = await createFixture(t);
  const { project, wpePath, writeConfig, writePlaylist, active, playlistPath } = fixture;

  await writeConfig(project('10001'), at(100), 'Monitor1');
  await writePlaylist(at(200), [
    { monitor: 'Monitor0', current: wpePath('10002'), pool: [wpePath('10003'), wpePath('10004')] },
    { monitor: 'Monitor1', current: wpePath('10003'), pool: [wpePath('10004')] },
  ]);
  const monitorOne = await active();
  assert.equal(monitorOne.engine.id, '10003');
  assert.equal(monitorOne.monitor, 'Monitor1');

  // An unsupported state file is ignored and the config.json pick is used.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- writes a scenario config under the per-test mkdtemp directory
  await writeFile(
    playlistPath,
    encodePlaylistState([{ monitor: 'Monitor1', current: wpePath('10004') }], 'PLPV9999'),
  );
  const fallback = await active();
  assert.equal(fallback.engine.id, '10001');
  assert.equal(fallback.selection, project('10001'));

  // Once a readable state file returns with a new active entry, it wins again.
  await writePlaylist(at(300), [{ monitor: 'Monitor1', current: wpePath('10004'), pool: [] }]);
  const recovered = await active();
  assert.equal(recovered.engine.id, '10004');
  assert.equal(recovered.monitor, 'Monitor1');
});

test('first observation trusts the more recently written source', async (t) => {
  const fixture = await createFixture(t);
  const { project, wpePath, writeConfig, writePlaylist, active } = fixture;

  await writePlaylist(at(200), [{ monitor: 'Monitor0', current: wpePath('10002'), pool: [] }]);
  await writeConfig(project('10001'), at(300));
  const manualNewer = await active();
  assert.equal(manualNewer.engine.id, '10001');

  await writePlaylist(at(400), [{ monitor: 'Monitor0', current: wpePath('10003'), pool: [] }]);
  const rotatedNewer = await active();
  assert.equal(rotatedNewer.engine.id, '10003');
});
