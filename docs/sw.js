// Written by tools/offline.mjs. Keeps one whole copy of the game for when there
// is no connection. With one, everything comes fresh from the network.
const VERSION = 'cubby-8bf5e675d621';
const FILES = [
  './',
  'assets/favicon.svg',
  'assets/fonts/rubik-ext.woff2',
  'assets/fonts/rubik.woff2',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable.png',
  'beat/index.html',
  'gec/index.html',
  'gel/index.html',
  'index.html',
  'join/index.html',
  'manifest.webmanifest',
  'src/audio/audio.js',
  'src/audio/songs.js',
  'src/core/carry.js',
  'src/core/clip.js',
  'src/core/i18n.js',
  'src/core/input.js',
  'src/core/save.js',
  'src/core/stickers.js',
  'src/game.js',
  'src/lang/tr.js',
  'src/levels/arenas.js',
  'src/levels/bars.js',
  'src/levels/daily.js',
  'src/levels/dare.js',
  'src/levels/duets.js',
  'src/levels/fixed.js',
  'src/levels/friends.js',
  'src/levels/index.js',
  'src/levels/pars.js',
  'src/levels/party.js',
  'src/levels/ropes.js',
  'src/levels/title.js',
  'src/levels/workshop.js',
  'src/levels/world1.js',
  'src/levels/world2.js',
  'src/levels/world3.js',
  'src/levels/world4.js',
  'src/levels/world5.js',
  'src/levels/world6.js',
  'src/main.js',
  'src/net/office.js',
  'src/net/portals.js',
  'src/net/post.js',
  'src/net/post.worker.js',
  'src/net/schnorr.js',
  'src/net/tether.js',
  'src/render/batch.js',
  'src/render/cast.js',
  'src/render/creatures.js',
  'src/render/cubby.js',
  'src/render/diorama.js',
  'src/render/emotes.js',
  'src/render/math.js',
  'src/render/renderer.js',
  'src/render/scenery.js',
  'src/render/scenery.level.js',
  'src/render/scenery.worker.js',
  'src/render/shaders.js',
  'src/render/stage.js',
  'src/render/stork.js',
  'src/render/themes.js',
  'src/sim/boss.js',
  'src/sim/level.js',
  'src/sim/replay.js',
  'src/sim/rope.js',
  'src/sim/stork.js',
  'src/sim/transplant.js',
  'src/sim/world.js',
  'src/ui/dom.js',
  'src/ui/draw.js',
  'src/ui/editor.js',
  'src/ui/extras.js',
  'src/ui/icons.js',
  'src/ui/portal.js',
  'src/ui/report.js',
  'src/ui/styles.css',
  'src/ui/workshop.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('cubby-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/classic/')) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
