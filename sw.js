// sw.js — 홈 화면 앱으로 깔았을 때 인터넷 없이도 실행되게, 게임 파일을 기기에 저장해 둔다
'use strict';

const CACHE = 'card-baseball-v2';
const FILES = [
  './', 'index.html', 'manifest.json', 'css/style.css',
  'js/data.js', 'js/art.js', 'js/field.js', 'js/store.js', 'js/sound.js', 'js/game.js', 'js/ui.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const keep = (res) => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {}); } return res; };
  if (url.origin === self.location.origin) {
    // 게임 파일: 인터넷이 되면 새 것을 받아 바꿔 두고, 안 되면 저장해 둔 것을 쓴다
    e.respondWith(fetch(req).then(keep).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    // 글꼴: 저장해 둔 것이 있으면 그것부터
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then(keep)));
  }
});
