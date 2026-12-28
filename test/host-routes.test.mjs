import assert from 'node:assert/strict';
import test from 'node:test';

import {
  API_PREFIX,
  apply,
  DEFAULT_ACRYLIC,
  DEFAULT_FADE,
  DEFAULT_OPACITY,
  inject,
  MAX_IMAGE_BYTES,
  STATE_PATH,
} from '../src/index.js';

const noop = () => null;

const EFFECT_LABELS = [
  'background-skin: close desktop wallpaper streams',
  'background-skin: state route',
  'background-skin: image route',
  'background-skin: desktop follow route',
  'background-skin: wallpaper engine follow route',
  'background-skin: wallpaper engine inventory route',
  'background-skin: wallpaper engine assets route',
  'background-skin: wallpaper engine renderer asset route',
  'background-skin: desktop image route',
  'background-skin: desktop wallpaper events route',
  'background-skin: appearance route',
];

const EXPECTED_ROUTES = [
  { kind: 'exact', path: '/api/background-skin/state', auth: 'required' },
  { kind: 'exact', path: '/api/background-skin/image', auth: 'required' },
  { kind: 'exact', path: '/api/background-skin/desktop', auth: 'required' },
  { kind: 'exact', path: '/api/background-skin/wallpaper-engine', auth: 'required' },
  { kind: 'exact', path: '/api/background-skin/wallpaper-engine/inventory', auth: 'required' },
  { kind: 'prefix', path: '/api/background-skin/wallpaper-engine/assets', auth: 'required' },
  {
    kind: 'exact',
    path: '/api/background-skin/wallpaper-engine/webwallgl.js',
    auth: 'required',
  },
  { kind: 'exact', path: '/api/background-skin/desktop-image', auth: 'required' },
  { kind: 'exact', path: '/api/background-skin/events', auth: 'required' },
  { kind: 'exact', path: '/api/background-skin/appearance', auth: 'required' },
];

test('Host entry re-exports the DSH contract and constants', () => {
  assert.equal(inject.length, 1);
  assert.equal(inject[0], 'webServer');
  assert.equal(typeof apply, 'function');
  assert.equal(API_PREFIX, '/api/background-skin');
  assert.equal(STATE_PATH, '/api/background-skin/state');
  assert.equal(MAX_IMAGE_BYTES, 20 * 1024 * 1024);
  assert.equal(DEFAULT_OPACITY, 70);
  assert.equal(DEFAULT_FADE, 40);
  assert.equal(DEFAULT_ACRYLIC, true);
});

test('Host apply registers every route with its handler and effect label', () => {
  const registrations = [];
  const effects = [];
  const ctx = {
    effect(callback, label) {
      effects.push(label);
      return callback();
    },
    webServer: {
      register(definition) {
        registrations.push(definition);
        return noop;
      },
    },
  };
  apply(ctx);
  assert.deepEqual(effects, EFFECT_LABELS);
  assert.deepEqual(
    registrations.map(({ kind, path, auth }) => ({ kind, path, auth })),
    EXPECTED_ROUTES,
  );
  for (const registration of registrations) {
    assert.equal(typeof registration.handler, 'function');
  }
});
