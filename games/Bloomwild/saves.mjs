import {cloud, message, saved} from '../downloads/cloud.mjs?v=bloom1';
const spirits=['Cindertail','Frostuft','Breeble','Voltmote','Ripplefin','Pebblen','Fawndrift','Chillquill'];
const describe=(id,json)=>{
  if(!json)return 'New journey';
  const r=JSON.parse(json);
  if(r.hero!==id||!Number.isInteger(r.level)||r.level<1||r.level>100||!(r.hp>0))throw Error('Unreadable journey');
  return spirits[id]+' · Lv. '+r.level+' · '+(r.guardians===15?'Four guardians defeated':r.wins+' wins');
};
async function choose(id,local,remote){
  const dialog=document.querySelector('#conflict');
  dialog.querySelector('p').textContent='This spirit also progressed on another device. Choose which save to keep.';
  const a=document.querySelector('#local'),b=document.querySelector('#cloud');
  a.textContent='This device · '+describe(id,local);
  b.textContent='Cloud · '+describe(id,remote);
  dialog.showModal();
  return new Promise((resolve,reject)=>{
    dialog.oncancel=()=>reject(Error('Cancelled'));
    a.onclick=()=>{dialog.close();resolve(true)};
    b.onclick=()=>{dialog.close();resolve(false)};
  });
}
export async function openSaves(user,notify,ownsGame){
  const db=cloud('bloomwild',user);
  const slots=Array(8), prefix='jf.bloomwild.'+user+'.';
  const assertOwner=()=>{if(!ownsGame()||saved()?.user.id!==user)throw Error('Session changed')};
  const persist=i=>{assertOwner();localStorage.setItem(prefix+i,JSON.stringify(slots[i]))};
  const rows=await db.list();
  for(let i=0;i<8;i++){
    const slot=String(i),meta=rows.get(slot),local=JSON.parse(localStorage.getItem(prefix+i)||'null');
    let state=local||{json:'',base:null};
    if(state.json)describe(i,state.json);
    if(meta&&meta.revision!==state.base){
      const remote=await db.read(slot),json=await remote.file.text();
      describe(i,json);
      if(state.pending&&state.json!==json&&state.pending!==remote.revision&&state.inflight!==remote.revision){
        if(await choose(i,state.json,json))state.base=remote.revision;
        else state={base:remote.revision,json};
      }else if(state.inflight===remote.revision&&state.pending!==remote.revision&&state.pending){
        state.base=remote.revision;
      }else state={base:remote.revision,json};
    }
    slots[i]=state;
    if(state.json)persist(i);
  }
  let busy=null,blocked=false;
  const pending=()=>slots.findIndex(s=>s.pending);
  async function drain(){
    while(pending()!==-1){
      assertOwner();
      const i=pending(),s=slots[i],revision=s.pending;
      s.inflight=revision;persist(i);
      notify('Saving…');
      await db.put(String(i),s.base,revision,new Blob([s.json]));
      s.base=revision;delete s.inflight;
      if(s.pending===revision)delete s.pending;
      persist(i);
    }
    notify('Cloud saved');
  }
  function sync(){
    if(!ownsGame()||busy||blocked||pending()<0)return busy;
    busy=drain().catch(e=>{
      blocked=!!e.conflict;
      notify(blocked?'Two saves · Exit to resolve':message(e));
    }).finally(()=>{busy=null});
    return busy;
  }
  addEventListener('online',sync);
  setInterval(sync,30000);
  sync();
  return {
    read:i=>slots[i].json,
    write(i,json){
      assertOwner();describe(i,json);
      if(json===slots[i].json)return;
      slots[i].json=json;slots[i].pending=crypto.randomUUID();
      persist(i);sync();
    },
    async exit(){await sync();location.reload()},
    summary:()=>slots.filter(s=>s.json).length
  };
}
