/** Things worth trying once. Each is watched for as it happens. */
import { LEVELS } from '../levels/index.js';

export const STICKERS = [
  { id: 'whale', name: 'Whale watching', how: 'Ride a whale' },
  { id: 'still', name: 'One size fits all', how: 'Finish a level without changing size' },
  { id: 'clean', name: 'Light on your feet', how: 'Calm a boss without dying' },
  { id: 'heavy', name: 'Heavyweight', how: 'Squash fifty hushlings' },
  { id: 'flip', name: 'Upstairs neighbour', how: 'Spend ten seconds in a row on the ceiling' },
  { id: 'rim', name: 'Rimshot', how: 'Hit eight drums in a row on the beat' },
  { id: 'tune', name: 'Note perfect', how: 'Take every crotchet in a level' },
  { id: 'brass', name: 'Brass neck', how: 'Go from horn to horn without touching the ground' },
  { id: 'listen', name: 'Good listener', how: 'Hear out all six friends' },
  { id: 'again', name: 'Try, try again', how: 'Die a hundred times' },
  { id: 'watch', name: 'Director\'s cut', how: 'Watch every try at once' },
  { id: 'run', name: 'World tour', how: 'Run a whole world against the clock' },
  { id: 'daily', name: 'Good morning', how: 'Finish a daily song' },
  { id: 'week', name: 'Regular', how: 'Finish the daily song seven days in a row' },
  { id: 'maker', name: 'Composer', how: 'Finish a level you made yourself' },
  { id: 'post', name: 'Pen pal', how: 'Finish a level somebody sent you' },
  { id: 'portal', name: 'Side by side', how: 'Finish a level with somebody who came through a portal' },
  { id: 'photo', name: 'Say cheese', how: 'Take a picture' },
  { id: 'grace', name: 'Perfect pitch', how: 'Find every grace note' },
  { id: 'friend', name: 'Friendly rivalry', how: 'Be quicker than a friend', secret: true },
];

export class Scrapbook {
  constructor(save, earned) {
    this.save = save;
    this.earned = earned;
    this.fresh();
  }

  give(id) { if (this.save.sticker(id)) this.earned(STICKERS.find((s) => s.id === id)); }

  /** A new level. */
  fresh() { this.sized = false; this.drums = 0; this.horned = false; this.upside = 0; }

  events(list, world) {
    for (const e of list) {
      switch (e.type) {
        case 'pop': case 'tuck': case 'grow': case 'slam': this.sized = true; break;
        case 'drum': this.drums = e.good ? this.drums + 1 : 0; if (this.drums >= 8) this.give('rim'); break;
        case 'toot': this.horned = true; break;
        case 'inhale': if (this.horned) this.give('brass'); break;
        case 'land': case 'die': this.horned = false; if (e.type === 'die') this.drums = 0; break;
        case 'tune': if (!e.left) this.give('tune'); break;
        case 'squash': if (this.save.tally('squashed') >= 50) this.give('heavy'); break;
        default:
      }
      if (e.type === 'die' && this.save.tally('deaths') >= 100) this.give('again');
    }
    if (world.s.ground) this.horned = false;
  }

  frame(world, dt) {
    const s = world.s;
    if (s.mover >= 0 && world.movers[s.mover]?.creature === 'whale') this.give('whale');
    if (s.g < 0 && s.dead <= 0 && world.s.started) { if ((this.upside += dt) > 10) this.give('flip'); } else this.upside = 0;
  }

  heard(world) {
    const { tally } = this.save.data;
    tally.heard = (tally.heard || 0) | (1 << world);
    if (tally.heard === 63) this.give('listen');
  }

  finished(r, { helped, streak }) {
    if (r.together) this.give('portal');
    if (r.kind === 'made' && !helped) this.give('maker');
    if (r.kind === 'post' && !r.meta.mine) this.give('post');
    if (r.kind === 'daily') { this.give('daily'); if (streak >= 7) this.give('week'); }
    if (r.kind === 'song') {
      if (!this.sized) this.give('still');
      if (r.meta.boss && r.deaths === 0) this.give('clean');
      if (r.news.friend) this.give('friend');
      if (r.run_?.done) this.give('run');
      if (this.save.graces >= LEVELS.length) this.give('grace');
    }
  }
}
