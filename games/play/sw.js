'use strict';
importScripts('./local.js');
const base=new URL('run/',self.registration.scope);
const mime={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',wasm:'application/wasm',png:'image/png',json:'application/json',svg:'image/svg+xml',ogg:'audio/ogg'};
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname)) return;
  event.respondWith((async()=>{
    try{
      const name=decodeURIComponent(url.pathname.slice(base.pathname.length));
      const game=await storeGame();
      if(!game) return Response.redirect(self.registration.scope);
      const manifest=await verifyManifest(game.bytes,game.signature);
      const entry=manifest.files.find(f=>f.name===name);
      if(!entry) return new Response('No such local file',{status:404});
      const body=game.files.get(name);
      await verifyFile(body,entry.hash);
      const headers={'Content-Type':mime[name.split('.').pop()]||'application/octet-stream','Cache-Control':'no-store','Content-Length':String(body.size),'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
      headers['Content-Security-Policy']="default-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'";
      return new Response(body,{headers});
    }catch{ return new Response('Could not read local game. Return to the player and select it again.',{status:500}); }
  })());
});
