/**
 * Level parsing.
 *
 * Levels are drawn as text. A level is a list of *rooms*, each a small block
 * of rows, laid side by side; rooms are aligned at the bottom and padded with
 * air, so a room can be edited without counting columns in its neighbours.
 *
 *   #  block                    %  glazed block (cannot be climbed)
 *   =  plank (one-way)          X  cracked block (a slam breaks it)
 *   O  paper (holds small)      "  slab, top half   _  slab, bottom half
 *   ^ v < >  thorns             !  thorns that beat with the song
 *   1 2  blocks that swap       S  spring
 *   U R L  wind up/right/left   F  gravity orb
 *   P D  plate and its door     Q E  a second pair
 *   *  note       +  grace note      o  shell
 *   @  start      B  bell (checkpoint)
 *   H  hushling (walks)      T  spitter (stands, and spits on the beat)
 *   K  piano key      M  drum (higher on the beat)      ,  crotchet
 *   W  where the boss waits; the level's `boss` says which one
 *   G  the way out: marks which floor carries on past the right-hand edge
 *
 * Lower-case letters look themselves up in the level's `legend`: a mover (the
 * connected cells become one platform, or one large animal that does not mind
 * being stood on), a sign, a horn that fires in one direction, or one end of a
 * string (the letter appears twice, once at each end).
 */

export const T = {
  EMPTY: 0, SOLID: 1, SLICK: 2, PLANK: 3, CRACK: 4, PAPER: 5, SLAB_HI: 6, SLAB_LO: 7,
  THORN_U: 8, THORN_D: 9, THORN_L: 10, THORN_R: 11, PISTON: 12,
  BEAT_A: 13, BEAT_B: 14, SPRING: 15, WIND_U: 16, WIND_R: 17, WIND_L: 18,
  PLATE_A: 19, DOOR_A: 20, PLATE_B: 21, DOOR_B: 22, KEY: 23, DRUM: 24,
  // Only in levels made for company: solid until held, solid while held, sharp until held.
  GATE: 25, BRIDGE: 26, SHEATH: 27,
};

const CHARS = {
  '#': T.SOLID, '%': T.SLICK, '=': T.PLANK, 'X': T.CRACK, 'O': T.PAPER,
  '"': T.SLAB_HI, '_': T.SLAB_LO,
  '^': T.THORN_U, 'v': T.THORN_D, '<': T.THORN_L, '>': T.THORN_R, '!': T.PISTON,
  '1': T.BEAT_A, '2': T.BEAT_B, 'S': T.SPRING,
  'U': T.WIND_U, 'R': T.WIND_R, 'L': T.WIND_L,
  'P': T.PLATE_A, 'D': T.DOOR_A, 'Q': T.PLATE_B, 'E': T.DOOR_B,
  'K': T.KEY, 'M': T.DRUM,
};

const D = 0.7071067811865476;
/** Which way a horn points. */
export const HORNS = { right: [1, 0], left: [-1, 0], up: [0, 1], down: [0, -1], ne: [D, D], nw: [-D, D], se: [D, -D], sw: [-D, -D] };

/** `v` is a thorn, so it can never be a legend letter; `o` is a shell. */
const isLegend = (ch) => (ch >= 'a' && ch <= 'z' && ch !== 'o' && ch !== 'v') || (ch >= 'α' && ch <= 'ω');

function rows(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  if (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  return lines;
}

/** @returns {string[]} the whole level as equal-length rows, top row first */
export function joinRooms(rooms) {
  const parts = rooms.map(rows);
  const h = Math.max(...parts.map((r) => r.length));
  const out = Array.from({ length: h }, () => '');
  for (const part of parts) {
    const w = Math.max(...part.map((l) => l.length));
    for (let i = 0; i < h; i++) {
      const src = part[i - (h - part.length)] ?? '';
      out[i] += src.padEnd(w, ' ');
    }
  }
  return out;
}

export function parseLevel(data) {
  const grid = joinRooms(data.rooms);
  const h = grid.length;
  const w = grid[0].length;
  const legend = data.legend || {};
  const level = {
    id: data.id, title: data.title, world: data.world ?? 0, data,
    w, h,
    tiles: new Uint8Array(w * h),
    bpm: data.bpm || 112,
    swap: data.swap || 4,
    spawn: { x: 1.5, y: 1.5 },
    startX: 1.9,                 // the clock starts when Cubby passes this
    entry: { len: data.entry || 0, y: 0 },
    exit: null,
    notes: [], graces: [], bells: [], flips: [], shells: [], walkers: [],
    movers: [], signs: [], horns: [], strings: [], tune: [],
    // Company: plates to hold, spots to stand on, and what each plate works.
    holds: [], stands: [], channels: [], chan: null,
    // Talismans, what breaks their spell, and which talisman shows a block nobody else can see (1 for the first).
    talismans: [], smashes: [], veil: null,
    duets: data.duets || [], party: data.party || 1,
    chase: data.chase || null,
    boss: null,
    skyOpen: !!data.skyOpen,
  };

  const seen = new Uint8Array(w * h);
  if (data.channels) {
    level.channels = Object.entries(data.channels).map(([name, c]) => ({ name, need: 1, latch: false, ...c }));
    level.chan = new Uint8Array(w * h);
  }
  const channel = (name) => {
    const i = level.channels.findIndex((c) => c.name === name);
    if (i < 0) throw new Error(`${data.id}: nothing called '${name}' to hold`);
    return i;
  };
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? ' ' : grid[h - 1 - y][x]);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = at(x, y);
      if (ch === ' ' || ch === '.') continue;
      if (CHARS[ch]) { level.tiles[y * w + x] = CHARS[ch]; continue; }
      const c = { x: x + 0.5, y: y + 0.5 };
      switch (ch) {
        case '@': level.spawn = c; level.startX = c.x + 0.4; break;
        case 'G': level.exit = { x: w, y }; break;
        case '*': level.notes.push(c); break;
        case '+': level.graces.push(c); break;
        case ',': level.tune.push(c); break;
        case 'B': level.bells.push({ x: x + 0.5, y: y + 0.5 }); break;
        case 'F': level.flips.push(c); break;
        case 'o': level.shells.push(c); break;
        case 'H': level.walkers.push({ kind: 'hushling', x: x + 0.5, y: y + 0.35, dir: -1 }); break;
        case 'T': level.walkers.push({ kind: 'spitter', x: x + 0.5, y: y + 0.35, dir: -1 }); break;
        case 'W': level.boss = { ...data.boss, x: x + 0.5, y, guard: data.boss.guard ? channel(data.boss.guard) : -1 }; break;
        default: {
          if (!isLegend(ch)) throw new Error(`${data.id}: unknown tile '${ch}' at ${x},${y}`);
          if (seen[y * w + x]) break;
          const spec = legend[ch];
          if (!spec) throw new Error(`${data.id}: '${ch}' is not in the legend`);
          if (spec.horn) { const [dx, dy] = HORNS[spec.horn]; level.horns.push({ ...c, dx, dy }); break; }
          if (spec.string) {
            const other = level.strings.find((k) => k.ch === ch && k.x1 === null);
            if (!other) level.strings.push({ ch, x0: c.x, y0: c.y, x1: null, y1: null });
            else { other.x1 = c.x; other.y1 = c.y; }
            break;
          }
          if (spec.stand) { level.stands.push(c); break; }
          if (spec.smash) { level.smashes.push(c); break; }
          if (spec.talisman) { level.talismans.push({ ...c, ch: channel(spec.talisman), eye: spec.eye }); break; }
          if (spec.hold) { level.holds.push({ ...c, ch: channel(spec.hold) }); break; }
          if (spec.gate || spec.bridge || spec.sheath) {
            level.tiles[y * w + x] = spec.gate ? T.GATE : spec.bridge ? T.BRIDGE : T.SHEATH;
            level.chan[y * w + x] = channel(spec.gate || spec.bridge || spec.sheath) + 1;
            if (spec.eye !== undefined) (level.veil ||= new Uint8Array(w * h))[y * w + x] = spec.eye + 1;
            break;
          }
          if (spec.sign) { level.signs.push({ x: x + 0.5, y: y + 0.5, text: spec.sign }); break; }
          // Grow the connected region, then use its bounding box.
          let x0 = x, x1 = x, y0 = y, y1 = y;
          const stack = [[x, y]];
          seen[y * w + x] = 1;
          while (stack.length) {
            const [cx, cy] = stack.pop();
            x0 = Math.min(x0, cx); x1 = Math.max(x1, cx);
            y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
            for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
              if (at(nx, ny) === ch && !seen[ny * w + nx]) { seen[ny * w + nx] = 1; stack.push([nx, ny]); }
            }
          }
          const thin = spec.thin ? 0.5 : 0;
          level.movers.push({
            x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 + thin / 2,
            hw: (x1 - x0 + 1) / 2, hh: (y1 - y0 + 1 - thin) / 2,
            dx: spec.dx || 0, dy: spec.dy || 0,
            beats: spec.beats || 8, phase: spec.phase || 0,
            hazard: !!spec.hazard,
            creature: spec.creature || null,
          });
        }
      }
    }
  }
  for (const k of level.strings) {
    if (k.x1 === null) throw new Error(`${data.id}: string '${k.ch}' has only one end`);
    if (k.x1 < k.x0) [k.x0, k.y0, k.x1, k.y1] = [k.x1, k.y1, k.x0, k.y0];
  }
  for (const k of [...level.talismans, ...level.smashes]) k.slot = level.duets.find((d) => k.x > d.x0 && k.x < d.x1)?.slot ?? 0;     // (it is read once without its road, to see how high it is)
  level.talismans.sort((a, b) => a.eye - b.eye);
  // The tune is played from left to right, whatever order it was read in.
  level.tune.sort((a, b) => a.x - b.x || a.y - b.y);
  // A boss has swallowed the notes. Where they turn up depends on the fight.
  if (level.boss) level.notes = Array.from({ length: level.boss.hits }, () => ({ x: level.boss.x, y: level.boss.y + 1.2 }));
  if (!level.exit) throw new Error(`${data.id}: no way out`);
  while (level.entry.y < h && level.tiles[level.entry.y * w] === T.SOLID) level.entry.y++;
  return level;
}
