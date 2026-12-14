import {loadGame,loadError} from './install.mjs?v=1';
import {request,member,saved,remember,forget,valid} from './cloud.mjs?v=1';
const $=id=>document.getElementById(id);
const next=new URLSearchParams(location.search).get('next');
const status=text=>{ $('status').textContent=text; };
let invitation=new URLSearchParams(location.hash.slice(1)).get('invite');
if(location.hash)history.replaceState(null,'',location.pathname);
let session,controller,signup=false;
const links=[...document.querySelectorAll('a.play')];
async function prepareLibrary(){
  if(controller||!session)return;
  const uid=session.user.id;
  const {signal}=controller=new AbortController();
  $('retryFiles').hidden=true;
  let failed=false;
  for(const i of [0,1])$('state'+i).textContent='Waiting…';
  for(const i of [0,1]){
    const note=text=>{if(!signal.aborted)$('state'+i).textContent=text;};
    // Finish an in-flight download before leaving for that same player.
    const link=links[i];
    let launch=false;
    link.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      launch=true;
      link.textContent='Opening…';
    };
    try{
      await loadGame(i,uid,note,signal);
      if(launch&&!signal.aborted)return location.assign(link.href);
    }
    catch(e){
      if(signal.aborted)return;
      if([401,403].includes(e.status))return signOut(loadError(e));
      note(loadError(e));
      failed=true;
    }finally{
      if(!signal.aborted){link.onclick=null;link.textContent='Play ↗';}
    }
  }
  if(!signal.aborted){controller=null;$('retryFiles').hidden=!failed;}
}
$('retryFiles').onclick=prepareLibrary;
function stop(){
  controller?.abort();
  for(const link of links){link.onclick=null;link.textContent='Play ↗';}
  controller=null;
}
function showLibrary(){
  $('password').value=$('email').value='';
  if(next==='tsg')return location.replace('../TheSecondGrave/');
  if(next==='mmxr')return location.replace('../MMXR/');
  $('heading').textContent='Your games';
  $('login').hidden=true;
  $('library').hidden=false;
  $('identity').textContent=session.user.email;
  status('');
  prepareLibrary();
}
function loginForm(message=''){
  resetBackups();
  $('heading').textContent=signup?'Create account':'Sign in';
  $('library').hidden=true;
  $('login').hidden=false;
  $('password').value='';
  $('emailLabel').hidden=$('email').disabled=!!invitation;
  const creating=invitation||signup;
  $('instructions').textContent=invitation?'Set a password with at least 12 characters.':signup?
    'Use your email and a password of at least 12 characters. You can play immediately.':
    'Load your games and sync your saves across devices.';
  $('passwordLabel').textContent=creating?'New password':'Password';
  $('password').autocomplete=creating?'new-password':'current-password';
  $('password').minLength=creating?12:1;
  $('submit').textContent=invitation?'Set password':signup?'Create account':'Sign in';
  $('switch').hidden=!!invitation;
  $('switch').textContent=signup?'Already have an account? Sign in':'Create an account';
  status(message);
}
function signOut(message=''){
  stop();
  signup=false;
  const token=saved()?.user.id===session?.user.id?saved()?.access_token:session?.access_token;
  forget(session?.user.id);
  session=null;
  $('email').value='';
  loginForm(message);
  if(token)request('/auth/v1/logout?scope=local',{token,method:'POST'}).catch(()=>{});
}
$('logout').onclick=()=>signOut();
window.addEventListener('pagehide',()=>{stop();session=null;loginForm();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('storage',()=>{if(!invitation&&saved()?.user.id!==session?.user.id)location.reload();});
$('switch').onclick=()=>{signup=!signup;loginForm();};
$('login').onsubmit=async e=>{
  e.preventDefault();
  const password=$('password').value;
  $('submit').disabled=$('switch').disabled=true;
  status(signup?'Creating account…':'Checking access…');
  try{
    if(!session){
      const result=invitation?
        await request('/auth/v1/verify',{method:'POST',body:{type:'invite',token_hash:invitation}}):
        await request(signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password',{method:'POST',body:{email:$('email').value.trim(),password}});
      session=await result.json();
    }
    const token=session.access_token;
    if(signup&&!token){
      session=null;signup=false;
      return loginForm('Check your email for a confirmation link, then sign in.');
    }
    if(!token||!await member(token)){
      invitation=null;
      return signOut('This account does not have game access.');
    }
    if(invitation){
      await request('/auth/v1/user',{token,method:'PUT',body:{password}});
      invitation=null;
    }
    remember(session);
    showLibrary();
  }catch(error){
    if(!invitation)session=null;
    if(error.status===429)status('Too many attempts. Wait a few minutes and try again.');
    else if(invitation&&session)status('Could not set that password. Try a different password.');
    else if(!error.status||error.status>=500)status('Could not reach the games service. Try again.');
    else if(invitation){
      invitation=null;
      loginForm('This link is no longer valid. Sign in or create an account.');
    }else if(signup)status('Could not create that account. Try a different password or sign in if you already have one.');
    else loginForm('Check your email and password or create an account.');
  }finally{ $('submit').disabled=$('switch').disabled=false; }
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
