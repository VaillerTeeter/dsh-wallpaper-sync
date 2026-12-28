import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { apply } from '../src/index.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const STORAGE = ['storages', 'background-skin'];
const noop = () => null;

function registerHost(cleanups) {
  const routes = [];
  apply({
    effect(callback) {
      const dispose = callback();
      if (typeof dispose === 'function') {
        cleanups.push(dispose);
      }
      return dispose;
    },
    webServer: {
      register(definition) {
        routes.push(definition);
        return noop;
      },
    },
  });
  return routes;
}

async function dispatchRequest(routes, req, res) {
  try {
    const { pathname } = new URL(req.url, 'http://127.0.0.1');
    const route =
      routes.find((entry) => entry.kind === 'exact' && entry.path === pathname) ||
      routes.find((entry) => entry.kind === 'prefix' && pathname.startsWith(`${entry.path}/`));
    if (!route) {
      res.statusCode = 404;
      res.end('no test route');
      return;
    }
    const peer =
      req.headers['x-test-anonymous'] === '1'
        ? { principal: { kind: 'guest' } }
        : { principal: { kind: 'owner' } };
    await route.handler(req, res, peer);
  } catch {
    if (!res.headersSent) {
      res.statusCode = 500;
    }
    if (!res.writableEnded) {
      res.end('test dispatch error');
    }
  }
}

async function createHarness() {
  const tmp = await mkdtemp(path.join(testDir, '.tmp-'));
  const previousDshHome = process.env.DSH_HOME;
  const previousAppData = process.env.APPDATA;
  process.env.DSH_HOME = path.join(tmp, 'home');
  process.env.APPDATA = path.join(tmp, 'appdata');
  const storage = path.join(process.env.DSH_HOME, ...STORAGE);
  const cleanups = [];
  const routes = registerHost(cleanups);
  const server = createServer((req, res) => {
    dispatchRequest(routes, req, res);
  });
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = async (pathname, init) => {
    const response = await fetch(base + pathname, init);
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: response.status, body, headers: response.headers };
  };
  return { tmp, previousDshHome, previousAppData, storage, cleanups, server, json, base };
}

async function cleanupHarness(harness) {
  await new Promise((resolve) => {
    harness.server.close(resolve);
  });
  for (const cleanup of harness.cleanups.toReversed()) {
    try {
      cleanup();
    } catch {
      /* best effort test teardown */
    }
  }
  if (harness.previousDshHome === undefined) {
    Reflect.deleteProperty(process.env, 'DSH_HOME');
  } else {
    process.env.DSH_HOME = harness.previousDshHome;
  }
  if (harness.previousAppData === undefined) {
    Reflect.deleteProperty(process.env, 'APPDATA');
  } else {
    process.env.APPDATA = harness.previousAppData;
  }
  await rm(harness.tmp, { recursive: true, force: true });
}

async function verifyInitialState(harness) {
  const initial = await harness.json('/api/background-skin/state');
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.body, {
    mode: 'none',
    image: null,
    engine: null,
    opacity: 70,
    fade: 40,
    acrylic: true,
  });
  const denied = await harness.json('/api/background-skin/state', {
    headers: { 'x-test-anonymous': '1' },
  });
  assert.equal(denied.status, 403);
  assert.deepEqual(denied.body, { code: 'forbidden' });
}

async function verifyUpload(harness) {
  const encodedName = encodeURIComponent('我的 背景.png');
  const uploaded = await harness.json(`/api/background-skin/image?name=${encodedName}`, {
    method: 'PUT',
    headers: { 'content-type': 'image/png' },
    body: PNG,
  });
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.body.mode, 'custom');
  assert.equal(uploaded.body.image.kind, 'custom');
  assert.equal(uploaded.body.image.name, '我的 背景.png');
  assert.equal(uploaded.body.image.mime, 'image/png');
  assert.equal(uploaded.body.image.bytes, PNG.length);
  assert.match(uploaded.body.image.version, /^[\da-z-]{8,80}$/);
  const firstVersion = uploaded.body.image.version;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the per-test temporary DSH_HOME storage fixture
  const stored = await readdir(harness.storage);
  assert.ok(stored.includes('state.json'));
  assert.ok(stored.includes(`wallpaper-${firstVersion}.png`));
  const served = await fetch(harness.base + uploaded.body.image.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), PNG);
  const staleImage = await harness.json('/api/background-skin/image?v=stale');
  assert.equal(staleImage.status, 404);
  return firstVersion;
}

async function verifyAnimatedUploadRejected(harness) {
  const apng = Buffer.concat([
    PNG.subarray(0, 8),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('acTL'),
    Buffer.alloc(4),
  ]);
  const animated = await harness.json('/api/background-skin/image?name=animated.png', {
    method: 'PUT',
    headers: { 'content-type': 'image/png' },
    body: apng,
  });
  assert.equal(animated.status, 415);
  assert.deepEqual(animated.body, { code: 'animated-image' });
}

async function verifyAppearance(harness, firstVersion) {
  const appearance = await harness.json('/api/background-skin/appearance', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ opacity: 55, fade: 25, acrylic: false }),
  });
  assert.equal(appearance.status, 200);
  assert.equal(appearance.body.mode, 'custom');
  assert.equal(appearance.body.opacity, 55);
  assert.equal(appearance.body.fade, 25);
  assert.equal(appearance.body.acrylic, false);
  assert.equal(appearance.body.image.version, firstVersion);
  const badAppearance = await harness.json('/api/background-skin/appearance', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ opacity: 5, fade: 25, acrylic: true }),
  });
  assert.equal(badAppearance.status, 400);
  assert.deepEqual(badAppearance.body, { code: 'invalid-appearance' });
}

async function verifyDesktopFollow(harness, firstVersion) {
  const source = path.join(
    process.env.APPDATA,
    'Microsoft',
    'Windows',
    'Themes',
    'TranscodedWallpaper',
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- creates a directory under the per-test temporary APPDATA fixture
  await mkdir(path.dirname(source), { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- writes a wallpaper fixture under the per-test temporary APPDATA directory
  await writeFile(source, PNG);
  const following = await harness.json('/api/background-skin/desktop', { method: 'PUT' });
  assert.equal(following.status, 200);
  assert.equal(following.body.mode, 'desktop');
  assert.equal(following.body.engine, null);
  assert.equal(following.body.image.kind, 'desktop');
  assert.equal(following.body.opacity, 55);
  assert.equal(following.body.fade, 25);
  assert.equal(following.body.acrylic, false);
  assert.match(following.body.image.url, /^\/api\/background-skin\/desktop-image\?v=/);
  const desktopImage = await fetch(harness.base + following.body.image.url);
  assert.equal(desktopImage.status, 200);
  assert.deepEqual(Buffer.from(await desktopImage.arrayBuffer()), PNG);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the per-test temporary DSH_HOME storage fixture
  const stored = await readdir(harness.storage);
  assert.ok(stored.includes('preference.json'));
  assert.ok(stored.includes('desktop.json'));
  assert.ok(stored.includes(`desktop-wallpaper-${following.body.image.version}.png`));
  assert.ok(stored.includes(`wallpaper-${firstVersion}.png`));
  const controller = new AbortController();
  const stream = await fetch(`${harness.base}/api/background-skin/events`, {
    signal: controller.signal,
  });
  assert.equal(stream.status, 200);
  assert.match(stream.headers.get('content-type'), /^text\/event-stream/);
  const reader = stream.body.getReader();
  const first = await reader.read();
  assert.match(Buffer.from(first.value).toString('utf8'), /event: update/);
  controller.abort();
}

async function verifyReset(harness) {
  const reset = await harness.json('/api/background-skin/image', { method: 'DELETE' });
  assert.equal(reset.status, 200);
  assert.equal(reset.body.mode, 'none');
  assert.equal(reset.body.image, null);
  assert.equal(reset.body.engine, null);
  assert.equal(reset.body.opacity, 55);
  assert.equal(reset.body.fade, 25);
  assert.equal(reset.body.acrylic, false);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the per-test temporary DSH_HOME storage fixture
  assert.deepEqual(await readdir(harness.storage), ['appearance.json']);
  const appearance = JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the appearance fixture under the per-test temporary DSH_HOME
    await readFile(path.join(harness.storage, 'appearance.json'), 'utf8'),
  );
  assert.deepEqual(appearance, { schema: 2, opacity: 55, fade: 25, acrylic: false });
}

test('Host routes preserve custom image, appearance, desktop snapshot, and reset behavior', async () => {
  const harness = await createHarness();
  try {
    await verifyInitialState(harness);
    const firstVersion = await verifyUpload(harness);
    await verifyAnimatedUploadRejected(harness);
    await verifyAppearance(harness, firstVersion);
    if (process.platform === 'win32') {
      await verifyDesktopFollow(harness, firstVersion);
    }
    await verifyReset(harness);
  } finally {
    await cleanupHarness(harness);
  }
});
