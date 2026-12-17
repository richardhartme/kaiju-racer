const racers = [
  { name: 'REXOR', power: 'BEAM', color: '#4df5ae', dark: '#006572', stats: [4, 3, 4] },
  { name: 'BRUTUS', power: 'SLAM', color: '#ff7156', dark: '#92163b', stats: [3, 5, 3] },
  { name: 'LUMA', power: 'FLIGHT', color: '#df94ff', dark: '#5534a5', stats: [3, 4, 5] },
  { name: 'VOLTAR', power: 'BOLT', color: '#ffce3a', dark: '#ab3e11', stats: [5, 3, 2] },
]

const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const wrap = (x, n) => ((x % n) + n) % n
const halfWidth = 8
const pads = [
  [66, 0],
  [234, -3.8],
  [386, 3.8],
  [565, 0],
  [737, 3.8],
  [896, -3.8],
]

// A half circuit turns exactly 180 degrees. Repeating it closes the loop.
// The same metre samples drive the physics, road projection and minimap.
function buildCircuit() {
  const half = [
    [94, 0],
    [112, 105],
    [42, 0],
    [76, -55],
    [44, 0],
    [118, 130],
    [34, 0],
  ]
  const points = []
  let heading = 0,
    x = 0,
    y = 0
  for (const [length, degrees] of [...half, ...half]) {
    for (let m = 0; m < length; m++) {
      const ramp = Math.min(1, (m + 0.5) / 14, (length - m - 0.5) / 14)
      const curve = (((degrees * Math.PI) / 180) * ramp) / (length - 14)
      points.push({ x, y, curve, heading })
      heading += curve
      x += Math.cos(heading)
      y += Math.sin(heading)
    }
  }
  return points
}
const circuit = buildCircuit()
const lengthM = circuit.length
const finishM = lengthM * 3
const sample = (m) => circuit[wrap(Math.floor(m), lengthM)]
const maxSpeed = (stats) => 47 + stats[0] * 2
const acceleration = (stats) => 13 + stats[1] * 2.8
const boostSpeed = 70
const gripFor = (stats) => 13 + stats[2] * 0.6
const cornerLoad = 0.455
const wallX = 9.6
const wallCooldown = 1.65
const reboundTime = 0.18

// Each lap has different safe lanes. A jump lane goes over a double barricade.
// The alternative is to stay on the ground and aim for the gap or pad.
function layOutRace(seed) {
  const objects = []
  for (let lap = 0; lap < 3; lap++) {
    const add = (m, x, kind) => objects.push({ m: lap * lengthM + m, x, kind })
    const lane = (i) => 5 * (wrap(lap + seed + i, 3) - 1)
    for (const [i, at] of [42, 315, 506, 744, 928].entries()) {
      add(at, lane(i + 1), 'crystal')
      if (i === 0 || lap === 0) add(at, lane(i + 2), 'crystal')
    }
    for (const [i, at] of [140, 424, 838].entries()) {
      add(at, lane(2 * i + 2), 'block')
      if (lap === 2) add(at, lane(2 * i + 1), 'block')
    }
    for (const [i, at] of [198, 610].entries()) {
      const side = (lap + i + seed) % 2 ? 1 : -1
      add(at, side * 4.9, 'ramp')
      add(at + 29, side * 5, 'block')
      add(at + 29, 0, 'block')
    }
  }
  return objects.sort((a, b) => a.m - b.m)
}

function makeKart(id, x, m) {
  return { id, x, m, speed: 0, boost: 0, air: 0, hit: 0, invulnerable: 0 }
}

class Race {
  constructor(id, roster, seed = 0) {
    this.seed = seed
    this.roster = roster
    this.draft = 0
    this.slide = 0
    this.rush = 0
    this.callout = ''
    this.until = 0
    this.time = -3
    this.lap = 1
    this.place = 4
    this.done = false
    this.banner = 0
    this.objects = layOutRace(seed)
    this.player = makeKart(id, 0, 0)
    this.bots = [1, 2, 3].map((n) => makeKart((id + n) % 4, [-4, 4, 0][n - 1], 4 + n * 3))
    this.field = [this.player, ...this.bots]
    this.charge = 100
    this.nextAttack = 5.5
    this.shots = 0
    this.attack = null
    this.turn = 0
    this.drift = 0
    this.driftDir = 0
    this.wallTimer = 0
    this.wallSide = 0
    this.trails = []
    this.crashes = 0
    this.bump = 0
    this.skyAngle = 0
  }

  announce(text, seconds = 0.75) {
    this.callout = text
    this.until = this.time + seconds
  }

  get rebounding() {
    return this.wallTimer > wallCooldown - reboundTime
  }

  // Preview roughly one second ahead and compute the speed a non-drifting
  // kart can sustain through the sharpest part of this bend at full lock.
  get corner() {
    const p = this.player
    if (p.air || this.rebounding || p.speed < 12) return null
    let peak = 0
    const ahead = Math.min(finishM - p.m, p.speed * 1.2)
    for (let i = 0; i < ahead + 14 && p.m + i < finishM; i += 2) {
      if (!peak && i > ahead) break
      const c = sample(p.m + i).curve
      if (peak && peak * c <= 0) break
      if (Math.abs(c) > Math.abs(peak)) peak = c
    }
    if (Math.abs(peak) < 0.01) return null
    const limit = Math.sqrt(gripFor(this.roster[p.id].stats) / (cornerLoad * Math.abs(peak)))
    return { side: Math.sign(peak), speed: Math.floor((limit * 3.6) / 5) * 5 }
  }

  get notice() {
    if (this.time < 0) return String(Math.ceil(-this.time))
    if (this.wallTimer > wallCooldown - 0.5) return 'CRASH!'
    if (this.attack && !this.attack.resolved && !this.player.invulnerable && !this.player.air)
      return Math.abs(this.player.x - this.attack.x) < 2.55 ? 'DODGE!' : 'CLEAR'
    if (this.banner > this.time) return this.lap === 3 ? 'FINAL LAP' : 'LAP ' + this.lap
    if (this.time < 0.8 && !this.effect) return 'GO!'
    if (this.player.speed === 0 && this.time < 10 && !this.effect) return 'UP / W TO DRIVE'
    if (this.time < this.until) return this.callout
    if (this.player.boost > 0) return 'BOOST!'
    if (this.draft > 0.15) return 'DRAFTING'
    if (!this.player.air && !this.player.invulnerable && Math.abs(this.player.x) > halfWidth)
      return 'OFF TRACK!'
    return ''
  }

  step(dt, input, tone) {
    if (this.done) return
    const before = this.time
    this.time += dt
    if (before < 0) {
      if (Math.floor(before) !== Math.floor(this.time)) tone(this.time < 0 ? 390 : 790, 0.4)
      return
    }
    const p = this.player
    this.battle(dt, input, tone)
    if (p.air && p.flight === 1.02 && input.has('drift') && !this.wasDrifting && p.air > 0.35) {
      p.trick = true
      p.trickAt = p.air
      this.announce('FLIP!', 0.45)
      tone(600, 0.25, 0, 'triangle', 0.12, 1600)
    }
    this.wasDrifting = input.has('drift')
    // Staying in a rival's wake builds a slingshot. Pull out to pass.
    const inWake =
      !p.air &&
      p.speed > 15 &&
      this.bots.some(
        (b) => !b.finishTime && !b.air && b.m - p.m > 2 && b.m - p.m < 19 && Math.abs(p.x - b.x) < 1.95,
      )
    if (inWake && !p.boost && !p.hit && !this.wallTimer) {
      this.draft += dt
      if (this.draft >= 0.72) {
        p.boost = 1.18
        this.draft = 0
        this.announce('SLINGSHOT!')
        tone(200, 0.48, 0, 'triangle', 0.15, 1100)
      }
    } else this.draft = Math.max(0, this.draft - dt * 2)
    this.drivePlayer(dt, input, tone)
    if (this.driftDir && p.m - (this.trails.at(-1)?.m ?? -1) > 0.7) this.trails.push({ m: p.m, x: p.x })
    while (this.trails.length && p.m - this.trails[0].m > 6) this.trails.shift()

    this.bump -= dt
    for (const [i, bot] of this.bots.entries()) {
      if (bot.finishTime !== undefined) continue

      const bend = sample(bot.m + 10).curve
      this.driveBot(bot, i, bend, dt)
      this.advance(bot, dt, tone)
      if (
        !p.air &&
        !bot.air &&
        this.bump < 0 &&
        Math.abs(bot.m - p.m) < 1.65 &&
        Math.abs(bot.x - p.x) < 1.9
      ) {
        const side = p.x < bot.x ? -1 : 1
        if (p.boost <= 0 && !p.invulnerable) {
          p.x = clamp(p.x + side * 0.8, -wallX, wallX)
          p.speed *= 0.91
        }
        bot.x = clamp(bot.x - side * 1.7, -7, 7)
        bot.speed *= 0.82
        this.bump = 0.6
        tone(135, 0.24, 0, 'sawtooth', 0.05, 36)
      }
    }
    this.place =
      1 +
      this.bots.filter((bot) =>
        bot.finishTime !== undefined ? bot.finishTime < (p.finishTime ?? Infinity) : bot.m > p.m,
      ).length
    if (p.finishTime !== undefined) {
      this.done = true
      this.time = p.finishTime
    } else if (p.m >= lengthM * this.lap) {
      this.lap++
      this.banner = this.time + 1.4
      tone(660, 0.25)
      tone(880, 0.35, 0.12)
    }
  }

  // Steering supplies a limited amount of grip. The corner's demand grows
  // with speed squared, so a fast kart can run wide even at full steering.
  drivePlayer(dt, input, tone) {
    const p = this.player
    const stats = this.roster[p.id].stats
    const curve = sample(p.m).curve
    const steer = Number(input.has('right')) - Number(input.has('left'))
    const brake = input.has('brake')
    const onRoad = Math.abs(p.x) <= halfWidth
    this.wallTimer = Math.max(0, this.wallTimer - dt)
    const canSlide = !p.hit && !p.air && !this.rebounding && (onRoad || this.driftDir) && p.speed > 20
    const holding = input.has('drift')
    if (this.driftDir && (!holding || !canSlide)) {
      if (!holding && !brake && onRoad && canSlide && this.drift >= 0.55) {
        const charged = this.drift >= 1.15
        p.boost = Math.max(p.boost, charged ? 1.65 : 0.94)
        this.announce(charged ? 'SUPER DRIFT!' : 'DRIFT BOOST')
        tone(270, 0.6, 0, 'triangle', 0.13, 1300)
      }
      this.endDrift()
    }
    if (canSlide && holding && steer && !this.driftDir) {
      this.driftDir = steer
      this.slide -= steer * 3
      tone(340, 0.24, 0, 'sawtooth', 0.03, 145)
    }
    // The rear steps out. Neutral steering holds the arc, steering in
    // tightens it and steering out opens it. Only sliding into a bend charges.
    if (this.driftDir && curve * this.driftDir > 0.003) {
      const previous = this.drift
      this.drift += dt
      if (previous < 0.55 && this.drift >= 0.55) tone(780, 0.19)
      if (previous < 1.15 && this.drift >= 1.15) tone(1140, 0.24)
    }
    this.turn += (steer - this.turn) * Math.min(1, dt * (this.driftDir ? 7 : 7 + stats[2]))
    const grip = gripFor(stats)
    const turning = this.driftDir ? this.driftDir * (grip + 1.9) + this.turn * 12 : this.turn * grip
    const push = this.driftDir ? 0.29 * p.speed * Math.min(p.speed, 60) : cornerLoad * p.speed * p.speed
    const lateral = turning * Math.min(1, p.speed / 20) - (p.air ? 0 : curve * push)
    if (!this.rebounding) {
      this.slide += (lateral - this.slide) * Math.min(1, dt * (this.driftDir ? 6 : 12))
    } else this.slide *= Math.exp(-dt * 3.2)
    p.x += this.slide * dt
    if (Math.abs(p.x) >= wallX) {
      const side = Math.sign(p.x)
      p.x = side * wallX
      if (!p.air && !this.wallTimer && p.speed > 12) this.crash(side, tone)
      else if (this.slide * side > 0) this.slide = 0
    }

    const off = Math.abs(p.x) > halfWidth && !p.air
    const limit = off ? 26 : p.boost ? boostSpeed : maxSpeed(stats)
    if (brake) {
      p.boost = 0
      p.speed = Math.max(0, p.speed - 50 * dt)
    } else if (!this.rebounding) {
      if (p.speed > limit) p.speed = Math.max(limit, p.speed - (off ? 20 : 25) * dt)
      else if (input.has('gas') || p.boost) {
        // Bring acceleration back progressively so the kart doesn't surge into the rail again.
        const traction = 1 - 0.85 * (this.wallTimer / wallCooldown)
        p.speed = Math.min(limit, p.speed + (p.boost ? 72 : acceleration(stats) * traction) * dt)
      } else p.speed = Math.max(0, p.speed - 16 * dt)
    }
    this.rush += ((p.boost ? 1 : clamp((p.speed - 42) / 48, 0, 0.38)) - this.rush) * dt * 7
    this.skyAngle += curve * this.distance(p, dt)
    this.advance(p, dt, tone)
  }

  endDrift() {
    this.driftDir = 0
    this.drift = 0
  }

  crash(side, tone) {
    const p = this.player
    // Glancing along a rail should preserve momentum even at boost speed.
    const severity = clamp(Math.abs(this.slide) / 10, 0, 1)
    p.speed *= 0.9 - 0.3 * severity
    this.slide = -side * (13 + severity * 4)
    this.turn = 0
    this.wallTimer = wallCooldown
    this.wallSide = side
    this.crashes++
    this.endDrift()
    this.draft = 0
    p.boost = 0
    p.hit = 0.23
    p.invulnerable = 0.85
    this.until = 0
    tone(176, 0.4, 0, 'sawtooth', 0.13, 32)
    tone(84, 0.55, 0.04, 'square', 0.07, 22)
  }

  usePower(tone) {
    const p = this.player
    this.charge = 0
    p.hit = 0
    p.invulnerable = 1.65
    p.trick = false
    this.effect = { start: this.time, x: p.x, targets: [] }
    const effect = this.effect
    const active = this.bots.filter((b) => b.finishTime === undefined)
    switch (p.id) {
      case 0: // A piercing beam rewards lining up several rivals at once.
        effect.targets = active.filter((b) => b.m >= p.m - 2 && b.m - p.m < 96 && Math.abs(b.x - p.x) < 3.6)
        p.boost = Math.max(p.boost, 1.05)
        break
      case 1: // Slam in either direction, even when defending a lead.
        effect.targets = active.filter((b) => Math.abs(b.m - p.m) < 32)
        p.boost = Math.max(p.boost, 1.35)
        break
      case 2: // Cross barricades and shoulders at full speed.
        p.invulnerable = 2.7
        p.air = p.flight = 2.2
        p.boost = 2.55
        break
      case 3: // Lightning hunts the leader anywhere on the course.
        effect.targets = active
          .filter((b) => b.m > p.m)
          .sort((a, b) => b.m - a.m)
          .slice(0, 1)
        p.boost = Math.max(p.boost, effect.targets.length ? 0.75 : 1.8)
        break
    }
    for (const bot of effect.targets) this.strike(bot, p.id === 3 ? 0.42 : 0.53, tone)
    this.announce(this.roster[p.id].power + '!', 1)
    tone([920, 134, 490, 1600][p.id], 0.5, 0, 'sawtooth', 0.065, p.id === 2 ? 1700 : 64)
    tone(100, 0.65, 0.08, 'triangle', 0.12, 750)
  }

  strike(kart, loss, tone) {
    if (kart.invulnerable > 0 || kart.air > 0) return
    kart.speed *= 1 - loss
    kart.boost = 0
    kart.hit = 0.56
    kart.invulnerable = 1.1
    if (kart === this.player) {
      this.endDrift()
      this.draft = 0
      this.announce('SMASH!', 0.65)
      tone(155, 0.37, 0, 'sawtooth', 0.08, 36)
    }
  }

  battle(dt, input, tone) {
    const p = this.player
    const pressed = input.has('power')
    if (pressed && !this.firing && this.charge >= 100) this.usePower(tone)
    this.firing = pressed
    this.charge = Math.min(100, this.charge + this.distance(p, dt) * 0.073)
    if (this.effect && this.time - this.effect.start > 1.1) this.effect = null
    // A rival locks a strip of road, then fires after a visible warning.
    if (!this.attack && this.time >= this.nextAttack) {
      const threats = this.bots.filter((b) => !b.finishTime && !b.hit && Math.abs(b.m - p.m) < 85)
      if (threats.length && p.speed > 16) {
        const source = threats[(this.seed + this.shots++) % threats.length]
        this.attack = { source, x: p.x, fire: this.time + 1.5 }
        tone(460, 0.18)
        tone(460, 0.18, 0.21)
      }
      this.nextAttack = this.time + (this.attack ? 9 - this.lap : 1)
    }
    const a = this.attack
    if (!a) return
    if (!a.resolved && a.source.hit) {
      this.attack = null
      return
    }
    if (!a.resolved && this.time >= a.fire) {
      a.resolved = true
      if (Math.abs(p.x - a.x) < 2.55 && !p.invulnerable && !p.air) this.strike(p, 0.44, tone)
      else {
        this.announce(p.invulnerable || p.air ? 'BLOCKED!' : 'DODGED!')
        this.charge = Math.min(100, this.charge + 23)
        tone(680, 0.22, 0, 'triangle', 0.1, 1040)
      }
    }
    if (this.time > a.fire + 0.38) this.attack = null
  }

  driveBot(bot, i, bend, dt) {
    const p = this.player
    const spec = this.roster[bot.id].stats
    const pace = 1.2 - i * 0.95 + Math.sin(this.time * 0.8 + i * 2 + this.seed) * 1.9
    const catchUp = clamp((p.m - bot.m) * 0.12, -8.5, 16.5)
    const target = bot.boost > 0 ? 60 : 45 + spec[0] * 0.9 + pace + catchUp - Math.abs(bend) * 345
    bot.speed += clamp(target - bot.speed, -14 * dt, acceleration(spec) * dt)
    // Race toward the apex, move around slower karts, then commit to a lane
    // on approach to a ramp or road block.
    const phase = Math.floor((bot.m + 24) / 112)
    let lane = 4 * (wrap(i + phase + this.seed, 3) - 1) + Math.sin(bot.m * 0.035 + i) + bend * 112
    for (const other of this.field) {
      if (other === bot || other.finishTime || other.m < bot.m || other.m - bot.m > 10) continue
      if (Math.abs(other.x - lane) < 2.7) lane = other.x + (other.x <= 0 ? 3.5 : -3.5)
    }
    const next = this.objects.find((o) => o.m > bot.m && o.m < bot.m + 48 && o.kind !== 'crystal')
    if (next?.kind === 'ramp' && (phase + i + this.seed) % 3 !== 0) lane = next.x
    if (next?.kind === 'block' && !bot.air && Math.abs(next.x - lane) < 2.6) {
      lane = next.x === 0 ? (i === 0 ? 5 : -5) : -next.x
    }
    bot.x += clamp(clamp(lane, -6.6, 6.6) - bot.x, -8 * dt, 8 * dt)
  }

  encounter(kart, dt, travel, tone) {
    const human = kart === this.player
    kart.invulnerable = Math.max(0, kart.invulnerable - dt)
    kart.hit = Math.max(0, kart.hit - dt)
    if (kart.air > 0) {
      kart.air = Math.max(0, kart.air - dt)
      if (!kart.air && kart.flight === 1.02) {
        kart.boost = Math.max(kart.boost, kart.trick ? 1.6 : 0.7)
        if (human) {
          this.announce(kart.trick ? 'TRICK BOOST!' : 'LANDED!')
          tone(170, 0.3, 0, 'triangle', 0.12, 670)
        }
      }
    }
    for (const o of this.objects) {
      if (o.m <= kart.m || o.m > kart.m + travel || Math.abs(o.x - kart.x) > 2.38) continue
      if (o.kind === 'crystal' && human && !kart.air) {
        const full = this.charge >= 100
        this.charge = Math.min(100, this.charge + 60)
        if (full) kart.boost = Math.max(kart.boost, 0.78)
        this.announce(full ? 'OVERDRIVE!' : this.charge >= 100 ? 'POWER READY' : '+60 POWER')
        tone(730, 0.18)
        tone(1095, 0.26, 0.065)
      }
      if (o.kind === 'ramp' && kart.speed >= 24 && !kart.air) {
        kart.air = kart.flight = 1.02
        kart.trick = false
        kart.boost = Math.max(kart.boost, 1.02)
        if (human) {
          this.announce('DRIFT TO FLIP', 0.85)
          tone(260, 0.46, 0, 'triangle', 0.14, 1040)
        }
      }
      if (o.kind === 'block' && !kart.air) {
        if (kart.invulnerable && human && !kart.hit) this.announce('CRUSH!')
        else this.strike(kart, 0.3, tone)
      }
    }
  }

  // Inside lines cover less ground for the same change in heading.
  distance(kart, dt) {
    return (kart.speed * dt) / (1 - sample(kart.m).curve * kart.x * 0.82)
  }

  advance(kart, dt, tone) {
    kart.boost = Math.max(0, kart.boost - dt)
    const d = kart.m % lengthM,
      travel = this.distance(kart, dt)
    for (const [m, x] of pads) {
      if (!kart.air && !kart.hit && d < m && d + travel >= m && Math.abs(kart.x - x) < 2.45) {
        kart.boost = Math.max(1.4, kart.boost)
        if (kart === this.player) tone(240, 0.6, 0, 'triangle', 0.15, 1350)
      }
    }
    this.encounter(kart, dt, travel, tone)
    kart.m += travel
    if (kart.m >= finishM) kart.finishTime = this.time - ((kart.m - finishM) / travel) * dt
  }

  draw(canvas, sky, sprites) {
    const ctx = canvas.getContext('2d')
    const { width: w, height: h } = canvas
    ctx.imageSmoothingEnabled = false
    const p = this.player,
      portrait = w < h
    const horizon = Math.floor(h * (portrait ? 0.42 : 0.38))
    const focal = Math.min(h * 0.81, w * 0.88) * (1 - 0.12 * this.rush)
    const eye = 4.3 + 0.32 * this.rush
    const camera = (eye * focal) / (h * 0.44)
    const center = w / 2 + this.slide * Math.min(h, w) * 0.0027
    const fill = (x, y, width, height, c) => {
      ctx.fillStyle = c
      ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(width), Math.ceil(height))
    }

    // Scroll a repeating skyline behind the far edge of the circuit.
    const skyW = Math.max(Math.round(horizon * 3.25), w)
    const shift = wrap(Math.round((this.skyAngle * skyW) / Math.PI), 2 * skyW)
    if (sky.naturalWidth) {
      for (let tile = 0; tile < 3; tile++) {
        const left = tile * skyW - shift
        if (left > w || left + skyW < 0) continue
        ctx.save()
        ctx.translate(tile === 1 ? left + skyW : left, 0)
        if (tile === 1) ctx.scale(-1, 1)
        ctx.drawImage(sky, 0, 90, 1672, 620, 0, 0, skyW, horizon)
        // Reflect the city in the water below the elevated roadway.
        ctx.translate(0, horizon)
        ctx.translate(0, horizon * 0.55)
        ctx.scale(1, -1)
        ctx.drawImage(sky, 0, 405, 1672, 305, 0, 0, skyW, horizon * 0.55)
        ctx.restore()
      }
    } else fill(0, 0, w, horizon, '#b43f97')

    fill(0, horizon, w, h - horizon, '#2d2266a8')
    fill(0, horizon * 1.54, w, h, '#2d2266')
    for (let i = 0; i < 145; i++) {
      const row = wrap(i * 37, horizon * 0.54)
      const x = wrap(i * 167 - shift + (Math.floor(p.m * 0.08) % 4), w)
      fill(x, horizon + row, 3 + (i % 9), 1, i % 4 ? '#45348899' : '#f99bb581')
    }

    // Integrate the road ahead in camera space. Draw one horizontal strip
    // per screen row, using inverse depth for a low-resolution perspective.
    const offsets = [0]
    let angle = 0
    for (let z = 1; z <= 180; z++) {
      angle += sample(p.m + z).curve
      offsets.push(offsets[z - 1] + Math.sin(angle))
    }
    function offset(z) {
      const n = clamp(Math.floor(z), 0, 179)
      return offsets[n] + (offsets[n + 1] - offsets[n]) * clamp(z - n, 0, 1)
    }
    const visiblePads = pads.map(([m, x]) => [wrap(m - p.m + 10, lengthM) - 10, x]).filter(([d]) => d < 180)
    for (let y = horizon; y < h; y++) {
      const scale = Math.max((y - horizon) / eye, focal / (camera + 180))
      const z = focal / scale - camera
      const dist = wrap(p.m + z, lengthM)
      const cx = center + (offset(z) - p.x) * scale
      const span = (a, b, color) => fill(cx + a * scale, y, (b - a) * scale, 1, color)
      const band = Math.floor(dist / 4) % 2
      if (y > horizon * 1.5) fill(0, y, w, 1, band ? '#271f57' : '#312567')
      span(-11, 11, band ? '#333054' : '#383458')
      span(-8.6, 8.6, band ? '#ff4763' : '#fff5cd')
      span(-8, 8, '#fff6e3')
      span(-7.82, 7.82, band ? '#4a4a6a' : '#4d4d6e')
      for (const side of [-1, 1]) {
        if (dist % 10 < 4) span(side * 2.7 - 0.09, side * 2.7 + 0.09, '#d0ccd8')
        span(side * 7.4 - 0.045, side * 7.4 + 0.045, '#bda5bf')
        if (dist % 6 < 3) span(side * 9.7 - 0.22, side * 9.7 + 0.22, '#ffb128')
      }
      if (this.attack && z < 90) {
        const a = this.attack
        const flash = Math.floor(this.time * 3) % 2
        span(a.x - 2.55, a.x + 2.55, a.resolved ? '#fff3ad' : flash ? '#fa153c99' : '#b20d4f99')
        for (const side of [-1, 1]) {
          const line = a.x + side * 2.46
          span(line - 0.11, line + 0.11, a.resolved ? '#fff' : '#ff646b')
        }
        if (dist % 8 < 0.45) span(a.x - 2.55, a.x + 2.55, '#ffad8a')
      }
      if (dist < 3) {
        for (let i = -10; i < 10; i++)
          span(i * 0.8, (i + 1) * 0.8, (i + Math.floor(dist / 0.75)) % 2 ? '#fff' : '#171731')
      }
      for (const [d, x] of visiblePads) {
        if (Math.abs(z - d) > 4) continue
        span(x - 2.3, x + 2.3, '#17103c')
        span(x - 2.15, x + 2.15, '#52fbff')
        span(x - 1.94, x + 1.94, '#1488ed')
        const a = wrap(d - z, 2.65) * 0.85
        for (const side of [-1, 1]) {
          const mid = x + side * (a - 0.23)
          span(mid - 0.34, mid + 0.34, '#feff98')
        }
      }
    }

    const project = (z, x) => {
      const scale = focal / (camera + z)
      return { x: center + (offset(z) + x - p.x) * scale, y: horizon + eye * scale, s: scale }
    }
    // Guardrails, lamps and direction boards in back-to-front order.
    for (let m = Math.floor((p.m + 175) / 4) * 4; m >= p.m - camera + 1; m -= 4) {
      const z = m - p.m
      const bend = sample(m + 14).curve
      for (const side of [-1, 1]) {
        const a = project(z, side * 11),
          b = project(z + 4, side * 11)
        const { x, y, s } = a
        if ((x < -s * 4 && b.x < 0) || (x > w + 4 * s && b.x > w)) continue
        const block = (dx, dy, bw, bh, c) => fill(x + dx * s, y - dy * s, bw * s, bh * s, c)
        if (m % 32 === 0) {
          block(-0.13, 7, 0.26, 7, '#221b46')
          block(side === 1 ? -2 : 0, 7, 2, 0.2, '#25204a')
          block(side === 1 ? -2.1 : 0.4, 6.8, 1.7, 0.24, '#fff4a1')
          block(-0.1, 7.35, 0.24, 0.28, '#ff5566')
        } else if (m % 12 === 0 && side * bend < 0) {
          block(-0.12, 2, 0.24, 2, '#170e37')
          block(-1.2, 3.6, 2.4, 2.25, '#181533')
          block(-1.09, 3.5, 2.18, 2, '#ffce36')
          for (let i = -3; i <= 3; i++)
            block(side * (Math.abs(i) * 0.26 - 0.38) - 0.34, 2.61 + i * 0.24, 0.68, 0.26, '#1a163a')
        }
        function rail(top, bottom, color) {
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.moveTo(a.x, a.y - a.s * top)
          ctx.lineTo(b.x, b.y - b.s * top)
          ctx.lineTo(b.x, b.y - b.s * bottom + 1)
          ctx.lineTo(a.x, a.y - a.s * bottom + 1)
          ctx.fill()
        }
        rail(1.2, 0, '#181232')
        rail(1.13, 0.95, '#d4c4ff')
        rail(0.88, 0.28, m % 8 ? '#64538d' : '#433874')
        rail(0.66, 0.48, m % 8 ? '#fb5288' : '#ffb344')
        block(-0.11, 1.24, 0.22, 1.24, '#292441')
      }
    }

    // Trails stay fixed on the road while the kart slides away from them.
    for (const mark of this.trails) {
      const d = mark.m - p.m
      if (d < -camera * 0.43) continue
      const a = project(d, mark.x)
      for (const sign of [-1, 1])
        fill(a.x + (sign * 0.91 - 0.22) * a.s, a.y, 0.44 * a.s, 0.7 * a.s, '#1b1534aa')
    }
    const drawObject = (o) => {
      const d = o.m - p.m
      if (d < -0.85 || d > 145) return
      const { x, y, s } = project(d, o.x)
      const block = (dx, dy, bw, bh, c) => fill(x + dx * s, y - dy * s, bw * s, bh * s, c)
      if (o.kind === 'block') {
        block(-1.9, 0.22, 3.8, 0.28, '#170f32aa')
        for (const side of [-1, 1]) {
          block(side * 1.28 - 0.22, 1.6, 0.44, 1.6, '#1f193f')
          block(side * 1.28 - 0.4, 0.22, 0.8, 0.22, '#130e21')
          block(side * 1.28 - 0.2, 1.95, 0.4, 0.4, '#ff3449')
          if (Math.sin(this.time * 8) > 0) block(side * 1.28 - 0.12, 2, 0.24, 0.27, '#fff8a0')
        }
        block(-1.82, 1.62, 3.64, 1.25, '#17142c')
        block(-1.74, 1.55, 3.48, 1.08, '#ff3c47')
        for (let j = 0; j < 7; j++) {
          for (let k = 0; k < 3; k++)
            block(-1.68 + j * 0.075 + k * 1.12, 0.65 + j * 0.135, 0.52, 0.14, '#fff0cd')
        }
        block(-1.74, 0.6, 3.48, 0.14, '#941542')
        block(-0.54, 1.78, 1.08, 1.38, '#270d2d')
        block(-0.37, 1.67, 0.74, 1.11, '#f51743')
        block(-0.09, 1.56, 0.18, 0.5, '#fff8c7')
        block(-0.09, 0.92, 0.18, 0.19, '#fff8c7')
      }
      if (o.kind === 'crystal') {
        block(-0.84, 0.09, 1.68, 0.18, '#261948aa')
        const float = 1.63 + 0.17 * Math.sin(this.time * 5 + o.x)
        const spin = 0.77 + 0.23 * Math.cos(this.time * 5)
        for (let i = -8; i <= 8; i++) {
          const wide = (9 - Math.abs(i)) * spin * 0.119
          const h = float + i * 0.154
          block(-wide - 0.11, h, wide * 2 + 0.22, 0.18, '#610e97')
          block(-wide, h, wide * 2, 0.18, '#fff6ff')
          if (wide > 0.2) {
            block(-wide + 0.14, h, wide - 0.14, 0.18, i < 0 ? '#e34eff' : '#ff9ff6')
            block(0, h, wide - 0.14, 0.18, i < 0 ? '#7b25e3' : '#b752ff')
          }
        }
        block(-0.47 * spin, float + 0.33, 0.29, 0.31, '#fff')
        block(-0.13, float + 0.8, 0.21, 0.83, 'white')
        block(-0.37, float + 0.54, 0.69, 0.22, 'white')
      }
      if (o.kind === 'ramp') {
        // Project the inclined surface, including the lip at the launch point.
        for (let i = 0; i <= 42; i++) {
          const t = i / 42
          const edge = project(Math.max(-0.9, d - 6 * t), o.x)
          const sy = edge.y - (1 - t) * 1.15 * edge.s
          const stripe = (a, b, c) =>
            fill(edge.x + a * edge.s, sy, (b - a) * edge.s, Math.max(1, edge.s * 0.2), c)
          stripe(-2.46, 2.46, '#2b1746')
          stripe(-2.33, 2.33, '#ffec6b')
          stripe(-2.13, 2.13, '#ff6c22')
          const arrow = ((i % 14) / 14) * 2.3
          for (const side of [-1, 1]) stripe(side * arrow - 0.36, side * arrow + 0.36, '#ffffc2')
          if (d - 6 * t < -0.9) break
        }
      }
    }

    const effect = this.effect
    const age = effect ? this.time - effect.start : 0
    if (effect && age < 0.65) {
      ctx.save()
      ctx.globalAlpha = 1 - age / 0.65
      if (p.id === 0) {
        for (let i = 95; i >= 0; i--) {
          const beam = project(i, effect.x)
          const r = beam.s * (0.8 + 0.3 * Math.sin(i + age * 25))
          fill(beam.x - r, beam.y - beam.s * 1.55, r * 2, beam.s * 1.3, '#26ffd7')
          fill(beam.x - r * 0.52, beam.y - beam.s * 1.23, r, beam.s * 0.53, '#ebffff')
        }
      }
      if (p.id === 1) {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath()
          ctx.ellipse(
            center,
            horizon + h * 0.44,
            h * (age * 2 + 0.08 * i),
            h * (age * 0.54 + 0.024 * i),
            0,
            0,
            Math.PI * 2,
          )
          ctx.lineWidth = 3
          ctx.strokeStyle = ['#ff483b', '#ffd331', '#fff3a6'][i]
          ctx.stroke()
        }
      }
      if (p.id === 3) {
        for (const target of effect.targets) {
          const end = project(Math.min(65, Math.max(target.m - p.m, 2)), target.x)
          const tx = clamp(end.x, w * 0.12, w * 0.88)
          for (const lineWidth of [6, 2]) {
            ctx.beginPath()
            ctx.moveTo(tx, 0)
            for (let i = 1; i < 14; i++)
              ctx.lineTo(tx + Math.sin(i * 16 + Math.floor(age * 12)) * 9, (end.y * i) / 14)
            ctx.lineTo(tx, end.y)
            ctx.strokeStyle = lineWidth === 6 ? '#ffd313' : '#ffffee'
            ctx.lineWidth = lineWidth
            ctx.stroke()
          }
        }
      }
      ctx.restore()
    }

    const drawKart = (kart, isPlayer) => {
      const z = kart.m - p.m
      if (z < -1.8 || z > 150 || (kart.finishTime !== undefined && !isPlayer)) return
      const { x, y, s } = project(z, kart.x)
      const size = s * 2.55
      const bounce = kart.speed > 1 ? Math.sin(kart.m * 1.3) * 0.015 : 0
      ctx.save()
      ctx.translate(Math.round(x), Math.round(y))
      ctx.fillStyle = '#130d29aa'
      ctx.beginPath()
      ctx.ellipse(0, -size * 0.035, size * 0.57, size * 0.12, 0, 0, Math.PI * 2)
      ctx.fill()
      if (kart.air) {
        const height = kart.flight > 2 ? 1.4 : 1.75
        ctx.translate(0, -size * height * Math.sin((Math.PI * kart.air) / kart.flight) * 0.68)
        if (kart.trick) {
          ctx.translate(0, -size * 0.4)
          ctx.rotate(2 * Math.PI * (1 - kart.air / kart.trickAt))
          ctx.translate(0, size * 0.4)
        }
      }
      if (isPlayer && this.wallTimer > wallCooldown - 0.32) {
        const age = wallCooldown - this.wallTimer
        for (let i = 0; i < 18; i++) {
          const dx = this.wallSide * (0.48 - age * (0.4 + (i % 6)) * 0.56)
          const dy = -0.32 - age * (i % 7) * 0.68 + age * age * 7
          fill(dx * size, dy * size, size * 0.105, size * 0.04, i % 2 ? '#ffbb43' : '#ffffbf')
        }
      }
      if (kart.hit) {
        ctx.rotate(Math.sin(kart.hit * 26) * 0.26)
        for (let j = 0; j < 6; j++) {
          const a = j + this.time * 10
          fill(
            size * Math.sin(a) * 0.7,
            -size * (0.6 + Math.cos(a) * 0.5),
            size * 0.08,
            size * 0.08,
            '#ffdb45',
          )
        }
      }
      if (isPlayer && p.invulnerable && !p.hit) {
        ctx.beginPath()
        ctx.ellipse(0, -size * 0.41, size * 0.68, size * 0.61, 0, 0, Math.PI * 2)
        ctx.fillStyle = this.roster[p.id].color + '44'
        ctx.fill()
        ctx.strokeStyle = this.roster[p.id].color
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.lineWidth = 1
      }
      if (isPlayer) ctx.rotate(this.turn * 0.095 + this.driftDir * 0.27)
      if (!isPlayer && z < 1.7) ctx.globalAlpha = 0.72
      if (sprites.naturalWidth)
        ctx.drawImage(
          sprites,
          190 + (kart.id % 2) * 887,
          (kart.id >> 1) * 444,
          507,
          440,
          -size / 2,
          -size * (0.86 + bounce),
          size,
          size * 0.87,
        )
      if (kart.boost > 0) {
        for (const side of [-1, 1]) {
          const l = size * (0.22 + 0.1 * Math.sin(kart.m * 2))
          for (let j = 0; j < 5; j++)
            fill(
              side * size * 0.08 - (5 - j) * size * 0.013,
              -size * 0.08 + (j * l) / 5,
              (5 - j) * size * 0.026,
              l / 4,
              j > 2 ? '#ffe22a' : '#ff692a',
            )
        }
      }
      if (isPlayer && this.driftDir) {
        for (let i = 0; i < 16; i++) {
          const a = wrap(i * 0.37 + p.m * 0.1, 1)
          fill(
            (i % 2 ? 1 : -1) * size * (0.39 + 0.28 * a),
            size * (a * a * 0.2 - 0.12 * (i % 3)),
            size * 0.055,
            size * 0.045,
            this.drift >= 1.15 ? '#ff69ed' : this.drift >= 0.55 ? '#6bffff' : '#ffbb41',
          )
        }
      }
      ctx.restore()
    }
    const scene = this.objects.filter((o) => o.m > p.m - 0.85 && o.m < p.m + 145).concat(this.bots)
    for (const item of scene.sort((a, b) => b.m - a.m)) {
      if (item.kind) drawObject(item)
      else drawKart(item, false)
    }
    drawKart(p, true)
    if (this.driftDir && !p.air) {
      const pos = project(0, p.x)
      const bar = pos.s * 2.6
      const left = pos.x - bar / 2
      const top = pos.y + h * 0.045
      const ink = '#100d2d'
      const color = this.drift >= 1.15 ? '#ff69ed' : this.drift >= 0.55 ? '#6bffff' : '#ffbb41'
      fill(left - 1, top - 1, bar + 2, 6, ink)
      fill(left, top, bar, 4, '#45385b')
      fill(left, top, bar * Math.min(1, this.drift / 1.15), 4, color)
      fill(left + (bar * 0.55) / 1.15, top, 1, 4, ink)
    }
    if (this.rush > 0.12) {
      ctx.save()
      ctx.globalAlpha = this.rush * 0.7
      for (let i = 0; i < 30; i++) {
        const t = wrap(i * 0.37 + this.time * 1.8, 1)
        const dx = (i % 2 ? 1 : -1) * w * (0.27 + t * 0.28),
          dy = h * (0.15 + ((i * 13) % 21) * 0.03) * (t + 0.2)
        ctx.strokeStyle = i % 3 ? '#fff6ca' : '#4cfff9'
        ctx.beginPath()
        ctx.moveTo(w / 2 + dx, horizon + dy)
        ctx.lineTo(w / 2 + dx * 1.14, horizon + dy * 1.14)
        ctx.stroke()
      }
      ctx.restore()
    }
    this.drawMap(ctx, w, h, portrait)
  }

  drawMap(ctx, w, h, portrait) {
    const size = Math.min(h * 0.26, w * 0.23)
    const scale = size / 370
    const mapPoint = ({ x, y }) => [
      w * 0.04 + (x + 90) * scale,
      h * (portrait ? 0.27 : 0.72) + (y - 14) * scale,
    ]
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i < circuit.length; i += 4) ctx.lineTo(...mapPoint(circuit[i]))
    ctx.closePath()
    ctx.strokeStyle = '#130d36ce'
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.strokeStyle = '#d4c7e9'
    ctx.lineWidth = 3
    ctx.stroke()
    for (const kart of [...this.bots, this.player]) {
      const [x, y] = mapPoint(sample(kart.m))
      const r = kart === this.player ? 4 : 2.6
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.lineWidth = 1.5
      ctx.strokeStyle = kart === this.player ? 'white' : '#171336'
      ctx.fillStyle = this.roster[kart.id].color
      ctx.fill()
      ctx.stroke()
    }
  }
}

if (typeof module !== 'undefined') module.exports = { Race, racers, lengthM, finishM, sample }
