/**
 * The campaign: five worlds over the course of one day.
 *
 * `bpm` drives the music and everything that moves in time with it.
 */
import { parseLevel } from '../sim/level.js';
import world1 from './world1.js';
import world2 from './world2.js';
import world3 from './world3.js';
import world4 from './world4.js';
import world5 from './world5.js';

export const WORLDS = [
  { name: 'Morning Side', note: 'Learn to be two sizes at once', bpm: 104, levels: world1 },
  { name: 'Rooftops', note: 'Springs, lifts and blocks that keep time', bpm: 120, levels: world2 },
  { name: 'Windfall', note: 'Small things blow away', bpm: 96, levels: world3 },
  { name: 'Nightworks', note: 'Down is whichever way you say', bpm: 126, levels: world4 },
  { name: 'The Hush', note: 'No colour here but what you bring', bpm: 132, levels: world5 },
];

/** Flat list, in play order. Levels are parsed once, on first use. */
export const LEVELS = [];
WORLDS.forEach((world, w) => {
  world.first = LEVELS.length;
  world.levels.forEach((data, i) => {
    LEVELS.push({ ...data, id: `${w + 1}-${i + 1}`, world: w, bpm: data.bpm || world.bpm, index: LEVELS.length });
  });
});

const parsed = [];
export function getLevel(index) {
  return (parsed[index] ||= parseLevel(LEVELS[index]));
}
