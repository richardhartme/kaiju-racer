const test = require('node:test')
const assert = require('node:assert/strict')
const { Race, racers, lengthM, finishM, sample } = require('../race.js')
const silent = () => {}
const gas = new Set(['gas'])

test('countdown holds all four karts on the grid', () => {
  const race = new Race(0, racers)
  const grid = race.bots.map((bot) => bot.m)
  for (let i = 0; i < 170; i++) race.step(1 / 60, gas, silent)
  assert.equal(race.player.m, 0)
  assert.deepEqual(
    race.bots.map((bot) => bot.m),
    grid,
  )
  assert.equal(race.notice, '1')
})

test('boost pads only trigger in the marked lane', () => {
  for (const x of [0, 5]) {
    const race = new Race(0, racers)
    race.time = 2
    Object.assign(race.player, { x, m: 65.9, speed: 35 })
    race.step(1 / 60, gas, silent)
    assert.equal(race.player.boost > 0, x === 0)
  }
})

test('releasing a charged drift boosts the kart', () => {
  const race = new Race(2, racers)
  race.time = 2
  Object.assign(race.player, { m: 150, speed: 40 })
  const right = new Set(['gas', 'right', 'drift'])
  for (let i = 0; i < 36; i++) race.step(1 / 60, right, silent)
  assert.equal(race.player.boost, 0)
  race.step(1 / 60, gas, silent)
  assert.ok(race.player.boost > 0)
  assert.equal(race.drift, 0)
})

test('a later finish with more overshoot cannot beat a previous finisher', () => {
  const race = new Race(0, racers)
  race.time = 80
  race.lap = 3
  Object.assign(race.bots[0], { m: finishM + 0.01, finishTime: 79 })
  Object.assign(race.player, { m: finishM - 0.01, speed: 40 })
  race.step(1 / 60, gas, silent)
  assert.equal(race.done, true)
  assert.equal(race.place, 2)
  assert.ok(race.time > 80 && race.time < 80.001)
})

for (const [id, { name }] of racers.entries()) {
  test(name + ' can win a full three-lap race with controlled drifting, powers and ramps', () => {
    const race = new Race(id, racers)
    const laps = new Set()
    let keys
    for (let tick = 0; tick < 60 * 100 && !race.done; tick++) {
      // Correct steering every tenth of a second, without modifying race state.
      if (tick % 6 === 0) {
        const p = race.player
        const next = race.objects.find((o) => o.m > p.m && o.m < p.m + 43 && o.kind !== 'crystal')
        let line = 0
        if (next?.kind === 'ramp') line = next.x
        else if (next?.kind === 'block' && next.x === 0 && !p.air) line = -5
        let error = (line - p.x) * 2
        const bend = sample(p.m + 3).curve
        keys = new Set(['gas'])
        if (race.time > 1.5 && race.charge >= 100) keys.add('power')
        if (bend && !p.air) {
          keys.add('drift')
          if (!race.driftDir) error = Math.sign(bend) * 20
          else
            error += bend * p.speed * Math.min(60, p.speed) * 0.29 - Math.sign(bend) * 17 - race.slide * 0.55
        }
        if (Math.abs(error) > 2) keys.add(error > 0 ? 'right' : 'left')
      }
      race.step(1 / 60, keys, silent)
      laps.add(race.lap)
    }
    assert.deepEqual([...laps], [1, 2, 3])
    assert.ok(race.done && race.player.m >= lengthM * 3)
    assert.equal(race.place, 1)
  })
}

function running(id = 0) {
  const race = new Race(id, racers)
  race.time = 2
  race.player.speed = 40
  return race
}

test('inside line gains ground on the outside at equal speeds', () => {
  const race = running()
  const kart = { m: 150, speed: 40 }
  assert.ok(race.distance({ ...kart, x: 5 }, 1) > race.distance({ ...kart, x: -5 }, 1))
})

test('drafting behind a rival launches a pass, but the next lane does not', () => {
  for (const x of [0, 5]) {
    const race = running()
    race.player.m = 5
    race.player.x = x
    for (let t = 0; t < 48; t++) {
      Object.assign(race.bots[0], { speed: 40, m: race.player.m + 10, x: 0 })
      race.step(1 / 60, gas, silent)
    }
    assert.equal(race.notice === 'SLINGSHOT!', x === 0)
  }
})

test('a barricade breaks a drift charge and drops speed', () => {
  const race = running()
  Object.assign(race.player, { m: 139.8, x: 5 })
  race.drift = 0.6
  race.step(1 / 60, new Set(['gas', 'drift', 'right']), silent)
  assert.equal(race.drift, 0)
  assert.ok(race.player.speed >= 28 && race.player.speed < 29 && race.player.hit > 0)
})

test('ramp launches over the double barricade and a flip boosts the landing', () => {
  const race = running()
  Object.assign(race.player, { m: 197.9, x: -5 })
  race.step(1 / 60, gas, silent)
  assert.ok(race.player.air > 0)
  race.step(1 / 60, new Set(['drift', 'gas']), silent)
  assert.equal(race.player.trick, true)
  for (let n = 0; n < 62; n++) race.step(1 / 60, gas, silent)
  assert.ok(race.player.m > 227 && race.player.air === 0 && race.player.boost > 1.4)
  assert.equal(race.notice, 'TRICK BOOST!')
})

test('each power targets a different part of the pack and consumes a charge', () => {
  for (const id of [0, 1, 2, 3]) {
    const race = running(id)
    Object.assign(race.player, { m: 100 })
    for (const [i, b] of race.bots.entries())
      Object.assign(b, { m: [90, 120, 170][i], x: [5, 0, 5][i], speed: 40 })
    race.step(1 / 60, new Set(['power']), silent)
    assert.deepEqual(
      race.bots.map((b) => !!b.hit),
      [
        [false, true, false],
        [true, true, false],
        [false, false, false],
        [false, false, true],
      ][id],
    )
    assert.equal(race.player.air > 0, id === 2)
    assert.ok(race.charge < 1 && race.player.invulnerable > 0)
  }
})

test('a marked lane can be dodged or shielded before impact', () => {
  for (const response of ['stay', 'move', 'shield']) {
    const race = running()
    race.nextAttack = 2
    race.step(1 / 60, gas, silent)
    assert.equal(race.notice, 'DODGE!')
    if (response === 'move') race.player.x = 5
    race.attack.fire = race.time + 0.01
    race.step(1 / 60, response === 'shield' ? new Set(['power']) : gas, silent)
    assert.equal(race.player.hit > 0, response === 'stay')
  }
})

test('crystals recharge a spent power and the placement changes each lap', () => {
  const race = running()
  race.charge = 0
  race.player.m = 41.9
  race.step(1 / 60, gas, silent)
  assert.ok(race.charge >= 60 && race.charge < 61)
  const ramps = race.objects.filter((o) => o.kind === 'ramp')
  assert.notEqual(ramps[0].x, ramps[2].x)
})

// Isolate the first right-hander from race traffic and items. All drivers
// enter on the same line after reaching top speed on the starting straight.
function runBend(id, style) {
  const race = running(id)
  race.bots = []
  race.objects = []
  race.nextAttack = Infinity
  const p = race.player
  p.m = 70
  p.speed = 47 + racers[id].stats[0] * 2
  const entryTime = race.time
  let entrySpeed, peakSpeed, impact
  for (let tick = 0; p.m < 206 && tick < 600; tick++) {
    const keys = new Set(['gas'])
    if (p.m >= 94) {
      entrySpeed ??= p.speed
      if (style === 'brake') {
        // Brake for the apex and get back on the gas as the road opens.
        if (p.m > 106 && p.m < 176 && p.speed > 43) keys.add('brake')
        if (p.x < 2) keys.add('right')
      } else if (style === 'drift') {
        if (p.m < 198) keys.add('drift')
        if (!race.driftDir || p.x < -1.5) keys.add('right')
        else if (p.x > 1.5) keys.add('left')
      } else keys.add('right')
    }
    race.step(1 / 60, keys, silent)
    if (race.crashes && !impact) impact = { speed: p.speed, x: p.x, slide: race.slide }
    peakSpeed = Math.max(peakSpeed || 0, p.speed)
  }
  assert.ok(p.m >= 206)
  return { race, impact, entrySpeed, peakSpeed, elapsed: race.time - entryTime }
}

for (const [id, { name }] of racers.entries()) {
  test(name + ' runs wide at full lock, can brake safely, and exits faster with a drift', () => {
    const flat = runBend(id, 'flat')
    const safe = runBend(id, 'brake')
    const drift = runBend(id, 'drift')
    assert.ok(flat.entrySpeed * 3.6 >= 190)
    assert.equal(flat.race.crashes, 1)
    assert.ok(flat.impact.x < 0 && flat.impact.slide > 0)
    assert.ok(flat.impact.speed > flat.entrySpeed * 0.55 && flat.impact.speed < flat.entrySpeed * 0.8)
    assert.equal(safe.race.crashes, 0)
    assert.equal(drift.race.crashes, 0)
    assert.ok(safe.elapsed < flat.elapsed)
    assert.ok(drift.elapsed < safe.elapsed)
    assert.ok(drift.race.player.boost > 0)
    assert.ok(drift.peakSpeed > flat.entrySpeed)
  })
}

test('a wall impact interrupts a boosted slide without repeated hits during recovery', () => {
  for (const side of [-1, 1]) {
    const race = running()
    Object.assign(race.player, { m: 80, x: side * 9.55, speed: 70, boost: 1 })
    race.slide = side * 15
    race.driftDir = side
    race.drift = 1.4
    race.step(1 / 60, new Set(['drift', 'gas']), silent)
    assert.equal(race.notice, 'CRASH!')
    assert.equal(race.player.boost, 0)
    assert.equal(race.drift, 0)
    assert.equal(race.driftDir, 0)
    for (let tick = 0; tick < 31; tick++) race.step(1 / 60, gas, silent)
    assert.equal(race.crashes, 1)
    assert.ok(Math.abs(race.player.x) < 8)
  }
})

test('a straight slide earns no charge and a brake tap cancels boost', () => {
  const race = running()
  race.player.m = 20
  race.objects = []
  race.bots = []
  race.step(1 / 60, new Set(['gas', 'drift', 'right']), silent)
  for (let i = 0; i < 15; i++) race.step(1 / 60, new Set(['gas', 'drift']), silent)
  assert.equal(race.drift, 0)
  race.player.boost = 1
  race.step(1 / 60, new Set(['gas', 'brake']), silent)
  assert.equal(race.player.boost, 0)
})

test('each speed cap applies on a clear straight, and braking advice follows the next bend', () => {
  for (const [id, normal] of [198, 191, 191, 205].entries()) {
    const r = running(id)
    r.bots = []
    r.objects = []
    Object.assign(r.player, { m: 0, x: 4, speed: 52 })
    for (let i = 0; i < 60; i++) r.step(1 / 60, gas, silent)
    assert.equal(Math.round(r.player.speed * 3.6), normal)
    assert.equal(r.corner.side, 1)
    assert.ok(r.corner.speed >= 145 && r.corner.speed <= 155)
    r.player.boost = 1
    for (let i = 0; i < 19; i++) r.step(1 / 60, gas, silent)
    assert.equal(Math.round(r.player.speed * 3.6), 252)
    r.player.m = 210
    assert.equal(r.corner.side, -1)
  }
})

test('a glancing scrape preserves more momentum than a direct hit at the same speed', () => {
  function hit(speedAcross) {
    const race = running()
    Object.assign(race.player, { m: 10, x: 9.595, speed: 55 })
    race.slide = speedAcross
    race.step(1 / 90, gas, silent)
    assert.equal(race.crashes, 1)
    const after = race.player.speed
    for (let i = 0; i < 20; i++) race.step(1 / 90, new Set(['gas', 'left']), silent)
    assert.ok(race.turn < 0 && race.player.speed > after)
    assert.equal(race.crashes, 1)
    return after
  }
  const scrape = hit(1)
  const hard = hit(15)
  assert.ok(scrape > 55 * 0.85 && scrape < 55)
  assert.ok(hard >= 55 * 0.6 && hard < 55 * 0.65)
})
