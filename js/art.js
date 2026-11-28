import { svg } from './dom.js';

let uid = 0;

// The Hanami emblem: Mt Fuji and three ripples in a pink-to-teal moon. Original art, not Riot's lotus.
export const emblem = (size) => {
  const id = `emblem-${uid++}`;
  const lines = ['M17 67 L40 40 Q44 35.5 47.5 38.5 L50 41 L52.5 38.5 Q56 35.5 60 40 L83 67', 'M35 47.5 L40.5 50.5 L45 47 L50 51.5 L55 47 L59.5 50.5 L65 47.5', 'M25 75 H75', 'M33 82 H67', 'M42 89 H58'];
  return svg('svg', { class: 'emblem', width: String(size), height: String(size), viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' },
    svg('defs', {},
      svg('linearGradient', { id, x1: '0', y1: '0', x2: '0', y2: '1' },
        svg('stop', { offset: '0', 'stop-color': '#ef93c6' }),
        svg('stop', { offset: '0.52', 'stop-color': '#cba8df' }),
        svg('stop', { offset: '1', 'stop-color': '#8fd6c9' }))),
    svg('circle', { cx: '50', cy: '50', r: '48.6', fill: 'none', stroke: `url(#${id})`, 'stroke-width': '0.7', opacity: '0.7' }),
    svg('circle', { cx: '50', cy: '50', r: '44', fill: `url(#${id})` }),
    svg('g', { fill: 'none', stroke: '#ffffff', 'stroke-width': '2.3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      lines.map((d) => svg('path', { d }))),
    svg('circle', { cx: '71', cy: '25', r: '4.4', fill: '#ffffff' }));
};

const BUDS = [[58, 72, 1], [102, 58, 0.8], [196, 76, 1], [140, 112, 0.7], [80, 84, 0.6], [210, 168, 0.75]];

// A single blossom branch for the corner of the page. Colours come from CSS.
export const branch = () =>
  svg('svg', { class: 'branch', viewBox: '0 0 260 220', 'aria-hidden': 'true', focusable: 'false' },
    ['M250 210 C 210 170 190 150 150 120 C 120 98 90 92 52 70', 'M170 136 C 168 112 178 94 196 78', 'M108 104 C 98 90 96 76 102 60']
      .map((d) => svg('path', { class: 'branch-stem', d })),
    BUDS.map(([x, y, s]) =>
      svg('g', { transform: `translate(${x} ${y}) scale(${s})` },
        [0, 72, 144, 216, 288].map((a) => svg('ellipse', { class: 'branch-bud', cx: '0', cy: '-5.5', rx: '3.6', ry: '5', transform: `rotate(${a})` })),
        svg('circle', { class: 'branch-heart', r: '1.8' }))));
