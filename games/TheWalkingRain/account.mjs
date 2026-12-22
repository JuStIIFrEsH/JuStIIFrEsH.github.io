import {saved, valid, member, onSwitch} from '../downloads/cloud.mjs?v=1'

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
  } catch (error) {
    status.textContent = [401, 403].includes(error.status)
      ? 'Your session has expired. Please sign in again.'
      : 'Couldn’t check your account. Check your connection and reload.'
  }
}

if (userId) showViewers()
