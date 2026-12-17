"use strict";
const base=new URL("./",self.location);
const prefix="stoll-chantier-"+base.pathname+"-";
const version=prefix+"24d2cd00f6fe";
const fichier=new URL("index.html",base).href;
const fichiers=["index.html","chantier.css?v=5","chantier.js?v=5","manifest.webmanifest","icon-192.png","icon-512.png"].map(p=>new URL(p,base).href);
self.addEventListener("install",e=>{
  e.waitUntil(caches.open(version).then(c=>c.addAll(fichiers)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k))))
    .then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=="GET"||url.origin!==base.origin)return;
  if(e.request.mode==="navigate"&&(url.pathname===base.pathname||url.pathname===new URL(fichier).pathname)){
    e.respondWith(fetch(e.request).catch(()=>caches.open(version).then(c=>c.match(fichier))));
    return;
  }
  if(fichiers.includes(url.href))e.respondWith(caches.open(version).then(async c=>(await c.match(e.request))||fetch(e.request)));
});
