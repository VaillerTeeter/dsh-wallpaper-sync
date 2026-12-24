import { MAX_FADE, MAX_OPACITY, MIN_FADE, MIN_OPACITY } from '../constants.js';
import { ENGINE_TYPE_KEYS } from '../i18n/index.js';
import { isBusyPhase } from '../model/state.js';
import { getReact, h } from '../runtime.js';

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
    const primaryLabel =
      state.phase === 'saving'
        ? t('saving')
        : switching
          ? t('switching')
          : image
            ? t('replace')
            : t('choose');
    const resetLabel = state.phase === 'clearing' ? t('clearing') : t('reset');
    const emptyTitle = followDesktop
      ? t('desktopUnavailableTitle')
      : followWallpaperEngine
        ? t('wpeUnavailableTitle')
        : t('emptyTitle');
    const emptyHint = followDesktop
      ? t('desktopUnavailableHint')
      : followWallpaperEngine
        ? t('wpeUnavailableHint')
        : t('hint');
    const engineTypeKey = engine ? ENGINE_TYPE_KEYS[engine.type] : null;
    const engineLabel = engineTypeKey ? t(engineTypeKey) : null;
    const sourceName = followDesktop
      ? t('desktopName')
      : followWallpaperEngine
        ? engine && engineLabel
          ? `${engineLabel} · ${engine.title}`
          : t('wpeName')
        : image
          ? image.name || t('current')
          : t('current');
    const sourceHint = followDesktop
      ? t('desktopSyncHint')
      : followWallpaperEngine
        ? engine
          ? engine.live
            ? engineStatus.state === 'error'
              ? `${t('wpeRenderFailed')}${engineStatus.message}`
              : engineStatus.state === 'loading'
                ? t('wpeLoadingHint')
                : t('wpeLiveHint')
            : engine.renderType === 'image' || engine.type === 'preset' || engine.type === 'image'
              ? t('wpePictureHint')
              : t('wpeFallbackHint')
          : t('wpeSyncHint')
        : t('hint');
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
        { className: 'dsh-bgskin-followRow' },
        h(
          'div',
          { className: 'dsh-bgskin-followText' },
          h('span', { className: 'dsh-bgskin-followTitle' }, t('followDesktop')),
          h('span', { className: 'dsh-bgskin-followHint' }, t('followHint')),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': followDesktop,
            'aria-label': t('followDesktop'),
            className: 'dsh-bgskin-switch',
            disabled: busy,
            onClick: toggleFollow,
          },
          h('span', { className: 'dsh-bgskin-switchThumb' }),
        ),
      ),
      h(
        'div',
        { className: 'dsh-bgskin-followRow' },
        h(
          'div',
          { className: 'dsh-bgskin-followText' },
          h('span', { className: 'dsh-bgskin-followTitle' }, t('followWallpaperEngine')),
          h('span', { className: 'dsh-bgskin-followHint' }, t('wpeHint')),
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'switch',
            'aria-checked': followWallpaperEngine,
            'aria-label': t('followWallpaperEngine'),
            className: 'dsh-bgskin-switch',
            disabled: busy,
            onClick: toggleFollowWallpaperEngine,
          },
          h('span', { className: 'dsh-bgskin-switchThumb' }),
        ),
      ),
      image
        ? h(
            React.Fragment,
            null,
            h(
              'div',
              { className: 'dsh-bgskin-followRow' },
              h(
                'div',
                { className: 'dsh-bgskin-followText' },
                h('span', { className: 'dsh-bgskin-followTitle' }, t('acrylicTitle')),
                h(
                  'span',
                  { className: 'dsh-bgskin-followHint' },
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
                  className: 'dsh-bgskin-switch',
                  disabled: busy || liveWallpaper,
                  onClick: toggleAcrylic,
                },
                h('span', { className: 'dsh-bgskin-switchThumb' }),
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
