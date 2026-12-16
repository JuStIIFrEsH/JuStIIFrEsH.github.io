// Only serve the explicit public player files staged by phone.mjs. Do not
// intercept authentication, saves, the private download host or game blocks.
const shell='saltworn-shell-e0f836528232-1';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const {request}=event,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==location.origin||request.headers.has('authorization'))return;
  const root=self.registration.scope;
  if(!url.href.startsWith(root)&&!url.href.startsWith(new URL('../downloads/',root).href))return;
  const page=url.href===root||url.href===root+'index.html';
  event.respondWith((async()=>{
    const cached=await caches.match(page?root:request,{cacheName:shell});
    if(!cached)return fetch(request);
    if(!page)return cached;
    try{
      const current=await fetch(request,{signal:AbortSignal.timeout(4500)});
      return current.ok?current:cached;
    }catch{return cached}
  })());
});
