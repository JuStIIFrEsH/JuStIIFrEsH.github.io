import {games,verifiedFile} from './files.mjs?v=salt5';
import {saved,valid,member,locked,request} from './cloud.mjs?v=1';

// Reuse an existing manual install, but keep automatic copies out of guest mode.
const devices=[
  ['widows-wage-profiles-v1',['devices','profiles','slots'],'devices','access'],
  ['mmxr-private-player',['games'],'games','pack'],
  ['saltworn-player-v1',['games'],'games','pack']
];
function cache(index,action,file){
  const [name,stores,store,manual]=devices[index];
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onupgradeneeded=()=>stores.forEach(key=>req.result.createObjectStore(key));
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction(store,action==='read'?'readonly':'readwrite');
      const s=tx.objectStore(store);
      const key='hosted-v1';
      const ops=action==='read'?[s.get(key),s.get(manual)]:
        action==='forget'?[s.delete(key),s.delete(manual)]:[s.put(file,key)];
      tx.oncomplete=()=>resolve(ops.map(op=>op.result));
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
// Clear only game files. Save slots, profiles, controls and account data use other keys.
export const forgetGame=index=>locked('install.'+index,async()=>{
  const removed=await cache(index,'forget');
  if(index===2&&globalThis.caches){
    for(const name of await caches.keys())if(name.startsWith('saltworn-local-')||name.startsWith('saltworn-shell-'))await caches.delete(name);
  }
  if(index===1&&globalThis.caches){
    const names=await caches.keys();
    for(const name of names)if(name.startsWith('mmxr-runtime-'))await caches.delete(name);
  }
  return removed;
});
async function verifiedCopy(index){
  const game=games[index];
  const copies=await cache(index,'read').catch(()=>[]);
  for(const file of copies){
    if(file?.size!==game.bytes)continue;
    try{
      const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
      if(Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===game.hash)return file;
    }catch{/* Replace an unreadable copy from storage. */}
  }
}
function ensure(id,signal){
  signal?.throwIfAborted();
  if(!id||saved()?.user.id!==id)throw Object.assign(Error('Please sign in again.'),{status:401});
}
export function loadGame(index,id,notify=()=>{},signal,download){
  return locked('install.'+index,async()=>{
    ensure(id,signal);
    notify('Checking this device…');
    const game=games[index];
    const copy=await verifiedCopy(index);
    try{
      const session=await valid(id);
      if(!await member(session.access_token))throw Object.assign(Error('Account unavailable'),{status:403});
    }catch(e){
      // Allow a previously installed game during a network outage.
      if(!copy||(e.status&&e.status<500))throw e;
    }
    ensure(id,signal);
    if(copy){notify('Ready to play');return copy;}
    signal??=new AbortController().signal;
    let total=0,last=-1;
    notify('Downloading · 0%');
    const file=await verifiedFile(game,async path=>{
      const token=(await valid(id)).access_token;
      const r=download?await download(path,token,signal):await request('/storage/v1/object/authenticated/game-downloads/'+path,{token,signal});
      if(!r.body)return r.arrayBuffer();
      const reader=r.body.getReader(),chunks=[];
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        chunks.push(value);
        total+=value.byteLength;
        const percent=Math.min(99,Math.floor(100*total/game.bytes));
        if(percent!==last){last=percent;notify('Downloading · '+percent+'%');}
      }
      return new Blob(chunks).arrayBuffer();
    },n=>{if(n===100)notify('Verifying game…');});
    ensure(id,signal);
    try{await cache(index,'write',file);notify('Ready to play');}
    catch{notify('Storage full · Open to play without caching');}
    return file;
  });
}
export function loadError(e){
  if(e.status===401||e.status===403)return 'Sign in again to load this game.';
  if(e.status===429)return 'Too many attempts. Please try again later.';
  return 'Could not load the game. Check your connection and try again.';
}
