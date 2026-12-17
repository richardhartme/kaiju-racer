const $ = (id) => document.getElementById(id)
const coarse = matchMedia('(pointer:coarse)').matches
let chosen = 0,
  race = null,
  mode = 'menu',
  lastFrame = 0
// Keep taps shorter than one animation frame, including touch tricks.
// Some keyboards report Shift only as a modifier on the direction key.
const shiftedDirections = new Set()
const taps = new Set()
const keys = new Set(),
  pointers = new Map()
const controls = {
  ArrowUp: 'gas',
  KeyW: 'gas',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowLeft: 'left',
  KeyA: 'left',
  KeyX: 'power',
  KeyE: 'power',
  Space: 'drift',
  ShiftLeft: 'drift',
  ShiftRight: 'drift',
}

function write(id, value) {
  const el = $(id)
  if (el.dataset.value !== value) {
  if (value) el.replaceChildren(letters(value))
  else el.replaceChildren()
    el.dataset.value = value
  }
}

let sound = true,
  audio,
  music
function unlock() {
  if (!sound || !window.AudioContext) return
  audio ??= new AudioContext()
  music ??= createRaceMusic(audio)
  if (audio.state === 'suspended') audio.resume()
}
function beep(hz, duration = 0.09, delay = 0, type = 'square', volume = 0.037, endHz = hz) {
  if (!sound || !audio) return
  const when = audio.currentTime + delay
  const osc = audio.createOscillator(),
    gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(hz, when)
  osc.frequency.exponentialRampToValueAtTime(endHz, when + duration)
  gain.gain.setValueAtTime(volume, when)
  gain.gain.exponentialRampToValueAtTime(0.00001, when + duration)
  osc.connect(gain).connect(audio.destination)
  osc.start(when)
  osc.stop(when + duration)
}
function chime(notes) {
  notes.forEach((hz, i) => beep(hz, 0.32, i * 0.105))
}
function toggleSound() {
  sound = !sound
  $('audio').setAttribute('aria-pressed', String(sound))
  if (sound) {
    unlock()
    beep(750)
  } else {
    music?.stop()
    audio?.suspend()
  }
}

drawLogo($('logo'))
document.querySelectorAll('[data-text]').forEach((el) => el.append(letters(el.dataset.text)))
const statNames = ['SPEED', 'ACCEL', 'HANDLING']
racers.forEach(({ name, stats, color, dark, power }, i) => {
  const card = document.createElement('button')
  card.className = 'card'
  card.style.cssText =
    '--bright:' + color + ';--dark:' + dark + ';--pos:' + (i % 2) * 100 + '% ' + (i >> 1) * 100 + '%'
  card.setAttribute(
    'aria-label',
    name + ', ' + power + ', ' + stats.map((v, n) => statNames[n] + ' ' + v + ' of 5').join(', '),
  )
  card.innerHTML =
    '<span class="frame"><span class="face"></span><span class="stats"><span class="name"></span></span></span><span class="marker"></span>'
  card.querySelector('.marker').append(letters('1P'))
  card.querySelector('.name').append(letters(name))
  const badge = document.createElement('span')
  badge.className = 'badge'
  badge.append(letters(power))
  card.querySelector('.face').append(badge)
  stats.forEach((v, n) => {
    const row = document.createElement('span')
    row.className = 'line'
    row.innerHTML =
      '<span class="meter">' + '<i class="lit"></i>'.repeat(v) + '<i></i>'.repeat(5 - v) + '</span>'
    row.prepend(letters(statNames[n]))
    card.querySelector('.stats').append(row)
  })
  card.onclick = () => {
    unlock()
    select(i)
  }
  $('roster').append(card)
})
function select(i) {
  chosen = (i + 4) % 4
  Array.from($('roster').children).forEach((b, n) => b.setAttribute('aria-pressed', n === chosen))
  beep(420 + chosen * 80, 0.16)
}
select(0)

function resetControls() {
  taps.clear()
  shiftedDirections.clear()
  keys.clear()
  pointers.clear()
  document.querySelectorAll('.down').forEach((el) => el.classList.remove('down'))
}
function switchScreen(next) {
  resetControls()
  $('panel').close()
  mode = next
  const menu = mode === 'menu'
  $('menu').hidden = !menu
  $('track').hidden = menu
  $('help').hidden = !menu
  $('stop').hidden = menu
  document.activeElement.blur()
}
function start() {
  unlock()
  switchScreen('race')
  race = new Race(chosen, racers, Math.floor(Math.random() * 6))
  $('ability').style.setProperty('--power', racers[chosen].color)
  resize()
  lastFrame = performance.now()
  beep(390, 0.36)
  animation = requestAnimationFrame(frame)
}
function menu() {
  switchScreen('menu')
  race = null
}
function resume() {
  switchScreen('race')
  lastFrame = performance.now()
  animation = requestAnimationFrame(frame)
}
function modal(title, actions, rows = [], intro = '') {
  resetControls()
  write('panel-title', title)
  $('details').replaceChildren()
  if (intro) {
    const p = document.createElement('p')
    p.textContent = intro
    $('details').append(p)
  }
  for (const [a, b] of rows) {
    const row = document.createElement('div')
    row.className = 'row'
    row.append(letters(a), letters(b))
    $('details').append(row)
  }
  $('actions').replaceChildren()
  actions.forEach(([name, action], i) => {
    const btn = document.createElement('button')
    btn.className = i ? 'secondary' : 'primary'
    btn.append(letters(name))
    btn.onclick = action
    $('actions').append(btn)
  })
  $('panel').showModal()
  $('actions').firstChild.focus()
}
const powerTips = [
  'Rexor fires a beam through rivals in your lane.',
  'Brutus slams rivals ahead and behind within 32 m.',
  'Luma flies over obstacles at boost speed.',
  'Voltar strikes the leader with lightning.',
]
function help() {
  mode = 'help'
  const rows = coarse
    ? [
        ['GAS', 'AUTOMATIC'],
        ['STEER', 'ARROWS'],
        ['SLIDE', 'DRIFT'],
        ['ABILITY', 'POWER'],
      ]
    : [
        ['ACCELERATE', 'UP / W'],
        ['STEER', 'LEFT RIGHT / A D'],
        ['BRAKE', 'DOWN / S'],
        ['DRIFT', 'SPACE / SHIFT'],
        ['POWER', 'X / E'],
        ['PAUSE', 'ESC / P'],
        ['SOUND', 'M'],
      ]
  modal(
    'HOW TO PLAY',
    [['GOT IT', menu]],
    rows,
    powerTips[chosen] +
      ' Brake to the suggested speed or hold drift as you turn in. Ease off steering to hold the slide. Release on blue or pink sparks to boost. Purple crystals refill power. Dodge red lanes or block with power.',
  )
}
function pause() {
  if (mode !== 'race') return
  mode = 'paused'
  music?.stop()
  cancelAnimationFrame(animation)
  modal(
    'PAUSED',
    [
      ['RESUME', resume],
      ['RESTART', start],
      ['CHANGE KAIJU', menu],
    ],
    [],
    powerTips[chosen] +
      (coarse
        ? ' Brake before turns or hold Drift. Steer the other way to widen your line. Release on blue or pink sparks to boost.'
        : ' Press X to activate. Brake with Down or S, or hold Space as you turn in. Ease off steering to hold the slide. Release Space on blue or pink sparks to boost.'),
  )
}
const rank = (n) => ['1ST', '2ND', '3RD', '4TH'][n - 1]
function clock(t) {
  const two = (n) => String(Math.floor(n)).padStart(2, '0')
  return two(t / 60) + ':' + two(t % 60) + '.' + two((t * 100) % 100)
}
function finish() {
  mode = 'finish'
  music?.stop()
  chime(race.place === 1 ? [523, 659, 784, 1047, 784, 1047] : [523, 494, 392, 523])
  const time = clock(race.time)
  let best = time
  try {
    best = localStorage.getItem('kaiju-best-drift') || time
    if (time < best) best = time
    localStorage.setItem('kaiju-best-drift', best)
  } catch {}
  modal(
    race.place === 1 ? 'VICTORY!' : rank(race.place) + ' PLACE',
    [
      ['RACE AGAIN', start],
      ['CHANGE KAIJU', menu],
    ],
    [
      ['POSITION', rank(race.place) + ' / 4'],
      ['TIME', time],
      ['CRASHES', String(race.crashes)],
      ['BEST', best],
    ],
  )
  const medal = document.createElement('div')
  medal.className = 'medal'
  medal.style.setProperty('--pos', $('roster').children[chosen].style.getPropertyValue('--pos'))
  $('details').prepend(medal)
}

$('panel').oncancel = (e) => {
  e.preventDefault()
  if (mode === 'paused') resume()
  else menu()
}
$('start').onclick = start
$('help').onclick = help
$('stop').onclick = pause
$('audio').onclick = toggleSound
window.addEventListener('keydown', (e) => {
  const key = e.code
  if (e.altKey || e.metaKey || e.ctrlKey) return
  if (key === 'KeyM' && !e.repeat) toggleSound()
  if (mode === 'menu') {
    const dir = controls[key]
    if (['left', 'right', 'gas', 'brake'].includes(dir)) {
      e.preventDefault()
      unlock()
      const cols = getComputedStyle($('roster')).gridTemplateColumns.split(' ').length
      select(chosen + { left: -1, right: 1, gas: -cols, brake: cols }[dir])
      document.activeElement.blur()
    }
    if (
      key === 'Enter' &&
      !e.repeat &&
      (document.activeElement === document.body || document.activeElement.matches('.card[aria-pressed=true]'))
    ) {
      e.preventDefault()
      start()
    }
  } else if (mode === 'race') {
    if (key === 'Escape' || key === 'KeyP') {
      e.preventDefault()
      if (!e.repeat) pause()
    } else if (controls[key]) {
      e.preventDefault()
      if (!e.repeat) taps.add(controls[key])
      if (!e.shiftKey) shiftedDirections.clear()
      if (e.shiftKey && ['left', 'right'].includes(controls[key])) shiftedDirections.add(key)
      keys.add(key)
    }
  } else if (mode === 'paused' && key === 'KeyP' && !e.repeat) resume()
})
window.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  shiftedDirections.delete(e.code)
  if (!e.shiftKey) shiftedDirections.clear()
})
window.addEventListener('blur', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
document.querySelectorAll('[data-action]').forEach((btn) => {
  btn.onpointerdown = (e) => {
    btn.setPointerCapture(e.pointerId)
    taps.add(btn.dataset.action)
    pointers.set(e.pointerId, btn.dataset.action)
    btn.classList.add('down')
  }
  btn.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
    btn.classList.remove('down')
  }
  btn.oncontextmenu = (e) => e.preventDefault()
})
function resize() {
  if (!race) return
  const canvas = $('view')
  canvas.height = Math.max(216, Math.min(360, Math.round(innerHeight * 0.36)))
  canvas.width = Math.round((canvas.height * innerWidth) / innerHeight)
  race.draw(canvas, $('sky'), $('karts'))
}
window.addEventListener('resize', resize)
let animation
function frame(now) {
  if (mode !== 'race') return
  let dt = Math.max(0, Math.min(0.12, (now - lastFrame) / 1000))
  lastFrame = now
  const inputs = new Set([...Array.from(keys, (k) => controls[k]), ...pointers.values(), ...taps])
  if (dt > 0) taps.clear()
  if (shiftedDirections.size) inputs.add('drift')
  if (coarse) inputs.add('gas')
  while (dt > 0 && !race.done) {
    race.step(Math.min(dt, 1 / 90), inputs, beep)
    dt -= 1 / 90
  }
  race.draw($('view'), $('sky'), $('karts'))
  if (sound && !race.done) music?.update(race.time, race.lap)
  write('place', rank(race.place))
  write('lap', 'LAP ' + race.lap + '/3')
  write('time', clock(Math.max(0, race.time)))
  write('speed', Math.round(race.player.speed * 3.6) + ' KM/H')
  write('notice', race.notice)
  const corner = race.corner
  $('corner').hidden = !corner
  if (corner) {
    write('cornerText', race.driftDir ? 'DRIFT' : corner.speed + ' KM/H')
    $('corner').classList.toggle('hot', !race.driftDir && race.player.speed * 3.6 > corner.speed)
    $('corner').classList.toggle('sliding', !!race.driftDir)
    $('corner')
      .querySelector('svg')
      .classList.toggle('flip', corner.side < 0)
  }
  const ready = race.charge >= 100
  write('powerLabel', (coarse ? '' : 'X  ') + racers[chosen].power + (ready ? ' READY' : ''))
  $('ability').classList.toggle('ready', ready)
  $('powerBar').firstElementChild.style.width = race.charge + '%'
  $('touch').classList.toggle('charged', ready)
  $('notice').classList.toggle('danger', race.notice === 'DODGE!' || race.notice === 'CRASH!')
  if (race.done) finish()
  else animation = requestAnimationFrame(frame)
}
