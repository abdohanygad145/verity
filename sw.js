// No chat, credentials or API results are stored in Cache Storage.
const CACHE="verity-offline-v1";
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(c=>c.add(new URL("offline.html",self.registration.scope).href))));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("verity-offline-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",event=>{
 const r=event.request;if(r.method!=="GET"||r.mode!=="navigate")return;
 const url=new URL(r.url);if(url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope)||url.pathname.includes("/api/")||url.pathname.includes("/auth/"))return;
 event.respondWith(fetch(r).catch(()=>caches.match(new URL("offline.html",self.registration.scope).href)));
});