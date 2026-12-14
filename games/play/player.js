'use strict';
const statusLine=document.querySelector('#status');
const choose=document.querySelector('#choose');
const play=document.querySelector('#play');
const picker=document.querySelector('#file');
function progress(text){statusLine.textContent=text;}
function failure(e){progress(e.message||'Could not open the game. Check site storage and try again.');}
function ready(title){
  document.querySelector('#intro').textContent=title+' is ready on this device.';
  choose.textContent='Change game';
  choose.className='secondary';
  play.hidden=false;
}
async function launch(){
  if(!navigator.serviceWorker.controller) {
    await new Promise((resolve,reject)=>{
      const id=setTimeout(()=>reject(Error('Reload the page to activate the local player.')),6000);
      navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(id);resolve();},{once:true});
    });
  }
  location.assign('./run/index.html');
}
async function install(file){
  if(!file) return;
  choose.disabled=play.disabled=true;
  try{
    progress('Checking game…');
    const header=await file.slice(0,72).arrayBuffer();
    if(header.byteLength<72||new DataView(header).getUint32(0)!==0x4a464731) throw Error('Choose a signed .jfg game file.');
    const length=new DataView(header).getUint32(4,true);
    if(length>1048576) throw Error('Invalid game header.');
    const bytes=await file.slice(72,72+length).arrayBuffer();
    const signature=header.slice(8,72);
    const manifest=await verifyManifest(bytes,signature);
    let offset=72+length;
    const files=new Map();
    for(const entry of manifest.files){
      const data=file.slice(offset,offset+entry.size);
      await verifyFile(data,entry.hash);
      files.set(entry.name,new Blob([await data.arrayBuffer()]));
      offset+=entry.size;
    }
    if(offset!==file.size) throw Error('Game file length does not match.');
    progress('Saving to this browser…');
    await storeGame({bytes,signature,files});
    ready(manifest.title);
    await launch();
  }catch(e){failure(e);}
  finally{choose.disabled=play.disabled=false; picker.value='';}
}
choose.onclick=()=>picker.click();
picker.onchange=()=>install(picker.files[0]);
play.onclick=()=>launch().catch(failure);
(async()=>{
  choose.disabled=true;
  if(!navigator.serviceWorker||!window.crypto?.subtle) throw Error('Open the secure page in a browser that allows site storage.');
  await navigator.serviceWorker.register('./sw.js',{scope:'./'});
  await navigator.serviceWorker.ready;
  choose.disabled=false;
  const previous=await storeGame();
  if(previous) ready((await verifyManifest(previous.bytes,previous.signature)).title);
})().catch(failure);
