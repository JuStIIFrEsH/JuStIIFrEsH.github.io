import {scenes,battles,inspect,latest,write} from './library.js?v=sync1';
import {connectController} from './controller.js?v=1';
const $=id=>document.getElementById(id);
let timer;
function toast(message){
  clearTimeout(timer);
  $('toast').textContent=message;
  timer=setTimeout(()=>$('toast').textContent='',3800);
}
function inputControls(e){
  const active=new Map();
  function release(id){
    if(!active.has(id))return;
    const button=active.get(id);
    active.delete(id);
    if(!Array.from(active.values()).includes(button)){
      button.classList.remove('held');
      e.gameManager.simulateInput(0,Number(button.dataset.input),0);
    }
  }
  for(const button of $('controls').querySelectorAll('button')){
    button.onpointerdown=ev=>{
      ev.preventDefault();
      if(!e.started)return;
      button.setPointerCapture(ev.pointerId);
      button.classList.add('held');
      active.set(ev.pointerId,button);
      e.gameManager.simulateInput(0,Number(button.dataset.input),1);
    };
    button.onlostpointercapture=button.onpointerup=button.onpointercancel=ev=>release(ev.pointerId);
    button.oncontextmenu=ev=>ev.preventDefault();
  }
  window.addEventListener('blur',()=>{for(const id of active.keys())release(id);});
}
function fitPicture(){
  // Safari can change the space between the controls without a window resize.
  // Give the core a 4:3 surface even when the available area is much wider.
  const {width,height}=$('screen').getBoundingClientRect();
  if(!width||!height)return;
  const pictureWidth=Math.min(width,height*4/3);
  const wide=$('wide').getAttribute('aria-pressed')==='true';
  const style=$('game').style;
  style.setProperty('--picture-width',pictureWidth+'px');
  style.setProperty('--picture-height',pictureWidth*.75+'px');
  style.setProperty('--picture-scale',String(wide?Math.min(4/3,width/pictureWidth):1));
}
function display(){
  const touch=$('stage').classList.contains('touch');
  $('controls').hidden=!touch;
  $('pad').setAttribute('aria-pressed',String(touch));
  fitPicture();
  window.EJS_emulator?.handleResize?.();
}
export async function start(chapter,profile,slots,resume,sync){
  const linked=!!profile.owner;
  $('sync').hidden=!linked;
  let lastSave=Date.now(),leaving=false;
  const chosen=resume?latest(slots):null;
  let current=chosen?.page||0,seen=current,samples=0;
  let checkpoint=chosen&&slots.battle?.page===current?slots.battle:null;
  let busy=false,ready=false,loadAfter=0;
  const emulator=()=>window.EJS_emulator;
  const focus=()=>emulator()?.elements.parent.focus();
  function place(p){
    current=seen=p;samples=0;
    $('where').textContent=scenes.get(p)||'Chapter I';
  }
  function restore(row){
    place(row.page);
    loadAfter=Date.now()+1500;
    emulator().gameManager.loadState(chapter.prepareState(row.data));
    focus();
  }
  function saveRow(page,data){return {page,data,time:Date.now()};}
  async function persist(changes){
    if(linked)$('sync').textContent='Saving…';
    await write(profile,changes);
    Object.assign(slots,changes);
    lastSave=Date.now();
    sync.send(profile);
  }
  async function watch(){
    if(leaving||busy||!ready||document.hidden||emulator().paused||Date.now()<loadAfter)return;
    busy=true;
    try{
      const data=emulator().gameManager.getState();
      const p=inspect(data);
      if(p===-1){
        if(checkpoint&&current===checkpoint.page){
          restore(checkpoint);
          toast('Party defeated. Retrying '+scenes.get(current)+'.');
        }else{
          restore({page:2,data:chapter.initial});
          toast('Returning to the start of Chapter I.');
        }
      }else if(p&&p!==current){
        if(seen!==p){seen=p;samples=1;return;}
        if(++samples<4)return;
        place(p);
        const auto=saveRow(p,data);
        const changes={auto};
        if(battles.has(p)){changes.battle=checkpoint=auto;}
        await persist(changes);
        if(changes.battle)toast('Battle checkpoint saved');
      }else if(linked&&p&&p===current&&Date.now()-lastSave>=60000){
        await persist({auto:saveRow(p,data)});
      }
    }catch{toast('Could not autosave. Check browser storage.');}
    finally{busy=false;}
  }
  $('title').hidden=true;
  $('stage').hidden=false;
  $('stage').classList.toggle('touch',matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0);
  $('player').textContent=profile.name;
  place(current);
  $('pad').onclick=()=>{$('stage').classList.toggle('touch');display();focus();};
  $('wide').onclick=()=>{
    const enabled=$('wide').getAttribute('aria-pressed')!=='true';
    $('wide').setAttribute('aria-pressed',String(enabled));
    $('wide').textContent=enabled?'Original':'Wide';
    display();focus();
  };
  $('full').hidden=!document.fullscreenEnabled;
  $('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await $('stage').requestFullscreen();}
    catch{toast('Full screen is unavailable on this device.');}
    focus();
  };
  if(window.ResizeObserver)new ResizeObserver(fitPicture).observe($('screen'));
  window.addEventListener('resize',display);
  document.addEventListener('fullscreenchange',display);
  display();
  async function snapshot(slot){
    const data=emulator().gameManager.getState();
    const p=inspect(data);
    if(p===-1)throw Error('Wait for the encounter to restart.');
    const row=saveRow(p||current||2,data);
    await persist({[slot]:row});
  }
  $('save').onclick=async()=>{
    try{
      $('save').disabled=true;
      await snapshot('manual');
      $('load').disabled=false;
      toast('Saved to '+profile.name);
    }catch{toast('Could not save. Check storage or wait for this scene to load.');}
    finally{$('save').disabled=false;focus();}
  };
  $('load').onclick=()=>{
    if(slots.manual&&confirm('Load '+profile.name+'’s manual save from '+new Date(slots.manual.time).toLocaleString()+'?')){
      restore(slots.manual);
      checkpoint=slots.battle?.page===current?slots.battle:slots.manual;
    }
    focus();
  };
  $('profiles').onclick=async()=>{
    if(leaving)return;
    leaving=true;
    if(ready){
      try{await snapshot('auto');await sync.send(profile);}
      catch{if(!confirm('Could not save the current position. Leave anyway?')){leaving=false;return;}}
    }
    location.reload();
  };
  if(linked){
    window.addEventListener('online',()=>sync.send(profile));
    setInterval(()=>{if(!document.hidden)sync.send(profile);},30000);
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){sync.send(profile);return;}
      if(!leaving&&ready&&!busy&&Date.now()>loadAfter&&current&&Date.now()-lastSave>5000)
        snapshot('auto').catch(()=>toast('Could not save the current position.'));
    });
  }
  const hide=['restart','saveState','loadState','quickSave','quickLoad','saveSavFiles','loadSavFiles','cheat','cacheManager','exitEmulation','fullscreen','screenRecord','diskButton'];
  Object.assign(window,{
    EJS_player:'#game',EJS_core:'pcsx_rearmed',EJS_gameName:'TheSecondGrave-'+profile.id,
    EJS_gameUrl:'chapter-'+profile.id+'.bin',EJS_pathtodata:'./data/',
    EJS_loadStateURL:chosen?chapter.prepareState(chosen.data):chapter.initial,EJS_startOnLoaded:false,
    EJS_Buttons:Object.fromEntries(hide.map(k=>[k,false])),
    EJS_threads:false,EJS_language:'en-US',EJS_disableAutoLang:false,
    EJS_backgroundColor:'#070910',EJS_color:'#bc9055',EJS_CacheLimit:1,
    EJS_ready:()=>{
      const e=emulator();
      // Mount the compact image directly in this session's Emscripten filesystem.
      e.downloadRom=async function(){
        this.fileName=this.config.gameUrl;
        chapter.mount(this.gameManager.FS,this.fileName);
      };
      inputControls(e);
      connectController(e,$('keys'));
      $('game').querySelector('.ejs_start_button').click();
    },
    EJS_onGameStart:()=>{
      setTimeout(()=>{
        ready=true;
        $('save').disabled=false;
        $('load').disabled=!slots.manual;
        display();focus();
        setInterval(watch,1000);
      },1100);
    }
  });
  await new Promise((ok,fail)=>{
    const script=document.createElement('script');
    script.src='./data/loader.js';
    script.onload=ok;
    script.onerror=()=>fail(Error('Could not load the player.'));
    document.head.appendChild(script);
  });
}
