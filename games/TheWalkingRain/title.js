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

// Synthesize a quiet wash and scattered droplets only after a user gesture.
const sound = $('#sound')
let audio
function rainSound() {
  const a = new AudioContext()
  const source = a.createBufferSource()
  const buffer = a.createBuffer(2, a.sampleRate * 8, a.sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    let low = 0, splash = 0
    for (let i = 0; i < data.length; i++) {
      if (Math.random() < 24 / a.sampleRate) splash = Math.random() ** 2
      const noise = 2 * Math.random() - 1
      low += (noise - low) * .055
      data[i] = .31 * low + noise * (.014 + splash * .18)
      splash *= .998
    }
  }
  source.buffer = buffer
  source.loop = true
  const gain = a.createGain()
  gain.gain.setValueAtTime(0, a.currentTime)
  gain.gain.linearRampToValueAtTime(.55, a.currentTime + 1.3)
  source.connect(gain).connect(a.destination)
  source.start()
  return a
}
if (window.AudioContext) {
  sound.hidden = false
  sound.onclick = async () => {
    if (audio) {
      audio.close()
      audio = null
    } else {
      audio = rainSound()
      await audio.resume()
    }
    sound.setAttribute('aria-pressed', String(!!audio))
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio?.suspend()
    else audio?.resume()
  })
  window.addEventListener('pagehide', () => {
    audio?.close()
    audio = null
    sound.setAttribute('aria-pressed', 'false')
  })
}
