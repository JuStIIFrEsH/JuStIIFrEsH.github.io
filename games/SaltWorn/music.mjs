// Keep the lobby separate from Godot's mixer, including on phones where
// changing the volume of an HTML audio element has no effect.
const button=document.getElementById('music');
const Audio=window.AudioContext||window.webkitAudioContext;
const key='jf.saltworn.menuMusic.v1';
const level=.308; // Title screen at the default Music setting (7 × .044).
let muted=false,away=false,loading=false,closed=false;
let context,gain,source,decoding=false,fadeTimer;
try{muted=localStorage.getItem(key)==='off'}catch{}
const wanted=()=>!closed&&!loading&&!muted&&!away&&!document.hidden;

function display(on){
  button.setAttribute('aria-pressed',String(on));
  button.title=on?'Mute music':'Play music';
}
function release(){
  if(!context)return;
  context.onstatechange=null;
  source?.stop();
  context.close().catch(()=>{});
  context=gain=source=null;
  decoding=false;
  display(false);
}
function ramp(value,duration){
  const now=context.currentTime,volume=gain.gain;
  const start=volume.value;
  volume.cancelScheduledValues(now);
  volume.setValueAtTime(start,now);
  volume.linearRampToValueAtTime(value,now+duration);
}
async function play(){
  const audio=context;
  if(!wanted()||audio.state!=='running'){display(false);return}
  display(true);
  if(decoding)return;
  if(source){ramp(level,.65);return}
  decoding=true;
  try{
    const response=await fetch('./dusk.mp3');
    if(!response.ok)throw Error('Music unavailable');
    const buffer=await audio.decodeAudioData(await response.arrayBuffer());
    if(audio!==context)return;
    decoding=false;
    source=audio.createBufferSource();
    source.buffer=buffer;
    source.loop=true;
    source.connect(gain);
    source.start();
    if(wanted()&&audio.state==='running')ramp(level,1.45);
  }catch{
    // Leave the player usable. A later tap can retry a failed download.
    if(audio===context)release();
  }
}
function update(){
  clearTimeout(fadeTimer);
  if(!wanted()){
    display(false);
    if(!context)return;
    if(loading&&source&&context.state==='running'&&!document.hidden&&!away){
      ramp(0,.32);
      fadeTimer=setTimeout(()=>context?.suspend().catch(()=>{}),340);
    }else{
      ramp(0,0);
      context.suspend().catch(()=>{});
    }
    return;
  }
  try{
    if(!context){
      context=new Audio();
      gain=context.createGain();
      gain.gain.value=0;
      gain.connect(context.destination);
      context.onstatechange=play;
    }
    if(context.state==='running')play();
    else context.resume().catch(()=>{}); // Some browsers wait for a gesture.
  }catch{release()}
}

function unlock(event){
  if(!wanted()||context?.state==='running'||button.contains(event.target))return;
  if(event.type==='keydown'&&(event.repeat||event.ctrlKey||event.metaKey||event.altKey||!['Enter',' '].includes(event.key)))return;
  update();
}
if(Audio){
  button.hidden=false;
  button.addEventListener('click',()=>{
    muted=button.getAttribute('aria-pressed')==='true';
    try{localStorage.setItem(key,muted?'off':'on')}catch{}
    update();
  });
  document.addEventListener('click',unlock,true);
  document.addEventListener('keydown',unlock,true);
  document.addEventListener('visibilitychange',update);
  window.addEventListener('pagehide',()=>{away=true;update()});
  window.addEventListener('pageshow',()=>{if(away){away=false;update()}});
  update();
}

export const menuMusic={
  pause(){loading=true;update()},
  resume(){loading=false;update()},
  close(){closed=true;clearTimeout(fadeTimer);release()}
};
