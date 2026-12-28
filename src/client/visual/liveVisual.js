import { WALLPAPER_ENGINE_VENDOR_PATH as WALLPAPER_ENGINE_RENDERER_PATH } from '../../shared/endpoints.js';
import { WALLPAPER_ENGINE_RENDERER_REVISION } from '../constants.js';

function rendererReady() {
  return (
    globalThis.WebWallGL &&
    typeof globalThis.WebWallGL.mount === 'function' &&
    globalThis.__dshBgskinQuietRenderer === WALLPAPER_ENGINE_RENDERER_REVISION
  );
}

// The live renderer owns its own animation loop; theme/scope changes are CSS-only.
const refreshLiveVisual = () => null;

function destroyProduct(state, value) {
  if (
    value === null ||
    typeof value !== 'object' ||
    typeof value.destroy !== 'function' ||
    state.destroyed.has(value)
  ) {
    return;
  }
  state.destroyed.add(value);
  try {
    value.destroy();
  } catch {
    /*
    already torn down
    */
  }
}

async function loadRenderer(state) {
  if (rendererReady()) {
    return globalThis.WebWallGL;
  }
  if (state.rendererPromise !== null) {
    return state.rendererPromise;
  }
  const promise = new Promise((resolve, reject) => {
    // An earlier plugin revision may have left a loaded or stalled script tag
    // (same module URL without the revision). Reusing such a tag means its load
    // event never fires again; always replace it.
    for (const stale of document.querySelectorAll('script[data-dsh-bgskin-webwallgl]')) {
      stale.remove();
    }
    const script = document.createElement('script');
    const finish = () => {
      if (rendererReady()) {
        resolve(globalThis.WebWallGL);
      } else {
        reject(new Error('Patched WebWallGL did not initialize'));
      }
    };
    script.addEventListener('load', finish, { once: true });
    script.addEventListener(
      'error',
      () => {
        script.remove();
        reject(new Error('WebWallGL script failed to load'));
      },
      { once: true },
    );
    script.src = `${WALLPAPER_ENGINE_RENDERER_PATH}?rev=${encodeURIComponent(WALLPAPER_ENGINE_RENDERER_REVISION)}`;
    script.async = true;
    script.dataset.dshBgskinWebwallgl = WALLPAPER_ENGINE_RENDERER_REVISION;
    document.head.append(script);
  });
  state.rendererPromise = promise;
  try {
    return await promise;
  } catch (error) {
    if (state.rendererPromise === promise) {
      state.rendererPromise = null;
    }
    throw error;
  }
}

function release(state, candidate) {
  if (candidate === null || candidate.released) {
    return;
  }
  candidate.released = true;
  if (candidate.instance !== null) {
    destroyProduct(state, candidate.instance);
    candidate.instance = null;
  }
  if (candidate.layer === null) {
    return;
  }

  candidate.layer.remove();
  candidate.layer = null;
}

function cancelPending(state) {
  if (state.pending === null) {
    return;
  }
  const candidate = state.pending;
  state.pending = null;
  release(state, candidate);
}

function releaseActive(state) {
  if (state.active === null) {
    return;
  }
  const candidate = state.active;
  state.active = null;
  release(state, candidate);
}

function stopAll(state) {
  cancelPending(state);
  releaseActive(state);
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.dshBgskinEngine;
  }
}

function errorMessage(error) {
  return String(error?.message || error);
}

function handleMountError(state, engine, candidate, error) {
  const instance = error?.instance ?? null;
  if (state.disposed || candidate.released) {
    destroyProduct(state, instance);
    return;
  }
  const wasActive = state.active === candidate;
  const wasPending = state.pending === candidate;
  if (!(wasActive || wasPending)) {
    destroyProduct(state, instance);
    return;
  }
  state.failedKey = engine.baseUrl;
  if (wasPending) {
    state.pending = null;
  }
  release(state, candidate);
  if (wasActive) {
    state.active = null;
  }
  // A failed next target must not leave the previous wallpaper masquerading as
  // the requested one: return to the static fallback.
  if (wasPending) {
    releaseActive(state);
  }
  destroyProduct(state, instance);
  delete document.documentElement.dataset.dshBgskinEngine;
  state.onStatus({ state: 'error', message: errorMessage(error) });
}

async function mountEngine(state, engine, candidate) {
  const stale = () => state.disposed || candidate.released || state.pending !== candidate;
  try {
    const renderer = await loadRenderer(state);
    if (stale()) {
      return;
    }
    const result = await renderer.mount(candidate.layer, {
      source: renderer.httpSource(engine.baseUrl),
      fit: 'cover',
      fps: 30,
      volume: 0,
      autoplay: true,
      scripts: true,
      webSandbox: 'strict',
      // Vendor build is patched to hard-disable native camera parallax,
      // camera shake and window-level pointer tracking (see vendor notes).
      localAssets: 'off',
      mountTimeoutMs: 120_000,
      onError: (error) => handleMountError(state, engine, candidate, error),
    });
    if (stale()) {
      destroyProduct(state, result);
      return;
    }
    candidate.instance = result;
    const previous = state.active;
    state.active = candidate;
    state.pending = null;
    candidate.layer.style.removeProperty('opacity');
    document.documentElement.dataset.dshBgskinEngine = 'live';
    if (previous !== null) {
      release(state, previous);
    }
    state.onStatus({ state: 'ready' });
  } catch (error) {
    destroyProduct(state, error?.instance ?? null);
    if (stale()) {
      return;
    }
    state.failedKey = engine.baseUrl;
    state.pending = null;
    release(state, candidate);
    releaseActive(state);
    delete document.documentElement.dataset.dshBgskinEngine;
    state.onStatus({ state: 'error', message: errorMessage(error) });
  }
}

function createEngineLayer() {
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.dshBgskinEngineLayer = '';
  layer.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:-1',
    'pointer-events:none',
    'overflow:hidden',
    'background:transparent',
  ].join(';');
  // Inline !important keeps the new layer invisible even while the old active
  // layer keeps data-dsh-bgskin-engine="live" on <html>.
  layer.style.setProperty('opacity', '0', 'important');
  return layer;
}

function isRenderableEngine(engine) {
  return engine !== null && engine.live === true && engine.type !== 'image';
}

function showIdle(state) {
  state.failedKey = null;
  if (state.active !== null || state.pending !== null) {
    stopAll(state);
  }
  state.onStatus({ state: 'idle' });
}

function show(state, engine) {
  if (typeof document === 'undefined' || state.disposed || document.body === null) {
    return;
  }
  if (!isRenderableEngine(engine)) {
    showIdle(state);
    return;
  }
  const key = engine.baseUrl;
  if (key === state.failedKey) {
    return;
  }
  if (state.active !== null && state.active.key === key) {
    // The target changed back (or a stale pending load was superseded).
    cancelPending(state);
    state.onStatus({ state: 'ready' });
    return;
  }
  if (state.pending !== null && state.pending.key === key) {
    return;
  }
  state.failedKey = null;
  cancelPending(state);
  const layer = createEngineLayer();
  document.body.prepend(layer);
  const candidate = { key, layer, instance: null, released: false };
  state.pending = candidate;
  state.onStatus({ state: 'loading' });
  mountEngine(state, engine, candidate);
}

/**
Own the single live WPE layer; boot replacements invisibly and swap on first frame.
@param {(status: object) => void} onStatus - Callback receiving live renderer state updates.
@returns {object} Live visual controller.
*/
export function createLiveVisual(onStatus = () => null) {
  // `active` is the live wallpaper the user can currently see. `pending` is
  // the next target booting invisibly. Keeping active alive while the new
  // target loads avoids exposing the brighter static-snapshot fallback on
  // every switch; the swap happens synchronously once the first frame is
  // ready, so the new wallpaper appears directly at its faded opacity.
  const state = {
    onStatus,
    active: null,
    pending: null,
    failedKey: null,
    disposed: false,
    rendererPromise: null,
    destroyed: new WeakSet(),
  };
  return {
    show(engine) {
      show(state, engine);
    },
    refresh: refreshLiveVisual,
    dispose() {
      state.disposed = true;
      stopAll(state);
    },
  };
}
