import {openLibrary,profiles,readSlots,latest,scenes,create,legacy,remember,deviceKey} from './library.js';
import {openGame,readBackup,makeBackup,getChapter} from './edition.js?v=dialogue1';
import {start} from './play.js?v=dialogue1';
const $=id=>document.getElementById(id);
const show=message=>{$('notice').textContent=message;};
let game,key,selected,old,starting=false;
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
  const all=await profiles();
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
  $('continue').hidden=!profile.page;
  $('export').hidden=!profile.page;
  $('newgame').className=profile.page?'secondary':'primary';
}
async function enter(){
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
  if(starting||!selected)return;
  if(!resume&&selected.page&&!confirm('Start over for '+selected.name+'? This replaces its automatic checkpoint. Your manual save stays available.'))return;
  starting=true;
  view('loading');
  $('detail').textContent='Preparing the chapter…';
  try{
    const slots=await readSlots(selected.id);
    if(resume&&!latest(slots))throw Error('No save found. Return to profiles and start a new game.');
    const chapter=await getChapter(game,(n,count)=>{
      $('progress').value=Math.round(90*n/count);
      $('detail').textContent='Opening chapter files · '+n+' of '+count;
    });
    $('progress').value=100;
    $('detail').textContent='Starting the game…';
    await start(chapter,selected,slots,resume);
  }catch(error){
    $('title').hidden=false;$('stage').hidden=true;
    show(error.message||'Could not start. Check your connection and reload.');
  }
}
async function copy(name,slots){
  const p=await create(name,slots);
  await list(p.id);
  show('Copied into '+p.name+'. Your other profiles are unchanged.');
}
$('installer').onchange=async()=>{
  const file=$('installer').files[0];if(!file)return;
  $('installer').value='';
  $('unlock').disabled=true;
  try{await install(file,$('remember').checked);}
  catch(error){show(error.message||'Could not open the game. Check browser storage.');}
  finally{$('unlock').disabled=false;}
};
$('unlock').onclick=()=>$('installer').click();
$('lock').onclick=async()=>{await remember(null);location.reload();};
$('create').onsubmit=async e=>{
  e.preventDefault();
  const submit=$('create').querySelector('button');submit.disabled=true;
  try{const p=await create($('name').value);await list(p.id);show('');$('newgame').focus();}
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
  if(starting)return;
  const pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);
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
  }
  requestAnimationFrame(navigate);
}
export async function init(){
  if(!window.DecompressionStream||!window.CompressionStream){show('Please use an up-to-date browser with compression support.');return;}
  await openLibrary();
  view('locked');
  $('unlock').disabled=false;
  const saved=await deviceKey();
  if(saved){
    try{await install(saved,false);}
    catch{show('Choose the current chapter file to continue. Your profile saves are still here.');}
  }
  requestAnimationFrame(navigate);
}
