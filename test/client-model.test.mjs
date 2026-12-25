import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeAppearance } from '../src/client/model/appearance.js';
import { normalizeEngine } from '../src/client/model/engine.js';
import { normalizeImage } from '../src/client/model/image.js';
import { errorKey, isBusyPhase, parsePayload } from '../src/client/model/state.js';
import { DEFAULT_APPEARANCE, appearanceEquals, pickAppearance } from '../src/shared/appearance.js';

test('client appearance helpers keep their normalization and equality contracts', () => {
  assert.deepEqual(normalizeAppearance(null), { opacity: 70, fade: 40, acrylic: true });
  assert.deepEqual(normalizeAppearance({ opacity: 10, fade: 100, acrylic: false }), {
    opacity: 10,
    fade: 100,
    acrylic: false,
  });
  assert.deepEqual(normalizeAppearance({ opacity: 101, fade: -1, acrylic: 'yes' }), {
    opacity: 70,
    fade: 40,
    acrylic: true,
  });
  const picked = pickAppearance({ opacity: 50, fade: 30, acrylic: false, extra: 'ignored' });
  assert.deepEqual(picked, { opacity: 50, fade: 30, acrylic: false });
  assert.equal(
    appearanceEquals(picked, { ...DEFAULT_APPEARANCE, opacity: 50, fade: 30, acrylic: false }),
    true,
  );
  assert.equal(appearanceEquals(picked, { ...picked, fade: 31 }), false);
  assert.equal(Object.isFrozen(DEFAULT_APPEARANCE), true);
});

test('image descriptors normalize trusted routes and reject malformed versions', () => {
  const custom = normalizeImage({
    kind: 'custom',
    version: 'abc12345',
    mime: 'image/png',
    name: 'a.png',
    bytes: 12,
  });
  assert.equal(custom.url, '/api/background-skin/image?v=abc12345');
  const desktop = normalizeImage({
    kind: 'desktop',
    version: 'abc12345',
    mime: 'image/jpeg',
    name: 'desk',
    bytes: 5,
  });
  assert.equal(desktop.url, '/api/background-skin/desktop-image?v=abc12345');
  assert.equal(normalizeImage({ kind: 'custom', version: 'short' }), null);
  assert.equal(normalizeImage(null), null);
  const base = '/api/background-skin/wallpaper-engine/assets/123/';
  const picture = normalizeImage({
    kind: 'wallpaper-engine',
    version: 'abc12345',
    mime: 'image/png',
    name: 'pic',
    bytes: 0,
    url: `${base}art.png`,
  });
  assert.equal(picture.url, `${base}art.png`);
  const untrusted = normalizeImage({
    kind: 'wallpaper-engine',
    version: 'abc12345',
    url: 'https://example.invalid/art.png',
  });
  assert.equal(untrusted.url, '/api/background-skin/image?v=abc12345');
});

test('engine descriptors normalize trusted URLs and reject invalid bases', () => {
  const base = '/api/background-skin/wallpaper-engine/assets/123/';
  const engine = normalizeEngine({
    id: '123',
    title: 'Scene',
    type: 'scene',
    renderType: 'scene',
    live: true,
    baseUrl: base,
    previewUrl: `${base}preview.jpg`,
    staticImageUrl: 'https://example.invalid/x.png',
  });
  assert.equal(engine.live, true);
  assert.equal(engine.previewUrl, `${base}preview.jpg`);
  assert.equal(engine.staticImageUrl, null);
  assert.equal(normalizeEngine({ id: '123', title: 'bad', baseUrl: '/api/other/' }), null);
  assert.equal(normalizeEngine(null), null);
});

test('payload parsing keeps its mode and image validation contracts', () => {
  const parsed = parsePayload({
    mode: 'desktop',
    image: { kind: 'desktop', version: 'abcdefgh', mime: 'image/png', name: 'desk', bytes: 5 },
    opacity: 60,
    fade: 20,
    acrylic: false,
  });
  assert.deepEqual(parsed, {
    mode: 'desktop',
    image: {
      version: 'abcdefgh',
      url: '/api/background-skin/desktop-image?v=abcdefgh',
      mime: 'image/png',
      name: 'desk',
      bytes: 5,
    },
    engine: null,
    opacity: 60,
    fade: 20,
    acrylic: false,
  });
  assert.equal(parsePayload({ mode: 'unexpected', image: null }).mode, 'none');
  const image = { kind: 'custom', version: 'abcdefgh', mime: 'image/png', name: 'x', bytes: 1 };
  assert.equal(parsePayload({ mode: 'unexpected', image }).mode, 'custom');
  assert.equal(parsePayload({ mode: 'none', image }).mode, 'custom');
  assert.throws(
    () => parsePayload({ mode: 'custom', image: { version: 'short' } }),
    (error) => error.code === 'bad-response',
  );
});

test('busy phases and error keys map to their fallback labels', () => {
  for (const phase of ['saving', 'clearing', 'following', 'unfollowing']) {
    assert.equal(isBusyPhase(phase), true);
  }
  for (const phase of ['idle', 'loading', 'loadError']) {
    assert.equal(isBusyPhase(phase), false);
  }
  assert.equal(errorKey({ code: 'too-large' }, 'saveFailed'), 'tooLarge');
  assert.equal(errorKey({ code: 'animated-image' }, 'saveFailed'), 'animated');
  assert.equal(errorKey({ code: 'unsupported-format' }, 'saveFailed'), 'unsupported');
  assert.equal(errorKey({ code: 'empty-image' }, 'saveFailed'), 'unsupported');
  assert.equal(errorKey({ code: 'invalid-image' }, 'saveFailed'), 'unsupported');
  assert.equal(errorKey({ code: 'something-else' }, 'saveFailed'), 'saveFailed');
});
