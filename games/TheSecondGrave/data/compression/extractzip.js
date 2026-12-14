// The bundled core archives only contain stored files with explicit lengths.
onmessage = ({data}) => {
 const bytes = new Uint8Array(data);
 const input = new DataView(bytes.buffer);
 for(let pos=0;pos+30<=bytes.length && input.getUint32(pos,true)===0x04034b50;){
  if(input.getUint16(pos+8,true)!==0) throw Error('Unexpected compressed core');
  const size=input.getUint32(pos+18,true);
  const length=input.getUint16(pos+26,true);
  const start=pos+30+length+input.getUint16(pos+28,true);
  const file=new TextDecoder().decode(bytes.subarray(pos+30,pos+30+length));
  const content=bytes.slice(start,start+size);
  postMessage({t:2,file, data:content, size},[content.buffer]);
  pos=start+size;
 }
 postMessage({t:1});
};
