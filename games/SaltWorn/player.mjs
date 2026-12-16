import {saved,onSwitch,message} from '../downloads/cloud.mjs?v=salt1';
import {loadGame,loadError} from '../downloads/install.mjs?v=salt3';
import {library,slots,cleanName,describe,decode} from './saves.mjs?v=1';

const $=id=>document.getElementById(id);
const user=saved()?.user;
let book,slot,active=false,busy=false;
const text=(id,value)=>{$(id).textContent=value};
const notice=value=>{text('info',value);text('sync',value)};
const when=value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
function recover(error){
  $('loading').close();
  $('retry').hidden=false;
  if([401,403].includes(error.status))$('signin').hidden=false;
  notice(error.status?message(error):'Cannot open your saves. Check the connection and allow site storage.');
}
function element(tag,label,style){
  const el=document.createElement(tag);
  if(label)el.textContent=label;
  if(style)el.className=style;
  return el;
}
function button(label,fn,style){
  const b=element('button',label,style);
  b.onclick=async()=>{
    if(busy)return;
    busy=true;
    try{await fn()}catch(e){recover(e)}finally{busy=false}
  };
  return b;
}
function ask(name,title){
  const modal=$('edit');
  text('ask',title);
  $('name').value=name;
  $('ok').onclick=()=>{if(cleanName($('name').value))modal.close('ok')};
  $('cancel').onclick=()=>modal.close('cancel');
  $('name').onkeydown=e=>{if(e.key==='Enter')$('ok').click()};
  modal.returnValue='';
  modal.showModal();
  $('name').select();
  return new Promise(done=>modal.onclose=()=>done(modal.returnValue==='ok'?cleanName($('name').value):''));
}
function download(profile){
  const a=element('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(profile)],{type:'application/octet-stream'}));
  a.download=profile.name.replace(/[^a-z0-9 -]+/gi,'').trim().slice(0,32)+'.SaltWorn';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function render(){
  const list=$('profiles');
  list.replaceChildren();
  const empty=slots.find(id=>!book.get(id));
  $('import').disabled=!empty;
  $('import').hidden=$('rule').hidden=false;
  for(const id of [...slots,...book.extras()]){
    const p=book.get(id);
    const copy=!slots.includes(id);
    const row=element('div',null,'slot');
    const card=element('div',null,'description');
    card.append(element('b',p?.name||'Empty slot'));
    row.append(element('span',copy?'◆':'0'+id,'number'),card);
    if(!p){
      row.append(button('New',async()=>{
        const name=await ask('Chronicle '+id,'New chronicle');
        if(!name)return;
        book.put(id,{name,auto:'',manual:''});
        render();
        await play(id);
      },empty===id?'primary':''));
    }else if(copy){
      card.append(element('p','Device copy · '+describe(p.auto)));
      row.append(button('Export',()=>download(p)),button('Remove',()=>{
        if(confirm('Remove this extra local copy?')){book.forgetCopy(id);render()}
      }));
    }else{
      card.append(element('p',describe(p.auto)),element('p',when(p.time)));
      row.append(button(p.auto?'Continue':'Play',()=>play(id),'primary'));
      const tools=element('details');
      tools.append(element('summary','Manage save'));
      if(p.manual){
        tools.append(element('p','Manual save · '+describe(p.manual)),button('Restore manual save',()=>{
          if(confirm('Replace the automatic checkpoint with your manual save?')){
            book.put(id,{...p,auto:p.manual});render();
          }
        }));
      }
      tools.append(button('Rename',async()=>{
        const name=await ask(p.name,'Rename chronicle');
        if(name){book.put(id,{...p,name});render()}
      }),button('Export',()=>download(p)));
      if(empty)tools.append(button('Copy',async()=>{
        const name=await ask(p.name+' copy','Copy to slot '+empty);
        if(name){book.put(empty,{...p,name});render()}
      }));
      tools.append(button('Delete',()=>{
        if(confirm('Delete “'+p.name+'” and its manual save on all devices?')){
          book.put(id,{deleted:true});render();
        }
      }));
      row.append(tools);
    }
    list.append(row);
  }
}
$('import').onclick=()=>{if(!busy)$('file').click()};
$('file').onchange=async()=>{
  const file=$('file').files[0];
  $('file').value='';
  if(!file||busy)return;
  busy=true;
  try{
    const dest=slots.find(id=>!book.get(id));
    if(!dest||file.size>150000)throw Error();
    const p=decode(await file.text());
    if(p.deleted)throw Error();
    const name=await ask(p.name,'Import into slot '+dest);
    if(name){book.put(dest,{...p,name});render()}
  }catch{notice('Choose a SaltWorn export and an empty save slot.')}
  finally{busy=false}
};

function fit(){
  const box=$('board'),surface=$('canvas');
  const scale=Math.min(box.clientWidth/16,box.clientHeight/9);
  if(!scale)return;
  const mobile=matchMedia('(pointer: coarse)').matches;
  const unit=Math.max(1,Math.min(mobile?100:240,Math.round(scale*Math.min(devicePixelRatio,mobile?2:4))));
  surface.style.width=scale*16+'px';
  surface.style.height=scale*9+'px';
  if(surface.width!==unit*16||surface.height!==unit*9){
    surface.width=unit*16;surface.height=unit*9;
  }
}
function engineScript(){
  return new Promise((resolve,reject)=>{
    const s=element('script');
    s.src='index.js';s.onload=resolve;s.onerror=reject;document.head.append(s);
  });
}
function store(raw,manual=false){
  try{
    const p=book.get(slot);
    book.put(slot,{...p,...(manual?{manual:raw}:{auto:raw})});
    return true;
  }catch{notice('Save failed · Check storage');return false}
}
async function play(id){
  const update=value=>text('progress',value);
  $('loading').showModal();
  update('Checking your save…');
  try{
    // Reconcile again in case another device played while the picker was idle.
    const before=book.get(id);
    try{
      const conflicts=await book.refresh();
      if(conflicts||book.get(id)!==before){
        render();$('loading').close();notice('Saves updated. Select the version to play.');return;
      }
    }catch(e){if(e.status&&e.status<500)throw e}
    slot=id;
    const file=await loadGame(2,user.id,update);
    update('Loading the game engine…');
    await engineScript();
    if(Engine.getMissingFeatures({threads:false}).length){
      update('Open SaltWorn in a browser with WebGL 2 and WebAssembly.');
      $('dismiss').hidden=false;return;
    }
    // The portal owns persistence. Never mount a shared guest save directory.
    window.SaltWornProfile={read:()=>book.get(slot).auto,save:raw=>store(raw)};
    const game=new Engine({canvas:$('canvas'),executable:'index',canvasResizePolicy:0,
      persistentPaths:[],ensureCrossOriginIsolationHeaders:false,onExit:returnToSaves,
      fileSizes:{'index.wasm':32012415},onProgress:(n,total)=>{
        if(total&&n<total)update('Loading the game engine · '+Math.floor(n*100/total)+'%');
      }});
    await game.init('index');
    await game.preloadFile(await file.arrayBuffer(),'/SaltWorn.pck');
    update('Preparing the prologue…');
    $('player').hidden=false;$('lobby').hidden=true;
    fit();new ResizeObserver(fit).observe($('board'));
    await game.start({args:['--main-pack','/SaltWorn.pck']});
    active=true;
    $('loading').close();
    $('canvas').focus();
  }catch(e){
    console.error('SaltWorn startup',e.status||e.message||'Engine loading failed');
    update(loadError(e));$('dismiss').hidden=false;
    if([401,403].includes(e.status))$('dismiss').onclick=()=>location.assign('../downloads/?next=SaltWorn');
  }
}
// A reload tears down Godot. Keep the player's choice for that return only.
function returnToSaves(){
  if(!$('chronicles').hidden)history.replaceState({cloudFor:user.id},'');
  location.reload();
}
$('dismiss').onclick=$('retry').onclick=returnToSaves;
$('full').hidden=!document.fullscreenEnabled;
$('full').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await $('player').requestFullscreen();
  $('canvas').focus();
};
$('save').onclick=async()=>{
  const p=book.get(slot);
  if(!p.auto||!store(p.auto,true))return;
  $('canvas').focus();
  if(await book.flush())notice('Manual save · Cloud saved');
};
$('leave').onclick=async()=>{
  $('leave').disabled=true;
  await book.flush();
  returnToSaves();
};
async function loadChronicles(){
  book=library(user,notice);
  try{
    const count=await book.refresh();
    if(count||book.extras().length)notice('Both versions kept. Look for the device copy.');
  }catch(e){
    if(e.status===401||e.status===403||!slots.some(s=>book.get(s)))throw e;
    notice('Offline · Showing device saves');
  }
  render();
  if(!$('chronicles').hidden)alignChronicles();
  window.addEventListener('online',()=>{if(active)book.flush();else if(!busy)returnToSaves()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)book.flush()});
}
async function openLibrary(){
  notice('Checking your saves…');
  if(!navigator.locks)return loadChronicles();
  await navigator.locks.request('jf.games.saltworn.'+user.id,{ifAvailable:true},async lock=>{
    if(!lock){notice('Close the other SaltWorn tab, then reload.');$('retry').hidden=false;return}
    await loadChronicles();
    await new Promise(done=>window.addEventListener('pagehide',done,{once:true}));
  });
}
let libraryOpened=false;
function alignChronicles(){
  const bounds=$('chronicles').getBoundingClientRect();
  if(bounds.top<0||bounds.bottom>innerHeight)$('chronicles').scrollIntoView({block:'start'});
}
function showCloud(open){
  $('spread').classList.toggle('choosing',!open);
  $('cloud').setAttribute('aria-expanded',String(open));
  $('chronicles').hidden=!open;
  if(!open){$('cloud').focus();return}
  $('heading').focus({preventScroll:true});
  if(!libraryOpened){
    libraryOpened=true;
    openLibrary().catch(recover);
  }else alignChronicles();
}
if(user?.id){
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  onSwitch(user.id);
  $('identity').textContent=user.email+' ↗';
  $('editions').hidden=$('quality').hidden=$('close').hidden=false;
  $('heading').setAttribute('aria-describedby','quality');
  $('cloud').onclick=()=>showCloud($('chronicles').hidden);
  $('close').onclick=()=>showCloud(false);
  if(history.state?.cloudFor===user.id){
    history.replaceState(null,'');
    showCloud(true);
  }
}else{
  $('spread').classList.remove('choosing');
  $('chronicles').hidden=$('intro').hidden=$('signin').hidden=false;
  text('heading','Play SaltWorn');
}
