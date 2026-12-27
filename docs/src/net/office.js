/** The game's end of the post office. Opens it in a worker, or gives up quietly. */
export class Office {
  constructor({ relays, onMessage, onUp, onBeat }) {
    this.me = null;
    this.up = false;
    this.line = { ms: null, n: 0, of: 0 };           // how our own connection is doing
    try {
      this.worker = new Worker(new URL('./post.worker.js', import.meta.url), { type: 'module' });
    } catch { this.worker = null; return; }
    this.worker.onerror = (e) => { e.preventDefault?.(); this.up = false; onUp(false); };
    this.worker.onmessage = ({ data }) => {
      if (data.me) this.me = data.me;
      else if (data.beat) { this.line = data.line; onBeat?.(); }
      else if ('up' in data) { this.up = data.up; onUp(data.up); }
      else onMessage(data.word, data.from, data.what);
    };
    this._tell({ do: 'open', relays });
  }

  _tell(m) { this.worker?.postMessage(m); }
  listen(words) { this._tell({ do: 'listen', words }); }
  say(word, what) { this._tell({ do: 'say', word, what }); }
  close() { this._tell({ do: 'close' }); this.worker = null; this.up = false; }
}
