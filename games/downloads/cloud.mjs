const origin='https://vvugwxzzguyrtkyzrreu.supabase.co';
const publicKey='sb_publishable_Ei3MOkuKmjNLpmCFb-Fozw_s_Vi4rmH';
const storageKey='jf.games.member.v1';
export const locked=(name,fn)=>globalThis.navigator?.locks?.request('jf.games.'+name,fn)??fn();
export function saved(){
  try{return JSON.parse(localStorage.getItem(storageKey));}catch{return null;}
}
export function remember(s){
  const {access_token,refresh_token,expires_in,expires_at,user:{id,email}}=s;
  localStorage.setItem(storageKey,JSON.stringify({access_token,refresh_token,
    expires_at:expires_at||Date.now()/1000+expires_in,user:{id,email}}));
}
export function forget(id){
  if(id&&saved()?.user.id===id)localStorage.removeItem(storageKey);
}
export function onSwitch(id){
  const check=()=>{if(saved()?.user.id!==id)location.reload();};
  window.addEventListener('storage',e=>{if(!e.key||e.key===storageKey)check();});
  window.addEventListener('pageshow',e=>{if(e.persisted)check();});
}
const failure=status=>Object.assign(Error('Cloud unavailable'),{status});
export async function request(path,{token,method='GET',body,file,replace,signal}={}){
  const headers={apikey:publicKey};
  if(token)headers.Authorization='Bearer '+token;
  if(body)headers['Content-Type']='application/json';
  if(file)headers['Content-Type']='application/octet-stream';
  if(replace)headers['x-upsert']='true';
  const r=await fetch(origin+path,{method,headers,body:file||JSON.stringify(body),cache:'no-store',
    credentials:'omit',redirect:'error',signal:signal||AbortSignal.timeout?.(body?.p_payload||path.includes(',payload')?45000:15000)});
  if(!r.ok)throw failure(r.status);
  return r;
}
export async function valid(id){
  return locked('session',async()=>{
    const s=saved();
    if(!id||s?.user.id!==id)throw failure(401);
    if(s.expires_at>Date.now()/1000+90)return s;
    let fresh;
    try{
      fresh=await (await request('/auth/v1/token?grant_type=refresh_token',
        {method:'POST',body:{refresh_token:s.refresh_token}})).json();
    }catch(e){
      if(e.status===400||e.status===401)throw failure(401);
      throw e;
    }
    if(fresh.user.id!==id||saved()?.refresh_token!==s.refresh_token)throw failure(401);
    remember(fresh);
    return fresh;
  });
}
export async function member(token){
  const r=await request('/rest/v1/game_members?select=user_id&limit=1',{token});
  return (await r.json()).length===1;
}
export function message(e){
  if(e.status===401||e.status===403)return 'Cloud unavailable · Sign in again';
  if(e.status===413)return 'Cloud full · Saved locally';
  if(e.conflict)return 'Two saves · Return to profiles';
  return 'Offline · Sync pending';
}
export function cloud(game,id){
  async function api(path,body){
    const token=(await valid(id)).access_token;
    const r=await request('/rest/v1/'+path,{token,method:body?'POST':'GET',body});
    const data=await r.json();
    if(saved()?.user.id!==id)throw failure(401);
    return data;
  }
  const separate=game==='saltworn'||game==='bloomwild';
  const table=separate?game+'_progress':'game_progress';
  const sync=separate?'sync_'+game+'_save':'sync_game_save';
  const query=table+'?game=eq.'+game+'&select=slot,revision,updated_at';
  return {
    async list(){
      if(!await member((await valid(id)).access_token))throw failure(403);
      return new Map((await api(query)).map(row=>[row.slot,row]));
    },
    async read(slot){
      const [row]=await api(query+',payload&slot=eq.'+encodeURIComponent(slot));
      if(!row)throw failure(404);
      const raw=atob(row.payload);
      const bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      return {revision:row.revision,file:new Blob([bytes])};
    },
    async put(slot,expected,revision,file){
      const bytes=new Uint8Array(await file.arrayBuffer());
      let raw='';
      for(let i=0;i<bytes.length;i+=32768)raw+=String.fromCharCode(...bytes.subarray(i,i+32768));
      const ok=await api('rpc/'+sync,{p_game:game,p_slot:slot,
        p_expected:expected||null,p_revision:revision,p_payload:btoa(raw)});
      if(!ok)throw Object.assign(failure(409),{conflict:true});
    }
  };
}
