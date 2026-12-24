/**
 * The songs, as data plus a small composer.
 *
 * Every world has a key, a chord loop, a groove and a band. The tune on top is
 * written per level from a seed: one short motif, restated over the changes,
 * answered, and brought home — so each level has its own melody and all five
 * in a world sound like they belong to the same record.
 */
import { rng } from '../render/math.js';

/** Chords are semitones above the key root. */
export const BANDS = [
  { // Morning Side: easy, a little swung
    root: 53, scale: [0, 2, 4, 5, 7, 9, 11], swing: 0.12,
    chords: [[0, 4, 7, 11], [7, 11, 14, 16], [9, 12, 16, 19], [5, 9, 12, 16], [0, 4, 7, 11], [4, 7, 11, 14], [5, 9, 12, 16], [7, 11, 14, 17]],
    kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.',
    bass: 'x.....x.x...x...', comp: '..x...x...x..x..', arp: 'x.x.x.x.x.x.x.x.', arpNotes: [0, 2, 1, 3, 2, 1, 3, 2],
    keys: 'epiano', pluck: 'musicbox', lead: 'flute', bassVoice: 'round', leadOct: 12,
    rhythms: ['x...x...x.x.....', 'x.....x.x...x...', 'x...x.x...x.x...', 'x.......x...x...'],
  },
  { // Rooftops: offbeat and cheerful
    root: 55, scale: [0, 2, 4, 5, 7, 9, 10], swing: 0,
    chords: [[0, 4, 7, 9], [9, 12, 16, 19], [5, 9, 12, 14], [7, 11, 14, 17], [0, 4, 7, 9], [4, 8, 11, 14], [5, 9, 12, 14], [7, 11, 14, 17]],
    kick: 'x...x...x...x...', snare: '....x..x....x...', hat: 'x.xxx.xxx.xxx.xx',
    bass: 'x..x..x.x..x..x.', comp: '..x...x...x...x.', arp: 'x.xx.xx.x.xx.xx.', arpNotes: [0, 1, 2, 3, 2, 1, 2, 3],
    keys: 'organ', pluck: 'marimba', lead: 'reed', bassVoice: 'pick', leadOct: 12,
    rhythms: ['x..x..x.x.x.....', 'x.x.x...x..x..x.', 'x..x..x...x.x...', 'x.xx..x.x.......'],
  },
  { // Windfall: wide open, dorian
    root: 57, scale: [0, 2, 3, 5, 7, 9, 10], swing: 0.06,
    chords: [[0, 3, 7, 10], [5, 9, 12, 14], [0, 3, 7, 10], [5, 9, 12, 14], [-4, 0, 3, 7], [-2, 2, 5, 9], [0, 3, 7, 10], [7, 10, 14, 17]],
    kick: 'x.........x.....', snare: '........x.......', hat: 'x..xx..xx..xx..x',
    bass: 'x.......x..x....', comp: 'x...............', arp: 'x..x..x.x..x..x.', arpNotes: [0, 2, 3, 1, 3, 2, 1, 2],
    keys: 'pad', pluck: 'guitar', lead: 'whistle', bassVoice: 'round', leadOct: 12,
    rhythms: ['x.....x.x.......', 'x...x.....x.x...', 'x.......x.x.x...', 'x.....x.....x...'],
  },
  { // Nightworks: four on the floor
    root: 49, scale: [0, 2, 3, 5, 7, 8, 10], swing: 0,
    chords: [[0, 3, 7, 14], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9], [0, 3, 7, 14], [-4, 0, 3, 7], [5, 8, 12, 15], [7, 11, 14, 17]],
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.',
    bass: '..x...x...x..xx.', comp: 'x..x..x.....x...', arp: 'xxxxxxxxxxxxxxxx', arpNotes: [0, 1, 2, 3, 1, 2, 3, 2],
    keys: 'poly', pluck: 'synth', lead: 'square', bassVoice: 'saw', leadOct: 12,
    rhythms: ['x..x..x...x.....', 'x...x.x...x.x...', 'x..x....x..x....', 'x.x...x.x...x...'],
  },
  { // The Hush: urgent, and then not
    root: 52, scale: [0, 2, 3, 5, 7, 8, 10], swing: 0,
    chords: [[0, 3, 7, 12], [-4, 0, 3, 7], [3, 7, 10, 15], [-2, 2, 5, 10], [0, 3, 7, 12], [-4, 0, 3, 7], [5, 8, 12, 17], [7, 11, 14, 19]],
    kick: 'x..x....x.x.....', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx',
    bass: 'x.xx.xx.x.xx.xx.', comp: 'x.......x.....x.', arp: 'xxxxxxxxxxxxxxxx', arpNotes: [0, 2, 1, 3, 2, 3, 1, 2],
    keys: 'strings', pluck: 'synth', lead: 'choir', bassVoice: 'saw', leadOct: 12,
    rhythms: ['x...x...x.x.x...', 'x.....x.x...x...', 'x...x...x.......', 'x..x..x.x...x...'],
  },
  { // Encore: the whole orchestra, in its best clothes
    root: 53, scale: [0, 2, 4, 5, 7, 9, 11], swing: 0.05,
    chords: [[0, 4, 7, 12], [7, 11, 14, 19], [9, 12, 16, 21], [4, 7, 11, 16], [5, 9, 12, 17], [0, 4, 7, 12], [2, 5, 9, 14], [7, 11, 14, 17]],
    kick: 'x...x...x...x.x.', snare: '....x.......x.x.', hat: 'x.x.x.x.x.x.x.xx',
    bass: 'x...x.x.x...x...', comp: '..x...x...x.x...', arp: 'x.xxx.xxx.xxx.xx', arpNotes: [0, 1, 2, 3, 2, 3, 1, 2],
    keys: 'strings', pluck: 'guitar', lead: 'brass', bassVoice: 'round', leadOct: 12,
    rhythms: ['x...x...x.x.x...', 'x..xx...x...x...', 'x.x.x...x...x...', 'x...x.x.x.......'],
  },
];

/** Order in which the notes you find give the band back. */
export const ORDER = ['bass', 'comp', 'drums', 'arp', 'lead'];

export const BARS = 16;

/** Write sixteen bars of tune: [{step, midi, len}] keyed by 16th-note step. */
export function compose(world, seed) {
  const b = BANDS[world] || BANDS[0];
  const r = rng(seed * 7 + world * 101 + 3);
  const inScale = [];
  for (let m = b.root + b.leadOct - 3; m <= b.root + b.leadOct + 17; m++) if (b.scale.includes((((m - b.root) % 12) + 12) % 12)) inScale.push(m);
  const nearest = (list, m) => list.reduce((a, c) => (Math.abs(c - m) < Math.abs(a - m) ? c : a), list[0]);
  const chordTones = (bar) => {
    const c = b.chords[bar % b.chords.length];
    return inScale.filter((m) => c.some((k) => (((m - b.root - k) % 12) + 12) % 12 === 0));
  };

  // A motif is a rhythm and a contour in scale steps.
  const motif = () => {
    const rhythm = b.rhythms[Math.floor(r() * b.rhythms.length)];
    const hits = [...rhythm].flatMap((c, i) => (c === 'x' ? [i] : []));
    let at = 0;
    const steps = hits.map((h, i) => { if (i) at += [-2, -1, -1, 1, 1, 2, 3][Math.floor(r() * 7)]; at = Math.max(-4, Math.min(6, at)); return at; });
    return { hits, steps };
  };
  const A = [motif(), motif()], B = [motif(), motif()];
  const plan = [A[0], A[1], A[0], null, A[0], A[1], B[0], null, B[0], B[1], B[0], null, A[0], A[1], B[1], null];
  const out = new Map();
  let home = nearest(chordTones(0), b.root + b.leadOct + 7);
  for (let bar = 0; bar < BARS; bar++) {
    const tones = chordTones(bar);
    const lift = bar >= 8 && bar < 12 ? 3 : 0;
    const start = nearest(tones, home + lift);
    const m = plan[bar];
    if (!m) {
      // The fourth bar of each line comes to rest and breathes.
      out.set(bar * 16, { midi: nearest(tones, home + lift), len: 10 });
      if (bar === 15) out.set(bar * 16, { midi: nearest(tones, home), len: 14 });
      continue;
    }
    const i0 = inScale.indexOf(start);
    m.hits.forEach((h, k) => {
      let midi = inScale[Math.max(0, Math.min(inScale.length - 1, i0 + m.steps[k]))];
      if (h % 8 === 0) midi = nearest(tones, midi);        // strong beats belong to the chord
      const next = m.hits[k + 1] ?? 16;
      out.set(bar * 16 + h, { midi, len: Math.min(next - h, 6) });
    });
    home = Math.round((home + start) / 2);
  }
  return { band: b, lead: out };
}
