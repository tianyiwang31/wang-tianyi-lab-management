// Keep authenticated data on the network. No API responses or sessions are cached here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate' && new URL(event.request.url).origin === self.location.origin) {
    event.respondWith(fetch(event.request).catch(() => new Response(
      '<meta charset="utf-8"><title>王天一实验室</title><p>暂时无法连接工作台，请联网后重新打开。</p>',
      {headers:{'Content-Type':'text/html; charset=utf-8'}}
    )));
  }
});
