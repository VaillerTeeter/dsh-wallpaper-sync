import {
  WALLPAPER_ENGINE_RENDERER_PATH,
  WALLPAPER_ENGINE_RENDERER_REVISION,
} from '../constants.js';

function rendererReady() {
  return (
    window.WebWallGL &&
    typeof window.WebWallGL.mount === 'function' &&
    window.__dshBgskinQuietRenderer === WALLPAPER_ENGINE_RENDERER_REVISION
  );
}

function refreshLiveVisual() {
  // The live renderer owns its own animation loop; theme/scope changes
  // are CSS-only and need no remount.
}

/**
 * Own the single live WPE layer; boot replacements invisibly and swap on first frame.
 * @param onStatus
 */
export function createLiveVisual(onStatus = () => {}) {
  // `active` is the live wallpaper the user can currently see. `pending`
  // is the next target booting invisibly. Keeping active alive while the
  // new target loads avoids exposing the brighter static-snapshot fallback
  // on every switch; the swap happens synchronously once the first frame is
  // ready, so the new wallpaper appears directly at its faded opacity.
  let active = null;
  let pending = null;
  let failedKey = null;
  let disposed = false;
  let rendererPromise = null;
  const destroyed = new WeakSet();

  function destroyProduct(value) {
    if (value === null || typeof value !== 'object' || typeof value.destroy !== 'function') {
      return;
    }
    if (destroyed.has(value)) {
      return;
    }
    destroyed.add(value);
    try {
      value.destroy();
    } catch {
      /* already torn down */
    }
  }

  function loadRenderer() {
    if (rendererReady()) {
      return Promise.resolve(window.WebWallGL);
    }
    if (rendererPromise !== null) {
      return rendererPromise;
    }
    rendererPromise = new Promise((resolve, reject) => {
      // An earlier plugin revision may have left a loaded or stalled
      // script tag (same module URL without the revision). Reusing such a
      // tag means its load event never fires again; always replace it.
      for (const stale of document.querySelectorAll('script[data-dsh-bgskin-webwallgl]')) {
        stale.remove();
      }
      const script = document.createElement('script');
      const finish = () => {
        if (rendererReady()) {
          resolve(window.WebWallGL);
        } else {
          reject(new Error('Patched WebWallGL did not initialize'));
        }
      };
      script.addEventListener('load', finish, { once: true });
      script.addEventListener(
        'error',
        () => {
          script.remove();
          rendererPromise = null;
          reject(new Error('WebWallGL script failed to load'));
        },
        { once: true },
      );
      script.src = `${WALLPAPER_ENGINE_RENDERER_PATH}?rev=${encodeURIComponent(WALLPAPER_ENGINE_RENDERER_REVISION)}`;
      script.async = true;
      script.dataset.dshBgskinWebwallgl = WALLPAPER_ENGINE_RENDERER_REVISION;
      document.head.append(script);
    });
    rendererPromise.catch(() => {
      rendererPromise = null;
    });
    return rendererPromise;
  }

  function release(candidate) {
    if (candidate === null || candidate.released) {
      return;
    }
    candidate.released = true;
    if (candidate.instance !== null) {
      destroyProduct(candidate.instance);
      candidate.instance = null;
    }
    if (candidate.layer !== null) {
      candidate.layer.remove();
      candidate.layer = null;
    }
  }

  function cancelPending() {
    if (pending === null) {
      return;
    }
    const candidate = pending;
    pending = null;
    release(candidate);
  }

  function releaseActive() {
    if (active === null) {
      return;
    }
    const candidate = active;
    active = null;
    release(candidate);
  }

  function stopAll() {
    cancelPending();
    releaseActive();
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.dshBgskinEngine;
    }
  }

  async function mountEngine(engine, candidate) {
    const stale = () => disposed || candidate.released || pending !== candidate;
    try {
      const renderer = await loadRenderer();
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
        onError: (error) => {
          if (disposed || candidate.released) {
            destroyProduct(error && error.instance);
            return;
          }
          const wasActive = active === candidate;
          const wasPending = pending === candidate;
          if (!wasActive && !wasPending) {
            destroyProduct(error && error.instance);
            return;
          }
          failedKey = engine.baseUrl;
          console.warn('[background-skin] Wallpaper Engine renderer stopped:', error);
          if (wasPending) {
            pending = null;
          }
          release(candidate);
          if (wasActive) {
            active = null;
          }
          // A failed next target must not leave the previous wallpaper
          // masquerading as the requested one: return to the static fallback.
          if (wasPending) {
            releaseActive();
          }
          destroyProduct(error && error.instance);
          delete document.documentElement.dataset.dshBgskinEngine;
          onStatus({
            state: 'error',
            message: String(error && error.message ? error.message : error),
          });
        },
      });
      if (stale()) {
        destroyProduct(result);
        return;
      }
      candidate.instance = result;
      const previous = active;
      active = candidate;
      pending = null;
      candidate.layer.style.removeProperty('opacity');
      document.documentElement.dataset.dshBgskinEngine = 'live';
      if (previous !== null) {
        release(previous);
      }
      onStatus({ state: 'ready' });
    } catch (error) {
      destroyProduct(error && error.instance);
      if (stale()) {
        return;
      }
      failedKey = engine.baseUrl;
      console.warn('[background-skin] Wallpaper Engine render failed:', error);
      pending = null;
      release(candidate);
      releaseActive();
      delete document.documentElement.dataset.dshBgskinEngine;
      onStatus({ state: 'error', message: String(error && error.message ? error.message : error) });
    }
  }

  function show(engine) {
    if (disposed || typeof document === 'undefined' || document.body === null) {
      return;
    }
    if (engine === null || engine.live !== true || engine.type === 'image') {
      failedKey = null;
      if (active !== null || pending !== null) {
        stopAll();
      }
      onStatus({ state: 'idle' });
      return;
    }
    const key = engine.baseUrl;
    if (key === failedKey) {
      return;
    }
    if (active !== null && active.key === key) {
      // The target changed back (or a stale pending load was superseded).
      cancelPending();
      onStatus({ state: 'ready' });
      return;
    }
    if (pending !== null && pending.key === key) {
      return;
    }
    failedKey = null;
    cancelPending();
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
    // Inline !important keeps the new layer invisible even while the old
    // active layer keeps data-dsh-bgskin-engine="live" on <html>.
    layer.style.setProperty('opacity', '0', 'important');
    document.body.prepend(layer);
    const candidate = { key, layer, instance: null, released: false };
    pending = candidate;
    onStatus({ state: 'loading' });
    void mountEngine(engine, candidate);
  }

  function dispose() {
    disposed = true;
    stopAll();
  }

  return { show, refresh: refreshLiveVisual, dispose };
}
