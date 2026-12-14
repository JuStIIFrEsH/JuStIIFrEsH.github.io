// Keep the controller used in the picker, even if another device owns slot zero.
let preferred;
const previous=new Map();
export function activePad(){
  let pads;
  try{pads=Array.from(navigator.getGamepads?.()||[]).filter(p=>p&&p.connected!==false);}
  catch{return null;}
  // Only a new action takes over. A virtual device holding a button or
  // reporting an off-centre stick must not steal the next frame back.
  let action;
  for(const pad of pads){
    const [x,y]=pad.axes;
    let mask=(x<-.55?1:0)|(x>.55?2:0)|(y<-.55?4:0)|(y>.55?8:0);
    for(let i=0;i<16;i++)if(pad.buttons[i]?.pressed)mask|=1<<(i+4);
    if((mask&~previous.get(pad.index))&&(!action||pad.index===preferred))action=pad;
    previous.set(pad.index,mask);
  }
  for(const index of previous.keys())if(!pads.some(p=>p.index===index))previous.delete(index);
  const pad=action||pads.find(p=>p.index===preferred)||pads[0];
  preferred=pad?.index;
  return pad;
}

export function connectController(emulator,hint){
  // EmulatorJS scans before it registers its connected listener. Restart just
  // the input sampler, feeding its existing bindings one contiguous P1 slot.
  const handler=emulator.gamepad;
  handler.terminate();
  handler.gamepads=[];
  emulator.gamepadSelection.fill('');
  const keyboard=hint.textContent;
  let device,neutral,blocked=[],stick=[],sample=[];
  handler.getGamepads=()=>sample;
  function feed(pad){
    sample=pad?[pad]:[];
    handler.updateGamepadState();
  }
  function release(){
    if(neutral)feed(neutral);
    stick=[];
  }
  function poll(){
    const pad=activePad();
    const id=pad&&pad.index+'_'+pad.id;
    if(id!==device){
      release();
      feed(null);
      device=id;
      blocked=[];
      // Seed with all buttons up so Chrome's first activation press counts.
      neutral=pad&&{id:pad.id,index:0,axes:[],buttons:Array(16).fill(0)};
      if(neutral)feed(neutral);
      hint.textContent=pad?'Gamepad · A Confirm · B Cancel · Menu Start':keyboard;
    }
    if(!pad)return;
    const buttons=neutral.buttons.map((_,i)=>Number(!!pad.buttons[i]?.pressed));
    const [x,y]=pad.axes;
    // The chapter uses a digital pad. Hysteresis prevents drift near the edge.
    [-y,y,-x,x].forEach((value,i)=>{
      stick[i]=value>(stick[i] ? .35 : .55);
      if(stick[i])buttons[12+i]=1;
    });
    const inactive=!emulator.started||emulator.paused||document.hidden||!document.hasFocus();
    for(let i=0;i<buttons.length;i++){
      // Holding Confirm on Continue must not also advance the opening dialogue.
      blocked[i]=buttons[i]&&(inactive||blocked[i]);
      if(blocked[i])buttons[i]=0;
    }
    feed({...neutral,buttons});
  }
  function frame(){
    poll();
    requestAnimationFrame(frame);
  }
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  frame();
}
