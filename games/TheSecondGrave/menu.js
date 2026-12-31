import {openLibrary,profiles,readSlots,latest,scenes,create,legacy,remember,deviceKey,write} from './library.js?v=sync1';
import {loadGame,loadError,forgetGame} from '../downloads/install.mjs?v=1';
import {account,progress} from './sync.js?v=2';
import {openGame,readBackup,makeBackup,getChapter} from './edition.js?v=dialogue2';
import {start} from './play.js?v=fit1';
import {activePad} from './controller.js?v=1';
const $=id=>document.getElementById(id);
const show=message=>{$('notice').textContent=message;};
const user=account();
if(user){
  $('account').title='Signed in as '+user.email;
  $('account').href='../downloads/';
}
let game,key,selected,old,sync,starting=false,refreshing=false;
function status(text){
  $('cloud').textContent=$('sync').textContent=text;
}
function view(id){
  for(const panel of ['locked','picker','loading'])$(panel).hidden=id!==panel;
  $('lock').hidden=id!=='picker'||!key;
  show('');
}
function edit(enabled,cancel=true){
  $('create').hidden=!enabled;
  $('actions').hidden=enabled;
  $('cancel').hidden=!cancel;
  $('heading').textContent=enabled?'Create a profile':'Choose a profile';
  $('name').value='';
  if(enabled&&cancel)$('name').focus();
}
async function list(wanted){
  const all=await profiles(user?.id);
  $('list').replaceChildren();
  selected=all.find(p=>p.id===wanted)||all[0];
  for(const profile of all){
    const btn=document.createElement('button');
    btn.className='profile';
    btn.dataset.profile=profile.id;
    const icon=document.createElement('span');
    icon.className='bust';icon.setAttribute('aria-hidden','true');icon.textContent=Array.from(profile.name)[0].toUpperCase();
    const text=document.createElement('span');
    const name=document.createElement('strong');
    const info=document.createElement('small');
    name.textContent=profile.name;
    info.textContent=profile.page?scenes.get(profile.page)+' · '+new Date(profile.time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'No saves yet';
    info.textContent+=' · '+(profile.owner?(profile.pending?'Sync pending':'Cloud'):'Local');
    text.append(name,info);btn.append(icon,text);
    btn.onclick=()=>{select(profile);show('');};
    $('list').append(btn);
  }
  if(selected)select(selected);else edit(true,false);
}
function select(profile){
  selected=profile;
  for(const btn of $('list').children)btn.setAttribute('aria-pressed',String(profile.id===btn.dataset.profile));
  edit(false);
  $('link').hidden=!user||!!profile.owner;
  $('continue').hidden=!profile.page;
  $('export').hidden=!profile.page;
  $('newgame').className=profile.page?'secondary':'primary';
}
async function enter(){
  sync=progress(key,user,status);
  if(user){
    $('help').textContent='New profiles sync automatically. For an existing local profile, select it and enable cloud saves once.';
    show('Checking cloud saves…');
    await sync.reconcile();
  }
  old=await legacy();
  $('legacy').hidden=!old;
  await list();
  view('picker');
}
async function install(file,persist){
  game=await openGame(file);
  key=game.key;
  if(persist)await remember(file);
  await enter();
}
async function launch(resume){
  if(starting||refreshing||!selected)return;
  if(!resume&&selected.page&&!confirm('Start over for '+selected.name+'? This replaces its automatic checkpoint. Your manual save stays available.'))return;
  starting=true;
  view('loading');
  $('detail').textContent='Preparing the chapter…';
  try{
    if(!await sync.reserve(selected.id)){
      starting=false;view('picker');show('This profile is playing in another tab. Close that game first.');return;
    }
    if(selected.owner){
      $('detail').textContent='Checking for newer saves…';
      const warning=await sync.reconcile();
      const fresh=(await profiles(user.id)).find(p=>p.id===selected.id);
      if(!fresh||warning.includes('Both devices')||(!resume&&fresh.page&&!selected.page)){
        sync.unlock();starting=false;await list(selected.id);view('picker');show(warning||'Your saves changed. Choose a profile.');return;
      }
      selected=fresh;
    }
    const slots=await readSlots(selected.id);
    if(resume&&!latest(slots))throw Error('No save found. Return to profiles and start a new game.');
    const chapter=await getChapter(game,(n,count)=>{
      $('progress').value=Math.round(90*n/count);
      $('detail').textContent='Opening chapter files · '+n+' of '+count;
    });
    $('progress').value=100;
    $('detail').textContent='Starting the game…';
    if(!selected.owner&&!(await profiles(user?.id)).some(p=>p.id===selected.id&&!p.owner))throw Error('Profile changed. Return to profiles to refresh.');
    await start(chapter,selected,slots,resume,sync);
  }catch(error){
    sync.unlock();$('title').hidden=false;$('stage').hidden=true;
    show(error.message||'Could not start. Check your connection and reload.');
  }
}
async function copy(name,slots){
  const p=await create(name,slots,user?.id);
  await sync.send(p);
  await list(p.id);
  show('Copied into '+p.name+'. Your other profiles are unchanged.');
}
$('link').onclick=async()=>{
  const p=selected;
  if(!user||!p||p.owner||refreshing||starting)return;
  if(!confirm('Link '+p.name+' to '+user.email+'? It will sync on your devices and be hidden when signed out.'))return;
  refreshing=true;
  $('link').disabled=true;
  try{
    if(!await sync.reserve(p.id)){show('Close the other tab playing this profile first.');return;}
    await write(p,await readSlots(p.id),{owner:user.id});
    await sync.send(p);
    await list(p.id);
  }catch{show('Could not link this profile. Reload and try again.');}
  finally{sync.unlock();refreshing=false;$('link').disabled=false;}
};
async function refresh(){
  if(!user||!sync||starting||refreshing||$('picker').hidden||!$('create').hidden)return;
  refreshing=true;
  try{await sync.reconcile();if($('create').hidden)await list(selected?.id);}
  finally{refreshing=false;}
}
window.addEventListener('online',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
$('installer').onchange=async()=>{
  const file=$('installer').files[0];if(!file)return;
  $('installer').value='';
  $('unlock').disabled=true;
  try{await install(file,$('remember').checked);}
  catch(error){show(error.message||'Could not open the game. Check browser storage.');}
  finally{$('unlock').disabled=false;}
};
$('unlock').onclick=()=>$('installer').click();
$('lock').onclick=async()=>{await remember(null);await forgetGame(0);location.replace('../');};
$('create').onsubmit=async e=>{
  e.preventDefault();
  const submit=$('create').querySelector('button');submit.disabled=true;
  try{const p=await create($('name').value,{},user?.id);await list(p.id);show('');$('newgame').focus();}
  catch(error){show(error.message);}
  finally{submit.disabled=false;}
};
$('add').onclick=()=>{edit(true);show('');};
$('cancel').onclick=()=>{select(selected);show('');};
$('import').onclick=()=>$('backup').click();
$('backup').onchange=async()=>{
  const file=$('backup').files[0];if(!file)return;
  $('backup').value='';
  try{
    const {name,slots}=await readBackup(key,file);
    await copy(name,slots);
  }catch{show('Could not import. Choose a save exported by The Second Grave and check available storage.');}
};
$('legacy').onclick=()=>copy('Local player',old).catch(()=>show('Could not copy the save. Check browser storage.'));
$('export').onclick=async()=>{
  const profile=selected;
  try{
    show('Preparing your backup…');
    const file=await makeBackup(key,profile,await readSlots(profile.id));
    const a=document.createElement('a');
    a.href=URL.createObjectURL(file);
    a.download='TheSecondGrave-'+profile.name.replace(/[^A-Za-z0-9_-]/g,'_')+'-'+new Date().toISOString().slice(0,10)+'.tsgsave';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    show('Backup ready. Use Import save on the other device.');
  }catch{show('Could not export this profile. Try again in a current browser.');}
};
$('newgame').onclick=()=>launch(false);
$('continue').onclick=()=>launch(true);
$('retry').onclick=()=>location.reload();
function navigate(){
  if(!$('stage').hidden)return;
  const pad=activePad();
  if(pad&&!$('picker').hidden&&$('create').hidden){
    const previous=navigate.held;
    const dir=(pad.buttons[13]?.pressed||pad.axes[1]>.55)?1:(pad.buttons[12]?.pressed||pad.axes[1]<-.55)?-1:0;
    const press=pad.buttons[0]?.pressed||pad.buttons[1]?.pressed||pad.buttons[9]?.pressed;
    if(!previous&&dir){
      const options=[...$('list').children,$('continue'),$('newgame')].filter(o=>!o.hidden);
      const i=options.indexOf(document.activeElement);
      options[(i+dir+options.length)%options.length].focus();
    }else if(!previous&&press){
      const target=document.activeElement;
      if(target.closest('#list')){target.click();$(selected.page?'continue':'newgame').focus();}
      else $(target===$('newgame')||!selected.page?'newgame':'continue').click();
    }
    navigate.held=press||dir;
  }else if(!pad)navigate.held=false;
  requestAnimationFrame(navigate);
}
export async function init(){
  if(!window.DecompressionStream||!window.CompressionStream){show('Please use an up-to-date browser with compression support.');return;}
  await openLibrary();
  view('locked');
  if(user){
    $('signin').textContent='Account & games';
    $('signin').href='../downloads/';
    $('installNote').textContent='Preparing Chapter I…';
    $('again').onclick=async()=>{
      $('again').hidden=true;
      $('unlock').disabled=true;
      try{
        const file=await loadGame(0,user.id,show,new AbortController().signal);
        await install(file,false);
      }catch(e){
        $('installNote').textContent='Your local profiles are still here.';
        $('again').hidden=false;
        show(loadError(e));
      }finally{$('unlock').disabled=false;}
    };
    await $('again').onclick();
  }else{
    $('unlock').disabled=false;
    const saved=await deviceKey();
    if(saved){
      try{await install(saved,false);}
      catch{show('Choose the current chapter file to continue. Your profile saves are still here.');}
    }
  }
  requestAnimationFrame(navigate);
}
