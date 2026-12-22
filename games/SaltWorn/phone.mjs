import {saved,valid,member,locked} from '../downloads/cloud.mjs?v=salt1';
import {download} from './delivery.mjs?v=2';

// Retain the original cache names across compatible updates. Blocks are keyed
// by hash, so an interruption leaves the previous offline installation intact.
const release='d14673c6e01e';
const store='saltworn-local-e0f836528232',shell='saltworn-shell-e0f836528232-1';
const menuFiles=['./','delivery.mjs?v=2','player.css?v=8','player.mjs?v=17','phone.mjs?v=12','music.mjs?v=2',
  'phone.json?v='+release,'../downloads/files.mjs?v=salt7','../downloads/install.mjs?v=salt7'];
const shellFiles=[
  'index.icon.png','index.apple-touch-icon.png','title.png','harbor.png',
  'full-engine.js','index.wasm','index.audio.position.worklet.js','index.audio.worklet.js',
  'saves.mjs?v=1','../downloads/cloud.mjs?v=1','../downloads/cloud.mjs?v=salt1'];
// Older backups share the middle blocks. 0.5.9 also shares the first one.
const previous={
 175083132:{
  13:{sha:'4cd6292788b536324ab95c56fc219671f863c6d2e32c61bb4fc2da21a101fa39',length:11505276}
 },
 175010828:{
  0:{sha:'850c86cb9a167d01db06549ee09fc73cdb199202b377918b5429f76a3d9c4781',length:12582912},
  13:{sha:'9d440e06349ef427fc624cd47438177aee1731f853153716e75ee62ce17038ff',length:11432972}
 },
 175009260:{
  0:{sha:'e93ca87cde484b933cea1633421911001613f1661f3412c06d06e8bf5fa88d04',length:12582912},
  13:{sha:'05e3f1b1bb0d84e830ac2cf1752bc221fbacedb75f879b56d014cadc8240d6ac',length:11431404}
 }
};
const key=block=>new URL('./.phone/'+block.sha,location.href).href;
const installed=new URL('./.phone/installed',location.href).href;
const issue=message=>Object.assign(Error(message),{playerMessage:message});
const checkUser=id=>{if(!id||saved()?.user.id!==id)throw issue('Sign in again before playing.')};
let manifest;
async function pack(){
  if(!manifest){
    const response=await fetch('phone.json?v='+release);
    if(!response.ok)throw issue('Connect to the internet to get this release.');
    const m=await response.json();
    if(!m.hash.startsWith(release)||!m.blocks.length||m.blocks.some(b=>!/^[a-f0-9]{64}$/.test(b.sha)||b.length<1||b.length>16000000)||
      m.bytes!==m.blocks.reduce((n,b)=>n+b.length,0))throw issue('Reload SaltWorn to update its player.');
    manifest=m;
  }
  return manifest;
}
async function verify(block,bytes){
  if(bytes.byteLength!==block.length)return false;
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')===block.sha;
}
export async function localStatus(){
  if(!globalThis.caches||!await caches.has(store))return 'empty';
  const data=await caches.open(store);
  const stamp=await data.match(installed);
  if(stamp){
    if(!(await stamp.text()).startsWith(release))return 'update';
    // Bring an existing offline install up to date without fetching the game again.
    if(navigator.onLine&&await caches.has(shell))caches.open(shell).then(cache=>cacheMenu(cache)).catch(()=>{});
    return 'ready';
  }
  return (await data.keys()).length?'partial':'empty';
}
async function cacheMenu(cache,signal){
  const request=name=>new Request(new URL(name,location.href),{signal,credentials:'omit',redirect:'error'});
  // Replace the page and its dependencies together. Keep the old page on failure.
  const files=menuFiles.map(request);
  if(!(await Promise.all(files.map(file=>cache.match(file)))).every(Boolean))await cache.addAll(files);
  // An unavailable soundtrack must never block a game install.
  const music=request('dusk.mp3');
  if(!await cache.match(music))await cache.add(music).catch(()=>{});
}
async function cachePlayer(signal){
  if(!navigator.serviceWorker)return false;
  const urls=shellFiles.map(name=>new URL(name,location.href).href);
  const cache=await caches.open(shell);
  await cacheMenu(cache,signal);
  for(const url of urls){
    signal.throwIfAborted();
    if(await cache.match(url))continue;
    const request=new Request(url,{signal,credentials:'omit',redirect:'error'});
    const response=await fetch(request);
    if(!response.ok)throw issue('Could not download the player. Reconnect and resume.');
    await cache.put(url,response);
  }
  await navigator.serviceWorker.register('./offline.js',{scope:'./',updateViaCache:'none'});
  await Promise.race([navigator.serviceWorker.ready,new Promise((_,fail)=>setTimeout(()=>fail(issue('Offline player unavailable')),12000))]);
  return true;
}
async function access(id,allowOffline){
  checkUser(id);
  try{
    const session=await valid(id);
    if(!await member(session.access_token))throw Object.assign(Error(),{status:403});
  }catch(e){
    if(!allowOffline||e.status&&e.status<500)throw e;
  }
  checkUser(id);
}
export async function installPhone(id,file,progress,signal){
  return locked('install.2',async()=>{
    if(!globalThis.caches)throw issue('Allow browser storage and reopen SaltWorn in a regular tab.');
    const m=await pack();
    const oldFile=file&&previous[file.size];
    if(file&&!oldFile&&file.size!==m.bytes)throw issue('Choose the full SaltWorn '+m.version+' .pck file. The Windows installer and save files cannot be loaded here.');
    await access(id,false);
    const data=await caches.open(store);
    let offset=0;
    for(const [i,b] of m.blocks.entries()){
      signal.throwIfAborted();checkUser(id);
      const target=key(b);
      const cached=await data.match(target);
      if(!cached||!await verify(b,await cached.arrayBuffer())){
        const replace=oldFile?.[i];
        // A patch can preserve the file size. Only replace a supplied block
        // when its contents match the older release, then verify the result.
        let bytes=file&&await file.slice(offset,offset+Math.max(b.length,replace?.length||0)).arrayBuffer();
        if(replace&&await verify(replace,bytes))bytes=null;
        if(!bytes)bytes=await (await download('phone-v1/'+b.sha+'.bin',(await valid(id)).access_token,signal)).arrayBuffer();
        if(!await verify(b,bytes))throw issue(file?'That file does not match this full release.':'A file was damaged in transit. Resume to try again.');
        signal.throwIfAborted();checkUser(id);
        await data.put(target,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));
      }
      offset+=b.length;
      progress(file?'Checking game file':cached?'Checking installed game':'Downloading game',offset,m.bytes);
    }
    progress('Preparing the offline player',m.bytes,m.bytes);
    const offline=await cachePlayer(signal);
    signal.throwIfAborted();checkUser(id);
    await data.put(installed,new Response(m.hash));
    for(const version of Object.values(previous)){
      for(const part of Object.values(version))await data.delete(key(part)).catch(()=>{});
    }
    for(const name of await caches.keys()){
      if((name.startsWith('saltworn-local-')&&name!==store)||(name.startsWith('saltworn-shell-')&&name!==shell))await caches.delete(name);
    }
    return offline;
  });
}
// Assemble one memory buffer for Godot, validating every block before loading.
// A portable file is instead composed from disk-backed Blobs for the Files app.
export async function readPhone(id,progress,backup=false){
  return locked('install.2',async()=>{
    await access(id,true);
    const m=await pack(),data=await caches.open(store);
    const buffer=backup?[]:new Uint8Array(m.bytes);
    let offset=0;
    for(const b of m.blocks){
      const entry=await data.match(key(b)), blob=entry&&await entry.blob();
      const bytes=blob&&await blob.arrayBuffer();
      if(!bytes||!await verify(b,bytes)){
        await data.delete(installed);
        throw issue('Some game files are missing. Close this panel and resume the phone download.');
      }
      if(backup)buffer.push(blob);
      else buffer.set(new Uint8Array(bytes),offset);
      offset+=b.length;
      progress('Checking game · '+Math.round(offset*100/m.bytes)+'%');
    }
    checkUser(id);
    return backup?new File(buffer,'SaltWorn-Full-'+m.version+'.pck',{type:'application/octet-stream'}):buffer.buffer;
  });
}
export async function removePhone(){
  await locked('install.2',async()=>{
    for(const name of await caches.keys()){
      if(name.startsWith('saltworn-local-')||name.startsWith('saltworn-shell-'))await caches.delete(name);
    }
  });
}
export function phoneError(e){
  if(e.playerMessage)return e.playerMessage;
  if(e.status===401||e.status===403)return 'Sign in to your game library again.';
  if(e.name==='QuotaExceededError')return 'Storage is full. Free up space on this device and resume.';
  if(e.name==='AbortError')return 'Paused. Completed files will be reused.';
  return 'Could not finish. Check your connection and storage, then try again.';
}
