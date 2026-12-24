/*
 * A wallpaper is shown on body and plugin-controlled surfaces receive one
 * flat tint plus optional acrylic blur. Only bg-base stays translucent for
 * controls that legitimately use it (menus, inputs, code blocks). Only the
 * window titlebar keeps DSH's native opaque surface tokens; both sidebars
 * use the plugin-controlled tinted wallpaper surfaces.
 */
export const TOKEN_OVERRIDES = {
  '--dsw-alias-bg-base': {
    light: 'rgba(249, 250, 251, 0.49)',
    dark: 'rgba(21, 21, 23, 0.49)',
  },
};

export const SURFACES = {
  light: {
    color: 'rgb(249, 250, 251)',
    tintRgb: '249, 250, 251',
  },
  dark: {
    color: 'rgb(15, 17, 21)',
    tintRgb: '21, 21, 23',
  },
};

export const BODY_PROPERTIES = [
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'background-attachment',
];
