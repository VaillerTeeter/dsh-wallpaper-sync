import { EVENTS_PATH } from '../shared/endpoints.js';

import { DESKTOP_POLL_MS, NS } from './constants.js';
import { EN } from './i18n/en.js';
import { ZH } from './i18n/zh.js';
import { createStore } from './state/store.js';
import { BackgroundIcon } from './ui/wallpaperIcon.js';
import { BackgroundSection } from './ui/wallpaperSection.js';
import { installStyles } from './visual/installStyles.js';
import { createLiveVisual } from './visual/liveVisual.js';
import { createVisual } from './visual/staticVisual.js';

const WALLPAPER_ENGINE_MODE = 'wallpaper-engine';
const TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

function eventSourceConstructor(globalWindow) {
  return globalWindow.EventSource;
}

function hasLiveEngine(current) {
  return (
    current.mode === WALLPAPER_ENGINE_MODE &&
    current.engine !== null &&
    current.engine.live === true
  );
}

function fallbackImage(current, live) {
  if (current.image) {
    return current.image;
  }
  if (live && current.engine.previewUrl) {
    return { url: current.engine.previewUrl };
  }
  return null;
}

function visibleImage(current, live) {
  const fallback = fallbackImage(current, live);
  if (fallback) {
    return fallback;
  }
  return live ? { url: TRANSPARENT_PIXEL } : null;
}

function syncVisualState(store, visual, liveVisual) {
  const current = store.getSnapshot();
  if (!current.loaded) {
    return;
  }
  const isLive = hasLiveEngine(current);
  visual.setAppearance(visibleImage(current, isLive), current);
  liveVisual.show(current.mode === WALLPAPER_ENGINE_MODE ? current.engine : null);
}

function mountWallpaperEffects(ctx, store, visual, liveVisual) {
  const offStore = store.subscribe(() => syncVisualState(store, visual, liveVisual));
  const offTheme = ctx.on('theme/change', () => {
    visual.refresh();
    liveVisual.refresh();
  });
  return () => {
    offTheme();
    offStore();
    liveVisual.dispose();
    visual.dispose();
    store.dispose();
  };
}

function shouldListenForUpdates(current) {
  return current.loaded && (current.mode === 'desktop' || current.mode === WALLPAPER_ENGINE_MODE);
}

function createDesktopSync(store) {
  let source = null;
  let isClosed = false;
  const EventSourceClass = eventSourceConstructor(globalThis);
  const closeSource = () => {
    if (source === null) {
      return;
    }

    source.close();
    source = null;
  };
  const syncSource = () => {
    if (isClosed) {
      return;
    }
    const current = store.getSnapshot();
    const shouldListen = shouldListenForUpdates(current);
    if (shouldListen && source === null && EventSourceClass !== undefined) {
      try {
        source = new EventSourceClass(EVENTS_PATH);
        source.addEventListener('update', () => {
          store.refreshDesktop();
        });
      } catch {
        source = null;
      }
    } else if (!shouldListen) {
      closeSource();
    }
  };
  const offStore = store.subscribe(syncSource);
  const timer = setInterval(() => {
    store.refreshDesktop();
  }, DESKTOP_POLL_MS);
  syncSource();
  return () => {
    isClosed = true;
    offStore();
    clearInterval(timer);
    closeSource();
  };
}

function registerSlots(ctx, store, t) {
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      {
        name: 'settings.section',
        id: 'background-skin',
        order: 5,
        label: () => t('nav'),
        locale: NS,
        inject: () => ({ store }),
      },
      BackgroundSection,
    ),
  );
  ctx.slots.inject('settings.section.icon', () =>
    ctx.slots.register(
      {
        name: 'settings.section.icon',
        id: 'background-skin',
        order: 5,
      },
      BackgroundIcon,
    ),
  );
}

/**
Client plugin API returned from the DSH loader factory.
*/
export const inject = ['slots', 'locale', 'theme'];

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'background-skin: copy');
  ctx.effect(() => installStyles(), 'background-skin: styles');

  const t = ctx.locale.bind(NS);
  const store = createStore();
  const visual = createVisual(ctx);
  const liveVisual = createLiveVisual((status) => {
    store.reportEngineStatus(status);
  });
  ctx.effect(
    () => mountWallpaperEffects(ctx, store, visual, liveVisual),
    'background-skin: wallpaper',
  );
  ctx.effect(() => createDesktopSync(store), 'background-skin: desktop wallpaper sync');
  registerSlots(ctx, store, t);
  store.load();
}
