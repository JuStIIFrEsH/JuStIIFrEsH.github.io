import {games,verifiedFile} from './files.mjs';
const $ = id=>document.getElementById(id);
import {request,member,saved,remember,forget,valid} from './cloud.mjs?v=1';
const next=new URLSearchParams(location.search).get('next');
const status = text=>{ $('status').textContent=text; };
const transfer = text=>{ $('transfer').textContent=text; };
const buttons = [...document.querySelectorAll('button[data-id]')];
let invitation=new URLSearchParams(location.hash.slice(1)).get('invite');
if (location.hash) history.replaceState(null,'',location.pathname);
let session, controller, objectURL;

function clearFile(){
  if(objectURL) URL.revokeObjectURL(objectURL);
  objectURL=null;
  $('save').removeAttribute('href');
  $('save').hidden=true;
}
function showLibrary(redirect=false){
  $('password').value=$('email').value='';
  $('login').hidden=true;
  $('library').hidden=false;
  $('identity').textContent=session.user.email;
  status('');
  if(redirect&&next==='tsg')location.replace('../TheSecondGrave/');
  if(redirect&&next==='mmxr')location.replace('../MMXR/');
}
function loginForm(message=''){
  resetBackups();
  transfer('');
  $('library').hidden=true;
  $('login').hidden=false;
  $('password').value='';
  $('emailLabel').hidden=!!invitation;
  $('email').disabled=!!invitation;
  $('instructions').textContent=invitation?'Choose a password with at least 12 characters to accept your invitation.':'Sign in with the email address you used to accept your invitation.';
  $('passwordLabel').textContent=invitation?'New password':'Password';
  $('password').autocomplete=invitation?'new-password':'current-password';
  $('password').minLength=invitation?12:1;
  $('submit').textContent=invitation?'Accept invitation':'Sign in';
  status(message);
}
function signOut(message=''){
  controller?.abort();
  const token=session?.access_token;
  forget(session?.user.id);
  session=null;
  clearFile();
  $('email').value='';
  loginForm(message);
  if(token)request('/auth/v1/logout?scope=local',{token,method:'POST'}).catch(()=>{});
}
$('logout').onclick=()=>signOut();
window.addEventListener('pagehide',()=>{controller?.abort();session=null;clearFile();loginForm();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('storage',()=>{if(!invitation&&saved()?.user.id!==session?.user.id)location.reload();});
$('login').onsubmit=async e=>{
  e.preventDefault();
  const password=$('password').value;
  $('submit').disabled=true;
  status('Checking access…');
  try{
    if(!session){
      const result=invitation?
        await request('/auth/v1/verify',{method:'POST',body:{type:'invite',token_hash:invitation}}):
        await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:$('email').value.trim(),password}});
      session=await result.json();
    }
    const token=session.access_token;
    if(!token||!await member(token)){
      invitation=null;
      return signOut('This account does not have download access.');
    }
    if(invitation){
      await request('/auth/v1/user',{token,method:'PUT',body:{password}});
      invitation=null;
    }
    remember(session);
    showLibrary(true);
  }catch(error){
    if(error.status===429)status('Too many attempts. Wait a few minutes and try again.');
    else if(invitation&&session)status('Could not set that password. Try a different password.');
    else if(!error.status||error.status>=500)status('Could not reach the download service. Try again.');
    else if(invitation){
      invitation=null;
      loginForm('This invitation has expired or was already used. Sign in or ask for a new link.');
    }else signOut('Check your email and password, or open your invitation link first.');
  }finally{ $('submit').disabled=false; }
};
for(const button of buttons)button.onclick=async()=>{
  if(!session||controller)return;
  const game=games[Number(button.dataset.id)];
  const uid=session.user.id;
  const {signal}=controller=new AbortController();
  clearFile();
  buttons.forEach(b=>b.disabled=true);
  transfer('Preparing '+game.name+'…');
  try{
    const token=(await valid(uid)).access_token;
    const file=await verifiedFile(game,async path=>{
      const r=await request('/storage/v1/object/authenticated/game-downloads/'+path,{token,signal});
      return r.arrayBuffer();
    },p=>{if(!signal.aborted)transfer(p===100?'Verifying file…':'Preparing file · '+p+'%');});
    if(signal.aborted)return;
    const save=$('save');
    save.href=objectURL=URL.createObjectURL(file);
    save.download=game.name;
    save.textContent='Save '+game.name;
    save.hidden=false;
    save.click();
    transfer('If the download didn’t start, select Save below.');
  }catch(error){
    if(signal.aborted)return;
    if([400,401,403,404].includes(error.status))signOut('Access unavailable. Sign in again or contact the host.');
    else transfer('Could not download the complete file. Check your connection and try again.');
  }finally{controller=null;buttons.forEach(b=>b.disabled=false);}
};
const saves='/storage/v1/object/';
let rows,backupURL,job;
function clearBackup(){
  if(backupURL)URL.revokeObjectURL(backupURL);
  backupURL=null;
  $('backupLink').removeAttribute('href');
  $('backupLink').hidden=true;
}
function resetBackups(){
  job?.abort();
  job=null;
  rows=null;
  clearBackup();
  $('slots').replaceChildren();
  $('backups').open=false;
  $('result').textContent='';
  $('picker').value='';
}
function enable(){
  $('slots').disabled=$('upload').disabled=!!job||!rows;
  $('restore').disabled=$('remove').disabled=!!job||!rows?.has($('slots').value);
}
async function backup(action,file){
  if(job||!session)return;
  const slot=$('slots').value;
  const stored=rows?.get(slot);
  if(action!=='list'&&!/^[1-5]$/.test(slot))return;
  if(file&&(!/\.(tsgsave|wwsave)$/i.test(file.name)||file.size<28||file.size>18000000)){
    $('result').textContent='Select a save exported from The Second Grave.';
    return;
  }
  if(stored&&['upload','remove'].includes(action)&&
    !confirm((file?'Replace':'Delete')+' the backup in slot '+slot+'? Your local saves will stay on this device.'))return;
  const uid=session.user.id;
  const path=uid+'/'+slot+'.tsgsave';
  const {signal}=job=new AbortController();
  const ask=async(part,opts={})=>request(saves+part,{...opts,signal,token:(await valid(uid)).access_token});
  const note=t=>{$('result').textContent=t;};
  enable();
  clearBackup();
  note('Working…');
  try{
    if(action==='restore'){
      const blob=await (await ask('authenticated/game-saves/'+path)).blob();
      if(signal.aborted)return;
      const a=$('backupLink');
      a.href=backupURL=URL.createObjectURL(blob);
      a.download='TheSecondGrave-slot-'+slot+'.tsgsave';
      a.hidden=false;
      a.click();
      note('Choose Import save in the game to open this file.');
      return;
    }
    if(action==='upload')await ask('game-saves/'+path,{method:'POST',file,replace:!!stored});
    if(action==='remove')await ask('game-saves',{method:'DELETE',body:{prefixes:[path]}});
    if(signal.aborted)return;
    const items=await (await ask('list/game-saves',{method:'POST',body:{prefix:uid+'/',limit:5}})).json();
    if(signal.aborted)return;
    rows=new Map(items.map(item=>[item.name.split('.')[0],item]));
    $('slots').replaceChildren();
    for(const key of ['1','2','3','4','5']){
      const row=rows.get(key);
      const label=row?new Date(row.updated_at).toLocaleString():'Empty';
      $('slots').add(new Option('Slot '+key+' · '+label,key));
    }
    $('slots').value=slot||'1';
    note(action==='list'?'':action==='upload'?'Backup saved.':'Backup deleted.');
  }catch(e){
    if(signal.aborted)return;
    if(e.status===401)return signOut('Your session expired. Sign in again.');
    rows=null;
    note('Could not finish. Close and reopen Save backups to refresh.');
  }finally{if(!signal.aborted){job=null;enable();}}
}
$('backups').ontoggle=()=>{if($('backups').open)backup('list');};
$('slots').onchange=()=>{clearBackup();$('result').textContent='';enable();};
$('upload').onclick=()=>$('picker').click();
$('picker').onchange=()=>{
  const file=$('picker').files[0];
  $('picker').value='';
  if(file)backup('upload',file);
};
$('restore').onclick=()=>backup('restore');
$('remove').onclick=()=>backup('remove');
async function init(){
  const prior=saved();
  if(!prior||invitation)return loginForm();
  try{
    session=await valid(prior.user.id);
    if(!await member(session.access_token))return signOut('This account no longer has access.');
    showLibrary();
  }catch(e){
    session=null;
    if(e.status===401)forget(prior.user.id);
    loginForm('Could not restore your session. Sign in again or check your connection.');
  }
}
await init();
