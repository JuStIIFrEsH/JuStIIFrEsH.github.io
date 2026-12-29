import {saved,onSwitch} from '../downloads/cloud.mjs?v=1';
import {loadGame,loadError} from '../downloads/install.mjs?v=1';
import {prepare} from './saves.mjs?v=1';
const el=id=>document.getElementById(id);
const canvas=el('canvas'), statusLine=el('status');
const inform=message=>statusLine.textContent=message;
const packDigest='02b709c02a5aa43ff6224e2d0b34feb538de23be4d772df1b33a074134d3fdb4';
let pending=false, running=false;
const user=saved()?.user;
onSwitch(user?.id);
let sync,engine,timer,releaseLock,exiting=false;
if(user){
  el('member').textContent=user.email+' · Cloud saves on ↗';
  el('member').href='../downloads/';
  el('sync').hidden=false;
}
async function reserve(){
  if(!navigator.locks)return;
  await new Promise((resolve,reject)=>{
    navigator.locks.request('jf.games.mmxr.'+user.id,{ifAvailable:true},lock=>{
      if(!lock)return reject(Error('Close the other Regenesis tab first.'));
      resolve();
      return new Promise(done=>{releaseLock=done;});
    }).catch(reject);
  });
}
async function flush(){
  await engine?.rtenv?.flushSaves?.();
  await sync?.scan();
}
async function exit(){
  if(exiting)return;
  exiting=true;
  clearInterval(timer);
  try{
    if(sync){
      await flush();
      await sync.scan();
    }
  }finally{location.replace('./');}
}
function library(file){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('mmxr-private-player',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('games');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('games',file?'readwrite':'readonly');
      const store=tx.objectStore('games');
      const op=file?store.put(file,'pack'):store.get('pack');
      tx.oncomplete=()=>{db.close();resolve(op.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
async function loadEngine(){
  if(typeof Engine!=='undefined')return;
  inform('Loading browser player…');
  await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='index.js?v=sync1';
    script.onload=resolve;
    script.onerror=()=>{
      script.remove();
      reject(Error('Could not load the browser player. Check your connection and try again.'));
    };
    document.head.append(script);
  });
}
async function play(getFile,save=false){
  if(pending)return;
  pending=true;
  el('choose').disabled=el('play').disabled=true;
  try{
    const file=await getFile();
    if(!file)return;
    await loadEngine();
    if(typeof Engine==='undefined')throw Error('Reload this page to finish downloading the player.');
    const missing=Engine.getMissingFeatures({threads:false});
    if(missing.length)throw Error(missing.join(' · '));
    inform('Checking game file…');
    if(file.size!==86450817)throw Error('Choose Regenesis.pck or sign in to load the game automatically.');
    const buffer=await file.arrayBuffer();
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');
    if(actual!==packDigest)throw Error('This file does not match the browser build. Sign in to fetch the current game.');
    if(save){
      try{await library(file);}
      catch{el('remember').checked=false;}
    }
    if(user){
      if(!Engine.profileStorage)throw Error('Reload to update the player.');
      await reserve();
      inform('Checking cloud saves…');
      sync=await prepare(user,text=>{el('sync').textContent=text;});
    }
    inform('Loading game engine…');
    engine=new Engine({
      executable:'index',canvas,canvasResizePolicy:2,
      ensureCrossOriginIsolationHeaders:false,fileSizes:{'index.wasm':39509339},
      onProgress:(done,total)=>{if(total&&done<total)inform('Loading game engine · '+Math.floor(done*100/total)+'%');},
      onExit:exit
    });
    if(sync)engine.profileDatabase=sync.name;
    await engine.init('index');
    await engine.preloadFile(buffer,'/Regenesis.pck');
    inform('Starting Regenesis…');
    el('game').hidden=false;
    await engine.start({args:['--main-pack','/Regenesis.pck']});
    running=true;
    if(sync){
      timer=setInterval(()=>sync.scan(),4000);
      window.addEventListener('online',()=>sync.scan());
      document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else sync.scan();});
    }
    document.body.classList.add('running');
    el('launcher').hidden=true;
    canvas.focus();
  }catch(e){
    sync?.close();sync=null;releaseLock?.();
    el('game').hidden=true;
    inform('Could not start. '+(e.message||String(e)));
  }finally{
    if(!running){
      el('choose').disabled=el('play').disabled=false;
      pending=false;
    }
  }
}
el('choose').onclick=()=>el('file').click();
el('file').onchange=()=>{
  const file=el('file').files[0];
  el('file').value='';
  if(file)play(()=>file,el('remember').checked);
};
el('play').onclick=()=>play(async()=>{
  if(user){
    try{return await loadGame(1,user.id,inform);}
    catch(e){inform(loadError(e));return null;}
  }
  const file=await library().catch(()=>null);
  if(!file)location.assign(el('member').href);
  return file;
});
el('play').disabled=false;
const held=new Map();
function key(code,down){
  const key=code.startsWith('Key')?code.slice(3).toLowerCase():code==='Space'?' ':code;
  canvas.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{bubbles:true,cancelable:true,code,key}));
}
const arrows=['ArrowUp','ArrowLeft','ArrowRight','ArrowDown'];
function update(id,values){
  const before=new Set([...held.values()].flat());
  if(values.length)held.set(id,values);else held.delete(id);
  const after=new Set([...held.values()].flat());
  for(const code of before)if(!after.has(code))key(code,false);
  for(const code of after)if(!before.has(code))key(code,true);
  for(const b of el('pad').querySelectorAll('[data-key]'))b.classList.toggle('held',after.has(b.dataset.key));
  Array.from(el('move').children).forEach((arrow,i)=>arrow.classList.toggle('held',after.has(arrows[i])));
}
function releaseAll(){for(const id of [...held.keys()])update(id,[]);}
function apply(event){
  const target=event.currentTarget;
  if(target.dataset.key)return update(event.pointerId,[target.dataset.key]);
  const rect=target.getBoundingClientRect();
  const x=(event.clientX-rect.left)/rect.width-.5;
  const y=(event.clientY-rect.top)/rect.height-.5;
  const dz=Math.max(.10,Math.max(Math.abs(x),Math.abs(y))*.45);
  update(event.pointerId,[y < -dz && arrows[0],x < -dz && arrows[1],x > dz && arrows[2],y > dz && arrows[3]].filter(Boolean));
}
for(const b of el('pad').querySelectorAll('[data-key],#move')){
  b.onpointerdown=e=>{e.preventDefault();if(!running)return;b.setPointerCapture(e.pointerId);apply(e);};
  b.onpointermove=e=>{if(b.hasPointerCapture(e.pointerId))apply(e);};
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>update(e.pointerId,[]);
  b.oncontextmenu=e=>e.preventDefault();
}
window.addEventListener('blur',releaseAll);
document.addEventListener('visibilitychange',releaseAll);
function pad(show){
  releaseAll();
  el('pad').hidden=!show;
  el('toggle').setAttribute('aria-pressed',String(show));
  el('toggle').textContent=show?'Hide pad':'Show pad';
}
pad(navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches);
el('toggle').onclick=()=>{pad(el('pad').hidden);canvas.focus();};
el('exit').onclick=()=>{if(confirm('Return to the launcher? Only in-game saves carry over.'))exit();else canvas.focus();};
el('full').hidden=!document.fullscreenEnabled;
el('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await el('game').requestFullscreen();}
  finally{canvas.focus();}
};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./service-worker.js',{scope:'./'}).catch(()=>{});
