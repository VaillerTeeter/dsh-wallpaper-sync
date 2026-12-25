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

const ACTIVE_STYLE_PROPERTIES = [
  '--dsh-bgskin-center-tint',
  '--dsh-bgskin-other-tint',
  '--dsh-bgskin-header-layer',
  '--dsh-bgskin-status-layer',
  '--dsh-bgskin-table-head',
  '--dsh-bgskin-acrylic-filter',
  '--dsh-bgskin-panel-wallpaper',
  '--dsh-bgskin-panel-image-alpha',
  '--dsh-bgskin-chat-message',
  '--dsh-bgskin-surface-color',
  '--dsh-bgskin-live-fade',
];

function createState() {
  return {
    currentUrl: null,
    currentAppearance: { ...DEFAULT_APPEARANCE },
    layerDispose: null,
    savedBodyStyle: null,
    painting: false,
  };
}

function captureBody(state) {
  if (state.savedBodyStyle !== null) {
    return;
  }
  const { style } = document.body;
  const saved = new Map();
  for (const property of BODY_PROPERTIES) {
    saved.set(property, style.getPropertyValue(property));
  }
  state.savedBodyStyle = saved;
}

function restoreBody(state) {
  if (state.savedBodyStyle === null) {
    return;
  }
  const { style } = document.body;
  for (const [property, previous] of state.savedBodyStyle) {
    if (previous) {
      style.setProperty(property, previous);
    } else {
      style.removeProperty(property);
    }
  }
  state.savedBodyStyle = null;
}

function clearDocumentPaint() {
  if (typeof document === 'undefined') {
    return;
  }
  delete document.documentElement.dataset.dshBgskinActive;
  for (const property of ACTIVE_STYLE_PROPERTIES) {
    document.documentElement.style.removeProperty(property);
  }
}

function clearVisual(state) {
  if (state.layerDispose !== null) {
    const teardown = state.layerDispose;
    state.layerDispose = null;
    teardown();
  }
  clearDocumentPaint();
  restoreBody(state);
}

function currentSurface(ctx) {
  return ctx.theme.getTheme().active.colorScheme === 'dark' ? SURFACES.dark : SURFACES.light;
}

function wallpaperVisibility(sharpImage, baseOpacity) {
  return sharpImage + (1 - sharpImage) * (1 - baseOpacity) * sharpImage;
}

function barLayerOpacity(centerVisibility, otherVisibility) {
  if (centerVisibility <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, 1 - otherVisibility / centerVisibility));
}

function paintValues(appearance) {
  const centerOpacity = appearance.opacity / 100;
  const otherOpacity = Math.min(1, centerOpacity + REGION_OPACITY_OFFSET / 100);
  const fadeAlpha = appearance.fade / 100;
  const sharpImage = Math.max(0, Math.min(1, 1 - fadeAlpha));
  const centerVisibility = wallpaperVisibility(sharpImage, centerOpacity);
  const otherVisibility = wallpaperVisibility(sharpImage, otherOpacity);
  return {
    centerOpacity,
    otherOpacity,
    fadeAlpha,
    sharpImage,
    centerVisibility,
    otherVisibility,
    barLayer: barLayerOpacity(centerVisibility, otherVisibility),
  };
}

function setRootProperties(rootStyle, surface, appearance, url, values) {
  rootStyle.setProperty(
    '--dsh-bgskin-center-tint',
    `rgba(${surface.tintRgb}, ${values.centerOpacity})`,
  );
  rootStyle.setProperty(
    '--dsh-bgskin-other-tint',
    `rgba(${surface.tintRgb}, ${values.otherOpacity})`,
  );
  rootStyle.setProperty(
    '--dsh-bgskin-header-layer',
    `rgba(${surface.tintRgb}, ${values.barLayer})`,
  );
  rootStyle.setProperty(
    '--dsh-bgskin-status-layer',
    `rgba(${surface.tintRgb}, ${values.barLayer})`,
  );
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
    appearance.acrylic ? ACRYLIC_FILTER : 'none',
  );
  // The sharp picture sits on each surface at (100 - fade)% opacity, above the
  // tinted, optionally blurred backdrop. Fade also applies a uniform theme-color
  // veil to the body copy behind the surface. Both are flat constant-color
  // layers, never a visible gradient.
  rootStyle.setProperty('--dsh-bgskin-panel-wallpaper', `url("${url}")`);
  rootStyle.setProperty('--dsh-bgskin-panel-image-alpha', values.sharpImage);
  rootStyle.setProperty('--dsh-bgskin-surface-color', surface.color);
  rootStyle.setProperty('--dsh-bgskin-live-fade', String(values.fadeAlpha));
}

function bodyBackground(surface, fadeAlpha, url) {
  if (fadeAlpha > 0) {
    const veil = `rgba(${surface.tintRgb}, ${fadeAlpha})`;
    return `linear-gradient(${veil}, ${veil}), url("${url}")`;
  }
  return `url("${url}")`;
}

function setBodyProperties(bodyStyle, surface, fadeAlpha, url) {
  bodyStyle.setProperty('background-color', surface.color);
  bodyStyle.setProperty('background-image', bodyBackground(surface, fadeAlpha, url));
  bodyStyle.setProperty('background-size', 'cover');
  bodyStyle.setProperty('background-position', 'center center');
  bodyStyle.setProperty('background-repeat', 'no-repeat');
  bodyStyle.setProperty('background-attachment', 'fixed');
}

function applyStaticPaint(ctx, state) {
  document.documentElement.dataset.dshBgskinActive = '';
  if (state.layerDispose === null) {
    state.layerDispose = ctx.theme.overrideTokens(THEME_SOURCE, TOKEN_OVERRIDES);
  }
  captureBody(state);
  const surface = currentSurface(ctx);
  const values = paintValues(state.currentAppearance);
  setRootProperties(
    document.documentElement.style,
    surface,
    state.currentAppearance,
    state.currentUrl,
    values,
  );
  setBodyProperties(document.body.style, surface, values.fadeAlpha, state.currentUrl);
}

function paint(ctx, state) {
  if (state.painting) {
    return;
  }
  state.painting = true;
  try {
    if (state.currentUrl === null) {
      clearVisual(state);
      return;
    }
    if (typeof document === 'undefined' || document.body === null) {
      return;
    }
    applyStaticPaint(ctx, state);
  } finally {
    state.painting = false;
  }
}

function setVisualAppearance(ctx, state, image, appearance) {
  const nextUrl =
    image !== null && typeof image === 'object' && typeof image.url === 'string' ? image.url : null;
  const nextAppearance = normalizeAppearance(appearance);
  if (nextUrl === state.currentUrl && appearanceEquals(nextAppearance, state.currentAppearance)) {
    return;
  }
  state.currentUrl = nextUrl;
  state.currentAppearance = nextAppearance;
  paint(ctx, state);
}

/**
 * Paint the still-image/fallback background, tints, sharp layers, and theme tokens.
 * @param {object} ctx - Plugin context with theme and event hooks.
 * @returns {object} Static visual controller.
 */
export function createVisual(ctx) {
  const state = createState();
  return {
    setAppearance(image, appearance) {
      setVisualAppearance(ctx, state, image, appearance);
    },
    refresh() {
      paint(ctx, state);
    },
    dispose() {
      state.currentUrl = null;
      state.currentAppearance = { ...DEFAULT_APPEARANCE };
      paint(ctx, state);
    },
  };
}
