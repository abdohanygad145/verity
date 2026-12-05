// Cache only the public offline shell and explicitly selected static engine assets.
// Never cache authenticated HTML, API results, files, credentials or chat content.
const CACHE="verity-offline-v2",scope=self.registration.scope;
const SHELL=["offline.html","assets/local.css","assets/offline-library.js","assets/offline-ui.js","assets/local-evidence.js","assets/quality.js","manifest.webmanifest","assets/icon.svg"];
const ENGINE=["assets/local/offline-engine.js","assets/local/worker.js"];
const url=p=>new URL(p,scope).href;
const staticURLs=new Set([...SHELL.filter(x=>x!=="offline.html"),...ENGINE].map(url));
async function cacheFiles(paths){
 const cache=await caches.open(CACHE);
 for(const p of paths){const target=url(p),r=await fetch(target,{cache:"reload",credentials:"omit",redirect:"error"});if(!r.ok||r.url!==target||r.type==="opaque"||r.headers.has("Set-Cookie"))throw Error("Unavailable static asset");
 const type=r.headers.get("Content-Type")||"";if(p.endsWith(".js")&&!/javascript|ecmascript/i.test(type))throw Error("Unexpected script");if(p.endsWith(".html")&&!/text\/html/i.test(type))throw Error("Unexpected HTML");await cache.put(target,r);}
}
self.addEventListener("install",event=>event.waitUntil(cacheFiles(SHELL)));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("verity-offline-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("message",event=>{if(event.data?.type!=="prepare-study-offline"||!event.ports?.[0]||!event.source?.url||new URL(event.source.url).origin!==self.location.origin)return;event.waitUntil(cacheFiles([...SHELL,...ENGINE]).then(()=>event.ports[0].postMessage({ok:true}),()=>event.ports[0].postMessage({ok:false})));});
self.addEventListener("fetch",event=>{
 const r=event.request;if(r.method!=="GET")return;
 const u=new URL(r.url);if(u.origin!==self.location.origin||!u.href.startsWith(scope)||u.pathname.includes("/api/")||u.pathname.includes("/auth/")||u.search)return;
 if(r.mode==="navigate"){event.respondWith(fetch(r).catch(async()=>await (await caches.open(CACHE)).match(url("offline.html"))||new Response("Offline study is not prepared.",{status:503})));return;}
 if(staticURLs.has(u.href))event.respondWith(fetch(r).catch(async()=>await (await caches.open(CACHE)).match(u.href)||new Response("Unavailable offline",{status:503})));
});