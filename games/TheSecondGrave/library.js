export const scenes=new Map([[2,'Zeltennia'],[4,'The packet boat'],[8,'Below deck'],[14,'The petition'],[10,'The fish stairs'],[25,'The letters'],[16,'The salt works'],[27,'Warjilis'],[29,'Zeltennia'],[38,'The quay'],[45,'The ruins']]);
export const battles=new Set([4,10,16]);
export const latest=({auto,manual})=>!auto||manual?.time>auto.time?manual:auto;
const slots=['manual','auto','battle'];
const signature=(text)=>Uint8Array.from(text.match(/../g),s=>parseInt(s,16));
const group=signature('0100fd0101001900'),death=signature('fffffffffffffffefefdfdfcfcfbfbfaf5f5f5f4f4eeeeee'),reset=signature('78f206805cf30680c8f30680c8f3068094f20680');
const startup=signature('64776473502016ce308b070000010000300b0000');
export function inspect(bytes){
  let base=0;
  while(base<512&&!(bytes[base]===83&&bytes[base+1]===84&&bytes[base+2]===118&&bytes[base+3]===52))base++;
  if(base===512)return null;
  const matches=(pos,pattern)=>pattern.every((c,i)=>bytes[base+pos+i]===c);
  if(matches(2002981,death)||matches(458789,reset)||matches(458789,startup))return -1;
  const page=bytes[base+338501];
  return matches(338493,group)&&scenes.has(page)?page:null;
}
let db;
export function openLibrary(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('widows-wage-profiles-v1',1);
    req.onupgradeneeded=()=>{for(const s of ['devices','profiles','slots'])req.result.createObjectStore(s);};
    req.onsuccess=()=>{db=req.result;db.onversionchange=()=>db.close();resolve();};
    req.onerror=()=>reject(req.error);
  });
}
function tx(names,mode,work){
  return new Promise((resolve,reject)=>{
    const t=db.transaction(names,mode);
    const requests=work(...names.map(n=>t.objectStore(n)));
    t.oncomplete=()=>resolve(requests.map(r=>r.result));
    t.onabort=()=>reject(t.error||Error('Update cancelled'));
  });
}
export const remember=key=>tx(['devices'],'readwrite',s=>[key?s.put(key,'access'):s.delete('access')]);
export const deviceKey=async()=> (await tx(['devices'],'readonly',s=>[s.get('access')]))[0];
export const profiles=async owner=> (await tx(['profiles'],'readonly',s=>[s.getAll()]))[0].filter(p=>!p.owner||p.owner===owner).sort((a,b)=>b.time-a.time);
export async function readSlots(id){
  const rows=await tx(['slots'],'readonly',s=>slots.map(k=>s.get([id,k])));
  return Object.fromEntries(slots.map((k,i)=>[k,rows[i]]));
}
// Serialize local commits with acknowledgements, but never wait on the network to save.
let writes=Promise.resolve();
export function write(profile,changes,meta={}){
  const task=writes.then(()=>commit(profile,changes,meta));
  writes=task.catch(()=>{});
  return task;
}
async function commit(profile,changes,meta){
  const copy={...profile,...meta,stamp:crypto.randomUUID()};
  if(meta.ack){if(copy.pending===meta.ack)copy.pending=null;delete copy.ack;}
  const row=latest(changes);
  if(row){copy.page=row.page;copy.time=row.time;}
  if(copy.owner&&row&&!meta.revision)copy.pending=copy.stamp;
  await tx(['profiles','slots'],'readwrite',(p,s)=>{
    const get=p.get(copy.id);
    get.onsuccess=()=>{
      // A second tab must not replace a newer profile or change its owner.
      if(get.result?.stamp!==profile.stamp||get.result?.owner!==profile.owner){
        p.transaction.abort();return;
      }
      p.put(copy,copy.id);
      for(const k of slots){
        if(changes[k])s.put(changes[k],[copy.id,k]);
        else if(meta.revision&&row)s.delete([copy.id,k]);
      }
    };
    return [get];
  });
  Object.assign(profile,copy);
}
export async function create(name,saves={},owner){
  const existing=await profiles(owner);
  const taken=n=>existing.some(p=>p.name.toLowerCase()===n.toLowerCase());
  const clean=name.trim().replace(/\s+/g,' ').slice(0,24);
  if(!clean)throw Error('Enter a profile name.');
  let label=clean;
  if(!latest(saves)&&taken(clean))throw Error('Choose a different name for this profile.');
  for(let i=2;taken(label);i++)label=clean.slice(0,20)+' '+i;
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const profile={id,name:label,page:null,time:Date.now()};
  await write(profile,saves,{owner});
  return profile;
}
// Read-only transfer from the earlier signed local launcher on the same origin.
export function legacy(){
  return new Promise(resolve=>{
    const request=indexedDB.open('widows-wage-ch1-v1');
    request.onupgradeneeded=()=>request.transaction.abort();
    request.onerror=()=>resolve(null);
    request.onsuccess=()=>{
      const old=request.result;
      if(!old.objectStoreNames.contains('states')){old.close();return resolve(null);}
      const t=old.transaction('states');
      const a=t.objectStore('states').get('auto'),m=t.objectStore('states').get('manual');
      t.onabort=()=>{old.close();resolve(null);};
      t.oncomplete=()=>{
        old.close();
        const rows={};
        for(const [slot,r] of [['auto',a.result],['manual',m.result]]){
          if(r?.data&&scenes.has(r.page)&&inspect(r.data)!==-1)rows[slot]=r;
        }
        if(battles.has(rows.auto?.page))rows.battle=rows.auto;
        resolve(latest(rows)?rows:null);
      };
    };
  });
}
