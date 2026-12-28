/**
Appearance bounds and pure helpers shared by Host validation and the browser.
*/
export const MIN_OPACITY = 10;
export const MAX_OPACITY = 100;
export const DEFAULT_OPACITY = 70;
export const MIN_FADE = 0;
export const MAX_FADE = 100;
export const DEFAULT_FADE = 40;
// eslint-disable-next-line unicorn/consistent-boolean-name -- legacy public API name
export const DEFAULT_ACRYLIC = true;

export const DEFAULT_APPEARANCE = Object.freeze({
  opacity: DEFAULT_OPACITY,
  fade: DEFAULT_FADE,
  acrylic: DEFAULT_ACRYLIC,
});

export function defaultAppearance() {
  return { ...DEFAULT_APPEARANCE };
}

export function isValidOpacity(value) {
  return Number.isSafeInteger(value) && value >= MIN_OPACITY && value <= MAX_OPACITY;
}

export function isValidFade(value) {
  return Number.isSafeInteger(value) && value >= MIN_FADE && value <= MAX_FADE;
}

export function pickAppearance(source) {
  return { opacity: source.opacity, fade: source.fade, acrylic: source.acrylic };
}

// eslint-disable-next-line unicorn/consistent-boolean-name -- legacy public API name
export function appearanceEquals(a, b) {
  return a.opacity === b.opacity && a.fade === b.fade && a.acrylic === b.acrylic;
}

export const appearanceApi = Object.fromEntries([
  ['DEFAULT_ACRYLIC', DEFAULT_ACRYLIC],
  ['DEFAULT_APPEARANCE', DEFAULT_APPEARANCE],
  ['DEFAULT_FADE', DEFAULT_FADE],
  ['DEFAULT_OPACITY', DEFAULT_OPACITY],
  ['MAX_FADE', MAX_FADE],
  ['MAX_OPACITY', MAX_OPACITY],
  ['MIN_FADE', MIN_FADE],
  ['MIN_OPACITY', MIN_OPACITY],
  ['appearanceEquals', appearanceEquals],
  ['defaultAppearance', defaultAppearance],
  ['isValidFade', isValidFade],
  ['isValidOpacity', isValidOpacity],
  ['pickAppearance', pickAppearance],
]);
