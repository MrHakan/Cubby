/**
 * Builds a level's scenery away from the main thread, so the next level can be
 * put up while you are still playing this one, without costing a frame.
 */
import { getLevel } from '../levels/index.js';
import { buildDiorama } from './diorama.js';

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
      for (const w of waiting.values()) w.ok(buildDiorama(getLevel(w.index)));
      waiting.clear();
    };
  } catch { broken = true; }
}

/** @returns {Promise<ReturnType<typeof buildDiorama>>} */
export function requestScenery(index) {
  start();
  if (!worker) return new Promise((ok) => setTimeout(() => ok(buildDiorama(getLevel(index))), 60));
  return new Promise((ok) => {
    const id = ++ticket;
    waiting.set(id, { ok, index });
    worker.postMessage({ id, index });
  });
}
