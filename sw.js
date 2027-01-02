// sw.js — 홈 화면 앱으로 깔았을 때 인터넷 없이도 실행되게, 게임 파일을 기기에 저장해 둔다
'use strict';

const CACHE = 'card-baseball-v35';
// 중계 목소리 묶음(voice/*.bin)은 크고 잘 바뀌지 않아서 따로 둔다. 게임을 새 판으로 바꿔도 다시 받지 않는다
const VOICE = 'card-baseball-voice';
const FILES = [
  './', 'index.html', 'manifest.json', 'css/style.css',
  'js/data.js', 'js/art.js', 'js/field.js', 'js/park3.js', 'js/uniform.js', 'js/gl3.js', 'js/config.js', 'js/cloud.js', 'js/stats.js', 'js/store.js', 'js/season.js', 'js/sound.js', 'js/cast.js', 'js/game.js', 'js/ui.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== VOICE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const keep = (res) => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {}); } return res; };
  if (url.origin === self.location.origin && /\/voice\/[^/]+\.bin$/.test(url.pathname)) {
    // 목소리 묶음: 이름에 내용이 담겨 있어서(바뀌면 이름도 바뀐다) 한 번 받은 것은 그대로 쓴다
    e.respondWith(caches.open(VOICE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()).catch(() => {}); return res; }))));
  } else if (url.origin === self.location.origin && /\/voice\/index\.json$/.test(url.pathname)) {
    // 목소리 목록: 새 것을 받으면 저장하고, 이제 안 쓰는 묶음은 지운다. 인터넷이 안 되면 저장해 둔 목록을 쓴다
    e.respondWith(caches.open(VOICE).then((c) => fetch(req).then((res) => {
      if (!res.ok) return res;
      c.put(req, res.clone()).catch(() => {});
      res.clone().json().then((idx) => c.keys().then((ks) => Promise.all(ks.filter((k) => /\.bin$/.test(k.url) && !idx.packs.includes(k.url.split('/').pop())).map((k) => c.delete(k))))).catch(() => {});
      return res;
    }).catch(() => c.match(req, { ignoreSearch: true }).then((r) => r || Response.error()))));
  } else if (url.origin === self.location.origin) {
    // 게임 파일: 인터넷이 되면 새 것을 받아 바꿔 두고, 안 되면 저장해 둔 것을 쓴다.
    // 브라우저가 몇 분 전에 받아 둔 것을 그대로 쓰지 않게 서버에 새 판이 있는지 꼭 물어본다 (no-cache: 바뀌지 않았으면 다시 받지는 않는다)
    e.respondWith(fetch(req, { cache: 'no-cache' }).catch(() => fetch(req)).then(keep).catch(() => caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((r) => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    // 글꼴: 저장해 둔 것이 있으면 그것부터
    e.respondWith(caches.match(req, { ignoreVary: true }).then((r) => r || fetch(req).then(keep)));
  }
});
// 화면이 알려 준 글꼴 주소를 저장해 둔다 (처음 연 날에도 다음부터 인터넷 없이 같은 글꼴이 나오게)
self.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.type !== 'keep' || !Array.isArray(d.urls)) return;
  const urls = d.urls.filter((u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)).slice(0, 80);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => c.match(u, { ignoreVary: true }).then((hit) => hit || fetch(u).then((res) => (res.ok ? c.put(u, res) : null))).catch(() => {})))));
});
