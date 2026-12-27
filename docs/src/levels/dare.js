/**
 * "Beat that": a finished run of a campaign level, small enough for a link.
 *
 * What travels is the level's number, how Cubby walked in, every button pressed,
 * and an outfit. The time does not: whoever opens the link has their own game
 * play the run through, and that is the time to beat. So nobody can claim one.
 */
import { LEVELS, getLevel } from './index.js';
import { proven, readRun, seal, unseal } from './workshop.js';

const LIMIT = 24000;                    // characters in a link

/** @param {{index:number, run:{from:object, keys:string}, coat:number}} dare @returns {Promise<string>} */
export const packDare = ({ index, run, coat }) => seal({ i: index, f: run.from, k: run.keys, c: coat });

/** Read a link from a stranger. Throws if there is no run in it that finishes the level as it is now. */
export async function unpackDare(code, coats) {
  if (code.length > LIMIT) throw new Error('too big');
  const d = await unseal(code);
  if (!Number.isInteger(d.i) || d.i < 0 || d.i >= LEVELS.length) throw new Error('no such level');
  const run = readRun(d), time = proven(getLevel(d.i), run);
  if (time === null) throw new Error('that run goes nowhere');
  return { index: d.i, run, time, coat: Number.isInteger(d.c) && d.c >= 0 && d.c < coats ? d.c : 0 };
}
