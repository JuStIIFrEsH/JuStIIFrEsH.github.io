import {valid,saved,onSwitch} from '../downloads/cloud.mjs?v=bloom1';
import {openSaves,journeyCount} from './saves.mjs?v=journeys1102';
const $=id=>document.getElementById(id);
// Forward the wheel once, in notch units. Browser input backends can lose
// wheel deltas, or send different magnitudes for pixel and line scrolling.
let instance,zoomDelta=0,zoomFrame=0;
function wheel(event){
  if(!instance||event.target!==$('unity')||event.ctrlKey||event.metaKey||!event.deltaY)return;
  event.stopImmediatePropagation();
  const unit=event.deltaMode===1?3:event.deltaMode===2?1:110;
  zoomDelta-=event.deltaY/unit;
  if(!zoomFrame)zoomFrame=requestAnimationFrame(()=>{
    instance.SendMessage('Bloomwild','Zoom',Math.max(-4,Math.min(4,zoomDelta)));
    zoomDelta=zoomFrame=0;
  });
}
window.addEventListener('wheel',wheel,{capture:true,passive:true});
const video=$('forest'),motion=$('motion'),progress=document.querySelector('progress');
const status=text=>$('status').textContent=text;
const owner=saved()?.user?.id;
onSwitch(owner);
// Only the tab that starts playing owns the local save queue. A suspended
// mobile tab cannot prevent a new launch or write over the new tab's saves.
const sessionKey='jf.bloomwild.playing.'+owner;
const tab=crypto.randomUUID();
let playing=false,takeover=null;
function current(){return localStorage.getItem(sessionKey)}
function ownsGame(){return playing&&current()===tab&&saved()?.user?.id===owner}
function release(){
  if(playing&&current()===tab)localStorage.removeItem(sessionKey);
  playing=false;
}
function checkTab(){
  if(playing&&!ownsGame()){
    playing=false;
    location.reload();
  }
}
addEventListener('pagehide',release);
addEventListener('storage',e=>{if(e.key===sessionKey)checkTab()});
addEventListener('visibilitychange',()=>{if(!document.hidden)checkTab()});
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
// One player survives the transition from the landing page into Unity.
const theme=$('theme'),music=$('music'),musicKey='jf.bloomwild.music';
let enabled=localStorage.getItem(musicKey)!=='off',atTitle=true,fade,master=1;
window.bloomVolume=value=>{
  master=Math.max(0,Math.min(1,value));
  if(atTitle&&enabled&&!theme.paused){
    cancelAnimationFrame(fade);
    theme.volume=.63*master;
  }
};
function musicLabel(){
  const on=enabled&&!theme.paused;
  music.setAttribute('aria-pressed',String(on));
  music.querySelector('span').textContent=on?'Mute music':'Play music';
}
function soundtrack(){
  cancelAnimationFrame(fade);
  const play=enabled&&atTitle&&!document.hidden;
  if(document.hidden||!enabled){
    theme.pause();musicLabel();return;
  }
  if(play&&theme.paused){
    theme.volume=.01*master;
    theme.play().catch(musicLabel);
  }
  const from=theme.volume,to=play?.63*master:0,start=performance.now();
  function ramp(now){
    const fraction=Math.max(0,Math.min(1,(now-start)/650));
    theme.volume=from+(to-from)*fraction;
    if(fraction<1)fade=requestAnimationFrame(ramp);
    else if(!play){theme.pause();theme.currentTime=0}
  }
  fade=requestAnimationFrame(ramp);
}
theme.onplaying=theme.onpause=musicLabel;
window.bloomTitle=action=>{
  if(action<0)return Number(enabled);
  if(action<2)atTitle=!!action;
  else{
    enabled=action===3;
    localStorage.setItem(musicKey,enabled?'on':'off');
  }
  soundtrack();
  return Number(enabled);
};
music.onclick=()=>window.bloomTitle(theme.paused?3:2);
document.addEventListener('visibilitychange',soundtrack);
addEventListener('pagehide',()=>{cancelAnimationFrame(fade);theme.pause()});
// A blocked autoplay attempt is temporary. Only explicit toggles change the preference.
function resumeTheme(event){
  if(enabled&&atTitle&&theme.paused&&!music.contains(event.target))soundtrack();
}
addEventListener('click',resumeTheme,true);
addEventListener('keydown',resumeTheme,true);
addEventListener('storage',event=>{
  if(event.key!==musicKey)return;
  enabled=event.newValue!=='off';
  soundtrack();
});
soundtrack();
let syncTimer;
function notify(text){
  clearTimeout(syncTimer);$('sync').textContent=text;
  if(text==='Cloud saved')syncTimer=setTimeout(()=>$('sync').textContent='',3500);
}
const endpoint='https://bloomwild-downloads.cigarwatcher.workers.dev/';
const bytes=n=>(n/1e6).toFixed(1)+' MB';
async function gameFile({size,hash},progress,windows=false){
  if(!/^[a-f0-9]{64}$/.test(hash)||!Number.isSafeInteger(size)||size<=0)throw Error('Invalid release');
  const url=endpoint+(windows?'windows-v1/'+hash+'.msi':'web-v1/'+hash+'.gz');
  const cache=windows?null:await window.caches?.open('jf.bloomwild.build.v1').catch(()=>null);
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
const windows=$('windows');
async function installerInfo(){
  const response=await fetch('windows.json?v=journeys1102',{cache:'no-cache'});
  if(!response.ok)throw Error('Installer unavailable');
  const info=await response.json();
  $('installerSize').textContent='64-bit MSI · '+bytes(info.size);
  return info;
}
installerInfo().catch(()=>{}); // Browser play remains independent of Windows releases.
windows.onclick=async()=>{
  if(!owner||!$('intro').hidden){$('windowsInfo').showModal();return;}
  windows.disabled=$('play').disabled=true;
  progress.value=0;progress.hidden=false;
  status('Preparing installer…');
  try{
    const info=await installerInfo();
    let loaded=0;
    const file=await gameFile(info,n=>{
      loaded+=n;progress.value=loaded/info.size;
      status(loaded===info.size?'Verifying installer…':'Downloading · '+bytes(loaded)+' / '+bytes(info.size));
    },true);
    if(saved()?.user?.id!==owner)throw Error('Account changed');
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);link.download='BloomwildSetup.msi';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    status('Open BloomwildSetup.msi from your downloads to install.');
  }catch(e){
    status(e.status===401?'Sign in again to download.':'Installer download failed. Check your connection and try again.');
  }finally{
    progress.hidden=true;progress.value=0;
    windows.disabled=$('play').disabled=false;
  }
};
async function launch(){
  const build=await (await fetch('build.json?v=journeys1102',{cache:'no-cache'})).json();
  const total=Object.values(build).reduce((sum,p)=>sum+p.size,0);
  let loaded=0;
  progress.hidden=false;
  // Preserve the phone's high-density display without allocating an unbounded
  // frame buffer on tablets. Use screen dimensions so rotation keeps the scale.
  const touchScreen=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches;
  const pixels=Math.max(innerWidth*innerHeight,screen.width*screen.height);
  const scale=touchScreen?Math.max(1,Math.min(devicePixelRatio||1,3,Math.sqrt(2200000/pixels))):1;
  const config={companyName:'Glade',productName:'Bloomwild',productVersion:'1.10.2',devicePixelRatio:scale,autoSyncPersistentDataPath:true,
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
    script.src='unity.js?v=journeys1102';document.head.append(script);
  });
  if(!ownsGame())return;
  window.bloomSaves=await openSaves(owner,notify,ownsGame);
  const player=$('player'),canvas=$('unity');
  player.style.visibility='hidden';player.hidden=false;
  canvas.width=Math.round(canvas.clientWidth*scale);canvas.height=Math.round(canvas.clientHeight*scale);
  try{
    instance=await window.createUnityInstance(canvas,config,n=>progress.value=.76+.24*n);

  }finally{urls.forEach(url=>URL.revokeObjectURL(url))}
  video.pause();$('title').hidden=true;document.body.style.overflow='hidden';
  player.style.visibility='visible';canvas.focus();
}
async function prepare(){
  status('Checking your game account…');
  const count=await journeyCount(owner);
  $('summary').textContent=count?count+' of 8 journeys started':'Eight spirits · One save each';
  const sizeLabel=$('browserSize');
  fetch('build.json?v=journeys1102',{cache:'no-cache'}).then(r=>r.json()).then(build=>{
    const total=Object.values(build).reduce((sum,p)=>sum+p.size,0);
    sizeLabel.textContent=bytes(total)+' first download';
  }).catch(()=>{});
  $('intro').hidden=true;$('member').hidden=false;
  $('windowsInfo').close();
  status('');
  $('play').disabled=false;
  $('play').onclick=async()=>{
    const other=current();
    if(other&&other!==tab&&other!==takeover){
      takeover=other;
      $('play').textContent='Play in this tab';
      status('A previous session was found. Continue here from the last save?');
      return;
    }
    windows.disabled=$('play').disabled=true;
    try{
      localStorage.setItem(sessionKey,tab);playing=true;
      if(!window.WebAssembly||!document.createElement('canvas').getContext('webgl2'))throw Error('Enable WebGL 2 to play.');
      await launch();
    }catch(e){
      release();
      console.error(e);$('player').hidden=true;
      status('Could not load the game. Check your connection and enable WebGL 2, then retry.');
      windows.disabled=$('play').disabled=false;
    }
  };
}
if(owner)prepare().catch(e=>{
  $('intro').hidden=false;$('member').hidden=true;
  status(e.status===401?'Please sign in again.':'Could not load your saves. Reload to retry.');
});
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
