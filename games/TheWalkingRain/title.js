const $ = selector => document.querySelector(selector)

const info = $('#info')
const guide = $('#game-info')
info.onclick = () => {
  guide.showModal()
  guide.querySelector('.guide-body').scrollTop = 0
  syncCensus()
}
// The panel fills the dialog, so only a backdrop click targets the dialog itself.
guide.onclick = event => {
  if (event.target === guide) guide.close()
}
guide.onclose = () => {
  stopCensus()
  info.focus({preventScroll: true})
}

// Keep the clock moving at the server's rate between small census requests.
// Stop both timers and discard any pending response when the guide is hidden.
const fields = ['population', 'settlements', 'births', 'deaths']
const clock = $('#basin-clock')
const statusLabel = $('#basin-status')
const formatNumber = new Intl.NumberFormat('en-US')
let request, refresh, tick, hasStats = false

function stopCensus() {
  clearTimeout(refresh)
  clearTimeout(tick)
  request?.abort()
  request = null
}
function runClock(data, received) {
  const [hours, minutes] = data.time.split(':').map(Number)
  const next = received + data.nextIn
  function render() {
    const now = performance.now()
    const passed = Math.max(0, Math.floor((now - next) / data.delay) + 1)
    const total = hours * 60 + minutes + passed
    const two = n => String(n).padStart(2, '0')
    clock.textContent = 'Day ' + (data.day + Math.floor(total / 1440)) +
      ' · ' + two(Math.floor(total / 60) % 24) + ':' + two(total % 60)
    tick = setTimeout(render, Math.max(10, next + passed * data.delay - now))
  }
  clearTimeout(tick)
  render()
}
async function syncCensus() {
  stopCensus()
  if (!guide.open || document.hidden) return
  statusLabel.textContent = hasStats ? 'Updating…' : 'Connecting…'
  statusLabel.classList.remove('live')
  await readCensus()
}
async function readCensus() {
  const pending = request = new AbortController()
  const timeout = setTimeout(() => pending.abort(), 10000)
  let retry = 30000
  try {
    const res = await fetch('https://walking-rain-observer.lucavi126.workers.dev/api/stats', {
      credentials: 'omit', cache: 'no-store', signal: pending.signal
    })
    if (!res.ok) throw Error('Census unavailable')
    const data = await res.json()
    if (request !== pending) return
    if (![...fields, 'day', 'delay', 'nextIn'].every(k => Number.isSafeInteger(data[k]) && data[k] >= 0)
        || !data.day || !data.delay || data.nextIn > data.delay || !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) {
      throw Error('Incomplete census')
    }
    for (const key of fields) $('#' + key).textContent = formatNumber.format(data[key])
    runClock(data, performance.now())
    hasStats = true
    if (statusLabel.textContent !== 'Live') statusLabel.textContent = 'Live'
    statusLabel.classList.add('live')
  } catch {
    if (request !== pending) return
    clearTimeout(tick)
    statusLabel.textContent = hasStats ? 'Last known' : 'Unavailable'
    statusLabel.classList.remove('live')
    retry = 15000
  } finally {
    clearTimeout(timeout)
    if (request === pending) {
      request = null
      refresh = setTimeout(readCensus, retry)
    }
  }
}
document.addEventListener('visibilitychange', syncCensus)
window.addEventListener('pagehide', stopCensus)
window.addEventListener('pageshow', e => { if (e.persisted) syncCensus() })

// A sparse, low-resolution layer of rain. The illustration stays still.
const canvas = $('canvas')
const ctx = canvas.getContext('2d')
const motion = $('#motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let raining = !reduced.matches
let frame, last = 0
const drops = Array.from({length: 185}, () => ({
  x: Math.random(), y: Math.random(), size: .4 + Math.random() * .6
}))
function fall(time) {
  frame = requestAnimationFrame(fall)
  if (time - last < 40) return
  const delta = Math.min(64, time - last)
  last = time
  const {width, height} = canvas
  ctx.clearRect(0, 0, width, height)
  ctx.strokeStyle = '#c4dcff'
  for (const drop of drops.slice(0, Math.ceil(width / 8))) {
    const speed = delta * drop.size * .42
    drop.y = (drop.y + speed / height) % 1
    drop.x = (1 + drop.x - speed * .22 / width) % 1
    const x = drop.x * width, y = drop.y * height
    ctx.globalAlpha = drop.size * .28
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - 3 * drop.size, y + 14 * drop.size)
    ctx.stroke()
  }
}
function weather() {
  cancelAnimationFrame(frame)
  motion.setAttribute('aria-pressed', String(raining))
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (raining && !document.hidden) frame = requestAnimationFrame(fall)
}
if (ctx) {
  motion.hidden = false
  motion.onclick = () => { raining = !raining; weather() }
  reduced.onchange = () => { raining = !reduced.matches; weather() }
  new ResizeObserver(() => {
    const factor = Math.min(1, 1440 / canvas.clientWidth)
    canvas.width = Math.round(canvas.clientWidth * factor)
    canvas.height = Math.round(canvas.clientHeight * factor)
  }).observe(canvas)
  document.addEventListener('visibilitychange', weather)
  weather()
}

// Audible autoplay may require a gesture. Keep the invitation visible until
// playback actually begins, and leave the visual rain switch independent.
const sound = $('#sound')
const volume = $('#volume')
const level = $('#level')
const enter = $('.enter')
const desktop = $('.desktop')
const mobile = $('.mobile')
const score = new Audio()
score.loop = true
score.preload = 'none'
score.src = 'unwritten.mp3'
const key = 'walking-rain-music'
let choice = null
let percent = 56
try {
  choice = localStorage.getItem(key)
  const saved = Number(localStorage.getItem(key + '-volume'))
  if (Number.isInteger(saved) && saved > 0 && saved <= 100) percent = saved
} catch {}
// Some mobile browsers keep media volume at the system level.
let context, gain
function applyVolume() {
  const value = choice === 'off' ? 0 : percent
  volume.value = value
  level.textContent = value + '%'
  volume.setAttribute('aria-valuetext', level.textContent)
  volume.style.setProperty('--level', level.textContent)
  if (!gain) {
    try { score.volume = value / 100 } catch {}
    if (Math.abs(score.volume - value / 100) > .001) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (Context) {
        try {
          context = new Context()
          gain = context.createGain()
          context.createMediaElementSource(score).connect(gain).connect(context.destination)
        } catch {
          context?.close().catch(() => {})
          context = gain = null
        }
      }
    }
  }
  if (gain) gain.gain.value = value / 100
}
function remember(enabled) {
  choice = enabled ? 'on' : 'off'
  try { localStorage.setItem(key, choice) } catch {}
  desktop.hash = mobile.hash = enter.hash = 'music=' + choice
  applyVolume()
}
function showMusic(playing, message) {
  sound.setAttribute('aria-pressed', String(playing))
  sound.querySelector('span').textContent = message || (playing ? 'Music on' : 'Play music')
  sound.title = (playing ? 'Mute' : 'Play') + ' · A World Unwritten'
}
async function playMusic() {
  if (document.hidden || choice === 'off') return
  if (context?.state === 'suspended') context.resume().catch(() => {})
  if (!score.paused) return
  try {
    if (score.error) score.load()
    await score.play()
  } catch (error) {
    if (error.name !== 'AbortError') showMusic(false, error.name === 'NotAllowedError' ? 'Play music' : 'Retry music')
  }
}
if (score.canPlayType('audio/mpeg')) {
  if (choice) desktop.hash = mobile.hash = enter.hash = 'music=' + choice
  applyVolume()
  $('.music').hidden = false
  volume.onclick = playMusic
  volume.oninput = () => {
    const value = Number(volume.value)
    if (value > 0) {
      percent = value
      try { localStorage.setItem(key + '-volume', String(percent)) } catch {}
    }
    remember(value > 0)
    if (value > 0) playMusic()
    else score.pause()
  }
  score.onplaying = () => showMusic(true)
  score.onpause = () => showMusic(false)
  sound.onclick = () => {
    remember(score.paused)
    if (score.paused) playMusic()
    else score.pause()
  }
  const unlock = event => {
    if (!event.target.closest?.('#sound, #volume, #info, #game-info, #windows, #link-viewer, a') && !event.ctrlKey && !event.metaKey) playMusic()
  }
  document.addEventListener('click', unlock)
  document.addEventListener('keydown', unlock)
  document.addEventListener('visibilitychange', () => document.hidden ? score.pause() : playMusic())
  window.addEventListener('pagehide', () => score.pause())
  window.addEventListener('pageshow', playMusic)
  playMusic()
}
