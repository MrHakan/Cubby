/**
 * What there is to do besides playing on, and when each of it turns up.
 *
 * Somebody new gets one thing to press. The rest arrives a level at a time, so
 * that each has a moment to be noticed. Nothing is kept from anybody: whatever
 * has been used is open from then on, links lead everywhere at once, and one
 * button in the settings opens all of it. Saves from before there were doors
 * have them all open.
 *
 * A new door is one line here, and data-door="its id" on whatever is behind it.
 */
const some = (o) => Object.keys(o || {}).length;

/** In the order in which they are told of: one to a level. `at` is asked what somebody has done so far. */
export const DOORS = [
  { id: 'levels', icon: 'levels', name: 'Levels', at: (p) => p.cleared >= 1 },
  { id: 'together', icon: 'invite', name: 'Play with a friend', at: (p) => p.cleared >= 2 || p.teams > 0 },
  // The first level gives a sticker away to everybody, so one is not enough.
  { id: 'extras', icon: 'extras', name: 'Extras', at: (p) => p.cleared >= 3 || p.graces > 0 || p.stickers > 1 },
  // By now every move has been learnt that it could ask for.
  { id: 'today', icon: 'today', name: 'Today\'s song', at: (p) => p.cleared >= 4 || p.days > 0 },
  { id: 'rope', icon: 'rope', name: 'Tied together', at: (p) => p.cleared >= 5 || p.ropes > 0 },
  { id: 'workshop', icon: 'workshop', name: 'Workshop', at: (p) => p.cleared >= 6 || p.made > 0 },
  { id: 'dare', icon: 'dare', name: 'Dare a friend to beat this', at: (p) => p.cleared >= 7 },
  { id: 'camera', icon: 'photo', name: 'Pictures and clips', at: (p) => p.cleared >= 8 },
];

const TOLD = 1, MET = 2;                      // said on the road, or used; and seen arriving on the title screen

/** All that a save says about how far somebody has come. */
const progress = (d) => ({
  cleared: some(d.levels), graces: Object.values(d.levels || {}).filter((l) => l?.grace).length, stickers: some(d.stickers), teams: some(d.teams),
  days: some(d.daily?.log), ropes: some(d.ropes) + some(d.knots), posts: some(d.posts), made: d.made?.length || 0, runs: some(d.runs), tally: some(d.tally),
});
const everything = () => ({ all: true, seen: Object.fromEntries(DOORS.map((d) => [d.id, MET])) });

/** The doors as a save has them. One from before they existed, with anything done in it, keeps everything it had. */
export function doorsOf(data) {
  const had = data?.doors;
  if (had && typeof had === 'object') return { all: had.all === true, seen: seenIn(had.seen) };
  return data && Object.values(progress(data)).some(Boolean) ? everything() : { all: false, seen: {} };
}
const seenIn = (o) => Object.fromEntries(DOORS.flatMap(({ id }) => (o && Object.hasOwn(o, id) && (o[id] === TOLD || o[id] === MET) ? [[id, o[id]]] : [])));

/** Two saves in one: whatever is open in either is open. */
export function joined(a, b) {
  const x = doorsOf(a), y = doorsOf(b), seen = { ...x.seen };
  for (const [id, n] of Object.entries(y.seen)) seen[id] = Math.max(seen[id] || 0, n);
  return { all: x.all || y.all, seen };
}

export class Doors {
  constructor(save) { this.save = save; }

  get _mine() { return (this.save.data.doors ||= doorsOf(this.save.data)); }

  open(id) {
    const { all, seen } = this._mine, door = DOORS.find((d) => d.id === id);
    return all || !door || !!seen[id] || door.at(progress(this.save.data));
  }
  get allOpen() { return DOORS.every((d) => this.open(d.id)); }

  /** Whoever uses a thing has found it, however they got there. */
  use(...ids) { this._mark(ids.filter((id) => !this._mine.seen[id]), TOLD); }

  /** What is behind the level that is being played, or behind the company in it. */
  notice(game) {
    if (game.mode !== 'play') return;
    if (game.kind === 'daily') this.use('today');
    if (game.roped) this.use('rope');
    if (game.dare) this.use('dare');
    if (game.net?.room || (game.kind !== 'made' && (game.tied || game.world.level.data.company))) this.use('together');
  }

  /** The next door that has opened without anybody having been told, and it is told now. */
  tell() {
    const d = DOORS.find((k) => !this._mine.seen[k.id] && this.open(k.id));
    if (d) this._mark([d.id], TOLD);
    return d || null;
  }

  /** Of these, the ones that have not been on the title screen before. They have now. */
  arrive(ids) {
    const now = ids.filter((id) => this.open(id) && this._mine.seen[id] !== MET);
    this._mark(now, MET);
    return now;
  }

  /** Everything, at once. */
  openAll() { this._mine.all = true; this._mark(DOORS.map((d) => d.id).filter((id) => !this._mine.seen[id]), TOLD); }

  _mark(ids, how) {
    if (!ids.length) return;
    for (const id of ids) this._mine.seen[id] = how;
    this.save.flush();
  }
}
