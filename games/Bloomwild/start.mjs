import {valid,saved,member,onSwitch} from '../downloads/cloud.mjs?v=bloom1';
import {openSaves} from './saves.mjs';
const $=id=>document.getElementById(id);
const video=$('forest'),motion=$('motion'),progress=document.querySelector('progress');
const status=text=>$('status').textContent=text;
const owner=saved()?.user?.id;
onSwitch(owner);
function animate(on){
  if(on){
    if(!video.src)video.src='wood.mp4';
    video.play().catch(()=>animate(false));
  }else video.pause();
  motion.setAttribute('aria-label',on?'Pause forest animation':'Play forest animation');
  motion.querySelector('path').setAttribute('d',on?'M8 5v14M16 5v14':'M7 5l11 7-11 7z');
}
motion.onclick=()=>animate(video.paused);
animate(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData);
$('info').onclick=()=>$('guide').showModal();
let syncTimer;
function notify(text){
  clearTimeout(syncTimer);$('sync').textContent=text;
  if(text==='Cloud saved')syncTimer=setTimeout(()=>$('sync').textContent='',3500);
}
const endpoint='https://bloomwild-downloads.cigarwatcher.workers.dev/web-v1/';
const bytes=n=>(n/1e6).toFixed(1)+' MB';
async function gameFile({size,hash},progress){
  const url=endpoint+hash+'.gz';
  const cache=await window.caches?.open('jf.bloomwild.build.v1').catch(()=>null);
  const verified=async file=>{
    if(!file||file.size!==size)return false;
    const sum=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    return Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('')===hash;
  };
  const hit=await cache?.match(url);
  let file=await hit?.blob();
  if(await verified(file)){progress(size);return file}
  const session=await valid(owner);
  const response=await fetch(url,{headers:{Authorization:'Bearer '+session.access_token},credentials:'omit',redirect:'error'});
  if(!response.ok)throw Error('Download unavailable ('+response.status+')');
  const reader=response.body.getReader(),parts=[];
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    parts.push(value);progress(value.byteLength);
  }
  file=new Blob(parts);
  if(!await verified(file))throw Error('Incomplete game download');
  await cache?.put(url,new Response(file)).catch(()=>{});
  return file;
}
async function launch(){
  const build=await (await fetch('build.json',{cache:'no-cache'})).json();
  const total=Object.values(build).reduce((sum,p)=>sum+p.size,0);
  let loaded=0;
  progress.hidden=false;
  const config={companyName:'Glade',productName:'Bloomwild',productVersion:'1.0',devicePixelRatio:1,autoSyncPersistentDataPath:true,
    streamingAssetsUrl:'StreamingAssets',showBanner:(msg,type)=>{if(type==='error')status('Unity could not start on this browser.')}};
  const urls=[];
  for(const [key,part] of Object.entries(build)){
    const file=await gameFile(part,n=>{
      loaded+=n;progress.value=loaded/total*.76;
      status('Preparing game · '+bytes(loaded)+' / '+bytes(total));
    });
    const mime={codeUrl:'application/wasm',frameworkUrl:'text/javascript',dataUrl:'application/octet-stream'}[key];
    const blob=await new Response(file.stream().pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':mime}}).blob();
    config[key]=URL.createObjectURL(blob);
    urls.push(config[key]);
  }
  if(saved()?.user?.id!==owner)throw Error('Account changed');
  status('Entering the Petal Wood…');
  await new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.onload=resolve;script.onerror=reject;
    script.src='unity.js';document.head.append(script);
  });
  const player=$('player'),canvas=$('unity');
  player.style.visibility='hidden';player.hidden=false;
  canvas.width=innerWidth;canvas.height=innerHeight;
  try{
    await window.createUnityInstance(canvas,config,n=>progress.value=.76+.24*n);
  }finally{urls.forEach(url=>URL.revokeObjectURL(url))}
  video.pause();$('title').hidden=true;document.body.style.overflow='hidden';
  player.style.visibility='visible';canvas.focus();
}
async function prepare(){
  status('Checking your game account…');
  const session=await valid(owner);
  if(!await member(session.access_token)){status('Sign in with a game library account.');return}
  $('intro').hidden=true;$('member').hidden=false;$('play').disabled=true;
  status('Checking cloud saves…');
  window.bloomSaves=await openSaves(owner,notify);
  const count=window.bloomSaves.summary();
  const build=await (await fetch('build.json',{cache:'no-cache'})).json();
  const total=Object.values(build).reduce((sum,p)=>sum+p.size,0);
  $('summary').textContent=(count?count+' of 8 journeys started':'Eight spirits · One save each')+' · '+bytes(total)+' first download';
  status('');
  $('play').disabled=false;
  $('play').onclick=async()=>{
    $('play').disabled=true;
    try{
      if(!window.WebAssembly||!document.createElement('canvas').getContext('webgl2'))throw Error('Enable WebGL 2 to play.');
      await launch();
    }catch(e){
      console.error(e);$('player').hidden=true;
      status('Could not load the game. Check your connection and enable WebGL 2, then retry.');
      $('play').disabled=false;
    }
  };
}
if(owner){
  const start=async lock=>{
    if(!lock){status('Bloomwild is already open in another tab. Close it and refresh.');return}
    try{await prepare()}catch(e){
      $('intro').hidden=false;$('member').hidden=true;
      status(e.status===401?'Please sign in again.':'Could not load your saves. Reload to retry.');
      return;
    }
    await new Promise(resolve=>addEventListener('pagehide',resolve,{once:true}));
  };
  if(navigator.locks)navigator.locks.request('jf.bloomwild.'+owner,{ifAvailable:true},start);
  else start(true);
}
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
