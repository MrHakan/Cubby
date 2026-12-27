/**
 * Five places over one day. Colours are plain sRGB here and converted to
 * linear light on the way out. The primer colours are what the world looks
 * like before its notes are found.
 */
import { rgb } from './math.js';

const norm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const flat = (...hex) => new Float32Array(hex.flatMap(rgb));

/** Things that mean the same everywhere never change colour. */
export const KEY = {
  cubby: rgb('#2f84ff'), cubbySmall: rgb('#69b8ff'), belly: rgb('#c4e4ff'), blush: rgb('#ff8fa8'),
  eye: rgb('#101528'), white: rgb('#ffffff'),
  note: rgb('#ffc21a'), grace: rgb('#ff4f9a'),
  gate: rgb('#23c96b'), gateDeep: rgb('#0f7a45'), gateGlow: rgb('#7dffb0'),
  ink: rgb('#08060d'),
  swapA: rgb('#16b8cf'), swapB: rgb('#ff5a88'),
  spring: rgb('#ff7a2e'), springBase: rgb('#4a3148'),
  plate: rgb('#ffb01f'), plate2: rgb('#8f6bff'),
  flip: rgb('#a46bff'), wind: rgb('#ffffff'),
  brass: rgb('#ffb937'), idle: rgb('#8d93a3'), dark: rgb('#2b2a3a'),
  gold: rgb('#f0b429'), ivory: rgb('#e6d8bd'), ebony: rgb('#1d1822'), drum: rgb('#e23c4e'),
  lent: ['#ffc21a', '#b07bff', '#35e0c8', '#ff6fa5', '#7fd1ff', '#ff9a3d'].map(rgb),
  sight: ['#2ff0d4', '#c48cff', '#ffc933'].map(rgb), mist: rgb('#b9a8e8'), stone: rgb('#5d5878'),
  paper: rgb('#fff4dc'), paperTrim: rgb('#ff8a73'),
};

export const THEMES = [
  { // Morning Side
    sunDir: norm(-0.5, 0.86, 0.62), sunCol: [1.16, 1.02, 0.84],
    ambUp: [0.40, 0.47, 0.56], ambDown: [0.30, 0.25, 0.24],
    sky: flat('#4aa9e6', '#a5dcf2', '#ffe9c9'), glowDir: norm(-0.35, 0.28, -0.9), glowCol: [1.0, 0.72, 0.4],
    primer: rgb('#c3cad4'), primerSky: rgb('#b9c2cd'), edge: [1.0, 0.86, 0.42],
    fog: [6, 0.017], pit: [0.8, -4.5], bloom: 0.5, vignette: 0.22, exposure: 1.0,
    top: ['#4fcf97', '#46c48c', '#63daa6'], body: ['#f7b7a3', '#f2a893', '#fbc8b6'], deep: '#c06a80',
    slick: ['#eaf6ff', '#cfe6f7'], crack: ['#ffe7a8', '#ffd98a'], plank: '#c98a5a', mover: ['#fff2d8', '#ff9a4d'],
  },
  { // Rooftops
    sunDir: norm(-0.34, 0.95, 0.5), sunCol: [1.2, 1.1, 0.94],
    ambUp: [0.42, 0.48, 0.58], ambDown: [0.34, 0.28, 0.25],
    sky: flat('#1f7fdc', '#6dbdf1', '#e6f6ff'), glowDir: norm(0.1, 0.75, -0.65), glowCol: [0.7, 0.66, 0.5],
    primer: rgb('#cfd1d6'), primerSky: rgb('#c6cad1'), edge: [1.0, 0.9, 0.6],
    fog: [7, 0.015], pit: [0.8, -4.5], bloom: 0.45, vignette: 0.2, exposure: 0.97,
    top: ['#e4573f', '#d94c36', '#ec6a50'], body: ['#f6ead8', '#eddcc4', '#f3e2c8'], deep: '#c49d7b',
    slick: ['#7fd0d6', '#5dbcc6'], crack: ['#ffcf8a', '#f2ba6c'], plank: '#8a5a3c', mover: ['#ffffff', '#1f9ed8'],
  },
  { // Windfall
    sunDir: norm(-0.72, 0.62, 0.6), sunCol: [1.22, 0.88, 0.6],
    ambUp: [0.42, 0.37, 0.5], ambDown: [0.34, 0.22, 0.24],
    sky: flat('#4b3f8f', '#d9688a', '#ffc58a'), glowDir: norm(-0.3, 0.16, -0.92), glowCol: [0.85, 0.42, 0.14],
    primer: rgb('#c9c2bf'), primerSky: rgb('#beb7b8'), edge: [1.0, 0.76, 0.36],
    fog: [8, 0.017], pit: [0.6, -5], bloom: 0.5, vignette: 0.28, exposure: 1.0,
    top: ['#f6c653', '#efb943', '#fbd26c'], body: ['#d8703d', '#c85d36', '#e08a46', '#b94f33'], deep: '#8b3a30',
    slick: ['#f8dcc0', '#eec5a2'], crack: ['#ffd9a0', '#f4c27e'], plank: '#7d4a35', mover: ['#fff0d2', '#5b8def'],
  },
  { // Nightworks
    sunDir: norm(0.42, 0.88, 0.58), sunCol: [0.36, 0.45, 0.78],
    ambUp: [0.22, 0.25, 0.46], ambDown: [0.16, 0.12, 0.26],
    sky: flat('#070b2c', '#1f2168', '#6a3f98'), glowDir: norm(0.38, 0.42, -0.82), glowCol: [0.55, 0.62, 0.95],
    primer: rgb('#6b7090'), primerSky: rgb('#343853'), edge: [0.55, 0.9, 1.0],
    fog: [8, 0.015], pit: [0.6, -5], bloom: 0.95, vignette: 0.36, exposure: 1.12, stars: 1, night: 1,
    top: ['#2fbfa9', '#29b19d', '#3dcdb6'], body: ['#4c4fa3', '#42459a', '#5a59b4'], deep: '#2c2d66',
    slick: ['#8f97e8', '#7a82d8'], crack: ['#a6a2e6', '#8f8ad6'], plank: '#6a4a8a', mover: ['#e8e6ff', '#ffb547'],
  },
  { // The Hush
    sunDir: norm(-0.45, 0.82, 0.64), sunCol: [0.86, 0.76, 0.76],
    ambUp: [0.32, 0.32, 0.46], ambDown: [0.26, 0.2, 0.3],
    sky: flat('#3558b0', '#c77fb8', '#ffc9a0'), glowDir: norm(0, 0.12, -0.98), glowCol: [0.5, 0.3, 0.16],
    primer: rgb('#565268'), primerSky: rgb('#211d2e'), edge: [0.9, 0.7, 1.0],
    fog: [8, 0.018], pit: [0.6, -5], bloom: 0.6, vignette: 0.4, exposure: 1.0, stars: 0.5, night: 0.5,
    top: ['#e6def5', '#dcd3ef', '#efe8fb'], body: ['#ff7a7a'], deep: '#4a3f70', rainbow: true,
    slick: ['#cfc6f2', '#b5a9e6'], crack: ['#ffe9b8', '#ffd98f'], plank: '#8b79c2', mover: ['#ffffff', '#ff6f91'],
  },
  { // Encore
    sunDir: norm(-0.32, 0.9, 0.64), sunCol: [1.16, 1.0, 0.82],
    ambUp: [0.42, 0.35, 0.42], ambDown: [0.32, 0.2, 0.24],
    sky: flat('#2b1040', '#8a2650', '#ffb765'), glowDir: norm(0, 0.42, -0.9), glowCol: [0.9, 0.55, 0.25],
    primer: rgb('#bdb3ba'), primerSky: rgb('#968c97'), edge: [1.0, 0.84, 0.45],
    fog: [9, 0.011], pit: [0.6, -5], bloom: 0.68, vignette: 0.4, exposure: 1.02, night: 0.35,
    top: ['#e6ae62', '#dba052', '#eebb74'], body: ['#a92b49', '#952340', '#bb3854'], deep: '#4c1330',
    slick: ['#f6e9cf', '#e4d0aa'], crack: ['#ffe08a', '#f3cc6a'], plank: '#c98a4a', mover: ['#fff3d6', '#e0a020'],
  },
];

/** The last world is every colour at once, laid out along the way. */
export function rainbow(t) {
  const stops = ['#ff6b6b', '#ff9f45', '#ffd23f', '#6fd36a', '#35c4c4', '#4d8dff', '#8f6bff', '#ff6fb1'];
  const k = ((t % 1) + 1) % 1 * stops.length;
  const i = Math.floor(k), f = k - i;
  const a = rgb(stops[i % stops.length]), b = rgb(stops[(i + 1) % stops.length]);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
