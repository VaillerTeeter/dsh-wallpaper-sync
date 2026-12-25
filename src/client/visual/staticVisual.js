import { appearanceEquals } from '../../shared/appearance.js';
import {
  ACRYLIC_FILTER,
  CHAT_MESSAGE_ALPHA,
  DATA_VIEW_HEAD_ALPHA,
  DEFAULT_APPEARANCE,
  REGION_OPACITY_OFFSET,
  THEME_SOURCE,
} from '../constants.js';
import { normalizeAppearance } from '../model/appearance.js';

import { BODY_PROPERTIES, SURFACES, TOKEN_OVERRIDES } from './tokens.js';

/**
 * Paint the still-image/fallback background, tints, sharp layers, and theme tokens.
 * @param ctx
 */
export function createVisual(ctx) {
  let currentUrl = null;
  let currentAppearance = { ...DEFAULT_APPEARANCE };
  let layerDispose = null;
  let savedBodyStyle = null;
  let painting = false;

  function captureBody() {
    if (savedBodyStyle !== null) {
      return;
    }
    const { style } = document.body;
    savedBodyStyle = {};
    for (const property of BODY_PROPERTIES) {
      savedBodyStyle[property] = style.getPropertyValue(property);
    }
  }

  function restoreBody() {
    if (savedBodyStyle === null) {
      return;
    }
    const { style } = document.body;
    for (const property of BODY_PROPERTIES) {
      const previous = savedBodyStyle[property];
      if (previous) {
        style.setProperty(property, previous);
      } else {
        style.removeProperty(property);
      }
    }
    savedBodyStyle = null;
  }

  function paint() {
    if (painting) {
      return;
    }
    painting = true;
    try {
      if (currentUrl === null) {
        if (layerDispose !== null) {
          const teardown = layerDispose;
          layerDispose = null;
          teardown();
        }
        if (typeof document !== 'undefined') {
          delete document.documentElement.dataset.dshBgskinActive;
          document.documentElement.style.removeProperty('--dsh-bgskin-center-tint');
          document.documentElement.style.removeProperty('--dsh-bgskin-other-tint');
          document.documentElement.style.removeProperty('--dsh-bgskin-header-layer');
          document.documentElement.style.removeProperty('--dsh-bgskin-status-layer');
          document.documentElement.style.removeProperty('--dsh-bgskin-table-head');
          document.documentElement.style.removeProperty('--dsh-bgskin-acrylic-filter');
          document.documentElement.style.removeProperty('--dsh-bgskin-panel-wallpaper');
          document.documentElement.style.removeProperty('--dsh-bgskin-panel-image-alpha');
          document.documentElement.style.removeProperty('--dsh-bgskin-chat-message');
          document.documentElement.style.removeProperty('--dsh-bgskin-surface-color');
          document.documentElement.style.removeProperty('--dsh-bgskin-live-fade');
        }
        restoreBody();
        return;
      }
      if (typeof document === 'undefined' || document.body === null) {
        return;
      }
      document.documentElement.dataset.dshBgskinActive = '';
      if (layerDispose === null) {
        layerDispose = ctx.theme.overrideTokens(THEME_SOURCE, TOKEN_OVERRIDES);
      }
      captureBody();
      const dark = ctx.theme.getTheme().active.colorScheme === 'dark';
      const surface = dark ? SURFACES.dark : SURFACES.light;
      const centerOpacity = currentAppearance.opacity / 100;
      const otherOpacity = Math.min(1, centerOpacity + REGION_OPACITY_OFFSET / 100);
      const fadeAlpha = currentAppearance.fade / 100;
      const sharpImage = Math.max(0, Math.min(1, 1 - fadeAlpha));
      // The center title bar and bottom status bar sit above the content
      // surface, including its sharp wallpaper layer. Recalculate their
      // flat overlay from the actual wallpaper visibility of the right
      // sidebar target: visible = sharp surface image + the faded backdrop
      // showing through the base tint. This keeps all three at the same
      // final level instead of dimming the sharp image a second time.
      const wallpaperVisibility = (baseOpacity) =>
        sharpImage + (1 - sharpImage) * (1 - baseOpacity) * sharpImage;
      const centerVisibility = wallpaperVisibility(centerOpacity);
      const otherVisibility = wallpaperVisibility(otherOpacity);
      const barLayer =
        centerVisibility > 0 ? Math.max(0, Math.min(1, 1 - otherVisibility / centerVisibility)) : 0;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty(
        '--dsh-bgskin-center-tint',
        `rgba(${surface.tintRgb}, ${centerOpacity})`,
      );
      rootStyle.setProperty('--dsh-bgskin-other-tint', `rgba(${surface.tintRgb}, ${otherOpacity})`);
      rootStyle.setProperty('--dsh-bgskin-header-layer', `rgba(${surface.tintRgb}, ${barLayer})`);
      rootStyle.setProperty('--dsh-bgskin-status-layer', `rgba(${surface.tintRgb}, ${barLayer})`);
      rootStyle.setProperty(
        '--dsh-bgskin-table-head',
        `rgba(${surface.tintRgb}, ${DATA_VIEW_HEAD_ALPHA})`,
      );
      rootStyle.setProperty(
        '--dsh-bgskin-chat-message',
        `rgba(${surface.tintRgb}, ${CHAT_MESSAGE_ALPHA})`,
      );
      rootStyle.setProperty(
        '--dsh-bgskin-acrylic-filter',
        currentAppearance.acrylic ? ACRYLIC_FILTER : 'none',
      );
      // The sharp picture sits on each surface at (100 - fade)% opacity,
      // above the tinted, optionally blurred backdrop. Fade also applies a
      // uniform theme-color veil to the body copy behind the surface. Both
      // are flat constant-color layers, never a visible gradient.
      rootStyle.setProperty('--dsh-bgskin-panel-wallpaper', `url("${currentUrl}")`);
      rootStyle.setProperty(
        '--dsh-bgskin-panel-image-alpha',
        Math.max(0, Math.min(1, 1 - fadeAlpha)),
      );
      rootStyle.setProperty('--dsh-bgskin-surface-color', surface.color);
      rootStyle.setProperty('--dsh-bgskin-live-fade', String(fadeAlpha));
      const { style } = document.body;
      style.setProperty('background-color', surface.color);
      style.setProperty(
        'background-image',
        fadeAlpha > 0
          ? `linear-gradient(rgba(${surface.tintRgb}, ${fadeAlpha}), rgba(${surface.tintRgb}, ${fadeAlpha})), url("${currentUrl}")`
          : `url("${currentUrl}")`,
      );
      style.setProperty('background-size', 'cover');
      style.setProperty('background-position', 'center center');
      style.setProperty('background-repeat', 'no-repeat');
      style.setProperty('background-attachment', 'fixed');
    } finally {
      painting = false;
    }
  }

  function setAppearance(image, appearance) {
    const nextUrl =
      image !== null && typeof image === 'object' && typeof image.url === 'string'
        ? image.url
        : null;
    const nextAppearance = normalizeAppearance(appearance);
    if (nextUrl === currentUrl && appearanceEquals(nextAppearance, currentAppearance)) {
      return;
    }
    currentUrl = nextUrl;
    currentAppearance = nextAppearance;
    paint();
  }

  function refresh() {
    paint();
  }

  function dispose() {
    currentUrl = null;
    currentAppearance = { ...DEFAULT_APPEARANCE };
    paint();
  }

  return { setAppearance, refresh, dispose };
}
