const $ = selector => document.querySelector(selector)
const journal = $('#journal')
const pages = [...journal.querySelectorAll('section')]
let leaf = 0
function turn(step) {
  leaf = (leaf + step + pages.length) % pages.length
  pages.forEach((page, i) => { page.hidden = i !== leaf })
  $('#folio').textContent = (leaf + 1) + ' / ' + pages.length
  journal.scrollTop = 0
}
if (journal.showModal) {
  $('.notes').hidden = false
  $('.notes').onclick = () => journal.showModal()
  $('#previous').onclick = () => turn(-1)
  $('#next').onclick = () => turn(1)
  journal.onkeydown = event => {
    if (event.key === 'ArrowRight') turn(1)
    if (event.key === 'ArrowLeft') turn(-1)
  }
  journal.onclick = event => {
    if (event.target === journal) journal.close()
  }
}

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
const enter = $('.enter')
const score = new Audio()
score.loop = true
score.volume = .56
score.preload = 'none'
score.src = 'unwritten.mp3'
const key = 'walking-rain-music'
let choice = null
try { choice = localStorage.getItem(key) } catch {}
function remember(enabled) {
  choice = enabled ? 'on' : 'off'
  try { localStorage.setItem(key, choice) } catch {}
  enter.hash = 'music=' + choice
}
function showMusic(playing, message) {
  sound.setAttribute('aria-pressed', String(playing))
  sound.querySelector('span').textContent = message || (playing ? 'Music on' : 'Play music')
  sound.title = (playing ? 'Mute' : 'Play') + ' · A World Unwritten'
}
async function playMusic() {
  if (document.hidden || choice === 'off' || !score.paused) return
  try {
    if (score.error) score.load()
    await score.play()
  } catch (error) {
    if (error.name !== 'AbortError') showMusic(false, error.name === 'NotAllowedError' ? 'Play music' : 'Retry music')
  }
}
if (score.canPlayType('audio/mpeg')) {
  if (choice) enter.hash = 'music=' + choice
  sound.hidden = false
  score.onplaying = () => showMusic(true)
  score.onpause = () => showMusic(false)
  sound.onclick = () => {
    remember(score.paused)
    if (score.paused) playMusic()
    else score.pause()
  }
  const unlock = event => {
    if (!event.target.closest?.('#sound, a') && !event.ctrlKey && !event.metaKey) playMusic()
  }
  document.addEventListener('click', unlock)
  document.addEventListener('keydown', unlock)
  document.addEventListener('visibilitychange', () => document.hidden ? score.pause() : playMusic())
  window.addEventListener('pagehide', () => score.pause())
  window.addEventListener('pageshow', playMusic)
  playMusic()
}
