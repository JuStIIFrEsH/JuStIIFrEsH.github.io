import {profiles,readSlots,write,create} from './library.js?v=sync1';
import {makeBackup,readBackup} from './edition.js?v=dialogue1';
import {cloud,message,saved,onSwitch} from '../downloads/cloud.mjs?v=1';

export function progress(key,account,note,remote=cloud('tsg',account?.id)){
  const owner=account?.id;
  let sending,conflict=false;
  async function push(p){
    while(p.pending){
      const version=p.pending;
      const file=await makeBackup(key,p,await readSlots(p.id));
      if(version!==p.pending)continue;
      await remote.put(p.id,p.revision,version,file);
      // A later checkpoint may have arrived during the upload.
      await write(p,{}, {revision:version,...(p.pending===version?{ack:version}:{})});
    }
  }
  async function pull(id,p){
    const {revision,file}=await remote.read(id);
    const {name,slots}=await readBackup(key,file);
    const target=p||{id};
    await write(target,slots,{name,owner,revision,pending:null});
  }
  let playing,release;
  function unlock(){release?.();playing=release=undefined;}
  async function reserve(id){
    if(id===playing||!navigator.locks)return true;
    return new Promise((resolve,reject)=>{
      navigator.locks.request('jf.games.tsg.'+id,{ifAvailable:true},lock=>{
        if(!lock)return resolve(false);
        playing=id;
        resolve(true);
        // Keep the lock while this player has a live emulator state.
        return new Promise(done=>{release=done;});
      }).catch(reject);
    });
  }
  async function reconcile(){
    if(!owner)return '';
    conflict=false;
    note('Checking cloud saves…');
    let warning='';
    try{
      const rows=await remote.list();
      const local=new Map((await profiles(owner)).filter(p=>p.owner===owner).map(p=>[p.id,p]));
      for(const id of new Set([...rows.keys(),...local.keys()])){
        const p=local.get(id),r=rows.get(id);
        if(!p?.pending&&r?.revision===p?.revision)continue;
        const update=async()=>{
          if(p?.pending){
            if(r&&r.revision===p.pending)await write(p,{},{revision:p.pending,ack:p.pending});
            else if(r&&r.revision!==p.revision){
              // Preserve both branches before restoring the other device's version.
              const other=await create(p.name.slice(0,15)+' (device)',await readSlots(id),owner);
              await pull(id,p);
              warning='Both devices saved. Your local copy is “'+other.name+'”.';
              await push(other);
            }else await push(p);
          }else if(r&&r.revision!==p?.revision)await pull(id,p);
        };
        try{
          if(id===playing||!navigator.locks)await update();
          else await navigator.locks.request('jf.games.tsg.'+id,{ifAvailable:true},lock=>{
            if(lock)return update();
            warning='Profile open in another tab';
          });
        }catch(e){warning=e.name==='AbortError'?'Profile open in another tab':message(e);}
      }
      note(warning||'Cloud up to date');
    }catch(e){warning=message(e);note(warning);}
    return warning;
  }
  function send(p){
    if(conflict){note('Two saves · Return to profiles');return;}
    if(!owner||p.owner!==owner||!p.pending)return sending;
    if(!sending){
      note('Syncing…');
      sending=push(p).then(()=>note('Cloud saved')).catch(e=>{
        conflict=!!e.conflict;
        note(message(e));
      }).finally(()=>{sending=null;});
    }
    return sending;
  }
  return {reconcile,send,owner,reserve,unlock};
}
export function account(){
  const user=saved()?.user;
  onSwitch(user?.id);
  return user;
}
