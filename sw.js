// ASH Note 서비스 워커: 한 번 열면 인터넷 없이도 실행되도록 앱 파일을 기기에 보관
const VERSION = 'ash-note-v1.0.0';
const APP_CACHE = VERSION + '-app';
const LIB_CACHE = 'ash-note-lib-v1';   // PDF 도구(pdf.js) 보관
const APP_FILES = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './icons/maskable-192.png', './icons/maskable-512.png', './icons/icon.svg', './icons/favicon-32.png'
];
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const LIB_FILES = [PDFJS + 'pdf.min.js', PDFJS + 'pdf.worker.min.js'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const app = await caches.open(APP_CACHE);
    await app.addAll(APP_FILES);
    // PDF 도구는 실패해도 설치는 계속 (처음 PDF를 열 때 다시 받음)
    try { const lib = await caches.open(LIB_CACHE); await lib.addAll(LIB_FILES); } catch (_) {}
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== APP_CACHE && k !== LIB_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // PDF 도구: 보관본 우선
  if (url.href.startsWith(PDFJS)) {
    event.respondWith((async () => {
      const hit = await caches.match(req.url, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) {
        const lib = await caches.open(LIB_CACHE);
        lib.put(req.url, res.clone());
      }
      return res;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 앱 화면: 인터넷이 되면 최신본, 안 되면 보관본
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const app = await caches.open(APP_CACHE);
        app.put('./index.html', res.clone());
        return res;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // 아이콘 등: 보관본 우선
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) { const app = await caches.open(APP_CACHE); app.put(req, res.clone()); }
    return res;
  })());
});
