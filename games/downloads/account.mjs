import {request,saved,forget,valid} from './cloud.mjs?v=1';
import {forgetGame} from './install.mjs?v=account1';

const $=id=>document.getElementById(id);
const post=async(path,body,token)=>(await request(path,{method:'POST',body,token})).json();
const panes=['recover','proof','passwordForm'];
const errorText=(e,fallback)=>e.status===429?'Too many requests. Wait a few minutes and try again.':
  !e.status||e.status>=500?'Could not reach the service. Check your connection and try again.':fallback;
function note(id,text){$(id).textContent=text;}
function clearCode(){
  $('personalCode').value='';
  $('codeDisplay').hidden=true;
  note('issueNote','');
}
export function accountControls({login,library,changed}){
  let recovery=null,epoch=0;
  function reset(){
    epoch++;
    recovery=null;
    for(const id of panes)$(id).hidden=true;
    for(const id of ['current','newPassword','repeatPassword','code','codeEmail','recoverEmail','accountEmail'])$(id).value='';
    for(const id of ['recoverNote','codeNote','passwordNote','cacheNote','status'])note(id,'');
    $('recoverySettings').open=false;
    clearCode();
  }
  function pane(id,title){
    reset();
    $('login').hidden=$('library').hidden=true;
    $('password').value='';
    $('heading').textContent=title;
    $(id).hidden=false;
  }
  function forgot(){
    const email=$('codeEmail').value||$('email').value;
    pane('recover','Forgot password?');
    $('recoverEmail').value=email;
    $('recoverEmail').focus();
  }
  function passwordForm(user,token){
    pane('passwordForm',token?'Reset password':'Change password');
    recovery=token?{user,token}:null;
    $('accountEmail').value=user.email;
    $('currentLabel').hidden=$('current').disabled=!!token;
    $(token?'newPassword':'current').focus();
  }
  async function openLink(token){
    const before=epoch;
    try{
      const user=await (await request('/auth/v1/user',{token})).json();
      if(before===epoch)passwordForm(user,token);
    }catch(e){
      if(before===epoch)login(errorText(e,'This link has expired. Request another link or use a recovery code.'));
    }
  }
  $('forgot').onclick=forgot;
  $('toLogin').onclick=()=>login();
  $('backRecover').onclick=forgot;
  $('useCode').onclick=()=>{
    const email=$('recoverEmail').value;
    pane('proof','Use recovery code');
    $('codeEmail').value=email;
    $(email?'code':'codeEmail').focus();
  };
  $('recover').onsubmit=async e=>{
    e.preventDefault();
    const before=epoch;
    $('sendLink').disabled=true;
    note('recoverNote','Requesting a reset link…');
    try{
      // Auth's configured Site URL points back to the game library.
      await request('/auth/v1/recover',{method:'POST',body:{email:$('recoverEmail').value.trim()}});
      if(epoch===before)note('recoverNote','If the address is eligible, check your inbox and spam folder for the reset link.');
    }catch(err){
      if(epoch===before)note('recoverNote',errorText(err,'Email delivery is unavailable for this request. Use a saved recovery code.'));
    }finally{$('sendLink').disabled=false;}
  };
  $('proof').onsubmit=async e=>{
    e.preventDefault();
    const code=$('code').value.replace(/[\s-]/g,'').toLowerCase();
    const email=$('codeEmail').value.trim();
    if(!/^[a-f0-9]{40}$/.test(code))return note('codeNote','Enter the full 40-character code.');
    const before=epoch;
    $('verifyCode').disabled=$('backRecover').disabled=true;
    note('codeNote','Checking code…');
    try{
      const {token_hash}=await post('/functions/v1/game-recovery',{email,code});
      const result=await post('/auth/v1/verify',{type:'recovery',token_hash});
      if(before===epoch)passwordForm(result.user,result.access_token);
    }catch(err){
      if(before===epoch)note('codeNote',errorText(err,'Check your email and code. Expired or used codes cannot be reused.'));
    }finally{$('verifyCode').disabled=$('backRecover').disabled=false;}
  };
  $('changePassword').onclick=()=>{
    const user=saved()?.user;
    if(!user)return login('Please sign in again.');
    passwordForm(user);
  };
  $('cancelPassword').onclick=()=>{
    if(recovery){
      request('/auth/v1/logout?scope=local',{token:recovery.token,method:'POST'}).catch(()=>{});
      login('Reset cancelled. A used code or link cannot be reused.');
    }else library();
  };
  $('passwordForm').onsubmit=async e=>{
    e.preventDefault();
    const password=$('newPassword').value;
    if(password.length<$('newPassword').minLength)return note('passwordNote','Choose a longer password.');
    if(password!==$('repeatPassword').value)return note('passwordNote','The new passwords do not match.');
    const before=epoch;
    const resetSession=recovery;
    let user=resetSession?.user,token=resetSession?.token;
    let checking=!resetSession;
    $('updatePassword').disabled=$('cancelPassword').disabled=true;
    note('passwordNote','Updating password…');
    try{
      const body={password};
      if(!resetSession){
        user=saved()?.user;
        if(!user||user.email!==$('accountEmail').value)return login('Sign in again to change your password.');
        body.current_password=$('current').value;
        const fresh=await post('/auth/v1/token?grant_type=password',{email:user.email,password:body.current_password});
        if(before!==epoch||fresh.user.id!==user.id||saved()?.user.id!==user.id)return;
        token=fresh.access_token;
        checking=false;
      }
      await request('/auth/v1/user',{method:'PUT',token,body});
      const ended=await request('/auth/v1/logout?scope=global',{method:'POST',token}).then(()=>true,()=>false);
      forget(user.id);
      if(before===epoch)changed(ended?'Password saved. Sign in again and save a new recovery code.':
        'Password saved. Sign in again. Other sessions may still be active.');
    }catch(err){
      if(before===epoch)note('passwordNote',errorText(err,checking?'Check your current password.':
        err.status===401?'This session expired. Start again.':'Choose a different new password and try again.'));
    }finally{
      if(!resetSession&&token)request('/auth/v1/logout?scope=local',{method:'POST',token}).catch(()=>{});
      $('updatePassword').disabled=$('cancelPassword').disabled=false;
    }
  };
  $('recoverySettings').ontoggle=()=>{if(!$('recoverySettings').open)clearCode();};
  $('generateCode').onclick=async()=>{
    if(!confirm('Generate a recovery code? This replaces any previous code. Save the new code somewhere private.'))return;
    const before=epoch;
    $('generateCode').disabled=true;
    clearCode();
    try{
      const session=await valid(saved()?.user.id);
      const code=await post('/rest/v1/rpc/issue_game_recovery',{},session.access_token);
      if(epoch!==before||!$('recoverySettings').open)return;
      $('personalCode').value=code.match(/.{5}/g).join('-');
      $('codeDisplay').hidden=false;
      note('issueNote','Save this code now. It disappears when you close this section.');
    }catch(err){
      if(before===epoch)note('issueNote',errorText(err,'Please sign in again to generate a code.'));
    }finally{$('generateCode').disabled=false;}
  };
  $('copyCode').onclick=async()=>{
    const input=$('personalCode');
    if(!input.value)return;
    try{await navigator.clipboard.writeText(input.value);note('issueNote','Copied. Store it in your password manager.');}
    catch{input.select();note('issueNote','Copy the selected code and store it privately.');}
  };
  for(const index of [0,1]){
    const title=index===0?'The Second Grave':'Mega Man X Regenesis';
    const button=$('clear'+index);
    button.onclick=async()=>{
      if(!confirm('Remove '+title+' from this browser for all players? Profiles and saves will stay. Playing again downloads the game.'))return;
      button.disabled=true;
      note('cacheNote','Clearing '+title+'…');
      try{
        await forgetGame(index);
        note('cacheNote',title+' cache cleared. Your saves are still here.');
      }catch{note('cacheNote','Could not clear all files. Close open game tabs and try again.');}
      finally{button.disabled=false;}
    };
  }
  return {reset,openLink};
}
