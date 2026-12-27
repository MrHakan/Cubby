/**
 * The campaign: five worlds over the course of one day, and a concert after it.
 *
 * `bpm` drives the music and everything that moves in time with it.
 */
import { parseLevel } from '../sim/level.js';
import world1 from './world1.js';
import world2 from './world2.js';
import world3 from './world3.js';
import world4 from './world4.js';
import world5 from './world5.js';
import world6 from './world6.js';
import { TITLE } from './title.js';
import { placeOf } from '../net/portals.js';
import { piecesOf } from './party.js';
import { spellIn } from './duets.js';

export const WORLDS = [
  { name: 'Morning Side', note: 'Learn to be two sizes at once', bpm: 104, levels: world1 },
  { name: 'Rooftops', note: 'Springs, lifts and blocks that keep time', bpm: 120, levels: world2 },
  { name: 'Windfall', note: 'Small things blow away', bpm: 96, levels: world3 },
  { name: 'Nightworks', note: 'Down is whichever way you say', bpm: 126, levels: world4 },
  { name: 'The Hush', note: 'No colour here but what you bring', bpm: 132, levels: world5 },
  { name: 'Encore', note: 'The song is whole. Time to play it', bpm: 126, levels: world6 },
];

/** Flat list, in play order. Levels are parsed once, on first use. */
export const LEVELS = [];
WORLDS.forEach((world, w) => {
  world.first = LEVELS.length;
  world.levels.forEach((data, i) => {
    LEVELS.push({ ...data, nth: i, id: `${w + 1}-${i + 1}`, world: w, bpm: data.bpm || world.bpm, index: LEVELS.length });
  });
});

/**
 * Levels are joined by a road. It belongs to the level it leads to, starts at
 * the height the last one ended, and is long enough that by the time you reach
 * the first jump, the place you came from has left the screen.
 */
export const ROAD = 30;

/** Put a road in front of a level, and note what it leads away from. */
export function stand(data, last) {
  const { entry } = parseLevel(data);
  const before = last ? { world: last.world, exit: parseLevel(last).exit.y } : null;
  const road = Array.from({ length: entry.y }, () => '#'.repeat(ROAD)).join('\n');
  const chase = data.chase && { ...data.chase, trigger: data.chase.trigger + ROAD, start: data.chase.start + ROAD };
  const level = parseLevel({ ...data, before, chase, entry: ROAD, rooms: [road, ...data.rooms] });
  // What this level is called among players: the same only where it is the same level.
  // With a talisman in it, it is not the level an older copy of the game has: there another room stands in its place.
  const spell = spellIn(data.id);
  level.place = placeOf(data.id, [...data.rooms, JSON.stringify(data.legend || {}), String(data.bpm), ...(spell ? [spell] : [])]);
  level.pieces = piecesOf(level);
  return level;
}

const parsed = [];
export function getLevel(index) {
  return (parsed[index] ||= stand({ ...LEVELS[index], last: index === LEVELS.length - 1 }, index > 0 ? LEVELS[index - 1] : TITLE));
}
