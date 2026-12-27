const CACHE='compta-guinee-v29-madina-v16';
const ASSETS=['./','./index.html','./src/style.css?v=16.0.0','./src/madina.css?v=16.0.0','./madina-logo.svg','./madina-market.webp','./src/app.js?v=16.0.0','./src/pro.js?v=16.0.0','./src/wholesale.js?v=16.0.0','./src/config.js?v=16.0.0','./src/market.js?v=16.0.0','./src/rentals.js?v=16.0.0','./src/trainings.js?v=16.0.0','./src/chat.js?v=16.0.0','./src/receipts.js?v=16.0.0','./src/sync.js?v=16.0.0','./src/marketplus.js?v=16.0.0','./src/delivery.js?v=16.0.0','./src/navigation.js?v=16.0.0','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(path=>new Request(path,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith('compta-guinee-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
const PHOTOS='madina-public-photos-v1',DEMO_PHOTOS='madina-demo-photos-v1';
async function cachePhoto(req,cacheName=PHOTOS){
 const cache=await caches.open(cacheName),cached=await cache.match(req);
 if(cached)return cached;
 const response=await fetch(req);
 if(response.ok||response.type==="opaque"){
  try{await cache.put(req,response.clone());const keys=await cache.keys();for(const key of keys.slice(0,Math.max(0,keys.length-60)))await cache.delete(key)}catch{}
 }
 return response;
}
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=new URL(e.request.url);
 // Only already viewed PUBLIC market images; never cache auth requests, orders or private files.
 if(e.request.destination==='image'&&url.origin==='https://lklrhwjddilrpfxilwcx.supabase.co'&&/^\/storage\/v1\/object\/public\/cg-market-photos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(url.pathname)){e.respondWith(cachePhoto(e.request));return}
 if(url.origin!==self.location.origin)return;
 // Download demonstration images only when viewed; never prefetch them for real shoppers.
 if(e.request.destination==='image'&&/\/demo-product-(?:[0-9]|1[0-9]|2[0-7])\.webp$/.test(url.pathname)){e.respondWith(cachePhoto(e.request,DEMO_PHOTOS));return}
 if(e.request.mode==='navigate'){
  e.respondWith((async()=>{const cache=await caches.open(CACHE);try{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);try{const r=await fetch(e.request,{cache:'no-store',signal:controller.signal});if(r.ok)return r}finally{clearTimeout(timer)}}catch{}return (await cache.match('./index.html'))||fetch(e.request)})());
  return;
 }
 e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request)));
});

