import { MAX_FADE, MAX_OPACITY, MIN_FADE, MIN_OPACITY } from '../../shared/appearance.js';
import { ENGINE_TYPE_KEYS } from '../i18n/engineTypes.js';
import { isBusyPhase } from '../model/state.js';
import { getReact, h } from '../runtime.js';

import { BackgroundIcon } from './wallpaperIcon.js';

const FOLLOW_ROW_CLASS = 'dsh-bgskin-followRow';
const FOLLOW_TEXT_CLASS = 'dsh-bgskin-followText';
const FOLLOW_TITLE_CLASS = 'dsh-bgskin-followTitle';
const FOLLOW_HINT_CLASS = 'dsh-bgskin-followHint';
const SWITCH_CLASS = 'dsh-bgskin-switch';
const SWITCH_THUMB_CLASS = 'dsh-bgskin-switchThumb';

function primaryActionLabel(t, phase, switching, image) {
  if (phase === 'saving') {
    return t('saving');
  }
  if (switching) {
    return t('switching');
  }
  if (image) {
    return t('replace');
  }
  return t('choose');
}

function emptyTitleFor(t, followDesktop, followWallpaperEngine) {
  if (followDesktop) {
    return t('desktopUnavailableTitle');
  }
  if (followWallpaperEngine) {
    return t('wpeUnavailableTitle');
  }
  return t('emptyTitle');
}

function emptyHintFor(t, followDesktop, followWallpaperEngine) {
  if (followDesktop) {
    return t('desktopUnavailableHint');
  }
  if (followWallpaperEngine) {
    return t('wpeUnavailableHint');
  }
  return t('hint');
}

function sourceNameFor(t, { followDesktop, followWallpaperEngine, engine, engineLabel, image }) {
  if (followDesktop) {
    return t('desktopName');
  }
  if (followWallpaperEngine) {
    return engine && engineLabel ? `${engineLabel} · ${engine.title}` : t('wpeName');
  }
  return image ? image.name || t('current') : t('current');
}

function sourceHintFor(t, followDesktop, followWallpaperEngine, engine, engineStatus) {
  if (followDesktop) {
    return t('desktopSyncHint');
  }
  if (!followWallpaperEngine) {
    return t('hint');
  }
  if (!engine) {
    return t('wpeSyncHint');
  }
  if (engine.live) {
    if (engineStatus.state === 'error') {
      return `${t('wpeRenderFailed')}${engineStatus.message}`;
    }
    if (engineStatus.state === 'loading') {
      return t('wpeLoadingHint');
    }
    return t('wpeLiveHint');
  }
  return t(
    engine.renderType === 'image' || engine.type === 'preset' || engine.type === 'image'
      ? 'wpePictureHint'
      : 'wpeFallbackHint',
  );
}

function isLiveWallpaper(followWallpaperEngine, engine, engineStatus) {
  return (
    followWallpaperEngine &&
    engine !== null &&
    engine.live === true &&
    engineStatus.state === 'ready'
  );
}

function deriveViewState(state) {
  const isFollowDesktop = state.mode === 'desktop';
  const isFollowWallpaperEngine = state.mode === 'wallpaper-engine';
  const engine = state.engine || null;
  const engineStatus = state.engineStatus || { state: 'idle', message: '' };
  return {
    followDesktop: isFollowDesktop,
    followWallpaperEngine: isFollowWallpaperEngine,
    following: isFollowDesktop || isFollowWallpaperEngine,
    busy: isBusyPhase(state.phase),
    switching: state.phase === 'following' || state.phase === 'unfollowing',
    image: state.image,
    engine,
    engineStatus,
    liveWallpaper: isLiveWallpaper(isFollowWallpaperEngine, engine, engineStatus),
    loading: state.phase === 'loading' && !state.loaded,
    loadFailed: state.phase === 'loadError',
  };
}

function createHandlers(store, inputRef, state, view) {
  const choose = () => {
    if (!(view.busy || view.following || inputRef.current === null)) {
      inputRef.current.click();
    }
  };
  const onFile = (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      store.save(file);
    }
  };
  const toggleFollow = () => {
    if (view.busy) {
      return;
    }
    if (view.followDesktop) {
      store.unfollowDesktop();
    } else {
      store.followDesktop();
    }
  };
  const toggleFollowWallpaperEngine = () => {
    if (view.busy) {
      return;
    }
    if (view.followWallpaperEngine) {
      store.unfollowWallpaperEngine();
    } else {
      store.followWallpaperEngine();
    }
  };
  const onAppearance = (field) => (event) => {
    store.adjustAppearance(field, Number(event.currentTarget.value));
  };
  const toggleAcrylic = () => {
    if (view.busy) {
      return;
    }
    store.adjustAppearance('acrylic', !state.acrylic);
  };
  return { choose, onFile, toggleFollow, toggleFollowWallpaperEngine, onAppearance, toggleAcrylic };
}

function loadingContent(t) {
  return h(
    'div',
    { className: 'dsh-bgskin-state', role: 'status' },
    h('span', { className: 'dsh-bgskin-stateText' }, t('loading')),
  );
}

function errorContent(t, store) {
  return h(
    'div',
    { className: 'dsh-bgskin-state' },
    h('p', { className: 'dsh-bgskin-error', role: 'alert' }, t('loadFailed')),
    h(
      'button',
      {
        type: 'button',
        className: 'dsh-bgskin-button dsh-bgskin-outline',
        onClick: () => {
          store.load();
        },
      },
      t('retry'),
    ),
  );
}

function switchRow({ t, titleKey, hint, checked, disabled, onToggle }) {
  const title = h('span', { className: FOLLOW_TITLE_CLASS }, t(titleKey));
  const hintText = h('span', { className: FOLLOW_HINT_CLASS }, hint);
  const text = h('div', { className: FOLLOW_TEXT_CLASS }, title, hintText);
  const thumb = h('span', { className: SWITCH_THUMB_CLASS });
  const toggle = h(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': checked,
      'aria-label': t(titleKey),
      className: SWITCH_CLASS,
      disabled,
      onClick: onToggle,
    },
    thumb,
  );
  return h('div', { className: FOLLOW_ROW_CLASS }, text, toggle);
}

function sliderRow({ t, titleKey, hint, value, minimum, maximum, busy, onChange }) {
  const title = h('span', { className: 'dsh-bgskin-sliderTitle' }, t(titleKey));
  const valueLabel = h('span', { className: 'dsh-bgskin-sliderValue' }, `${value}%`);
  const head = h('div', { className: 'dsh-bgskin-sliderHead' }, title, valueLabel);
  const input = h('input', {
    type: 'range',
    className: 'dsh-bgskin-slider',
    min: minimum,
    max: maximum,
    step: 1,
    value,
    disabled: busy,
    'aria-label': t(titleKey),
    'aria-valuetext': `${value}%`,
    onChange,
  });
  const hintText = h('span', { className: 'dsh-bgskin-sliderHint' }, hint);
  return h('div', { className: 'dsh-bgskin-sliderRow' }, head, input, hintText);
}

function appearanceControls({ react, t, state, view, handlers }) {
  const acrylicHint = t(view.liveWallpaper ? 'acrylicLiveHint' : 'acrylicHint');
  return h(
    react.Fragment,
    null,
    switchRow({
      t,
      titleKey: 'acrylicTitle',
      hint: acrylicHint,
      checked: state.acrylic,
      disabled: view.busy || view.liveWallpaper,
      onToggle: handlers.toggleAcrylic,
    }),
    sliderRow({
      t,
      titleKey: 'opacityTitle',
      hint: t('opacityHint'),
      value: state.opacity,
      minimum: MIN_OPACITY,
      maximum: MAX_OPACITY,
      busy: view.busy,
      onChange: handlers.onAppearance('opacity'),
    }),
    sliderRow({
      t,
      titleKey: 'fadeTitle',
      hint: t(view.liveWallpaper ? 'fadeLiveHint' : 'fadeHint'),
      value: state.fade,
      minimum: MIN_FADE,
      maximum: MAX_FADE,
      busy: view.busy,
      onChange: handlers.onAppearance('fade'),
    }),
    h('p', { className: 'dsh-bgskin-appearanceNote' }, t('excludedHint')),
  );
}

function previewSource(followWallpaperEngine, engine, image) {
  if (!image) {
    return null;
  }
  if (followWallpaperEngine && engine?.previewUrl) {
    return engine.previewUrl;
  }
  return image.url;
}

function previewBlock({ t, image, followWallpaperEngine, engine, emptyTitle, emptyHint }) {
  const previewSrc = previewSource(followWallpaperEngine, engine, image);
  const previewImage = h('img', {
    src: previewSrc,
    alt: t('previewAlt'),
    draggable: false,
  });
  const icon = h(BackgroundIcon, { size: 30 });
  const iconWrap = h('span', { className: 'dsh-bgskin-emptyIcon' }, icon);
  const title = h('div', { className: 'dsh-bgskin-emptyTitle' }, emptyTitle);
  const hint = h('div', { className: 'dsh-bgskin-hint' }, emptyHint);
  const empty = h('div', { className: 'dsh-bgskin-empty' }, iconWrap, title, hint);
  return h('div', { className: 'dsh-bgskin-preview' }, image ? previewImage : empty);
}

function infoBlock({ sourceName, sourceHint }) {
  return h(
    'div',
    { className: 'dsh-bgskin-info' },
    h('span', { className: 'dsh-bgskin-name', title: sourceName }, sourceName),
    h('span', { className: 'dsh-bgskin-hint' }, sourceHint),
  );
}

function actionsBlock({ store, handlers, view, image, resetLabel, primaryLabel }) {
  return h(
    'div',
    { className: 'dsh-bgskin-actions' },
    image || view.following
      ? h(
          'button',
          {
            type: 'button',
            className: 'dsh-bgskin-button dsh-bgskin-outline',
            disabled: view.busy,
            onClick: () => {
              store.clear();
            },
          },
          resetLabel,
        )
      : null,
    view.following
      ? null
      : h(
          'button',
          {
            type: 'button',
            className: 'dsh-bgskin-button dsh-bgskin-primary',
            disabled: view.busy,
            onClick: handlers.choose,
          },
          primaryLabel,
        ),
  );
}

function settingsContent({ react, t, state, view, handlers, store }) {
  const { followDesktop, followWallpaperEngine, busy, switching, image, engine, engineStatus } =
    view;
  const primaryLabel = primaryActionLabel(t, state.phase, switching, image);
  const resetLabel = t(state.phase === 'clearing' ? 'clearing' : 'reset');
  const emptyTitle = emptyTitleFor(t, followDesktop, followWallpaperEngine);
  const emptyHint = emptyHintFor(t, followDesktop, followWallpaperEngine);
  const engineTypeKey = engine ? ENGINE_TYPE_KEYS[engine.type] : null;
  const engineLabel = engineTypeKey ? t(engineTypeKey) : null;
  const sourceName = sourceNameFor(t, {
    followDesktop,
    followWallpaperEngine,
    engine,
    engineLabel,
    image,
  });
  const sourceHint = sourceHintFor(t, followDesktop, followWallpaperEngine, engine, engineStatus);
  return h(
    react.Fragment,
    null,
    switchRow({
      t,
      titleKey: 'followDesktop',
      hint: t('followHint'),
      checked: followDesktop,
      disabled: busy,
      onToggle: handlers.toggleFollow,
    }),
    switchRow({
      t,
      titleKey: 'followWallpaperEngine',
      hint: t('wpeHint'),
      checked: followWallpaperEngine,
      disabled: busy,
      onToggle: handlers.toggleFollowWallpaperEngine,
    }),
    image ? appearanceControls({ react, t, state, view, handlers }) : null,
    previewBlock({ t, image, followWallpaperEngine, engine, emptyTitle, emptyHint }),
    h(
      'div',
      { className: 'dsh-bgskin-controls' },
      image ? infoBlock({ sourceName, sourceHint }) : null,
      actionsBlock({ store, handlers, view, image, resetLabel, primaryLabel }),
    ),
    state.error ? h('p', { className: 'dsh-bgskin-error', role: 'alert' }, t(state.error)) : null,
    state.notice && !state.error
      ? h('p', { className: 'dsh-bgskin-status', role: 'status' }, t(state.notice))
      : null,
  );
}

export function BackgroundSection({ store, t }) {
  const React = getReact();
  const { useEffect, useRef, useSyncExternalStore } = React;
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const inputRef = useRef(null);
  useEffect(() => {
    store.dismissTransient();
  }, [store]);
  const view = deriveViewState(state);
  const handlers = createHandlers(store, inputRef, state, view);
  let content;
  if (view.loading) {
    content = loadingContent(t);
  } else if (view.loadFailed) {
    content = errorContent(t, store);
  } else {
    content = settingsContent({ react: React, t, state, view, handlers, store });
  }
  return h(
    'div',
    { className: 'dsh-bgskin-section' },
    h('h2', { className: 'dsh-bgskin-title' }, t('title')),
    h('p', { className: 'dsh-bgskin-intro' }, t('intro')),
    h('section', { className: 'dsh-bgskin-card', 'aria-label': t('title') }, content),
    h('input', {
      ref: inputRef,
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp',
      hidden: true,
      tabIndex: -1,
      disabled: view.busy,
      onChange: handlers.onFile,
    }),
  );
}
