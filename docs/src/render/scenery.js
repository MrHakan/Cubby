/**
 * Builds a level's scenery away from the main thread, so the next level can be
 * put up while you are still playing this one, without costing a frame.
 *
 * A request says which level: { index } for one of the campaign's, { rope } for
 * one of those for people tied together, { data } for any other, and in both cases for how many players.
 */
import { buildDiorama } from './diorama.js';
import { levelFor } from './scenery.level.js';

let worker = null, broken = false, ticket = 0;
const waiting = new Map();

function start() {
  if (worker || broken) return;
  try {
    worker = new Worker(new URL('./scenery.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); w?.ok(data.scenery); };
    worker.onerror = (e) => {
      // No module workers here: do the same work on this thread instead.
      e.preventDefault?.();
      broken = true;
      worker = null;
      for (const w of waiting.values()) w.ok(buildDiorama(levelFor(w.which)));
      waiting.clear();
    };
  } catch { broken = true; }
}

/** @returns {Promise<ReturnType<typeof buildDiorama>>} */
export function requestScenery(which) {
  start();
  if (!worker) return new Promise((ok) => setTimeout(() => ok(buildDiorama(levelFor(which))), 60));
  return new Promise((ok) => {
    const id = ++ticket;
    waiting.set(id, { ok, which });
    worker.postMessage({ id, which });
  });
}
