/**
 * The signs on the buttons. One family, on a grid of sixteen: solid, square at
 * the corners, two units thick, like everything else here. A friend is a cube
 * with ears.
 */
const PATHS = {
  play: 'M4 1.5v13L14.5 8z',
  again: 'M8 .2v2.5a6.1 6.1 0 1 0 6.1 6.1h-2.5A3.6 3.6 0 1 1 8 5.2v2.7l5-3.9z',
  levels: 'M1.8 1.8h5.4v5.4H1.8zM8.8 1.8h5.4v5.4H8.8zM1.8 8.8h5.4v5.4H1.8zM8.8 8.8h5.4v5.4H8.8z',
  photo: 'M5 2.2h6l.9 2.2h3.3v9.4H.8V4.4h3.3zM5.2 6.2v5.6h5.6V6.2zM6.9 7.9h2.2v2.2H6.9z',
  cub: 'M2.2 2h2l1.2 2h5.2l1.2-2h2l1.2 1.2v9.6L13.8 14H2.2L1 12.8V3.2zM4.5 6.8v3h1.8v-3zM9.7 6.8v3h1.8v-3zM6.9 10.6v1.2h2.2v-1.2z',
  invite: 'M.8 4.8h1.6l.9 1.6h4.2l.9-1.6H10l.8.9v8.2l-.8.9H.8L0 13.9V5.7zM2.6 8.8v2.6h1.6V8.8zM6.6 8.8v2.6h1.6V8.8zM11.8.5h2v2.3h2.2v2h-2.2v2.3h-2V4.8H9.6v-2h2.2z',
  part: 'M.8 3h1.6l.9 1.6h4.2l.9-1.6H10l.8.9v8.2l-.8.9H.8L0 12.1V3.9zM2.6 7.0v2.6h1.6V7.0zM6.6 7.0v2.6h1.6V7.0zM11.6 7h1V4.5L16 8.3l-3.4 3.8V9.6h-1z',
  settings: 'M6.6 3V.7h2.8V3l1.1.5 1.6-1.6 2 2-1.6 1.6.5 1.1h2.3v2.8H13l-.5 1.1 1.6 1.6-2 2-1.6-1.6-1.1.5v2.3H6.6V13l-1.1-.5-1.6 1.6-2-2 1.6-1.6L3 9.4H.7V6.6H3l.5-1.1-1.6-1.6 2-2 1.6 1.6zM5.9 5.9v4.2h4.2V5.9z',
  home: 'M8 1l7.4 6.4h-2.2v7H9.7v-4.2H6.3v4.2H2.8v-7H.6z',
  watch: 'M.8 2.6h14.4v10.8H.8zM2.2 4v1.6h1.5V4zM2.2 7.2v1.6h1.5V7.2zM2.2 10.4V12h1.5v-1.6zM12.3 4v1.6h1.5V4zM12.3 7.2v1.6h1.5V7.2zM12.3 10.4V12h1.5v-1.6zM6.2 4.9v6.2L11 8z',
  workshop: 'M11.3.9l3.8 3.8-2 2-3.8-3.8zM8 4.2L11.8 8l-6.2 6.2H1.8v-3.8z',
  extras: 'M8.0 0.6L10.2 5.6L15.6 6.1L11.5 9.7L12.7 15.1L8.0 12.3L3.3 15.1L4.5 9.7L0.4 6.1L5.8 5.6z',
  today: 'M3 .9h2.2v1.6h5.6V.9H13v1.6h2v12.3H1V2.5h2zM3 6v6.8h10V6zM7.4 6.9h3.2v1.7H9.1v3.6H6.2V9.8h1.2z',
  scrapbook: 'M2 1.2h12v13.6H2zM4 3v10h1.3V3zM7.2 4.4v4h4.6v-4z',
  outfits: 'M4.8 1.8h1.8L8 3.6l1.4-1.8h1.8L15.6 5l-2 3.2-1.8-.9v7.1H4.2V7.3l-1.8.9L.4 5z',
  band: 'M4.8 1.4h9.6v10h-4V8.2h1.8V4.9H7v9.3H2.6v-3.6h2.2z',
  star: 'M8.0 0.6L10.2 5.6L15.6 6.1L11.5 9.7L12.7 15.1L8.0 12.3L3.3 15.1L4.5 9.7L0.4 6.1L5.8 5.6z',
  back: 'M7.6 1.8v3.8h6.9v4.8H7.6v3.8L1 8z',
  share: 'M8 .6l4.3 4.4H9.4v5.2H6.6V5H3.7zM1.8 8.2h2.5v3.9h7.4V8.2h2.5v6.4H1.8z',
  keep: 'M6.6.8h2.8V6h2.9L8 10.4 3.7 6h2.9zM1.8 8.2h2.5v3.9h7.4V8.2h2.5v6.4H1.8z',
  undo: 'M7 1.4v3h2.6a4.9 4.9 0 0 1 0 9.8H3.4v-2.6h6.2a2.3 2.3 0 0 0 0-4.6H7v3L1.6 5.7z',
  report: 'M.8 1.4h14.4v10H8.6L4.6 15v-3.6H.8zM7 3.4h2v3.8H7zM7 8.2h2v1.7H7z',
  swap: 'M10.8 1l4.4 3.7-4.4 3.7V6H2.4V3.4h8.4zM5.2 7.6L.8 11.3 5.2 15v-2.4h8.4V10H5.2z',
  copy: 'M1.6 1.4h8.6v2.4H4v6.6H1.6zM5.8 5.2h8.6v9.4H5.8z',
  file: 'M3 .8h6.6L13 4.2v11H3zM5.4 6.2v1.6h5.2V6.2zM5.4 9.4V11h5.2V9.4z',
  bin: 'M5.8.8h4.4v1.7h4v2.2H1.8V2.5h4zM2.9 5.9h10.2l-.8 9.3H3.7zM5.8 7.6v5.6h1.5V7.6zM8.7 7.6v5.6h1.5V7.6z',
  done: 'M13 2.6l2.2 2.2-8.6 8.8L.8 7.9 3 5.7l3.6 3.5z',
  longer: 'M.4 8l4.4-4.2v2.9h6.4V3.8L15.6 8l-4.4 4.2V9.3H4.8v2.9z',
  shorter: 'M.6 6.7h2.6V3.8L7.4 8l-4.2 4.2V9.3H.6zM15.4 6.7h-2.6V3.8L8.6 8l4.2 4.2V9.3h2.6z',
  rope: 'M0 1.8h6.4v6.4H4.3v1.9l1.5 1.7h4.4l1.5-1.7V8.2H9.6V1.8H16v6.4h-2.1v2.7L11.2 14H4.8l-2.7-3.1V8.2H0zM1.5 4v2.1h1.3V4zM3.8 4v2.1h1.3V4zM11.1 4v2.1h1.3V4zM13.4 4v2.1h1.3V4z',
  dare: 'M.6 1.4h9.2v2.2H2.8v6.2H.6zM5 5.2h10.4v9.4H5zM7.4 8.4v2.8h1.7V8.4zM11.3 8.4v2.8H13V8.4z',
  clip: 'M.6 3.4h10.2v9.2H.6zM12 6.7l3.6-2.5v7.6L12 9.3z',
  close: 'M3.6 1.6L8 6l4.4-4.4 2 2L10 8l4.4 4.4-2 2L8 10l-4.4 4.4-2-2L6 8 1.6 3.6z',
  portal: 'M2.6.6h10.8v14.8H2.6zM4.8 2.8v10.4h6.4V2.8zM6.2 4.6h3.6v6.8H6.2z',
  link: 'M.6 4.6h6.2v2.2H2.9v2.4h3.9v2.2H.6zM9.2 4.6h6.2v6.8H9.2V9.2h3.9V6.8H9.2zM4.9 7h6.2v2H4.9z',
  wait: 'M2.8.8h10.4v2.7L9.6 8l3.6 4.5v2.7H2.8v-2.7L6.4 8 2.8 3.5zM5.6 12.9h4.8L8 10.2z',
  shield: 'M2.2 1.4h11.6v6.8L8 15.2 2.2 8.2z',
  flag: 'M2.6.8h2.2v1h9v7.4h-9v6H2.6zM7 3.9v1.7h1.7V3.9zM10.2 5.6v1.7h1.7V5.6z',
  gallery: 'M.8 2h14.4v12H.8zM2.8 4v8h10.4V4zM3.8 11l2.9-4.4 2 2.6 1.2-1.4 2.3 3.2z',
  hang: 'M.8 2h14.4v12H.8zM2.8 4v8h10.4V4zM8 4.7l3.4 3.5H9.1v3H6.9v-3H4.6z',
  door: 'M1.4 1.2h7.8v4H7V3.4H3.6v9.2H7v-1.8h2.2v4H1.4zM10.4 3.8L15.4 8l-5 4.2V9.4H5.6V6.6h4.8z',
  go: 'M8.2 2v4H1v4h7.2v4L15.4 8z',
  source: 'M5.4 3L.6 8l4.8 5L7 11.4 3.8 8 7 4.6zM10.6 3l4.8 5-4.8 5L9 11.4 12.2 8 9 4.6z',
  music: 'M4.8 1.4h9.6v10h-4V8.2h1.8V4.9H7v9.3H2.6v-3.6h2.2z',
  sounds: 'M.8 5.2h3.4L8.8 1.4v13.2l-4.6-3.8H.8zM10.4 5.2h1.9v5.6h-1.9zM13.4 3.2h1.9v9.6h-1.9z',
  talk: 'M.8 1.6h14.4v9.8H8.4L4.6 15v-3.6H.8zM3.6 5.6v1.8h1.8V5.6zM7.1 5.6v1.8h1.8V5.6zM10.6 5.6v1.8h1.8V5.6z',
  ghost: 'M2 1.6h12v13l-2-1.7-2 1.7-2-1.7-2 1.7-2-1.7-2 1.7zM4.6 5.4v3h2v-3zM9.4 5.4v3h2v-3z',
  hands: 'M8 14.6L1 7.8V3.2l2-1.8h3.2L8 3.2l1.8-1.8H13l2 1.8v4.6z',
  comfort: 'M1 5.4h2.6V3h8.8v2.4H15v7.4h-2.2v1.8h-2v-1.8H5.2v1.8h-2v-1.8H1zM5.2 7.6v2.2h5.6V7.6z',
  pad: 'M2.6 3.4h10.8L16 12.8h-3.6l-1.8-2.2H5.4l-1.8 2.2H0zM4.4 5.4v1.2H3.2v1.4h1.2v1.2h1.4V8H7V6.6H5.8V5.4zM10 6v2.2h2.2V6z',
};

/** @param {string} name one of the above @returns {string} */
export const glyph = (name) => `<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="${PATHS[name]}"/></svg>`;
export const outline = (name) => PATHS[name];

/** `n` friends in a row, in their own colours if we know them. */
export const cubs = (n, colours = []) => Array.from({ length: n }, (_, i) => `<i class="cubling"${colours[i] ? ` style="--c:${colours[i]}"` : ''}>${glyph('cub')}</i>`).join('');

/** How good somebody's line is: three blocks, so many of them lit. */
export const bars = (q) => `<span class="bars" data-q="${q}"><i></i><i></i><i></i></span>`;

/** Put the signs on every button in the page that asks for one. */
export function sign(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) if (!el.querySelector(':scope > .glyph')) el.insertAdjacentHTML('afterbegin', glyph(el.dataset.icon));
}
