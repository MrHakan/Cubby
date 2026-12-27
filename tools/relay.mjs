/**
 * A very small relay, for testing portals on one machine or one network.
 *
 *   node tools/relay.mjs [port] [ms of delay]
 *
 * then open the game with ?relay=ws://localhost:7447. It speaks just enough of
 * the Nostr protocol: it takes events, passes them to whoever subscribed to
 * their word, and keeps nothing. It can also be told to be slow or unfair.
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export function relay(port = 0, { delay = () => 0, refuse = () => null } = {}) {
  const clients = new Set(), stats = { events: 0, sent: 0, bytes: 0 };
  const server = createServer((_, res) => res.writeHead(426).end());
  const frame = (text) => {
    const body = Buffer.from(text), n = body.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : null;
    if (!head) throw new Error('too long for this little relay');
    return Buffer.concat([head, body]);
  };
  function heard(c, text) {
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (m[0] === 'REQ') c.subs.set(m[1], m[2]);
    else if (m[0] === 'CLOSE') c.subs.delete(m[1]);
    else if (m[0] === 'EVENT') {
      const ev = m[1], why = refuse(ev);
      stats.events++; stats.bytes += text.length;
      const wait = delay();
      setTimeout(() => c.say(['OK', ev.id, !why, why || '']), wait);
      if (why) return;
      const word = ev.tags.find((t) => t[0] === 'd')?.[1];
      for (const o of clients) for (const [id, f] of o.subs) if (f.kinds?.includes(ev.kind) && f['#d']?.includes(word)) { stats.sent++; setTimeout(() => o.say(['EVENT', id, ev]), delay()); }
    }
  }
  server.on('upgrade', (req, socket) => {
    const key = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
    const c = { subs: new Map(), say: (m) => { if (!socket.destroyed) socket.write(frame(JSON.stringify(m))); }, socket };
    clients.add(c);
    let buf = Buffer.alloc(0);
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6) {
        const op = buf[0] & 15;
        let n = buf[1] & 127, at = 2;
        if (n === 126) { n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { socket.destroy(); return; }
        if (buf.length < at + 4 + n) return;
        const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n));
        for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
        buf = buf.subarray(at + 4 + n);
        if (op === 8) { socket.end(); return; }
        if (op === 1) heard(c, body.toString());
      }
    });
    const gone = () => clients.delete(c);
    socket.on('close', gone); socket.on('error', gone);
  });
  return new Promise((ok) => server.listen(port, () => ok({
    url: `ws://localhost:${server.address().port}`, stats, clients,
    close: () => { for (const c of clients) c.socket.destroy(); server.close(); },
  })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) relay(Number(process.argv[2]) || 7447, { delay: () => Number(process.argv[3]) || 0 }).then((r) => console.log(`relay at ${r.url}`));
