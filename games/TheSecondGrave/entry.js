'use strict';
document.addEventListener('DOMContentLoaded',async()=>{
  try{
    const {init}=await import('./menu.js?v=dialogue2');
    await init();
  }catch(error){
    document.getElementById('notice').textContent='Could not open the player. Check the connection and allow site storage in a current browser.';
  }
});
