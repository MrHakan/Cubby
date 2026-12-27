/**
 * Portals, without a browser: signatures against the official vectors, the post
 * office through a real socket, and rooms between games that only share a
 * corkboard. Then a crowd of strangers who send rubbish.
 */
import { fromHex, newKey, publicKey, sign, toHex, verify } from '../docs/src/net/schnorr.js';
import { Post } from '../docs/src/net/post.js';
import { BIG } from '../docs/src/sim/world.js';
import { MOST, Portals, hash, quality } from '../docs/src/net/portals.js';
import { World } from '../docs/src/sim/world.js';
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { getDaily } from '../docs/src/levels/daily.js';
import { getKnot } from '../docs/src/levels/knot.js';
import { relay } from './relay.mjs';

let failed = 0, checks = 0;
const check = (name, ok, detail = '') => { checks++; if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f, ms = 4000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await wait(10); return f(); };

// --- signatures: BIP-340 test vectors 0 to 6, as published
{
  const V = [
    ['0000000000000000000000000000000000000000000000000000000000000003', 'F9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9', '0000000000000000000000000000000000000000000000000000000000000000', '0000000000000000000000000000000000000000000000000000000000000000', 'E907831F80848D1069A5371B402410364BDF1C5F8307B0084C55F1CE2DCA821525F66A4A85EA8B71E482A74F382D2CE5EBEEE8FDB2172F477DF4900D310536C0', true],
    ['B7E151628AED2A6ABF7158809CF4F3C762E7160F38B4DA56A784D9045190CFEF', 'DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659', '0000000000000000000000000000000000000000000000000000000000000001', '243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89', '6896BD60EEAE296DB48A229FF71DFE071BDE413E6D43F917DC8DCF8C78DE33418906D11AC976ABCCB20B091292BFF4EA897EFCB639EA871CFA95F6DE339E4B0A', true],
    ['C90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B14E5C9', 'DD308AFEC5777E13121FA72B9CC1B7CC0139715309B086C960E18FD969774EB8', 'C87AA53824B4D7AE2EB035A2B5BBBCCC080E76CDC6D1692C4B0B62D798E6D906', '7E2D58D8B3BCDF1ABADEC7829054F90DDA9805AAB56C77333024B9D0A508B75C', '5831AAEED7B44BB74E5EAB94BA9D4294C49BCF2A60728D8B4C200F50DD313C1BAB745879A5AD954A72C45A91C3A51D3C7ADEA98D82F8481E0E1E03674A6F3FB7', true],
    ['0B432B2677937381AEF05BB02A66ECD012773062CF3FA2549E44F58ED2401710', '25D1DFF95105F5253C4022F628A996AD3A0D95FBF21D468A1B33F8C160D8F517', 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF', 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF', '7EB0509757E246F19449885651611CB965ECC1A187DD51B64FDA1EDC9637D5EC97582B9CB13DB3933705B32BA982AF5AF25FD78881EBB32771FC5922EFC66EA3', true],
    [null, 'D69C3509BB99E412E68B0FE8544E72837DFA30746D8BE2AA65975F29D22DC7B9', null, '4DF3C3F68FCC83B27E9D42C90431A72499F17875C81A599B566C9889B9696703', '00000000000000000000003B78CE563F89A0ED9414F5AA28AD0D96D6795F9C6376AFB1548AF603B3EB45C9F8207DEE1060CB71C04E80F593060B07D28308D7F4', true],
    [null, 'EEFDEA4CDB677750A420FEE807EACF21EB9898AE79B9768766E4FAA04A2D4A34', null, '243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89', '6CFF5C3BA86C69EA4B7376F31A9BCB4F74C1976089B2D9963DA2E5543E17776969E89B4C5564D00349106B8497785DD7D1D713A8AE82B32FA79D5F7FC407D39B', false],
    [null, 'DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659', null, '243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89', 'FFF97BD5755EEEA420453A14355235D382F6472F8568A18B2F057A14602975563CC27944640AC607CD107AE10923D9EF7A73C643E166BE5EBEAFA34B1AC553E2', false],
  ];
  for (const [i, [sk, pub, aux, msg, sig, good]] of V.entries()) {
    if (sk) {
      check(`vector ${i} key`, toHex(publicKey(fromHex(sk))).toUpperCase() === pub);
      check(`vector ${i} signs`, toHex(await sign(fromHex(msg), fromHex(sk), fromHex(aux))).toUpperCase() === sig);
    }
    check(`vector ${i} verifies`, await verify(fromHex(msg), fromHex(pub), fromHex(sig)) === good);
  }
  // A key that has been seen often takes the quick way. It has to agree with the slow one.
  const sk = newKey(), pub = publicKey(sk), msg = crypto.getRandomValues(new Uint8Array(32)), sig = await sign(msg, sk);
  for (let i = 0; i < 9; i++) check(`again ${i}`, await verify(msg, pub, sig));
  const bad = sig.slice(); bad[40] ^= 1;
  check('a changed signature is refused', !await verify(msg, pub, bad));
}

// --- the post office, over a socket
{
  let grumpy = 0;
  const r = await relay(0, { delay: () => Math.random() * 30 }), slow = await relay(0, { delay: () => 40, refuse: () => { grumpy++; return 'rate-limited: slow down'; } });
  const got = [[], []];
  const post = (i) => new Post({ relays: [r.url, slow.url, 'ws://localhost:1'], onMessage: (word, from, what) => got[i].push([word, from, what]), onUp: () => {} });
  const a = post(0), b = post(1);
  check('both get through', await until(() => a.isUp && b.isUp && slow.clients.size === 2));
  a.listen(['one']); b.listen(['one', 'two']);
  await wait(60);
  await a.say('two', { v: 1, n: 0 });
  // Its no takes a moment to get here. What counts is that nothing follows once it has.
  check('a no is heard', await until(() => a.links[1].quiet > Date.now()));
  await a.say('one', { v: 1, n: 1 });
  await a.say('three', { v: 1, n: 2 });
  await until(() => got[1].length >= 2);
  await wait(80);
  check('each word reaches who listens for it, once', got[1].length === 2 && got[1].every(([, from]) => from === a.me), JSON.stringify(got[1]));
  check('and never its sender', got[0].length === 0);
  check('a relay that says no is left alone', grumpy === 1, `asked ${grumpy} times`);
  // Straight onto the wire: forged, stale and swollen.
  const ws = new WebSocket(r.url);
  await new Promise((ok) => { ws.onopen = ok; });
  const ev = { id: 'a'.repeat(64), pubkey: a.me, created_at: Math.floor(Date.now() / 1000), kind: 21998, tags: [['d', 'one']], content: '{"v":1,"n":9}', sig: 'b'.repeat(128) };
  for (const e of [ev, { ...ev, created_at: 5 }, { ...ev, content: 'x'.repeat(4000) }, { ...ev, tags: null }, null, { ...ev, id: 7 }]) if (e?.tags) ws.send(JSON.stringify(['EVENT', e]));
  await wait(150);
  check('nothing forged is read', got[1].length === 2);
  // How long our own line takes there and back, by the quickest relay that answers.
  {
    const far = await relay(0, { delay: () => 260 }), near = await relay(0, { delay: () => 90 }), z = new Post({ relays: [far.url, near.url], onMessage() {}, onUp() {} });
    await until(() => z.line.n === 2);
    check('a new line is not judged yet', z.line.ms === null && z.line.of === 2);
    await z.say('one', { v: 1 }); await until(() => z.links.every((l) => l.ms !== null), 2000);
    check('and then it is', z.line.ms >= 85 && z.line.ms < 200, `${z.line.ms}`);
    near.close(); await until(() => z.line.n === 1);
    check('a relay that is gone does not count', z.line.ms >= 250 && z.line.ms < 420, `${z.line.ms}`);
    z.close(); far.close();
  }
  // Losing the line and finding it again.
  for (const c of r.clients) c.socket.destroy();
  await until(() => !a.isUp || a.links[0].ws.readyState !== 1);
  check('a lost line comes back', await until(() => a.links[0].ws.readyState === 1 && b.links[0].ws.readyState === 1, 5000));
  await wait(60);
  await b.say('one', { v: 1, n: 3 });
  check('and still listens', await until(() => got[0].length === 1));
  ws.close(); a.close(); b.close(); r.close(); slow.close();
}

// --- rooms, between games that share a corkboard and a clock
let clock = 1000;
const board = [];
function player(id, { lag = 60, start = 0 } = {}) {
  const me = { id, words: [], heard: { appear: 0, join: 0, part: 0 } };
  me.net = new Portals({
    coats: 9, now: () => clock - start, random: () => 0.5,
    office: { me: id, listen: (w) => { me.words = w; }, say: (word, what) => { for (const o of all) if (o !== me && !o.deaf) board.push({ at: clock + lag, to: o, word, from: id, what: JSON.parse(JSON.stringify(what)) }); } },
  });
  for (const k of ['appear', 'join', 'part']) me.net.on[k] = () => { me.heard[k]++; };
  me.pose = { x: 10, y: 4, big: true, ground: true, slam: false, dead: false, g: 1, face: 1, hidden: false, started: false, ride: -1, rx: 0, ry: 0, tick: 0, notes: 0, doors: 0, party: 1, solved: 0, latched: 0, boss: 0, where: 3 };
  return me;
}
let all = [];
function run(ms, each) {
  for (const end = clock + ms; clock < end;) {
    clock += 1000 / 60;
    each?.();
    for (let i = 0; i < board.length;) { const m = board[i]; if (m.at <= clock) { board.splice(i, 1); if (m.to.words.includes(m.word)) m.to.net.hear(m.word, m.from, m.what); } else i++; }
    for (const p of all) if (!p.asleep) p.net.tick(p.pose);
  }
}
const here = (p) => p.net.here().length, SPOT = { x: 33.5, y: 4, party: 1 };
{
  const A = hash('level a'), B = hash('level b');
  const a = player('a'), b = player('b', { start: 900 }), c = player('c'), d = player('d');
  all = [a, b, c, d];
  a.net.at(A); b.net.at(A); c.net.at(B);
  run(500);
  a.net.open({ x: 71.5, y: 5, party: 1 });
  run(500);
  check('a portal appears for somebody in the same level', b.net.portals.length === 1 && b.heard.appear === 1);
  check('where it was opened', b.net.portals[0].x === 71.5 && b.net.portals[0].y === 5 && b.net.portals[0].party === 1);
  check('and not in another level', c.net.portals.length === 0);
  check('nor for whoever opened it', a.net.portals.length === 0);
  d.net.at(A);
  run(1200);
  check('somebody who comes later sees it too', d.net.portals.length === 1);
  run(30000);
  check('it stays while it is open', b.net.portals.length === 1 && b.heard.appear === 1);

  b.net.through(b.net.portals[0].room);
  a.pose.started = true;
  run(700, () => { a.pose.x += 0.15; a.pose.tick += 2; });
  check('they meet', here(a) === 1 && here(b) === 1 && a.heard.join === 1 && b.heard.join === 1);
  check('and the portal is no longer an invitation to those inside', b.net.portals.length === 0);
  const seen = [];
  run(3000, () => { a.pose.x += 0.15; a.pose.tick += 2; const f = b.net.here()[0]; if (f) seen.push([f.pose(b.net.now(), () => null).x, a.pose.x]); });
  const steps = seen.slice(1).map(([x], i) => x - seen[i][0]), behind = seen.map(([x, y]) => (y - x) / 9);
  check('movement is smooth', Math.min(...steps) > 0.1 && Math.max(...steps) < 0.2, `${Math.min(...steps).toFixed(3)} to ${Math.max(...steps).toFixed(3)}`);
  check('and not far behind', Math.max(...behind) < 0.45, `${Math.max(...behind).toFixed(2)} s`);
  const k = b.net.clock();
  check('clocks agree', Math.abs(k - a.pose.tick) < 24, `${k} against ${a.pose.tick}`);
  a.pose.notes = 5; a.pose.doors = 1;
  run(700);
  const has = b.net.here()[0].has(b.net.now());
  check('what one finds the other hears of', has.notes === 5 && has.doors === 1);

  // Standing still is cheap, and is not mistaken for leaving.
  const before = board.length; let sent = 0;
  const say = a.net.office.say; a.net.office.say = (w, m) => { if (m.a === 'is') sent++; say(w, m); };
  run(20000);
  check('standing still is quiet', sent <= 20 && here(b) === 1, `${sent} messages in 20 s, ${before}`);
  sent = 0;
  run(5000, () => { a.pose.x -= 0.1; });
  check('running is not much louder', sent <= 34, `${sent} messages in 5 s`);

  // On something that moves, wherever that is over there.
  Object.assign(a.pose, { ride: 2, rx: 40, ry: 6, x: 41, y: 7 });
  run(800);
  const on = b.net.here()[0].pose(b.net.now(), (i) => (i === 2 ? { x: 50, y: 3 } : null));
  check('a rider is drawn on our copy of the lift', Math.abs(on.x - 51) < 0.05 && Math.abs(on.y - 4) < 0.05, `${on.x},${on.y}`);
  Object.assign(a.pose, { ride: -1, rx: 0, ry: 0 });

  // On to the next level: still together, one ahead of the other.
  a.net.at(B); a.pose.where = 4;
  run(600);
  check('one can walk ahead', b.net.friends.size === 1 && here(b) === 0);
  check('who has only just gone is not called after', b.net.elsewhere().length === 0);
  run(2600, () => { a.pose.x += 0.01; });
  check('and after a while we know where to', b.net.elsewhere()[0]?.where === 4);
  check('and what they stood on', Math.abs(b.net.elsewhere()[0].footings()[0].x - a.pose.x) < 0.3 && Math.abs(b.net.elsewhere()[0].footings()[0].y - a.pose.y + BIG.hh) < 0.03);
  a.pose.where = -1; run(400);
  check('unless it is a level of their own', b.net.elsewhere().length === 0);
  a.pose.where = 4;
  check('its portal closes behind it', d.net.portals.length === 0);
  b.net.at(B);
  run(600);
  check('and the other catch up', here(b) === 1 && here(a) === 1);

  b.net.leave();
  run(400);
  check('goodbye is heard', a.net.friends.size === 0 && a.heard.part === 1);

  // Somebody whose phone goes to sleep.
  a.net.at(A); a.net.open(SPOT); run(400);
  b.net.at(A); run(1200);
  b.net.through(b.net.portals[0].room); run(700);
  check('they meet again', here(a) === 1);
  b.asleep = true; run(9000);
  check('silence is a goodbye', a.net.friends.size === 0);
  b.asleep = false; run(700);
  check('and waking up is a hello', a.net.friends.size === 1);
  a.asleep = true; a.deaf = true; run(16000);
  check('a portal nobody tends goes out', d.net.portals.length === 0);
}
{
  // A link: a room nobody else can see, found by its name. Whoever sent it may be away for a while.
  const A = hash('level a'), B = hash('level b'), a = player('a'), b = player('b'), c = player('c');
  all = [a, b, c];
  a.net.at(A); c.net.at(A); a.net.host(); run(400);
  check('a room without a portal', !!a.net.room && c.net.portals.length === 0 && c.heard.appear === 0);
  a.asleep = a.deaf = true; b.net.at(A); b.net.join(a.net.room); run(20000);
  check('nobody answers yet', b.net.friends.size === 0 && b.net.room === a.net.room);
  a.asleep = a.deaf = false; run(1500);
  check('and then they do', here(a) === 1 && here(b) === 1 && c.net.friends.size === 0);
  // Starting over: the same level, but not the same run of it.
  a.net.at(A, 1); run(700);
  check('starting over parts them', here(b) === 0 && b.net.elsewhere().length === 1 && b.net.parted(5000).length === 1);
  b.net.at(A, 1); run(700);
  check('until the other does too', here(a) === 1 && here(b) === 1 && b.net.elsewhere().length === 0);
  a.net.at(B); run(700); a.net.at(A); run(700);
  check('and a level left is begun anew', here(b) === 0);
}
{
  // A room holds four.
  const A = hash('busy');
  all = Array.from({ length: 7 }, (_, i) => player(`p${i}`));
  for (const p of all) p.net.at(A);
  all[0].net.open(SPOT);
  run(500);
  const room = all[1].net.portals[0].room;
  for (const p of all.slice(1, 4)) { p.net.through(room); run(500); }
  check('a full room', all.slice(0, 4).every((p) => p.net.friends.size === MOST - 1));
  run(14000);
  check('is no longer offered', all[5].net.portals.length === 0);

  // Somebody with a link to it is told so, and nobody inside notices.
  const late = all[6]; let turned = 0; late.net.on.full = () => { turned++; };
  late.net.join(room); run(1500);
  check('one too many is turned away', turned === 1 && late.net.room === null && all.slice(0, 4).every((p) => p.net.friends.size === MOST - 1), `${turned} ${late.net.room}`);
  // Nobody can be sent out of a room they have been in for a while.
  all[0].net.hear(all[0].words[1], 'p1', { v: 1, a: 'full', to: 'p0' });
  check('and nobody else is', all[0].net.room === room);

  // Whose line it is.
  check('good, middling, bad and gone', [quality(40), quality(null), quality(300), quality(900), quality(50, 500), quality(50, 0, 5000)].join() === '3,3,2,1,2,0', [quality(40), quality(null), quality(300), quality(900), quality(50, 500), quality(50, 0, 5000)].join());
  {
    const f = all[1].net.friends.get('p0'), { office } = all[1].net;
    all[0].pose.line = 900; run(1500);
    check('they say it is theirs', f.line === 900 && all[1].net.theirs(f) === 1 && all[1].net.mine === 3, `${f.line}`);
    all[0].pose.line = 40; run(1500); f.late = 900;
    check('unsteady is not good', all[1].net.theirs(f) === 1);
    office.line = { ms: 1200 };
    check('unless it is ours', all[1].net.mine === 1 && all[1].net.theirs(f) === 3);
    office.line = undefined; f.late = 0;
  }

  // Pictures: to everybody in the room, and not in a flood.
  const seen = []; all[1].net.on.emote = (f, e) => seen.push([f.id, e]);
  all[0].net.emote(5); run(500);
  check('a picture arrives', seen.length === 1 && seen[0][0] === 'p0' && seen[0][1] === 5, JSON.stringify(seen));
  for (let i = 0; i < 50; i++) all[0].net.emote(i % 8);
  run(300);
  check('but not fifty at once', seen.length === 2, `${seen.length}`);

  // Rubbish, on every word, in the thousands.
  const [a] = all, level = a.words[0], word = a.words[1];
  a.net.leave(); a.net.open(SPOT); run(400);
  const good = { v: 1, a: 'is', l: A, i: 3, c: 1, n: 0, d: 0, z: 1, u: 0, q: 0, b: 0, k: 5, t: 100, s: [[500, 200, 3, -1]] };
  const odd = [null, NaN, Infinity, -1, 1e99, '', 'x'.repeat(50), [], {}, [[]], [[1, 2, 3]], [[1e9, 0, 0, 0]], [[0, 0, 0, 1e6]], true, '__proto__', Array(500).fill([0, 0, 0, -1])];
  let threw = null;
  try {
    for (const key of ['a', 'l', 'c', 'n', 'd', 'z', 'u', 'q', 'b', 'w', 'h', 'i', 'o', 'g', 'p', 'k', 't', 's', 'r']) for (const v of odd) for (const w of [a.words[0], a.words[1]]) {
      const m = JSON.parse(JSON.stringify({ ...good, [key]: v }) || '{}');
      a.net.hear(w, `z${key}${Math.random()}`, m);
      a.net.hear(w, 'y', { v: 1, a: 'open', r: v, c: v });
      for (const who of ['y', [...a.net.friends.keys()][0]]) for (const m of [{ l: v, n: v }, { l: A, n: v }, { l: v, n: 1 }]) a.net.hear(w, who, { v: 1, a: 'go', ...m });
      a.net.coming(); a.net.elsewhere(); a.net.left(1000); a.net.parted(1000);
      for (const m of [{ a: 'em', e: v }, { a: 'full', to: v }, { a: 'end', l: v, k: v, n: v }, { a: 'end', l: A, k: v, n: 2 }]) a.net.hear(w, [...a.net.friends.keys()][0], { v: 1, ...m });
      for (const at of ['x', 'y', 'z']) a.net.hear(a.words[0], `w${Math.random()}`, { v: 1, a: 'open', r: hash(`${Math.random()}`), c: 1, x: 100, y: 100, z: 1, [at]: v });
      run(20);
      for (const f of a.net.friends.values()) { const p = f.pose(a.net.now(), () => null); check('poses are numbers', Number.isFinite(p.x + p.y + p.vx + p.vy)); f.has(a.net.now()); }
    }
  } catch (e) { threw = e; }
  check('rubbish breaks nothing', !threw, threw?.stack);
  check('and gets nobody in', a.net.friends.size <= MOST - 1 && a.net.found.size <= 12 && a.net.portals.length <= 3);
  void level; void word;
}

// --- the same level is the same place, and no two levels are
{
  const places = LEVELS.map((l) => getLevel(l.index).place);
  for (let d = 1; d <= 60; d++) places.push(getDaily(d)[1].place, getKnot(d)[1].place);
  check('every level has a word of its own', new Set(places).size === places.length && places.every((p) => /^[0-9a-f]{16}$/.test(p)));
}

// --- notes and doors handed over
for (const [i, L] of LEVELS.entries()) {
  const w = new World(getLevel(i));
  w.gift(1, 3);
  const open = w.events.filter((e) => e.type === 'note').length;
  check(`${L.id} takes a note as a gift`, L.boss ? open === 0 && w.s.notes === 0 : open === 1 && w.s.notes === 1);
  w.gift(1023, 0);
  check(`${L.id} opens when all are given`, L.boss ? !w.open : w.open);
  w.join(5000);
  for (let k = 0; k < 240; k++) w.step(0);
  check(`${L.id} survives a borrowed clock`, Number.isFinite(w.s.x + w.s.y) && w.s.deaths === 0);
}

console.log(failed ? `${failed} failures` : `all good: ${checks} checks on signatures, sockets, rooms and strangers`);
process.exit(failed ? 1 : 0);
