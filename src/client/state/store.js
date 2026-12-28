import {
  appearanceEquals,
  DEFAULT_APPEARANCE,
  MAX_FADE,
  MAX_OPACITY,
  MIN_FADE,
  MIN_OPACITY,
  pickAppearance,
} from '../../shared/appearance.js';
import {
  APPEARANCE_PATH,
  DESKTOP_PATH,
  IMAGE_PATH,
  STATE_PATH,
  WALLPAPER_ENGINE_PATH,
} from '../../shared/endpoints.js';
import { MAX_IMAGE_BYTES } from '../../shared/limits.js';
import { ACCEPTED_TYPES } from '../constants.js';
import { normalizeAppearance } from '../model/appearance.js';
import { errorKey, isBusyPhase, parsePayload } from '../model/state.js';
import { requestJson } from '../services/http.js';

const BAD_RESPONSE = 'bad-response';
const DESKTOP_MODE = 'desktop';
const WALLPAPER_ENGINE_MODE = 'wallpaper-engine';

function createStoreState() {
  return {
    snapshot: {
      loaded: false,
      mode: 'none',
      image: null,
      engine: null,
      engineStatus: null,
      ...DEFAULT_APPEARANCE,
      phase: 'loading',
      error: null,
      notice: null,
    },
    listeners: new Set(),
    disposed: false,
    activeController: null,
    lastSavedAppearance: { ...DEFAULT_APPEARANCE },
    desiredAppearance: null,
    appearanceTimer: null,
    appearanceSaving: false,
  };
}

function emit(state, patch) {
  state.snapshot = { ...state.snapshot, ...patch };
  for (const listener of state.listeners) {
    try {
      listener();
    } catch {
      // A failing subscriber must not prevent the remaining listeners from running.
    }
  }
}

function adoptAppearance(state, next) {
  if (state.desiredAppearance === null) {
    state.lastSavedAppearance = pickAppearance(next);
    return { ...state.lastSavedAppearance };
  }
  return { ...state.desiredAppearance };
}

function badResponse(message) {
  const error = new Error(message);
  error.code = BAD_RESPONSE;
  return error;
}

function isCurrent(state, controller) {
  return !state.disposed && state.activeController === controller;
}

function startAction(state, phase) {
  if (state.disposed || isBusyPhase(state.snapshot.phase) || !state.snapshot.loaded) {
    return null;
  }
  if (state.activeController !== null) {
    state.activeController.abort();
  }
  const controller = new AbortController();
  state.activeController = controller;
  emit(state, { phase, error: null, notice: null });
  return controller;
}

function completeAction(state, next, config) {
  const appearance = adoptAppearance(state, next);
  const notice = config.notice ? config.notice(next) : null;
  const overrides = config.overrides ? config.overrides(next) : {};
  emit(state, {
    loaded: true,
    mode: next.mode,
    image: next.image,
    engine: next.engine,
    ...appearance,
    phase: 'idle',
    error: null,
    notice,
    ...overrides,
  });
}

async function runAction(state, controller, config) {
  try {
    const payload = await config.request(controller.signal);
    const next = parsePayload(payload);
    if (config.validate && !config.validate(next)) {
      throw badResponse(config.errorMessage);
    }
    if (!isCurrent(state, controller)) {
      return;
    }
    state.activeController = null;
    completeAction(state, next, config);
  } catch (error) {
    if (!isCurrent(state, controller) || error.name === 'AbortError') {
      return;
    }
    state.activeController = null;
    emit(state, { phase: 'idle', error: errorKey(error, config.failureKey), notice: null });
  }
}

async function loadStore(state) {
  if (state.disposed) {
    return;
  }
  if (state.activeController !== null) {
    state.activeController.abort();
  }
  const controller = new AbortController();
  state.activeController = controller;
  emit(state, { phase: 'loading', error: null, notice: null });
  try {
    const payload = await requestJson(STATE_PATH, { signal: controller.signal });
    if (!isCurrent(state, controller)) {
      return;
    }
    const next = parsePayload(payload);
    state.activeController = null;
    const appearance = adoptAppearance(state, next);
    emit(state, {
      loaded: true,
      mode: next.mode,
      image: next.image,
      engine: next.engine,
      ...appearance,
      phase: 'idle',
      error: null,
      notice: null,
    });
  } catch (error) {
    if (!isCurrent(state, controller) || error.name === 'AbortError') {
      return;
    }
    state.activeController = null;
    emit(state, {
      loaded: false,
      mode: 'none',
      image: null,
      engine: null,
      phase: 'loadError',
      error: null,
      notice: null,
    });
  }
}

async function saveImage(state, file) {
  if (state.disposed || isBusyPhase(state.snapshot.phase)) {
    return;
  }
  if (!(file && ACCEPTED_TYPES.has(file.type))) {
    emit(state, { error: 'invalidType', notice: null });
    return;
  }
  if (file.size === 0) {
    emit(state, { error: 'unsupported', notice: null });
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    emit(state, { error: 'tooLarge', notice: null });
    return;
  }
  const controller = startAction(state, 'saving');
  if (controller === null) {
    return;
  }
  const query = encodeURIComponent(file.name || 'background');
  await runAction(state, controller, {
    request: (signal) =>
      requestJson(`${IMAGE_PATH}?name=${query}`, {
        method: 'PUT',
        headers: { 'content-type': file.type },
        body: file,
        signal,
      }),
    validate: (next) => next.mode === 'custom' && next.image !== null,
    errorMessage: 'Saved image response was malformed',
    failureKey: 'saveFailed',
    notice: () => 'saved',
  });
}

async function clearImage(state) {
  const controller = startAction(state, 'clearing');
  if (controller === null) {
    return;
  }
  await runAction(state, controller, {
    request: (signal) => requestJson(IMAGE_PATH, { method: 'DELETE', signal }),
    validate: (next) => next.image === null,
    errorMessage: 'Reset response still contained an image',
    failureKey: 'clearFailed',
    notice: () => 'cleared',
    overrides: () => ({ image: null, engine: null }),
  });
}

async function followDesktopMode(state) {
  const controller = startAction(state, 'following');
  if (controller === null) {
    return;
  }
  await runAction(state, controller, {
    request: (signal) => requestJson(DESKTOP_PATH, { method: 'PUT', signal }),
    validate: (next) => next.mode === DESKTOP_MODE,
    errorMessage: 'Desktop follow response was malformed',
    failureKey: 'followFailed',
    notice: (next) => (next.image === null ? null : 'following'),
  });
}

async function unfollowDesktopMode(state) {
  if (state.snapshot.mode !== DESKTOP_MODE) {
    return;
  }
  const controller = startAction(state, 'unfollowing');
  if (controller === null) {
    return;
  }
  await runAction(state, controller, {
    request: (signal) => requestJson(DESKTOP_PATH, { method: 'DELETE', signal }),
    validate: (next) => next.mode !== DESKTOP_MODE,
    errorMessage: 'Desktop stop response was malformed',
    failureKey: 'unfollowFailed',
  });
}

async function followWallpaperEngineMode(state) {
  const controller = startAction(state, 'following');
  if (controller === null) {
    return;
  }
  await runAction(state, controller, {
    request: (signal) => requestJson(WALLPAPER_ENGINE_PATH, { method: 'PUT', signal }),
    validate: (next) => next.mode === WALLPAPER_ENGINE_MODE,
    errorMessage: 'Wallpaper Engine follow response was malformed',
    failureKey: 'wpeFollowFailed',
    notice: (next) => (next.image === null ? null : 'wpeFollowing'),
  });
}

async function unfollowWallpaperEngineMode(state) {
  if (state.snapshot.mode !== WALLPAPER_ENGINE_MODE) {
    return;
  }
  const controller = startAction(state, 'unfollowing');
  if (controller === null) {
    return;
  }
  await runAction(state, controller, {
    request: (signal) => requestJson(WALLPAPER_ENGINE_PATH, { method: 'DELETE', signal }),
    validate: (next) => next.mode !== WALLPAPER_ENGINE_MODE,
    errorMessage: 'Wallpaper Engine stop response was malformed',
    failureKey: 'wpeUnfollowFailed',
  });
}

function shouldRefreshDesktop(state) {
  const { snapshot } = state;
  const isFollowing = snapshot.mode === DESKTOP_MODE || snapshot.mode === WALLPAPER_ENGINE_MODE;
  return (
    !state.disposed && isFollowing && snapshot.phase === 'idle' && state.activeController === null
  );
}

function imageVersion(image) {
  return image?.version ?? null;
}

function desktopStateChanged(state, next, appearance) {
  const current = state.snapshot;
  return (
    next.mode !== current.mode ||
    imageVersion(next.image) !== imageVersion(current.image) ||
    JSON.stringify(next.engine) !== JSON.stringify(current.engine) ||
    !appearanceEquals(appearance, current)
  );
}

async function refreshDesktop(state) {
  if (!shouldRefreshDesktop(state)) {
    return;
  }
  const controller = new AbortController();
  state.activeController = controller;
  try {
    const payload = await requestJson(STATE_PATH, { signal: controller.signal });
    if (!isCurrent(state, controller)) {
      return;
    }
    const next = parsePayload(payload);
    state.activeController = null;
    const appearance = adoptAppearance(state, next);
    if (desktopStateChanged(state, next, appearance)) {
      emit(state, {
        loaded: true,
        mode: next.mode,
        image: next.image,
        engine: next.engine,
        ...appearance,
      });
    }
  } catch {
    if (state.activeController === controller) {
      state.activeController = null;
    }
  }
}

function pendingAppearanceMatches(state, value) {
  return state.desiredAppearance !== null && appearanceEquals(state.desiredAppearance, value);
}

function settleSavedAppearance(state, value, saved) {
  if (!pendingAppearanceMatches(state, value)) {
    return;
  }
  state.desiredAppearance = null;
  if (!appearanceEquals(saved, state.snapshot)) {
    emit(state, { ...saved });
  }
}

function settleFailedAppearance(state, value) {
  if (!pendingAppearanceMatches(state, value)) {
    return;
  }
  state.desiredAppearance = null;
  emit(state, { ...state.lastSavedAppearance, error: 'appearanceSaveFailed', notice: null });
}

function scheduleAppearanceFlush(state) {
  if (state.disposed || state.desiredAppearance === null || state.appearanceTimer !== null) {
    return;
  }
  state.appearanceTimer = setTimeout(() => {
    state.appearanceTimer = null;
    flushAppearance(state);
  }, 120);
}

async function flushAppearance(state) {
  if (state.disposed || state.desiredAppearance === null || state.appearanceSaving) {
    return;
  }
  const value = { ...state.desiredAppearance };
  state.appearanceSaving = true;
  try {
    const payload = await requestJson(APPEARANCE_PATH, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(value),
    });
    if (state.disposed) {
      return;
    }
    const saved = normalizeAppearance(payload);
    state.lastSavedAppearance = saved;
    settleSavedAppearance(state, value, saved);
  } catch {
    if (!state.disposed) {
      settleFailedAppearance(state, value);
    }
  } finally {
    state.appearanceSaving = false;
    scheduleAppearanceFlush(state);
  }
}

function clampInteger(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function applyAppearanceField(next, field, value) {
  switch (field) {
    case 'opacity': {
      if (!Number.isSafeInteger(value)) {
        return false;
      }
      next.opacity = clampInteger(value, MIN_OPACITY, MAX_OPACITY);
      return true;
    }
    case 'fade': {
      if (!Number.isSafeInteger(value)) {
        return false;
      }
      next.fade = clampInteger(value, MIN_FADE, MAX_FADE);
      return true;
    }
    case 'acrylic': {
      if (typeof value !== 'boolean') {
        return false;
      }
      next.acrylic = value;
      return true;
    }
    default: {
      return false;
    }
  }
}

function adjustAppearance(state, field, value) {
  if (state.disposed) {
    return;
  }
  const base =
    state.desiredAppearance === null ? pickAppearance(state.snapshot) : state.desiredAppearance;
  const next = { ...base };
  if (!applyAppearanceField(next, field, value)) {
    return;
  }
  if (state.desiredAppearance === null && appearanceEquals(next, state.snapshot)) {
    return;
  }
  state.desiredAppearance = next;
  if (state.appearanceTimer !== null) {
    clearTimeout(state.appearanceTimer);
  }
  state.appearanceTimer = setTimeout(() => {
    state.appearanceTimer = null;
    flushAppearance(state);
  }, 180);
  emit(state, { ...next, error: null, notice: null });
}

function subscribe(state, listener) {
  state.listeners.add(listener);
  return () => {
    state.listeners.delete(listener);
  };
}

function dismissTransient(state) {
  if (state.snapshot.error === null && state.snapshot.notice === null) {
    return;
  }
  emit(state, { error: null, notice: null });
}

function normalizedEngineStatus(status) {
  if (!status || typeof status !== 'object') {
    return null;
  }
  return {
    state: String(status.state || 'idle'),
    message: typeof status.message === 'string' ? status.message.slice(0, 400) : '',
  };
}

function reportEngineStatus(state, status) {
  if (state.disposed) {
    return;
  }
  const next = normalizedEngineStatus(status);
  if (JSON.stringify(next) === JSON.stringify(state.snapshot.engineStatus)) {
    return;
  }
  emit(state, { engineStatus: next });
}

function disposeStore(state) {
  state.disposed = true;
  if (state.activeController !== null) {
    state.activeController.abort();
  }
  state.activeController = null;
  if (state.appearanceTimer !== null) {
    clearTimeout(state.appearanceTimer);
  }
  state.appearanceTimer = null;
  state.desiredAppearance = null;
  state.listeners.clear();
}

/**
Client-side source of truth for the wallpaper mode, appearance, and transient UI state.
@returns {object} Store API with actions, snapshot access, and subscriptions.
*/
export function createStore() {
  const state = createStoreState();
  return {
    load: () => loadStore(state),
    save: (file) => saveImage(state, file),
    clear: () => clearImage(state),
    followDesktop: () => followDesktopMode(state),
    unfollowDesktop: () => unfollowDesktopMode(state),
    followWallpaperEngine: () => followWallpaperEngineMode(state),
    unfollowWallpaperEngine: () => unfollowWallpaperEngineMode(state),
    refreshDesktop: () => refreshDesktop(state),
    adjustAppearance: (field, value) => adjustAppearance(state, field, value),
    subscribe: (listener) => subscribe(state, listener),
    getSnapshot: () => state.snapshot,
    dismissTransient: () => dismissTransient(state),
    reportEngineStatus: (status) => reportEngineStatus(state, status),
    dispose: () => disposeStore(state),
  };
}
