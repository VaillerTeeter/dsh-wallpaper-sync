import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  getActiveWallpaper,
  getWallpaperEngineInventory,
  serveWallpaperEngineAsset,
  serveWebWallGl,
} from '../src/wpe/index.js';
import { safeRelative } from '../src/wpe/paths.js';
import { inspectProject } from '../src/wpe/projects.js';

const PROJECT_MANIFEST = 'project.json';
const CONTENT_TYPE = 'content-type';
const testDir = path.dirname(fileURLToPath(import.meta.url));

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value), 'utf8');
}

test('WPE discovery, project typing, inventory, and read-only asset serving survive the split', async () => {
  const tmp = await mkdtemp(path.join(testDir, '.tmp-'));
  let server;
  try {
    const install = path.join(tmp, 'wallpaper_engine');
    const workshop = path.join(tmp, 'workshop', 'content', '431960');
    const projects = path.join(install, 'projects');
    const sceneDir = path.join(workshop, '10001');
    const videoDir = path.join(workshop, '20002');
    const webDir = path.join(projects, 'defaultprojects', 'WebOne');
    const appDir = path.join(projects, 'defaultprojects', 'AppOne');
    const presetDir = path.join(projects, 'myprojects', 'PresetOne');

    await writeJson(path.join(sceneDir, PROJECT_MANIFEST), {
      title: 'Test Scene',
      type: 'scene',
      file: 'scene.pkg',
      preview: 'preview.jpg',
    });
    await writeFile(path.join(sceneDir, 'scene.pkg'), 'scene-pkg-bytes');
    await writeFile(path.join(sceneDir, 'preview.jpg'), 'fake-preview-jpeg');

    await writeJson(path.join(videoDir, PROJECT_MANIFEST), {
      title: 'Test Video',
      type: 'video',
      file: 'wall.mp4',
    });
    await writeFile(path.join(videoDir, 'wall.mp4'), 'fake-mp4-bytes');

    await writeJson(path.join(webDir, PROJECT_MANIFEST), {
      title: 'Test Web',
      type: 'web',
      file: 'index.html',
    });
    await writeFile(path.join(webDir, 'index.html'), '<!doctype html><title>wall</title>');

    await writeJson(path.join(appDir, PROJECT_MANIFEST), {
      title: 'Test App',
      type: 'application',
      file: 'app.exe',
    });

    await writeJson(path.join(presetDir, PROJECT_MANIFEST), {
      title: 'Test Preset',
      preview: 'preview.png',
      preset: { image: 'art.png' },
    });
    await writeFile(path.join(presetDir, 'art.png'), 'fake-art-png');
    await writeFile(path.join(presetDir, 'preview.png'), 'fake-preset-preview');

    const env = {
      DSH_WPE_INSTALL_DIR: install,
      DSH_WPE_STEAM_ROOT: path.join(tmp, 'no-steam'),
      DSH_WPE_WORKSHOP_ROOTS: workshop,
      DSH_WPE_PROFILE: 'tester',
      USERNAME: 'tester',
      SystemRoot: path.join(tmp, 'no-windows'),
    };
    const configPath = path.join(install, 'config.json');
    const selection = (file) => ({
      tester: {
        general: {
          wallpaperconfig: {
            selectedwallpapers: { Monitor0: { file } },
          },
        },
      },
    });
    await writeJson(configPath, selection(path.join(sceneDir, PROJECT_MANIFEST)));

    const activeScene = await getActiveWallpaper({ env, force: true });
    assert.equal(activeScene.engine.id, '10001');
    assert.equal(activeScene.engine.title, 'Test Scene');
    assert.equal(activeScene.engine.type, 'scene');
    assert.equal(activeScene.engine.renderType, 'scene');
    assert.equal(activeScene.engine.live, true);
    assert.equal(activeScene.engine.file, 'scene.pkg');
    assert.equal(activeScene.engine.baseUrl, '/api/background-skin/wallpaper-engine/assets/10001/');
    assert.equal(activeScene.engine.previewUrl, `${activeScene.engine.baseUrl}preview.jpg`);
    assert.equal(activeScene.engine.staticImageUrl, null);
    assert.equal(activeScene.monitor, 'Monitor0');

    const inventory = await getWallpaperEngineInventory({ env, force: true });
    assert.equal(inventory.installFound, true);
    assert.equal(inventory.total, 5);
    assert.deepEqual(inventory.byType, {
      scene: 1,
      video: 1,
      web: 1,
      application: 1,
      preset: 1,
    });
    assert.deepEqual(inventory.byCategory, { wallpaper: 4, preset: 1 });
    assert.deepEqual(inventory.byRenderType, {
      scene: 1,
      video: 1,
      web: 1,
      application: 1,
      image: 1,
    });
    assert.equal(inventory.active.id, '10001');
    assert.equal(inventory.activeMonitor, 'Monitor0');
    assert.deepEqual(inventory.roots, [
      'builtin-defaultprojects',
      'builtin-myprojects',
      'workshop',
    ]);

    const preset = await inspectProject(presetDir, 'test', { ...activeScene.discovery, env });
    assert.equal(preset.type, 'preset');
    assert.equal(preset.category, 'preset');
    assert.equal(preset.renderType, 'image');
    assert.equal(preset.staticImage, 'art.png');
    assert.equal(preset.file, 'art.png');
    assert.equal(preset.available, true);

    await writeJson(configPath, selection(path.join(videoDir, PROJECT_MANIFEST)));
    const activeVideo = await getActiveWallpaper({ env, force: true });
    assert.equal(activeVideo.engine.id, '20002');
    assert.equal(activeVideo.engine.type, 'video');
    assert.equal(activeVideo.engine.live, true);

    assert.deepEqual(safeRelative(tmp, 'inside/file.txt').relative, 'inside/file.txt');
    assert.equal(safeRelative(tmp, '../outside.txt'), null);
    assert.equal(safeRelative(tmp, '/absolute-outside.txt'), null);
    assert.equal(safeRelative(tmp, 'a\0b'), null);

    server = createServer(async (req, res) => {
      try {
        const { pathname } = new URL(req.url, 'http://127.0.0.1');
        if (pathname.startsWith('/assets/')) {
          await serveWallpaperEngineAsset(req, res, pathname.slice('/assets/'.length), env);
        } else if (pathname === '/renderer.js') {
          await serveWebWallGl(req, res);
        } else {
          res.statusCode = 404;
          res.end('no test route');
        }
      } catch (error) {
        console.error('test server dispatch failed', error);
        if (!res.headersSent) {
          res.statusCode = 500;
        }
        if (!res.writableEnded) {
          res.end('test dispatch error');
        }
      }
    });
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const base = `http://127.0.0.1:${server.address().port}`;

    const asset = await fetch(`${base}/assets/10001/scene.pkg`);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get(CONTENT_TYPE), 'application/octet-stream');
    assert.equal(asset.headers.get('accept-ranges'), 'bytes');
    assert.equal(asset.headers.get('cache-control'), 'no-store');
    assert.equal(await asset.text(), 'scene-pkg-bytes');

    const range = await fetch(`${base}/assets/10001/scene.pkg`, {
      headers: { range: 'bytes=0-3' },
    });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get('content-range'), 'bytes 0-3/15');
    assert.equal(await range.text(), 'scen');

    const invalidRange = await fetch(`${base}/assets/10001/scene.pkg`, {
      headers: { range: 'bytes=99-100' },
    });
    assert.equal(invalidRange.status, 416);

    const html = await fetch(
      `${base}/assets/${encodeURIComponent('local:defaultprojects:WebOne')}/index.html`,
    );
    assert.equal(html.status, 200);
    assert.match(html.headers.get(CONTENT_TYPE), /^text\/html/);
    assert.equal(html.headers.get('content-security-policy'), 'sandbox allow-scripts');
    assert.match(await html.text(), /test web|wall/i);

    const badPath = await fetch(`${base}/assets/10001/..%5Cconfig.json`);
    assert.equal(badPath.status, 400);

    const missing = await fetch(`${base}/assets/10001/nope.bin`);
    assert.equal(missing.status, 404);
    assert.equal(await missing.text(), 'Not found');

    const vendorOnDisk = await readFile(
      path.join(testDir, '..', 'vendor', 'webwallgl.global.min.js'),
    );
    const renderer = await fetch(`${base}/renderer.js`);
    assert.equal(renderer.status, 200);
    assert.equal(renderer.headers.get(CONTENT_TYPE), 'text/javascript; charset=utf-8');
    assert.equal(renderer.headers.get('content-length'), String(vendorOnDisk.length));
    const rendererBytes = Buffer.from(await renderer.arrayBuffer());
    assert.equal(rendererBytes.length, vendorOnDisk.length);
    assert.match(rendererBytes.subarray(0, 160).toString('utf8'), /__dshBgskinQuietRenderer/);
  } finally {
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
    await rm(tmp, { recursive: true, force: true });
  }
});
