import {cloud, saved, message} from '../downloads/cloud.mjs?v=salt1';

export const slots=['1','2','3','4','5'];
const locations=['Pall Steps','Orchard of the Deaf','The Open Doors','The Royal Wake'];
export const cleanName=value=>String(value||'').trim().slice(0,32);
export function describe(save){
  if(!save)return 'New chronicle';
  const d=JSON.parse(save);
  const place={crossing:'The crossing',choice:'The admission cord',watch:'Watch',end:'Prologue complete'}[d.place]||locations[d.chapter];
  const step=d.place==='battle'?'Turn '+d.turn.turns:d.place==='story'?'Page '+(d.page+1):d.place==='travel'?'On the road':'';
  return [place,step].filter(Boolean).join('  ·  ');
}
function checkpoint(raw){
  if(!raw)return '';
  const d=JSON.parse(raw);
  if(typeof raw!=='string'||raw.length>48000||!Number.isInteger(d?.chapter)||!locations[d.chapter]||
    !['','cord','trust'].includes(d.choice)||!['story','choice','crossing','travel','battle','end','watch'].includes(d.place)||
    !Number.isInteger(d.page)||!d.flags||typeof d.flags!=='object'||Array.isArray(d.flags)||
    !Array.isArray(d.company?.members)||d.company.members.length!==3||
    (d.place==='battle'&&(!Number.isInteger(d.turn?.turns)||!Array.isArray(d.turn.units))))throw Error('Invalid checkpoint');
  return raw;
}
export function decode(raw){
  if(raw.length>150000)throw Error('Save too large');
  const p=JSON.parse(raw);
  if(p?.game!=='saltworn'||p.version!==1)throw Error('Invalid save');
  if(p.deleted===true)return {game:'saltworn',version:1,deleted:true};
  const name=cleanName(p.name);
  if(!name||!Number.isFinite(p.time)||!Number.isFinite(new Date(p.time).getTime()))throw Error('Invalid profile');
  return {game:'saltworn',version:1,name,time:p.time,auto:checkpoint(p.auto),manual:checkpoint(p.manual)};
}

// Store the whole player library in a single atomic write. A revision belongs
// to a slot, never to an imported file or a different signed-in account.
export function library(user,notice,remote=cloud('saltworn',user.id)){
  const key='jf.saltworn.v1.'+user.id;
  let rows=JSON.parse(localStorage.getItem(key)||'{}');
  let sending,timer,paused=false;
  const own=()=>{if(saved()?.user.id!==user.id)throw Object.assign(Error('Sign in again'),{status:401})};
  function write(slot,row){
    own();
    const next={...rows,[slot]:row};
    localStorage.setItem(key,JSON.stringify(next));
    rows=next;
  }
  function get(slot){
    own();
    const p=rows[slot]?.profile;
    return !p||p.deleted?null:p;
  }
  function put(slot,profile){
    if(!slots.includes(slot))throw Error('Unknown slot');
    const data=decode(JSON.stringify({game:'saltworn',version:1,...profile,time:Date.now()}));
    write(slot,{profile:data,revision:rows[slot]?.revision||null,pending:crypto.randomUUID()});
    notice('Saved locally');
    clearTimeout(timer);
    timer=setTimeout(flush,400);
  }
  async function upload(){
    for(const slot of slots){
      while(rows[slot]?.pending&&!paused){
        own();
        const row=rows[slot];
        const file=new Blob([JSON.stringify(row.profile)]);
        await remote.put(slot,row.revision,row.pending,file);
        const latest=rows[slot];
        // A later tap may have made a new save while this request was in flight.
        write(slot,{...latest,revision:row.pending,pending:latest.pending===row.pending?null:latest.pending});
      }
    }
  }
  function flush(){
    clearTimeout(timer);
    if(sending)return sending;
    if(paused){notice('Two versions · Open Saves');return Promise.resolve(false)}
    if(!slots.some(s=>rows[s]?.pending))return Promise.resolve(true);
    notice('Syncing…');
    sending=upload().then(()=>{
      notice('Cloud saved');
      return true;
    }).catch(e=>{
      paused=!!e.conflict;
      notice(paused?'Two versions · Open Saves':message(e));
      return false;
    }).finally(()=>{
      sending=null;
      if(!paused&&slots.some(s=>rows[s]?.pending))timer=setTimeout(flush,12000);
    });
    return sending;
  }
  async function refresh(){
    if(sending)await sending;
    clearTimeout(timer);
    own();
    const list=await remote.list();
    const conflicts=[];
    for(const slot of slots){
      const local=rows[slot], other=list.get(slot);
      if(!other||other.revision===local?.revision)continue;
      if(other.revision===local?.pending){
        write(slot,{...local,revision:other.revision,pending:null});
        continue;
      }
      const {revision,file}=await remote.read(slot);
      const profile=decode(await file.text());
      if(local?.pending&&!local.profile.deleted){
        // Save the local branch before taking the cloud version, even if all
        // five named slots are already occupied.
        const rescue='device-'+local.pending;
        write(rescue,{profile:local.profile});
        conflicts.push(rescue);
      }
      write(slot,{revision,profile,pending:null});
    }
    for(const id of conflicts){
      const dest=slots.find(s=>!get(s));
      if(!dest)break;
      const p=get(id);
      put(dest,{...p,name:p.name.slice(0,23)+' (device)'});
      write(id,undefined);
    }
    paused=false;
    notice('Cloud up to date');
    await flush();
    return conflicts.length;
  }
  return {get,put,flush,refresh,extras:()=>Object.keys(rows).filter(k=>k.startsWith('device-')&&get(k)),
    forgetCopy:id=>{if(id.startsWith('device-'))write(id,undefined)}};
}
