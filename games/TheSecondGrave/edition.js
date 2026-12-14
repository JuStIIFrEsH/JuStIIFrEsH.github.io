import {fixDialogue} from './dialogue.js?v=2';
const encoder=new TextEncoder(), reader=new TextDecoder();
export const edition=await fetch('./edition.json',{cache:'no-cache'}).then(r=>r.json());
const dec=(key,data,tag)=>crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:encoder.encode(tag)},key,data.subarray(12));
export async function openGame(blob){
  if(!blob||blob.size!==edition.bytes)throw Error('Choose TheSecondGrave.tsg from the download on this page.');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==edition.hash)throw Error('This file does not match the game. Download a fresh copy of TheSecondGrave.tsg.');
  const digest=await crypto.subtle.digest('SHA-256',bytes.subarray(6,38));
  const key=await crypto.subtle.importKey('raw',digest,'AES-GCM',false,['encrypt','decrypt']);
  return {key,bytes};
}
async function unpack(chunks,limit){
  const stream=new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'));
  const input=stream.getReader(),parts=[];
  let length=0;
  while(true){
    const {value,done}=await input.read();
    if(done)break;
    length+=value.byteLength;
    if(length>limit){await input.cancel();throw Error('File too large');}
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function getChapter({key,bytes},report){
  const chunks=[];
  const step=4194304+28;
  const count=Math.ceil((bytes.length-38)/step);
  for(let offset=38;offset<bytes.length;offset+=step){
    const id=edition.version+'-'+chunks.length;
    chunks.push(await dec(key,bytes.subarray(offset,offset+step),id));
    report(chunks.length,count);
  }
  const raw=await unpack(chunks,64000000);
  const size=new DataView(raw.buffer).getUint32(0,true);
  const {runs,length,start}=JSON.parse(reader.decode(raw.subarray(4,size+4)));
  const first=4+size;
  const initial=raw.slice(first,first+start);
  const disc=raw.subarray(first+start);
  const offsets=new Int32Array(length/2352).fill(-1);
  let p=0;
  for(const [lo,hi] of runs)for(let i=lo;i<hi;i++,p+=2352)offsets[i]=p;
  if(p!==disc.length)throw Error('Incomplete chapter');
  const prepareState=fixDialogue(edition.version,disc,offsets);
  // Preserve sector time codes in unneeded ranges without allocating an entire CD image.
  const bcd=v=>((Math.floor(v/10)<<4)|(v%10));
  const blank=new Uint8Array(2352);
  blank.fill(255,1,11);blank[15]=2;blank[18]=blank[22]=8;
  function read(stream,target,dst,count,position){
    const want=Math.max(0,Math.min(count,length-position));
    for(let n=0;n<want;){
      const pos=position+n,sector=Math.floor(pos/2352),within=pos%2352;
      const part=Math.min(2352-within,want-n);
      let base=offsets[sector],src=disc;
      if(base<0){
        const t=sector+150;
        blank[12]=bcd(Math.floor(t/4500));blank[13]=bcd(Math.floor(t/75)%60);blank[14]=bcd(t%75);
        base=0;src=blank;
      }
      target.set(src.subarray(base+within,base+within+part),dst+n);
      n+=part;
    }
    return want;
  }
  return {initial:prepareState(initial),prepareState,length,read,mount(fs,name){
    fs.writeFile(name,new Uint8Array());
    const node=fs.lookupPath(name).node;
    node.usedBytes=length;
    node.stream_ops={...node.stream_ops,read};
  }};
}
export async function makeBackup(key,profile,slots){
  const parts=[],items=[];
  for(const slot of ['manual','auto','battle']){
    const row=slots[slot];
    if(!row)continue;
    items.push({slot,time:row.time,page:row.page,size:row.data.length});
    parts.push(row.data);
  }
  const header=encoder.encode(JSON.stringify({v:1,version:edition.version,name:profile.name,items}));
  const len=new Uint8Array(4);new DataView(len.buffer).setUint32(0,header.length,true);
  const stream=new Blob([len,header,...parts]).stream().pipeThrough(new CompressionStream('gzip'));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('profile-v1')},key,await new Response(stream).arrayBuffer());
  return new Blob([iv,data],{type:'application/octet-stream'});
}
export async function readBackup(key,blob){
  if(blob.size>18000000)throw Error('File too large');
  const plain=await dec(key,new Uint8Array(await blob.arrayBuffer()),'profile-v1');
  const bytes=await unpack([plain],18000000);
  let pos=new DataView(bytes.buffer).getUint32(0,true)+4;
  const {v,version,name,items}=JSON.parse(reader.decode(bytes.subarray(4,pos)));
  if(v!==1||version!==edition.version||!items.length||items.length>3)throw Error('Incompatible save');
  const slots={};
  for(const {slot,time,page,size} of items){
    if(!['auto','manual','battle'].includes(slot)||slots[slot]||!Number.isSafeInteger(size)||size<1000000||size>5500000||!Number.isFinite(time)||!Number.isInteger(page))throw Error('Invalid slot');
    slots[slot]={time,page,data:bytes.slice(pos,pos+size)};
    pos+=size;
  }
  if(pos!==bytes.length||(!slots.auto&&!slots.manual))throw Error('Incomplete save');
  return {name,slots};
}
