/**
 * BIP-340 signatures over secp256k1, which is what public relays ask of every
 * message. Ported from the netplay on mrhakan.github.io, and held to the
 * official test vectors by tools/test-net.mjs.
 *
 * It is all big integers, a few milliseconds a time, so the game only ever runs
 * it in a worker (see post.worker.js).
 */
const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const mod = (a, m = P) => ((a % m) + m) % m;
function pow(b, e, m = P) {
  let r = 1n;
  b = mod(b, m);
  while (e > 0n) { if (e & 1n) r = mod(r * b, m); b = mod(b * b, m); e >>= 1n; }
  return r;
}
const inv = (a, m = P) => pow(mod(a, m), m - 2n, m);

// Jacobian coordinates, so that a multiplication needs no inversions.
function dbl([x, y, z]) {
  if (y === 0n) return [0n, 1n, 0n];
  const a = mod(x * x), b = mod(y * y), c = mod(b * b);
  const d = mod(2n * (mod((x + b) * (x + b)) - a - c)), e = mod(3n * a), X = mod(mod(e * e) - 2n * d);
  return [X, mod(e * (d - X) - 8n * c), mod(2n * y * z)];
}
function add(p, q) {
  const [x1, y1, z1] = p, [x2, y2, z2] = q;
  if (z1 === 0n) return q;
  if (z2 === 0n) return p;
  const z1z1 = mod(z1 * z1), z2z2 = mod(z2 * z2);
  const u1 = mod(x1 * z2z2), u2 = mod(x2 * z1z1), s1 = mod(y1 * z2 * z2z2), s2 = mod(y2 * z1 * z1z1);
  const h = mod(u2 - u1), r = mod(2n * (s2 - s1));
  if (h === 0n) return r === 0n ? dbl(p) : [0n, 1n, 0n];
  const i = mod(mod(2n * h) * mod(2n * h)), j = mod(h * i), v = mod(u1 * i), X = mod(r * r - j - 2n * v);
  return [X, mod(r * (v - X) - 2n * s1 * j), mod((mod((z1 + z2) * (z1 + z2)) - z1z1 - z2z2) * h)];
}
function affine([x, y, z]) {
  if (z === 0n) return [0n, 0n];
  const zi = inv(z), zi2 = mod(zi * zi);
  return [mod(x * zi2), mod(y * zi2 * zi)];
}
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];

/** The multiples of a point, one row per four bits of the scalar. */
function tableOf(point) {
  const table = [];
  for (let w = 0, base = point; w < 64; w++) {
    const row = [null];
    let p = base;
    for (let i = 1; i < 16; i++) { row[i] = p; p = add(p, base); }
    table.push(row);
    base = p;
  }
  return table;
}
function mulTable(table, k) {
  let r = [0n, 1n, 0n];
  for (let w = 0; k > 0n; w++, k >>= 4n) { const d = Number(k & 15n); if (d) r = add(r, table[w][d]); }
  return r;
}
let gTable = null;
const mulG = (k) => mulTable(gTable ||= tableOf(G), k);

// The few people you are playing with sign several times a second, so their
// keys get a table as well. A stranger's first message makes do without.
const tables = new Map();
function mulKey(x, y, k) {
  const known = tables.get(x);
  if (known) {
    if (!known.table && ++known.uses > 4) known.table = tableOf([x, y, 1n]);
    if (known.table) return mulTable(known.table, k);
  } else {
    if (tables.size > 40) tables.delete(tables.keys().next().value);
    tables.set(x, { uses: 1, table: null });
  }
  let r = [0n, 1n, 0n];
  for (const bit of k.toString(2)) { r = dbl(r); if (bit === '1') r = add(r, [x, y, 1n]); }
  return r;
}

export const toHex = (b) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
export const fromHex = (h) => Uint8Array.from(h.match(/../g) || [], (v) => parseInt(v, 16));
const big = (b) => BigInt(`0x${toHex(b) || '0'}`);
const bytes = (n) => fromHex(n.toString(16).padStart(64, '0'));
function cat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export const sha256 = async (...parts) => new Uint8Array(await crypto.subtle.digest('SHA-256', cat(...parts)));
async function tagged(tag, ...parts) {
  const t = await sha256(new TextEncoder().encode(tag));
  return sha256(t, t, ...parts);
}

export const newKey = () => crypto.getRandomValues(new Uint8Array(32));
export const publicKey = (sk) => bytes(affine(mulG(mod(big(sk), N)))[0]);

export async function sign(msg, sk, aux = crypto.getRandomValues(new Uint8Array(32))) {
  const d0 = mod(big(sk), N), [px, py] = affine(mulG(d0)), d = py % 2n === 0n ? d0 : N - d0;
  const t = bytes(d ^ big(await tagged('BIP0340/aux', aux)));
  const k0 = mod(big(await tagged('BIP0340/nonce', t, bytes(px), msg)), N), [rx, ry] = affine(mulG(k0)), k = ry % 2n === 0n ? k0 : N - k0;
  const e = mod(big(await tagged('BIP0340/challenge', bytes(rx), bytes(px), msg)), N);
  return cat(bytes(rx), bytes(mod(k + e * d, N)));
}

/** Never throws: anything malformed is simply false. */
export async function verify(msg, pub, sig) {
  try {
    if (msg.length !== 32 || pub.length !== 32 || sig.length !== 64) return false;
    const px = big(pub), r = big(sig.slice(0, 32)), s = big(sig.slice(32));
    if (px >= P || r >= P || s >= N) return false;
    const c = mod(px * px * px + 7n);
    let y = pow(c, (P + 1n) / 4n);
    if (mod(y * y) !== c) return false;
    if (y & 1n) y = P - y;
    const e = mod(big(await tagged('BIP0340/challenge', sig.slice(0, 32), pub, msg)), N);
    const R = add(mulG(s), mulKey(px, y, mod(N - e, N)));
    if (R[2] === 0n) return false;
    const [rx, ry] = affine(R);
    return (ry & 1n) === 0n && rx === r;
  } catch { return false; }
}
