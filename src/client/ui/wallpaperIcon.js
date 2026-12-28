import { h } from '../runtime.js';

export function BackgroundIcon({ size = 16 }) {
  return h(
    'svg',
    {
      // The SVG namespace is a fixed identifier, not a network request.
      // eslint-disable-next-line unicorn/prefer-https
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      'aria-hidden': true,
      focusable: false,
      style: { display: 'block' },
    },
    h('rect', {
      x: 3.25,
      y: 5.25,
      width: 17.5,
      height: 13.5,
      rx: 3,
      stroke: 'currentColor',
      strokeWidth: 1.6,
    }),
    h('circle', { cx: 8.25, cy: 9.5, r: 1.35, fill: 'currentColor' }),
    h('path', {
      d: 'M5.8 15.8 9.7 12.2c.45-.42 1.15-.42 1.6 0l3.05 2.85 1.35-1.2c.48-.43 1.2-.4 1.65.06l1.55 1.55',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }),
  );
}
