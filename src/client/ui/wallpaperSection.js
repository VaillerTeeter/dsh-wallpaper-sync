import { MAX_FADE, MAX_OPACITY, MIN_FADE, MIN_OPACITY } from '../constants.js';
import { ENGINE_TYPE_KEYS } from '../i18n/index.js';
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
    if (engine && engineLabel) {
      return `${engineLabel} · ${engine.title}`;
    }
    return t('wpeName');
  }
  if (image) {
    return image.name || t('current');
  }
  return t('current');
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
  if (engine.renderType === 'image' || engine.type === 'preset' || engine.type === 'image') {
    return t('wpePictureHint');
  }
  return t('wpeFallbackHint');
}

export function BackgroundSection({ store, t }) {
  const React = getReact();
  const { useEffect, useRef, useSyncExternalStore } = React;
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const inputRef = useRef(null);
  const followDesktop = state.mode === 'desktop';
  const followWallpaperEngine = state.mode === 'wallpaper-engine';
  const following = followDesktop || followWallpaperEngine;
  const busy = isBusyPhase(state.phase);
  const switching = state.phase === 'following' || state.phase === 'unfollowing';
  const { image } = state;
  const engine = state.engine || null;
  const engineStatus = state.engineStatus || { state: 'idle', message: '' };
  const liveWallpaper =
    followWallpaperEngine &&
    engine !== null &&
    engine.live === true &&
    engineStatus.state === 'ready';

  useEffect(() => {
    store.dismissTransient();
  }, [store]);

  const choose = () => {
    if (!busy && !following && inputRef.current !== null) {
      inputRef.current.click();
    }
  };

  const onFile = (event) => {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    input.value = '';
    if (file) {
      void store.save(file);
    }
  };

  const toggleFollow = () => {
    if (busy) {
      return;
    }
    void (followDesktop ? store.unfollowDesktop() : store.followDesktop());
  };

  const toggleFollowWallpaperEngine = () => {
    if (busy) {
      return;
    }
    void (followWallpaperEngine ? store.unfollowWallpaperEngine() : store.followWallpaperEngine());
  };

  const onAppearance = (field) => (event) => {
    store.adjustAppearance(field, Number(event.currentTarget.value));
  };

  const toggleAcrylic = () => {
    if (busy) {
      return;
    }
    store.adjustAppearance('acrylic', !state.acrylic);
  };

  let content;
  if (state.phase === 'loading' && !state.loaded) {
    content = h(
      'div',
      { className: 'dsh-bgskin-state', role: 'status' },
      h('span', { className: 'dsh-bgskin-stateText' }, t('loading')),
    );
  } else if (state.phase === 'loadError') {
    content = h(
      'div',
      { className: 'dsh-bgskin-state' },
      h('p', { className: 'dsh-bgskin-error', role: 'alert' }, t('loadFailed')),
      h(
        'button',
        {
          type: 'button',
          className: 'dsh-bgskin-button dsh-bgskin-outline',
          onClick: () => {
            void store.load();
          },
        },
        t('retry'),
      ),
    );
  } else {
    const primaryLabel = primaryActionLabel(t, state.phase, switching, image);
    const resetLabel = state.phase === 'clearing' ? t('clearing') : t('reset');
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
    const info = image
      ? h(
          'div',
          { className: 'dsh-bgskin-info' },
          h(
            'span',
            {
              className: 'dsh-bgskin-name',
              title: sourceName,
            },
            sourceName,
          ),
          h('span', { className: 'dsh-bgskin-hint' }, sourceHint),
        )
      : null;
    content = h(
      React.Fragment,
      null,
      h(
        'div',
        { className: FOLLOW_ROW_CLASS },
        h(
          'div',
          { className: FOLLOW_TEXT_CLASS },
          h('span', { className: FOLLOW_TITLE_CLASS }, t('followDesktop')),
          h('span', { className: FOLLOW_HINT_CLASS }, t('followHint')),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': followDesktop,
            'aria-label': t('followDesktop'),
            className: SWITCH_CLASS,
            disabled: busy,
            onClick: toggleFollow,
          },
          h('span', { className: SWITCH_THUMB_CLASS }),
        ),
      ),
      h(
        'div',
        { className: FOLLOW_ROW_CLASS },
        h(
          'div',
          { className: FOLLOW_TEXT_CLASS },
          h('span', { className: FOLLOW_TITLE_CLASS }, t('followWallpaperEngine')),
          h('span', { className: FOLLOW_HINT_CLASS }, t('wpeHint')),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': followWallpaperEngine,
            'aria-label': t('followWallpaperEngine'),
            className: SWITCH_CLASS,
            disabled: busy,
            onClick: toggleFollowWallpaperEngine,
          },
          h('span', { className: SWITCH_THUMB_CLASS }),
        ),
      ),
      image
        ? h(
            React.Fragment,
            null,
            h(
              'div',
              { className: FOLLOW_ROW_CLASS },
              h(
                'div',
                { className: FOLLOW_TEXT_CLASS },
                h('span', { className: FOLLOW_TITLE_CLASS }, t('acrylicTitle')),
                h(
                  'span',
                  { className: FOLLOW_HINT_CLASS },
                  liveWallpaper ? t('acrylicLiveHint') : t('acrylicHint'),
                ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  role: 'switch',
                  'aria-checked': state.acrylic,
                  'aria-label': t('acrylicTitle'),
                  className: SWITCH_CLASS,
                  disabled: busy || liveWallpaper,
                  onClick: toggleAcrylic,
                },
                h('span', { className: SWITCH_THUMB_CLASS }),
              ),
            ),
            h(
              'div',
              { className: 'dsh-bgskin-sliderRow' },
              h(
                'div',
                { className: 'dsh-bgskin-sliderHead' },
                h('span', { className: 'dsh-bgskin-sliderTitle' }, t('opacityTitle')),
                h('span', { className: 'dsh-bgskin-sliderValue' }, `${state.opacity}%`),
              ),
              h('input', {
                type: 'range',
                className: 'dsh-bgskin-slider',
                min: MIN_OPACITY,
                max: MAX_OPACITY,
                step: 1,
                value: state.opacity,
                disabled: busy,
                'aria-label': t('opacityTitle'),
                'aria-valuetext': `${state.opacity}%`,
                onChange: onAppearance('opacity'),
              }),
              h('span', { className: 'dsh-bgskin-sliderHint' }, t('opacityHint')),
            ),
            h(
              'div',
              { className: 'dsh-bgskin-sliderRow' },
              h(
                'div',
                { className: 'dsh-bgskin-sliderHead' },
                h('span', { className: 'dsh-bgskin-sliderTitle' }, t('fadeTitle')),
                h('span', { className: 'dsh-bgskin-sliderValue' }, `${state.fade}%`),
              ),
              h('input', {
                type: 'range',
                className: 'dsh-bgskin-slider',
                min: MIN_FADE,
                max: MAX_FADE,
                step: 1,
                value: state.fade,
                disabled: busy,
                'aria-label': t('fadeTitle'),
                'aria-valuetext': `${state.fade}%`,
                onChange: onAppearance('fade'),
              }),
              h(
                'span',
                { className: 'dsh-bgskin-sliderHint' },
                liveWallpaper ? t('fadeLiveHint') : t('fadeHint'),
              ),
            ),
            h('p', { className: 'dsh-bgskin-appearanceNote' }, t('excludedHint')),
          )
        : null,
      h(
        'div',
        { className: 'dsh-bgskin-preview' },
        image
          ? h('img', {
              src:
                followWallpaperEngine && engine && engine.previewUrl
                  ? engine.previewUrl
                  : image.url,
              alt: t('previewAlt'),
              draggable: false,
            })
          : h(
              'div',
              { className: 'dsh-bgskin-empty' },
              h('span', { className: 'dsh-bgskin-emptyIcon' }, h(BackgroundIcon, { size: 30 })),
              h('div', { className: 'dsh-bgskin-emptyTitle' }, emptyTitle),
              h('div', { className: 'dsh-bgskin-hint' }, emptyHint),
            ),
      ),
      h(
        'div',
        { className: 'dsh-bgskin-controls' },
        info,
        h(
          'div',
          { className: 'dsh-bgskin-actions' },
          image || following
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-bgskin-button dsh-bgskin-outline',
                  disabled: busy,
                  onClick: () => {
                    void store.clear();
                  },
                },
                resetLabel,
              )
            : null,
          following
            ? null
            : h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-bgskin-button dsh-bgskin-primary',
                  disabled: busy,
                  onClick: choose,
                },
                primaryLabel,
              ),
        ),
      ),
      state.error ? h('p', { className: 'dsh-bgskin-error', role: 'alert' }, t(state.error)) : null,
      state.notice && !state.error
        ? h('p', { className: 'dsh-bgskin-status', role: 'status' }, t(state.notice))
        : null,
    );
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
      disabled: busy,
      onChange: onFile,
    }),
  );
}
