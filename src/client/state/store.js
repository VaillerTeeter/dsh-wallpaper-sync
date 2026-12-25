import { appearanceEquals, pickAppearance } from '../../shared/appearance.js';
import {
  ACCEPTED_TYPES,
  APPEARANCE_PATH,
  DEFAULT_APPEARANCE,
  DESKTOP_PATH,
  IMAGE_PATH,
  MAX_FADE,
  MAX_IMAGE_BYTES,
  MAX_OPACITY,
  MIN_FADE,
  MIN_OPACITY,
  STATE_PATH,
  WALLPAPER_ENGINE_PATH,
} from '../constants.js';
import { normalizeAppearance } from '../model/appearance.js';
import { errorKey, isBusyPhase, parsePayload } from '../model/state.js';
import { requestJson } from '../services/http.js';

const BAD_RESPONSE = 'bad-response';
const DESKTOP_MODE = 'desktop';
const WALLPAPER_ENGINE_MODE = 'wallpaper-engine';

/** Client-side source of truth for the wallpaper mode, appearance, and transient UI state. */
export function createStore() {
  let snapshot = {
    loaded: false,
    mode: 'none',
    image: null,
    engine: null,
    engineStatus: null,
    ...DEFAULT_APPEARANCE,
    phase: 'loading',
    error: null,
    notice: null,
  };
  const listeners = new Set();
  let disposed = false;
  let activeController = null;
  let lastSavedAppearance = { ...DEFAULT_APPEARANCE };
  let desiredAppearance = null;
  let appearanceTimer = null;
  let appearanceSaving = false;

  function emit(patch) {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        console.error('[background-skin] store listener failed', error);
      }
    }
  }

  function adoptAppearance(next) {
    if (desiredAppearance === null) {
      lastSavedAppearance = pickAppearance(next);
      return { ...lastSavedAppearance };
    }
    return { ...desiredAppearance };
  }

  async function load() {
    if (disposed) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'loading', error: null, notice: null });
    try {
      const payload = await requestJson(STATE_PATH, { signal: controller.signal });
      if (disposed || activeController !== controller) {
        return;
      }
      const next = parsePayload(payload);
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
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
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({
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

  async function save(file) {
    if (disposed || isBusyPhase(snapshot.phase)) {
      return;
    }
    if (!file || !ACCEPTED_TYPES.has(file.type)) {
      emit({ error: 'invalidType', notice: null });
      return;
    }
    if (file.size <= 0) {
      emit({ error: 'unsupported', notice: null });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      emit({ error: 'tooLarge', notice: null });
      return;
    }
    if (!snapshot.loaded) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'saving', error: null, notice: null });
    try {
      const query = encodeURIComponent(file.name || 'background');
      const payload = await requestJson(`${IMAGE_PATH}?name=${query}`, {
        method: 'PUT',
        headers: { 'content-type': file.type },
        body: file,
        signal: controller.signal,
      });
      const next = parsePayload(payload);
      if (next.mode !== 'custom' || next.image === null) {
        const error = new Error('Saved image response was malformed');
        error.code = BAD_RESPONSE;
        throw error;
      }
      if (disposed || activeController !== controller) {
        return;
      }
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
        loaded: true,
        mode: next.mode,
        image: next.image,
        engine: next.engine,
        ...appearance,
        phase: 'idle',
        error: null,
        notice: 'saved',
      });
    } catch (error) {
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({ phase: 'idle', error: errorKey(error, 'saveFailed'), notice: null });
    }
  }

  async function clear() {
    if (disposed || isBusyPhase(snapshot.phase)) {
      return;
    }
    if (!snapshot.loaded) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'clearing', error: null, notice: null });
    try {
      const payload = await requestJson(IMAGE_PATH, {
        method: 'DELETE',
        signal: controller.signal,
      });
      const next = parsePayload(payload);
      if (next.image !== null) {
        const error = new Error('Reset response still contained an image');
        error.code = BAD_RESPONSE;
        throw error;
      }
      if (disposed || activeController !== controller) {
        return;
      }
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
        loaded: true,
        mode: next.mode,
        image: null,
        engine: null,
        ...appearance,
        phase: 'idle',
        error: null,
        notice: 'cleared',
      });
    } catch (error) {
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({ phase: 'idle', error: errorKey(error, 'clearFailed'), notice: null });
    }
  }

  async function followDesktop() {
    if (disposed || isBusyPhase(snapshot.phase) || !snapshot.loaded) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'following', error: null, notice: null });
    try {
      const payload = await requestJson(DESKTOP_PATH, { method: 'PUT', signal: controller.signal });
      const next = parsePayload(payload);
      if (next.mode !== DESKTOP_MODE) {
        const error = new Error('Desktop follow response was malformed');
        error.code = BAD_RESPONSE;
        throw error;
      }
      if (disposed || activeController !== controller) {
        return;
      }
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
        loaded: true,
        mode: next.mode,
        image: next.image,
        engine: next.engine,
        ...appearance,
        phase: 'idle',
        error: null,
        notice: next.image === null ? null : 'following',
      });
    } catch (error) {
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({ phase: 'idle', error: errorKey(error, 'followFailed'), notice: null });
    }
  }

  async function unfollowDesktop() {
    if (
      disposed ||
      isBusyPhase(snapshot.phase) ||
      !snapshot.loaded ||
      snapshot.mode !== DESKTOP_MODE
    ) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'unfollowing', error: null, notice: null });
    try {
      const payload = await requestJson(DESKTOP_PATH, {
        method: 'DELETE',
        signal: controller.signal,
      });
      const next = parsePayload(payload);
      if (next.mode === DESKTOP_MODE) {
        const error = new Error('Desktop stop response was malformed');
        error.code = BAD_RESPONSE;
        throw error;
      }
      if (disposed || activeController !== controller) {
        return;
      }
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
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
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({ phase: 'idle', error: errorKey(error, 'unfollowFailed'), notice: null });
    }
  }

  async function followWallpaperEngine() {
    if (disposed || isBusyPhase(snapshot.phase) || !snapshot.loaded) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'following', error: null, notice: null });
    try {
      const payload = await requestJson(WALLPAPER_ENGINE_PATH, {
        method: 'PUT',
        signal: controller.signal,
      });
      const next = parsePayload(payload);
      if (next.mode !== WALLPAPER_ENGINE_MODE) {
        const error = new Error('Wallpaper Engine follow response was malformed');
        error.code = BAD_RESPONSE;
        throw error;
      }
      if (disposed || activeController !== controller) {
        return;
      }
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
        loaded: true,
        mode: next.mode,
        image: next.image,
        engine: next.engine,
        ...appearance,
        phase: 'idle',
        error: null,
        notice: next.image === null ? null : 'wpeFollowing',
      });
    } catch (error) {
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({ phase: 'idle', error: errorKey(error, 'wpeFollowFailed'), notice: null });
    }
  }

  async function unfollowWallpaperEngine() {
    if (
      disposed ||
      isBusyPhase(snapshot.phase) ||
      !snapshot.loaded ||
      snapshot.mode !== WALLPAPER_ENGINE_MODE
    ) {
      return;
    }
    if (activeController !== null) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;
    emit({ phase: 'unfollowing', error: null, notice: null });
    try {
      const payload = await requestJson(WALLPAPER_ENGINE_PATH, {
        method: 'DELETE',
        signal: controller.signal,
      });
      const next = parsePayload(payload);
      if (next.mode === WALLPAPER_ENGINE_MODE) {
        const error = new Error('Wallpaper Engine stop response was malformed');
        error.code = BAD_RESPONSE;
        throw error;
      }
      if (disposed || activeController !== controller) {
        return;
      }
      activeController = null;
      const appearance = adoptAppearance(next);
      emit({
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
      if (disposed || activeController !== controller || error.name === 'AbortError') {
        return;
      }
      activeController = null;
      emit({ phase: 'idle', error: errorKey(error, 'wpeUnfollowFailed'), notice: null });
    }
  }

  async function refreshDesktop() {
    const followingSnapshot =
      snapshot.mode === DESKTOP_MODE || snapshot.mode === WALLPAPER_ENGINE_MODE;
    if (disposed || !followingSnapshot || snapshot.phase !== 'idle' || activeController !== null) {
      return;
    }
    const controller = new AbortController();
    activeController = controller;
    try {
      const payload = await requestJson(STATE_PATH, { signal: controller.signal });
      if (disposed || activeController !== controller) {
        return;
      }
      const next = parsePayload(payload);
      activeController = null;
      const appearance = adoptAppearance(next);
      if (
        next.mode !== snapshot.mode ||
        (next.image && next.image.version) !== (snapshot.image && snapshot.image.version) ||
        JSON.stringify(next.engine) !== JSON.stringify(snapshot.engine) ||
        !appearanceEquals(appearance, snapshot)
      ) {
        emit({
          loaded: true,
          mode: next.mode,
          image: next.image,
          engine: next.engine,
          ...appearance,
        });
      }
    } catch {
      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  async function flushAppearance() {
    if (disposed || desiredAppearance === null || appearanceSaving) {
      return;
    }
    const value = { ...desiredAppearance };
    appearanceSaving = true;
    try {
      const payload = await requestJson(APPEARANCE_PATH, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(value),
      });
      if (disposed) {
        return;
      }
      const saved = normalizeAppearance(payload);
      lastSavedAppearance = saved;
      if (desiredAppearance !== null && appearanceEquals(desiredAppearance, value)) {
        desiredAppearance = null;
        if (!appearanceEquals(saved, snapshot)) {
          emit({ ...saved });
        }
      }
    } catch {
      if (disposed) {
        return;
      }
      if (desiredAppearance !== null && appearanceEquals(desiredAppearance, value)) {
        desiredAppearance = null;
        emit({ ...lastSavedAppearance, error: 'appearanceSaveFailed', notice: null });
      }
    } finally {
      appearanceSaving = false;
      if (!disposed && desiredAppearance !== null && appearanceTimer === null) {
        appearanceTimer = setTimeout(() => {
          appearanceTimer = null;
          void flushAppearance();
        }, 120);
      }
    }
  }

  function adjustAppearance(field, value) {
    if (disposed) {
      return;
    }
    const next = { ...(desiredAppearance === null ? pickAppearance(snapshot) : desiredAppearance) };
    switch (field) {
      case 'opacity': {
        if (!Number.isInteger(value)) {
          return;
        }
        next.opacity = Math.max(MIN_OPACITY, Math.min(MAX_OPACITY, value));

        break;
      }
      case 'fade': {
        if (!Number.isInteger(value)) {
          return;
        }
        next.fade = Math.max(MIN_FADE, Math.min(MAX_FADE, value));

        break;
      }
      case 'acrylic': {
        if (typeof value !== 'boolean') {
          return;
        }
        next.acrylic = value;

        break;
      }
      default: {
        return;
      }
    }
    if (desiredAppearance === null && appearanceEquals(next, snapshot)) {
      return;
    }
    desiredAppearance = next;
    if (appearanceTimer !== null) {
      clearTimeout(appearanceTimer);
    }
    appearanceTimer = setTimeout(() => {
      appearanceTimer = null;
      void flushAppearance();
    }, 180);
    emit({ ...next, error: null, notice: null });
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function getSnapshot() {
    return snapshot;
  }

  function dismissTransient() {
    if (snapshot.error === null && snapshot.notice === null) {
      return;
    }
    emit({ error: null, notice: null });
  }

  function reportEngineStatus(status) {
    if (disposed) {
      return;
    }
    const next =
      status && typeof status === 'object'
        ? {
            state: String(status.state || 'idle'),
            message: typeof status.message === 'string' ? status.message.slice(0, 400) : '',
          }
        : null;
    if (JSON.stringify(next) === JSON.stringify(snapshot.engineStatus)) {
      return;
    }
    emit({ engineStatus: next });
  }

  function dispose() {
    disposed = true;
    if (activeController !== null) {
      activeController.abort();
    }
    activeController = null;
    if (appearanceTimer !== null) {
      clearTimeout(appearanceTimer);
    }
    appearanceTimer = null;
    desiredAppearance = null;
    listeners.clear();
  }

  return {
    load,
    save,
    clear,
    followDesktop,
    unfollowDesktop,
    followWallpaperEngine,
    unfollowWallpaperEngine,
    refreshDesktop,
    adjustAppearance,
    subscribe,
    getSnapshot,
    dismissTransient,
    reportEngineStatus,
    dispose,
  };
}
