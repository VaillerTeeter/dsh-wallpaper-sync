import { DESKTOP_POLL_MS, EVENTS_PATH, NS } from './constants.js';
import { EN, ZH } from './i18n/index.js';
import { createStore } from './state/store.js';
import { BackgroundIcon } from './ui/wallpaperIcon.js';
import { BackgroundSection } from './ui/wallpaperSection.js';
import { installStyles } from './visual/installStyles.js';
import { createLiveVisual } from './visual/liveVisual.js';
import { createVisual } from './visual/staticVisual.js';

const WALLPAPER_ENGINE_MODE = 'wallpaper-engine';

function eventSourceConstructor(globalWindow) {
  return globalWindow.EventSource;
}

/** Client plugin API returned from the DSH loader factory. */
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

  ctx.effect(() => {
    const offStore = store.subscribe(() => {
      const current = store.getSnapshot();
      if (!current.loaded) {
        return;
      }
      const live =
        current.mode === WALLPAPER_ENGINE_MODE &&
        current.engine !== null &&
        current.engine.live === true;
      const fallback =
        current.image ||
        (live && current.engine.previewUrl ? { url: current.engine.previewUrl } : null);
      visual.setAppearance(
        fallback ||
          (live
            ? { url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==' }
            : null),
        current,
      );
      liveVisual.show(current.mode === WALLPAPER_ENGINE_MODE ? current.engine : null);
    });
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
  }, 'background-skin: wallpaper');

  ctx.effect(() => {
    let source = null;
    let closed = false;
    const EventSourceClass = eventSourceConstructor(window);
    const closeSource = () => {
      if (source !== null) {
        source.close();
        source = null;
      }
    };
    const syncSource = () => {
      if (closed) {
        return;
      }
      const current = store.getSnapshot();
      const shouldListen =
        current.loaded && (current.mode === 'desktop' || current.mode === WALLPAPER_ENGINE_MODE);
      if (shouldListen && source === null && EventSourceClass !== undefined) {
        try {
          source = new EventSourceClass(EVENTS_PATH);
          source.addEventListener('update', () => {
            void store.refreshDesktop();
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
      void store.refreshDesktop();
    }, DESKTOP_POLL_MS);
    syncSource();
    return () => {
      closed = true;
      offStore();
      clearInterval(timer);
      closeSource();
    };
  }, 'background-skin: desktop wallpaper sync');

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

  void store.load();
}
