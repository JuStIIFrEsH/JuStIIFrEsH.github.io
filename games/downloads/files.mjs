export const games = [
  {name:'TheSecondGrave.tsg', bytes:16295935, hash:'4c2f83dec0592a84c69ab006434b4d31585c0d16c77da648fc2291993784f3a8'},
  {name:'Regenesis.pck', bytes:86450817, hash:'02b709c02a5aa43ff6224e2d0b34feb538de23be4d772df1b33a074134d3fdb4'},
  {name:'SaltWorn-9aaef17c5b3a.pck', bytes:65260476, hash:'9aaef17c5b3a7635239dac8a093ce97a7f489a40ea6e8c9efb9dc9f5881a0b4d'}
];
export function parts(game) {
  const size = 44_000_000;
  return Array.from({length:Math.ceil(game.bytes / size)}, (_,i) => ({
    path:'web-v1/' + game.name + (game.bytes > size ? '.' + (i+1) : ''),
    offset:i*size, length:Math.min(size,game.bytes-i*size)
  }));
}
export async function verifiedFile(game,read,onProgress=()=>{}) {
  const data = new Uint8Array(game.bytes);
  for (const piece of parts(game)) {
    const bytes = new Uint8Array(await read(piece.path));
    if (bytes.length !== piece.length) throw Error('Incomplete download. Try again.');
    data.set(bytes, piece.offset);
    onProgress(Math.round(100*(piece.offset+piece.length)/game.bytes));
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  if (Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('') !== game.hash)
    throw Error('The file failed verification. Try again.');
  return new Blob([data],{type:'application/octet-stream'});
}
