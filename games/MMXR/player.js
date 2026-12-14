'use strict';
const el=id=>document.getElementById(id);
const canvas=el('canvas'), statusLine=el('status');
const inform=message=>statusLine.textContent=message;
const packDigest='02b709c02a5aa43ff6224e2d0b34feb538de23be4d772df1b33a074134d3fdb4';
let activeFile, pending=false, running=false;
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
function ready(file){
  activeFile=file;
  el('install').hidden=true;
  el('choose').className='alt';
  el('choose').textContent='Choose another file';
  el('play').hidden=false;
}
async function play(file,save){
  if(!file||pending)return;
  pending=true;
  el('choose').disabled=el('play').disabled=true;
  try{
    if(typeof Engine==='undefined')throw Error('Reload this page to finish downloading the player.');
    const missing=Engine.getMissingFeatures({threads:false});
    if(missing.length)throw Error(missing.join(' · '));
    inform('Checking game file…');
    if(file.size!==86450817)throw Error('Choose Regenesis.pck from the private download on this page.');
    const buffer=await file.arrayBuffer();
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');
    if(actual!==packDigest)throw Error('This file does not match the browser build. Download a fresh copy.');
    if(save){
      try{await library(file);ready(file);}
      catch{el('remember').checked=false;}
    }
    inform('Loading game engine…');
    const engine=new Engine({
      executable:'index',canvas,canvasResizePolicy:2,
      ensureCrossOriginIsolationHeaders:false,fileSizes:{'index.wasm':39509339},
      onProgress:(done,total)=>{if(total&&done<total)inform('Loading game engine · '+Math.floor(done*100/total)+'%');},
      onExit:()=>location.reload()
    });
    await engine.init('index');
    await engine.preloadFile(buffer,'/Regenesis.pck');
    inform('Starting Regenesis…');
    el('game').hidden=false;
    await engine.start({args:['--main-pack','/Regenesis.pck']});
    running=true;
    document.body.classList.add('running');
    el('launcher').hidden=true;
    canvas.focus();
  }catch(e){
    el('game').hidden=true;
    inform('Could not start. '+(e.message||String(e)));
    el('choose').disabled=el('play').disabled=false;
    pending=false;
  }
}
el('choose').onclick=()=>el('file').click();
el('file').onchange=()=>{
  const file=el('file').files[0];
  el('file').value='';
  play(file,el('remember').checked);
};
el('play').onclick=()=>play(activeFile,false);
library().then(file=>{if(file&&!pending)ready(file);}).catch(()=>{el('remember').checked=false;});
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
el('exit').onclick=()=>{if(confirm('Return to the launcher? Unsaved progress will be lost.'))location.reload();else canvas.focus();};
el('full').hidden=!document.fullscreenEnabled;
el('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await el('game').requestFullscreen();}
  finally{canvas.focus();}
};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./service-worker.js',{scope:'./'}).catch(()=>{});
