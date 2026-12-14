// The original Chapter I package is immutable. Adjust the in-memory disc and
// the resident event in old snapshots, leaving files and save versions intact.
const pages=[2,4,8,10,11,14,16,18,21,22,23,25,27,29,38,45];
const sectorSize=2352, payload=2048, eventSize=4*payload;
const crc=new Uint32Array(256), forward=new Uint8Array(256), reverse=new Uint8Array(256);
for(let n=0;n<256;n++){
  let v=n;
  for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xd8018001:0);
  crc[n]=v;
  forward[n]=(n<<1)^((n&128)?0x11d:0);
  reverse[n^forward[n]]=n;
}
// Keep the checks on the changed Mode 2 Form 1 sectors valid.
function checks(sector){
  let sum=0;
  for(let i=16;i<2072;i++)sum=crc[(sum^sector[i])&255]^(sum>>>8);
  new DataView(sector.buffer,sector.byteOffset).setUint32(2072,sum,true);
  function parity(dest,major,minor,mult,step){
    for(let m=0;m<major;m++){
      let a=0,b=0,i=(m>>1)*mult+(m&1);
      for(let j=0;j<minor;j++){
        const value=i<4?0:sector[12+i];
        a=forward[a^value];b^=value;
        i=(i+step)%(major*minor);
      }
      sector[dest+m]=reverse[forward[a]^b];
      sector[dest+m+major]=sector[dest+m]^b;
    }
  }
  parity(2076,86,24,2,86);
  parity(2248,52,43,86,88);
}
function layout(event,start,padding){
  const out=event.slice();
  let write=start,row=1;
  for(let i=start;i<event.length;i++){
    const b=event[i];
    if(b===0xfe){
      if(event[i+1]===0xfe)break;
      row=1;
    }else if(b===0xf8){
      // The left-portrait layout puts the curl eight pixels closer to the
      // text. Four space advances cover both orientations and objective cards.
      if(row%3===0)for(let j=0;j<padding;j++)out[write++]=0xfa;
      row++;
    }
    out[write++]=b;
  }
  if(write>=out.length)throw Error('Invalid dialogue size');
  out.fill(0xfe,write);
  return out;
}
export function fixDialogue(version,disc,offsets){
  if(version!=='c75036b26ee47e9a')return data=>data;
  const tables=[];
  for(const page of pages){
    const event=new Uint8Array(eventSize);
    const sectors=[];
    for(let i=0;i<4;i++){
      const offset=offsets[3707+4*page+i];
      if(!(offset>=0))throw Error('Missing event data');
      const sector=disc.subarray(offset,offset+sectorSize);
      sectors.push(sector);
      event.set(sector.subarray(24,24+payload),payload*i);
    }
    const start=new DataView(event.buffer).getUint32(0,true);
    if(event[start-1]!==0xdb||event[start]!==0xe3)throw Error('Invalid dialogue table');
    const corrected=layout(event,start,4);
    tables.push({start,original:event,previous:layout(event,start,2),corrected});
    for(const [i,sector] of sectors.entries()){
      const block=corrected.subarray(i*payload,(i+1)*payload);
      if(block.every((b,j)=>b===sector[j+24]))continue;
      sector.set(block,24);
      checks(sector);
    }
  }
  return data=>{
    let base=0;
    while(base<512&&!(data[base]===83&&data[base+1]===84&&data[base+2]===118&&data[base+3]===52))base++;
    if(base===512)return data;
    // The core overwrites the first four bytes of the loaded event. Require
    // an exact text-table match, including the reserved tail. Both the
    // unpatched disc and the previous two-space player produced snapshots.
    const at=base+341729;
    for(const {start,original,previous,corrected} of tables){
      if(data[at+start]!==0xe3)continue;
      const matches=event=>event.subarray(start).every((b,j)=>data[at+start+j]===b);
      if(!matches(original)&&!matches(previous))continue;
      const copy=new Uint8Array(data);
      copy.set(corrected.subarray(start),at+start);
      return copy;
    }
    return data;
  };
}
