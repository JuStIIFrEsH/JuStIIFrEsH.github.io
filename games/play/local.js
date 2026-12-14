'use strict';
const verifier={"kty":"EC","x":"CIoInGT7QjepNRfHRYYZLTp32eI0yFQg2quylSGzLck","y":"gEhUhf-nEmhsyYUz9B03QF9K-PxLz8PouGPXTS8ouGk","crv":"P-256"};
async function verifyManifest(bytes,signature) {
  const algorithm={name:'ECDSA',namedCurve:'P-256'};
  const key=await crypto.subtle.importKey('jwk',verifier,algorithm,false,['verify']);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signature,bytes)) throw Error('This game was not signed for this player.');
  const manifest=JSON.parse(new TextDecoder().decode(bytes));
  if(manifest.version!==1||!manifest.files.some(f=>f.name==='index.html')) throw Error('This game format is not supported.');
  return manifest;
}
async function verifyFile(file,expected) {
  const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==expected) throw Error('This game is incomplete. Choose a fresh copy.');
}
function storeGame(value) {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('jf-local-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('library');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('library',value?'readwrite':'readonly');
      const store=tx.objectStore('library');
      const op=value?store.put(value,'current'):store.get('current');
      tx.oncomplete=()=>{ db.close(); resolve(op.result); };
      tx.onabort=()=>{ db.close(); reject(tx.error); };
    };
  });
}
