import {games,verifiedFile} from './files.mjs';
const $ = id=>document.getElementById(id);
const origin='https://vvugwxzzguyrtkyzrreu.supabase.co';
const publicKey='sb_publishable_Ei3MOkuKmjNLpmCFb-Fozw_s_Vi4rmH';
const status = text=>{ $('status').textContent=text; };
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
async function request(path,{token,method='GET',body,signal}={}){
  const headers={apikey:publicKey};
  if(token)headers.Authorization='Bearer '+token;
  if(body)headers['Content-Type']='application/json';
  const r=await fetch(origin+path,{method,headers,body:JSON.stringify(body),cache:'no-store',
    credentials:'omit',redirect:'error',signal});
  if(!r.ok)throw Object.assign(Error('Request failed'),{status:r.status});
  return r;
}
async function member(token){
  const r=await request('/rest/v1/game_members?select=user_id&limit=1',{token});
  return (await r.json()).length===1;
}
function loginForm(message=''){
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
  session=null;
  clearFile();
  $('email').value='';
  loginForm(message);
  if(token)request('/auth/v1/logout?scope=local',{token,method:'POST'}).catch(()=>{});
}
$('logout').onclick=()=>signOut();
window.addEventListener('pagehide',()=>{controller?.abort();session=null;clearFile();loginForm();});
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
    $('password').value='';
    $('login').hidden=true;
    $('library').hidden=false;
    status('');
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
  const token=session.access_token;
  const {signal}=controller=new AbortController();
  clearFile();
  buttons.forEach(b=>b.disabled=true);
  status('Preparing '+game.name+'…');
  try{
    const file=await verifiedFile(game,async path=>{
      const r=await request('/storage/v1/object/authenticated/game-downloads/'+path,{token,signal});
      return r.arrayBuffer();
    },p=>{if(!signal.aborted)status(p===100?'Verifying file…':'Preparing file · '+p+'%');});
    if(signal.aborted)return;
    const save=$('save');
    save.href=objectURL=URL.createObjectURL(file);
    save.download=game.name;
    save.textContent='Save '+game.name;
    save.hidden=false;
    save.click();
    status('If the download didn’t start, select Save below.');
  }catch(error){
    if(signal.aborted)return;
    if([400,401,403,404].includes(error.status))signOut('Access unavailable. Sign in again or contact the host.');
    else status('Could not download the complete file. Check your connection and try again.');
  }finally{controller=null;buttons.forEach(b=>b.disabled=false);}
};
loginForm();
