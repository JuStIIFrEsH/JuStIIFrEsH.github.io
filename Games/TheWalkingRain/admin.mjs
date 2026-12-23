// All report reads go through a membership and owner check in Postgres.
const node=(tag,text,cls)=>{
 const el=document.createElement(tag)
 if(text!=null)el.textContent=text
 if(cls)el.className=cls
 return el
}
const date=t=>new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const duration=seconds=>{
 const n=Math.max(0,Math.floor(seconds))
 return n>=3600?Math.floor(n/3600)+'h '+Math.floor(n/60)%60+'m':n>=60?Math.floor(n/60)+'m '+n%60+'s':n+'s'
}
const types={Desktop:'Desktop 3D',Map:'2D map',Windows:'Windows',Mobile:'Mobile 3D'}
const elapsed=(start,end)=>duration((Date.parse(end)-Date.parse(start))/1000)
export function adminPanel(read,deny){
 const dlg=node('dialog')
 dlg.id='rain-admin'
 dlg.setAttribute('aria-labelledby','report-heading')
 dlg.innerHTML=`<header><div><small>THE WALKING RAIN</small><h2 id="report-heading">Observer activity</h2></div>
 <button data-refresh>Refresh</button><button aria-label="Close dashboard" data-close>×</button></header>
 <div data-note role="status"></div><div class="metrics"></div>
 <section class="trend"><strong>Daily observers</strong><span>30 days · UTC</span><div class="bars"></div><div data-day></div></section>
 <div class="filters"><h3>Accounts</h3><input type="search" aria-label="Search email or observer ID" placeholder="Email or observer ID"></div>
 <div data-list></div><section data-history hidden></section>
 <footer>Idle after five minutes without input or while in the background. Offline after 150 seconds without a check-in. Playtime includes idle time and counts overlapping windows once per account. Guests are counted by session. Times are local unless marked UTC.</footer>`
 document.body.append(dlg)
 const find=s=>dlg.querySelector(s)
 const note=find('[data-note]'),list=find('[data-list]'),history=find('[data-history]'),search=find('input')
 let data,selected=null,offset=0,version=0,timer
 const button=(title,fn)=>{const b=node('button',title);b.onclick=fn;return b}
 function rows(){
  const query=search.value.trim().toLowerCase()
  list.replaceChildren()
  for(const p of data?.people||[]){
   if(![p.email,p.observer].some(v=>v?.toLowerCase().includes(query)))continue
   const row=button('',()=>{selected=p.observer;offset=0;loadHistory(true)})
   row.className='person'
   const name=node('div')
   name.append(node('strong',p.email||p.observer),node('small',p.observer))
   const state=node('div')
   state.append(node('b',p.status,p.status))
   for(const session of p.current_sessions||[])state.append(node('small',types[session.viewer]+' · '+elapsed(session.started,data.asOf)+(session.idle?' · idle':'')))
   if(!p.current_sessions)state.append(node('small',types[p.latest]))
   const total=node('div')
   total.append(node('strong',duration(p.seconds)),node('small',p.visits+' visit'+(p.visits===1?'':'s')))
   const seen=node('div')
   seen.append(node('small','Last · '+date(p.last)),node('small','First · '+date(p.first)))
   row.append(name,state,total,seen,node('span','›'))
   list.append(row)
  }
  if(!list.children.length)list.append(node('p',query?'No matching accounts.':'No signed-in visits yet.'))
 }
 function paint(){
  const d=data,metrics=find('.metrics')
  metrics.replaceChildren()
  const idle=d.people.filter(p=>p.status==='Idle').length
  for(const [label,value,hint] of [
   ['Connected',d.concurrent,idle+' idle accounts · '+d.guests+' guests'],
   ['Peak',d.peak?.n||0,d.peak?date(d.peak.at):'No visits yet'],
   ['Unique today',d.daily.at(-1)?.observers||0,'Signed-in accounts · UTC'],
   ['All accounts',d.people.length,d.guestVisits+' guest visits']
  ]){
   const card=node('div')
   card.append(node('small',label),node('b',value),node('small',hint))
   metrics.append(card)
  }
  const bars=find('.bars'),max=Math.max(1,...d.daily.map(day=>day.observers))
  bars.replaceChildren()
  for(const day of d.daily){
   const text=day.day+' · '+day.observers+' unique accounts · '+day.guests+' guest sessions'
   const choose=()=>{find('[data-day]').textContent=text;bars.querySelector('.chosen')?.classList.remove('chosen');bar.classList.add('chosen')}
   const bar=button('',choose)
   bar.setAttribute('aria-label',text);bar.title=text
   bar.style.setProperty('--amount',Math.max(4,day.observers/max*100)+'%')
   bar.onfocus=bar.onpointerenter=choose
   bars.append(bar)
  }
  bars.lastElementChild?.click()
  rows()
 }
 function clear(){
  version++;data=null;selected=null;search.value=''
  for(const s of ['.metrics','.bars','[data-day]','[data-list]','[data-history]'])find(s).replaceChildren()
  history.hidden=true;clearInterval(timer)
 }
 function failed(error){
  if([401,403].includes(error.status)){dlg.close();deny();return}
  note.textContent='Could not refresh activity. Try again.'
 }
 async function loadHistory(scroll){
  const id=selected,start=offset,ticket=version
  const owner=data.people.find(p=>p.observer===id)
  if(!owner){history.hidden=true;return}
  if(scroll){history.hidden=false;history.textContent='Loading sessions…'}
  try{
   const sessions=await read('rain_dashboard',{p_observer:id,p_offset:start})
   if(ticket!==version||selected!==id||start!==offset)return
   history.replaceChildren(button('Close history',()=>{selected=null;history.hidden=true}),node('h3',owner.email+' · Sessions'))
   for(const s of sessions){
    const line=node('div',null,'visit')
    line.append(node('span',types[s.viewer]),node('span',date(s.started)+' – '+(s.status==='Offline'?date(s.seen):s.status)),node('strong',elapsed(s.started,s.status==='Offline'?s.seen:data.asOf)))
    history.append(line)
   }
   if(start)history.append(button('Newer',()=>{offset-=50;loadHistory(true)}))
   if(start+sessions.length<owner.visits)history.append(button('Older',()=>{offset+=50;loadHistory(true)}))
   if(scroll)history.scrollIntoView({block:'start'})
  }catch(e){if(ticket===version)failed(e)}
 }
 async function refresh(){
  const ticket=++version
  note.textContent='Updating…'
  try{
   const next=await read('rain_dashboard',{})
   if(ticket!==version||!dlg.open)return
   data=next;paint()
   note.textContent='Updated '+date(data.asOf)+' · Refreshes every minute'
   if(selected)loadHistory(false)
  }catch(e){if(ticket===version)failed(e)}
 }
 search.oninput=rows
 find('[data-close]').onclick=()=>dlg.close()
 find('[data-refresh]').onclick=refresh
 dlg.onclose=clear
 window.addEventListener('pagehide',()=>{dlg.close();clear()})
 return ()=>{dlg.showModal();dlg.scrollTop=0;refresh();timer=setInterval(()=>{if(!document.hidden)refresh()},60000)}
}
