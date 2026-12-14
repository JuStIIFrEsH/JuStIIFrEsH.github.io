import {cloud,message} from '../downloads/cloud.mjs?v=1';
export const slots=['MMXSaveSlot1','MMXSaveSlot2','MMXSaveSlot3','MMXAchievements','MMXSpeedRunTime'];
const path=slot=>'/userfs/'+slot+'.json';
// IDBFS enumerates the timestamp index. Revision records have no timestamp
// and are never visible to the game.
export async function files(name){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,21);
    req.onupgradeneeded=()=>{
      const store=req.result.createObjectStore('FILE_DATA');
      store.createIndex('timestamp','timestamp');
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
  db.onversionchange=()=>db.close();
  function run(mode,fn){
    return new Promise((resolve,reject)=>{
      const t=db.transaction('FILE_DATA',mode);
      const requests=fn(t.objectStore('FILE_DATA'));
      t.oncomplete=()=>resolve(requests.map(r=>r.result));
      t.onabort=()=>reject(t.error);
    });
  }
  return {
    read:slot=>run('readonly',s=>[s.get(path(slot)),s.get('sync:'+slot)]),
    write:(slot,meta,data)=>run('readwrite',s=>{
      const ops=[s.put(meta,'sync:'+slot)];
      if(data!==undefined)ops.push(data?s.put({timestamp:new Date(),mode:0o100666,contents:data},path(slot)):s.delete(path(slot)));
      return ops;
    }),
    close:()=>db.close()
  };
}
async function hash(bytes){
  if(!bytes)return '-';
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
}
export async function prepare(user,note,remote=cloud('mmxr',user.id)){
  const name='/userfs-mmxr-'+user.id;
  const db=await files(name);
  let last='Cloud ready',pending,blocked=false;
  const say=text=>{last=text;note(text);};
  async function upload(slot,bytes,meta,digest){
    const version=meta.hashPending===digest?meta.pending:crypto.randomUUID();
    await db.write(slot,{...meta,pending:version,hashPending:digest});
    say('Syncing…');
    // A single zero byte represents a deleted file.
    await remote.put(slot,meta.revision,version,new Blob([bytes||new Uint8Array(1)]));
    await db.write(slot,{revision:version,hash:digest});
    say('Cloud saved');
  }
  async function check(slot,rows){
    const [entry,meta={}]=await db.read(slot);
    const bytes=entry?.contents;
    const digest=await hash(bytes);
    const changed=digest!==(meta.hash||'-');
    const other=rows?.get(slot);
    if(other&&other.revision!==meta.revision){
      if(other.revision===meta.pending){
        const known={revision:meta.pending,hash:meta.hashPending};
        await db.write(slot,known);
        if(known.hash!==digest)await upload(slot,bytes,known,digest);
        return;
      }
      const {revision,file}=await remote.read(slot);
      const raw=new Uint8Array(await file.arrayBuffer());
      const data=raw.length===1&&raw[0]===0?null:raw;
      const incoming=await hash(data);
      if(changed&&digest!==incoming){
        const label=slot.replace('MMXSaveSlot','Save slot ').replace('MMX','');
        if(!confirm(label+' changed on both devices. Use the cloud version from '+new Date(other.updated_at).toLocaleString()+'? Cancel to review the device copy.')){
          if(!confirm('Replace the cloud version with this device’s copy? Cancel to keep both and stop launching.'))throw Error('Both versions kept. Choose one when you next play.');
          return upload(slot,bytes,{revision},digest);
        }
      }
      await db.write(slot,{revision,hash:incoming},data);
    }else if(changed)await upload(slot,bytes,meta,digest);
  }
  // A signed-in player gets a separate Godot filesystem. Never claim a shared
  // device's existing guest progress without asking, or replace populated slots.
  const guest=await files('/userfs');
  try{
    let rows;
    try{rows=await remote.list();}
    catch(e){say(message(e));}
    if(rows){
      for(const slot of slots)await check(slot,rows);
      const imports=[];
      for(const slot of slots){
        const [entry,meta]=await db.read(slot);
        if(entry||meta)continue;
        const [old]=await guest.read(slot);
        if(old?.contents)imports.push([slot,old.contents]);
      }
      if(imports.length&&confirm('Copy existing local progress into empty slots for '+user.email+'? The original stays on this device.')){
        for(const [slot,bytes] of imports){
          await db.write(slot,{},bytes);
          await check(slot,rows);
        }
      }
      say('Cloud ready');
    }
  }catch(e){db.close();throw e;}
  finally{guest.close();}
  async function scan(){
    if(blocked)return;
    if(!pending){
      pending=(async()=>{
        for(const slot of slots)await check(slot);
        if(last.includes('pending'))say('Local saves');
      })().catch(e=>{
        blocked=!!e.conflict;
        say(blocked?'Two saves · Exit to resolve':message(e));
      }).finally(()=>{pending=null;});
    }
    return pending;
  }
  return {name,scan,close:db.close};
}
