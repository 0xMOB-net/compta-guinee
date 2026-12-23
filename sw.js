const CACHE='compta-guinee-v16-madina-v8';
const ASSETS=['./','./index.html','./src/style.css?v=8.0.0','./src/madina.css?v=8.0.0','./madina-logo.svg','./madina-market.webp','./src/app.js?v=8.0.0','./src/pro.js?v=8.0.0','./src/wholesale.js?v=8.0.0','./src/config.js?v=8.0.0','./src/market.js?v=8.0.0','./src/rentals.js?v=8.0.0','./src/trainings.js?v=8.0.0','./src/chat.js?v=8.0.0','./src/receipts.js?v=8.0.0','./src/sync.js?v=8.0.0','./src/navigation.js?v=8.0.0','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(path=>new Request(path,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith('compta-guinee-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
 // The app shell is precached; do not make a navigation depend on the
 // network in low-connectivity environments. Updates install a new cache.
 if(e.request.mode==='navigate'){
   e.respondWith(caches.open(CACHE).then(async cache=>(await cache.match('./index.html'))||fetch(e.request)));
   return;
 }
 e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request)));
});
