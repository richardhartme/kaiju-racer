// Sixteenth-note grid at 138 BPM. Each bar has a bass root and horn calls
// written as [start, MIDI pitch, length]. The E flats pull against D minor.
function createRaceMusic(audio) {
  const step = 60 / 138 / 4
  const hz = (pitch) => 440 * 2 ** ((pitch - 69) / 12)
  // prettier-ignore
  const bars = [
    [38, [0, 57, 6], [7, 58, 2], [10, 57, 4]],
    [38, [0, 53, 5], [6, 52, 2], [8, 50, 6]],
    [34, [0, 53, 9], [12, 55, 3]],
    [33, [0, 52, 6], [8, 49, 3], [12, 49, 2]],

    [38, [0, 57, 6], [7, 58, 2], [10, 57, 4]],
    [36, [0, 60, 6], [6, 58, 2], [8, 55, 6]],
    [34, [0, 53, 6], [8, 50, 6]],
    [39, [0, 51, 10], [12, 55, 2], [14, 58, 2]],

    [38, [0, 62, 12], [12, 60, 3]],
    [34, [0, 58, 6], [6, 57, 2], [8, 53, 6]],
    [31, [0, 55, 10], [12, 58, 3]],
    [33, [0, 57, 7], [8, 61, 6]],

    [38, [0, 62, 6], [7, 63, 2], [10, 62, 4]],
    [36, [0, 60, 6], [6, 58, 2], [8, 55, 6]],
    [34, [0, 58, 6], [8, 62, 6]],
    [33, [0, 61, 5], [6, 57, 3], [10, 52, 2]],
  ]

  const noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.2), audio.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  let output, next, origin
  function voice(source, when, length, volume, attack = 0.003, sustain = 0) {
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(volume, when + attack)
    if (sustain) gain.gain.linearRampToValueAtTime(volume * 0.55, when + sustain)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
    source.connect(gain).connect(output)
    source.start(when)
    source.stop(when + length)
  }

  function note(type, when, frequency, length, volume, { attack, sustain, endHz } = {}) {
    const osc = audio.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(frequency, when)
    if (endHz) osc.frequency.exponentialRampToValueAtTime(endHz, when + 0.065)
    voice(osc, when, length, volume, attack, sustain)
  }

  function playStep(index, when, finalLap) {
    const bar = Math.floor(index / 16) % bars.length
    const tick = index % 16
    const [root, ...calls] = bars[bar]
    const fill = bar % 4 === 3 && tick >= 12
    const accent = [0, 6, 10].includes(tick)

    // Low strings in short, uneven groups under a pair of detuned horns.
    if (tick % 2 === 0) {
      const bass = hz(root)
      note('triangle', when, bass, accent ? 0.42 : 0.22, accent ? 0.1 : 0.064)
      note('sawtooth', when, bass * 2, accent ? 0.32 : 0.18, accent ? 0.025 : 0.014)
    }
    if (finalLap && tick % 2 === 1) {
      note('square', when, hz(root + (tick % 4 === 1 ? 12 : 19)), 0.14, 0.009)
    }
    for (const [start, pitch, steps] of calls) {
      if (start !== tick) continue
      const length = steps * step
      const horn = { attack: 0.038, sustain: length * 0.65 }
      note('sawtooth', when, hz(pitch), length, 0.021, horn)
      note('sawtooth', when, hz(pitch) * 0.503, length, 0.018, horn)
    }

    if (accent || (finalLap && tick === 14)) note('sine', when, 135, 0.38, 0.15, { endHz: 39 })
    if (tick === 4 || tick === 12) {
      const snare = audio.createBufferSource()
      snare.buffer = noise
      voice(snare, when, 0.19, 0.08)
      note('triangle', when, 215, 0.2, 0.07, { endHz: 105 })
    }
    if (fill && (tick !== 13 || bar === 15)) {
      note('sine', when, 195 - (tick - 12) * 27, 0.29, 0.12, { endHz: 62 })
    }
  }

  function update(time, lap) {
    if (time < 0 || audio.state !== 'running') return
    const now = audio.currentTime
    if (!output) {
      output = audio.createBiquadFilter()
      output.type = 'lowpass'
      output.frequency.value = 2200
      output.connect(audio.destination)
      next = Math.floor(time / step)
      origin = now - next * step
    }
    // Use the audio clock for tight timing and skip missed notes after a stall.
    next = Math.max(next, Math.floor((now - origin) / step))
    while (origin + next * step < now + 0.12) {
      playStep(next, Math.max(now, origin + next * step), lap === 3)
      next++
    }
  }

  function stop() {
    output?.disconnect()
    output = null
  }

  return { update, stop }
}
