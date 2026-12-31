const id='mmxr-runtime-20261214-5';
const shell=['index.html','manifest.webmanifest','player.js?v=play4','player.css?v=account1','saves.mjs','../downloads/cloud.mjs','../downloads/install.mjs','../downloads/files.mjs'];
const assets=[...shell,'index.js','index.wasm','index.audio.worklet.js','index.audio.position.worklet.js'];
self.addEventListener('install',e=>e.waitUntil(
  caches.open(id).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())
));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('mmxr-runtime-')&&key!==id)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==self.location.origin)return;
  const path=assets.find(a=>new URL(a,self.registration.scope).pathname===url.pathname)||
    (url.pathname===new URL(self.registration.scope).pathname?'index.html':null);
  if(!assets.includes(path))return;
  e.respondWith((async()=>{
    const cache=await caches.open(id);
    const hit=await cache.match(path);
    if(hit&&path.endsWith('.wasm'))return hit;
    try{
      const response=await fetch(e.request);
      if(response.ok)await cache.put(path,response.clone());
      return response.ok||!hit?response:hit;
    }catch(err){if(hit)return hit;throw err;}
  })());
});
