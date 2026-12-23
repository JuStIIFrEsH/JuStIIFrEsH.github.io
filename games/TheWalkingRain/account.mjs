import {saved, valid, member, request, onSwitch} from '../downloads/cloud.mjs?v=1'

const welcome = document.getElementById('welcome')
const actions = document.querySelector('.actions')
const status = document.getElementById('access-status')
const userId = saved()?.user?.id
onSwitch(userId)

async function showViewers() {
  status.textContent = 'Checking your game account…'
  try {
    const session = await valid(userId)
    if (!await member(session.access_token)) {
      status.textContent = 'This account doesn’t have game access. Sign in with a different account.'
      return
    }
    if (saved()?.user?.id !== userId) return
    document.querySelector('#identity span').textContent = session.user.email
    welcome.hidden = true
    actions.hidden = false
    localStorage.setItem('jf.rain.observer', 'active')
    identify()
    checkAdmin()
  } catch (error) {
    status.textContent = [401, 403].includes(error.status)
      ? 'Your session has expired. Please sign in again.'
      : 'Couldn’t check your account. Check your connection and reload.'
  }
}

async function adminRead(name,body){
  const token=(await valid(userId)).access_token
  const result=await (await request('/rest/v1/rpc/'+name,{method:'POST',token,body})).json()
  if(saved()?.user?.id!==userId)throw Object.assign(Error(),{status:401})
  return result
}
let showAdmin
function denyAdmin(){
  document.getElementById('admin-button')?.remove()
  document.getElementById('rain-admin')?.close()
}
async function checkAdmin(){
  try{
    if(await adminRead('rain_is_admin',{})!==true)return denyAdmin()
    const {adminPanel}=await import('./admin.mjs?v=1')
    if(saved()?.user?.id!==userId||document.getElementById('admin-button'))return
    showAdmin??=adminPanel(adminRead,denyAdmin)
    const button=document.createElement('button')
    button.id='admin-button'
    button.textContent='Admin'
    button.onclick=showAdmin
    document.getElementById('windows').after(button)
  }catch{denyAdmin()}
}
window.addEventListener('pagehide',denyAdmin)

const label = document.getElementById('observer')
const connect = document.getElementById('windows')
const dialog = document.getElementById('link-viewer')
const code = document.getElementById('code')
const copy = document.getElementById('copy')
const hint = document.getElementById('link-status')
let launching = false

async function launch(action) {
  const token = (await valid(userId)).access_token
  const response = await request('/rest/v1/rpc/rain_launch', {
    method: 'POST', token, body: {p_action: action}
  })
  const profile = await response.json()
  if (saved()?.user?.id !== userId || !profile.id) throw Error('Account changed')
  return profile
}

async function identify() {
  try { label.textContent = (await launch('status')).id }
  catch { label.textContent = 'Observer sync unavailable' }
}

for (const link of actions.querySelectorAll(':scope > a:not(.download)')) {
  link.addEventListener('click', async event => {
    event.preventDefault()
    if (launching) return
    launching = true
    label.textContent = 'Finding your last position…'
    try {
      const {ticket} = await launch('view')
      if (!ticket) throw Error('Missing ticket')
      const url = new URL(link.href)
      const params = new URLSearchParams(url.hash.slice(1))
      params.set('visit', ticket)
      url.hash = params.toString()
      location.assign(url.href)
    } catch {
      launching = false
      label.textContent = 'Couldn’t connect. Try again or sign in again.'
    }
  })
}
window.addEventListener('pageshow', event => {
  if (event.persisted && !actions.hidden) {
    launching = false
    identify()
    checkAdmin()
  }
})

connect.onclick = async () => {
  dialog.showModal()
  code.value = ''
  copy.disabled = true
  hint.textContent = 'Creating your code…'
  try {
    const {ticket} = await launch('windows')
    if (!dialog.open || !ticket) return
    code.value = ticket
    copy.disabled = false
    hint.textContent = 'Use once within five minutes. Keep this code private.'
  } catch {
    hint.textContent = 'Couldn’t create a code. Close this window and try again.'
  }
}
code.onclick = () => code.select()
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(code.value)
    hint.textContent = 'Copied. Open the Esc menu in the Windows viewer.'
  } catch {
    code.select()
    hint.textContent = 'Copy the selected code with Ctrl+C or the Copy command.'
  }
}
dialog.addEventListener('close', () => { code.value = '' })
window.addEventListener('pagehide', () => { if (dialog.open) dialog.close() })

if (userId) showViewers()
