/**
 * Short UI & identity sounds for Plantavibras:
 *
 * - `playLogoChord`: 20-note open spread voicing in Gmaj13 (G1 → D6) matching
 *   the splash duration and breathing through a low-pass filter.
 * - `playButtonTick`: ultra-subtle organic crystalline tic (~28 ms) in G major.
 * - `playAxisSweep`: two synced soft high-register laser/saber glides matching
 *   AffectMap's horizontal (0.10 s, L→R) and vertical (0.35 s) axis animations.
 */

import { HIGHPASS_HZ, LOWPASS_HZ } from './limits'
import { mulberry32 } from '../scape/random'
import { midiToHz } from '../scape/scales'

/**
 * 20-note orchestral spread voicing (Gmaj13, G1 → D6):
 * wide open fifths/tenths in the bass, warm 9th/13th/maj7 colour above.
 */
export const LOGO_CHORD_MIDI: readonly number[] = [
  31, // G1  — deep root
  38, // D2  — open 5th
  43, // G2  — octave
  47, // B2  — wide major 10th
  50, // D3  — 5th
  52, // E3  — warm 13th
  54, // F#3 — maj7
  55, // G3  — root
  57, // A3  — 9th
  59, // B3  — 3rd
  62, // D4  — 5th
  64, // E4  — 13th
  66, // F#4 — maj7
  69, // A4  — 9th
  71, // B4  — 3rd
  74, // D5  — 5th
  76, // E5  — 13th
  78, // F#5 — maj7
  81, // A5  — shimmering 9th
  86, // D6  — airy top halo
]

export interface LogoVoiceSpec {
  midi: number
  hz: number
  wave: OscillatorType
  pan: number
  detuneCents: number
  gain: number
  delaySeconds: number
  attackSeconds: number
  releaseEndSeconds: number
}

export interface AxisSweepSpec {
  id: 'valence' | 'arousal'
  delaySeconds: number
  durationSeconds: number
  startHz: number
  peakHz: number
  endHz: number
  /** Band-pass filter resonance (Q) shaping the filtered noise whoosh. */
  q: number
  panStart: number
  panEnd: number
  gain: number
}

/** Synced to `.am-axis` (0.1 s delay, 1.1 s) and `.am-axis--a` (0.35 s delay, 1.1 s). */
export const AXIS_SWEEP_SPECS: readonly AxisSweepSpec[] = [
  {
    id: 'valence',
    delaySeconds: 0.08,
    durationSeconds: 1.05,
    startHz: 1400,
    peakHz: 720,
    endHz: 360,
    q: 7.5,
    panStart: -0.65,
    panEnd: 0.65,
    gain: 0.24,
  },
  {
    id: 'arousal',
    delaySeconds: 0.33,
    durationSeconds: 1.05,
    startHz: 1900,
    peakHz: 980,
    endHz: 480,
    q: 8.5,
    panStart: 0.15,
    panEnd: -0.15,
    gain: 0.20,
  },
]

export const BUTTON_TICK_HZ = { start: 1568, end: 1175 } as const

/** Extra silky release tail (seconds) after the splash intro finishes. */
export const LOGO_RELEASE_TAIL_SECONDS = 2.6

/** Pure voicing builder: 20 spread voices blooming across `durationSeconds` with a long release tail. */
export function buildLogoChordVoices(durationSeconds: number): LogoVoiceSpec[] {
  const total = Math.max(0.8, durationSeconds)
  const releaseEnd = total + LOGO_RELEASE_TAIL_SECONDS
  const count = LOGO_CHORD_MIDI.length
  const bloomSpan = Math.min(0.32, total * 0.12)

  return LOGO_CHORD_MIDI.map((midi, i) => {
    const frac = i / Math.max(1, count - 1)
    const hz = midiToHz(midi)
    // Gentle spectral tilt so high notes glow without piercing.
    const tilt = hz <= 180 ? 1 : (180 / hz) ** 0.42
    const gain = (0.28 * tilt) / Math.sqrt(count)
    // Alternate L/R, widening from centred bass to airy stereo top.
    const side = i % 2 === 0 ? -1 : 1
    const pan = i === 0 ? 0 : side * (0.12 + 0.76 * frac)
    // Subtle organic chorus detuning (±4.5 cents).
    const detuneCents = side * (1.5 + (3.0 * ((i * 7) % 5)) / 4)
    const delaySeconds = frac * bloomSpan
    const attackSeconds = Math.max(0.18, total * (0.18 + 0.08 * frac))

    return {
      midi,
      hz,
      wave: i >= 4 && i <= 15 && i % 2 === 1 ? 'triangle' : 'sine',
      pan,
      detuneCents,
      gain,
      delaySeconds,
      attackSeconds,
      releaseEndSeconds: releaseEnd,
    }
  })
}

// Shared lightweight UI AudioContext for button tics and axis sweeps.
let sharedCtx: AudioContext | null = null
let sharedBus: GainNode | null = null
let sharedNoise: AudioBuffer | null = null

function makePinkNoise(length: number, seed: number): Float32Array<ArrayBuffer> {
  const rng = mulberry32(seed)
  const out = new Float32Array(length)
  // Paul Kellet 3-pole pink filter approximation for silky, warm noise.
  let b0 = 0
  let b1 = 0
  let b2 = 0
  for (let i = 0; i < length; i++) {
    const w = rng() * 2 - 1
    b0 = 0.99765 * b0 + w * 0.099046
    b1 = 0.963 * b1 + w * 0.2965164
    b2 = 0.57 * b2 + w * 1.0526913
    out[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.1848) * 0.22))
  }
  return out
}

function getUiBus(): { ctx: AudioContext; bus: GainNode; noise: AudioBuffer } | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioContext({ latencyHint: 'interactive' })
    const input = sharedCtx.createGain()
    const hp = sharedCtx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = HIGHPASS_HZ
    hp.Q.value = Math.SQRT1_2
    const lp = sharedCtx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = LOWPASS_HZ
    lp.Q.value = Math.SQRT1_2
    const limiter = sharedCtx.createDynamicsCompressor()
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.003
    limiter.release.value = 0.1
    input.connect(hp)
    hp.connect(lp)
    lp.connect(limiter)
    limiter.connect(sharedCtx.destination)
    sharedBus = input

    const len = Math.floor(sharedCtx.sampleRate * 1.8)
    sharedNoise = sharedCtx.createBuffer(2, len, sharedCtx.sampleRate)
    sharedNoise.copyToChannel(makePinkNoise(len, 4211), 0)
    sharedNoise.copyToChannel(makePinkNoise(len, 7919), 1)
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {})
  }
  return sharedBus && sharedNoise ? { ctx: sharedCtx, bus: sharedBus, noise: sharedNoise } : null
}

/**
 * Ultra-subtle tactile tic (~28 ms) for UI buttons.
 */
export function playButtonTick(): void {
  try {
    const ui = getUiBus()
    if (!ui) return
    const { ctx, bus } = ui

    const trigger = () => {
      if (ctx.state !== 'running') return
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(BUTTON_TICK_HZ.start, now)
      osc.frequency.exponentialRampToValueAtTime(BUTTON_TICK_HZ.end, now + 0.022)

      const env = ctx.createGain()
      env.gain.setValueAtTime(0.0001, now)
      env.gain.linearRampToValueAtTime(0.065, now + 0.003)
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.028)

      // Tiny airy click harmonic for crisp tactile feel without harshness.
      const air = ctx.createOscillator()
      air.type = 'triangle'
      air.frequency.setValueAtTime(2960, now)
      const airEnv = ctx.createGain()
      airEnv.gain.setValueAtTime(0.0001, now)
      airEnv.gain.linearRampToValueAtTime(0.022, now + 0.002)
      airEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.014)

      osc.connect(env).connect(bus)
      air.connect(airEnv).connect(bus)

      osc.start(now)
      osc.stop(now + 0.035)
      air.start(now)
      air.stop(now + 0.02)
      osc.onended = () => {
        try {
          osc.disconnect()
          env.disconnect()
          air.disconnect()
          airEnv.disconnect()
        } catch {
          // already disconnected
        }
      }
    }

    if (ctx.state === 'running') trigger()
    else void ctx.resume().then(trigger).catch(() => {})
  } catch {
    // Non-fatal: UI audio is decorative.
  }
}

/**
 * Soft descending resonant filtered-noise sweeps synced to AffectMap's
 * horizontal and vertical coordinate axes (pure noise + cascaded resonant filters).
 */
export function playAxisSweep(): () => void {
  let cancelled = false
  const stops: (() => void)[] = []

  try {
    const ui = getUiBus()
    if (!ui) return () => {}
    const { ctx, bus, noise } = ui

    const trigger = () => {
      if (cancelled || ctx.state !== 'running') return
      const base = ctx.currentTime

      AXIS_SWEEP_SPECS.forEach((spec, idx) => {
        const start = base + spec.delaySeconds
        const mid = start + spec.durationSeconds * 0.48
        const end = start + spec.durationSeconds

        const source = ctx.createBufferSource()
        source.buffer = noise
        source.loop = true

        // Cascaded resonant band-pass filters sweep downward through the pink noise
        // for a focused, airy whoosh with silky resonance and zero harsh hiss.
        const bp1 = ctx.createBiquadFilter()
        bp1.type = 'bandpass'
        bp1.Q.value = spec.q
        bp1.frequency.setValueAtTime(spec.startHz, start)
        bp1.frequency.exponentialRampToValueAtTime(spec.peakHz, mid)
        bp1.frequency.exponentialRampToValueAtTime(spec.endHz, end)

        const bp2 = ctx.createBiquadFilter()
        bp2.type = 'bandpass'
        bp2.Q.value = spec.q * 0.6
        bp2.frequency.setValueAtTime(spec.startHz * 1.04, start)
        bp2.frequency.exponentialRampToValueAtTime(spec.peakHz * 1.03, mid)
        bp2.frequency.exponentialRampToValueAtTime(spec.endHz * 0.98, end)

        const soften = ctx.createBiquadFilter()
        soften.type = 'lowpass'
        soften.Q.value = Math.SQRT1_2
        soften.frequency.setValueAtTime(2400, start)

        const env = ctx.createGain()
        env.gain.setValueAtTime(0.0001, start)
        env.gain.linearRampToValueAtTime(spec.gain, start + spec.durationSeconds * 0.24)
        env.gain.exponentialRampToValueAtTime(0.0001, end)

        const panner = ctx.createStereoPanner()
        panner.pan.setValueAtTime(spec.panStart, start)
        panner.pan.linearRampToValueAtTime(spec.panEnd, end)

        source.connect(bp1).connect(bp2).connect(soften).connect(env).connect(panner).connect(bus)

        // Offset the second axis's noise start so the two sweeps are uncorrelated.
        source.start(start, idx * 0.7)
        source.stop(end + 0.05)

        source.onended = () => {
          try {
            source.disconnect()
            bp1.disconnect()
            bp2.disconnect()
            soften.disconnect()
            env.disconnect()
            panner.disconnect()
          } catch {
            // already disconnected
          }
        }

        stops.push(() => {
          const t = ctx.currentTime
          env.gain.cancelScheduledValues(t)
          env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t)
          env.gain.linearRampToValueAtTime(0.0001, t + 0.06)
          try {
            source.stop(t + 0.08)
          } catch {
            // already stopped
          }
        })
      })
    }

    if (ctx.state === 'running') {
      trigger()
    } else if (ctx.state === 'suspended') {
      void ctx.resume().then(trigger).catch(() => {})
    }
  } catch {
    // Non-fatal
  }

  return () => {
    cancelled = true
    for (const fn of stops) fn()
  }
}

export interface LogoChordPlayback {
  /** Resolves to true if audio actually played, false if blocked by browser autoplay. */
  played: Promise<boolean>
  /** Smoothly fade out early if needed (e.g. unmount). */
  stop(): void
}

/**
 * Plays the 20-note spread voicing logo chord for `durationSeconds`.
 * Closes its own AudioContext automatically when done.
 */
export function playLogoChord(durationSeconds = 2.8): LogoChordPlayback {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return { played: Promise.resolve(false), stop() {} }
  }

  let closed = false
  let ctx: AudioContext | null = null
  let masterGain: GainNode | null = null
  let closeTimer: ReturnType<typeof setTimeout> | null = null

  function cleanup() {
    if (closed) return
    closed = true
    if (closeTimer) {
      clearTimeout(closeTimer)
      closeTimer = null
    }
    const c = ctx
    ctx = null
    masterGain = null
    if (c && c.state !== 'closed') {
      void c.close().catch(() => {})
    }
  }

  function stop() {
    if (closed) return
    if (ctx && masterGain && ctx.state === 'running') {
      const t = ctx.currentTime
      masterGain.gain.cancelScheduledValues(t)
      masterGain.gain.setValueAtTime(masterGain.gain.value, t)
      masterGain.gain.linearRampToValueAtTime(0, t + 0.18)
      if (closeTimer) clearTimeout(closeTimer)
      closeTimer = setTimeout(cleanup, 240)
    } else {
      cleanup()
    }
  }

  const played = (async () => {
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' })
      if (ctx.state === 'suspended') {
        // Race resume against a short timeout: browsers that block autoplay
        // leave resume() pending indefinitely until a user gesture.
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 120)),
        ])
      }
      if (closed || !ctx || ctx.state !== 'running') {
        cleanup()
        return false
      }

      const now = ctx.currentTime
      const total = Math.max(0.8, durationSeconds)
      const fullEnd = total + LOGO_RELEASE_TAIL_SECONDS

      const mix = ctx.createGain()
      mix.gain.value = 1

      // Breathing low-pass: opens on the logo inhale, closes slowly across the long release tail.
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.Q.value = 0.85
      tone.frequency.setValueAtTime(650, now)
      tone.frequency.exponentialRampToValueAtTime(2600, now + total * 0.42)
      tone.frequency.exponentialRampToValueAtTime(700, now + fullEnd)

      const highpass = ctx.createBiquadFilter()
      highpass.type = 'highpass'
      highpass.frequency.value = HIGHPASS_HZ
      highpass.Q.value = Math.SQRT1_2

      const lowpass = ctx.createBiquadFilter()
      lowpass.type = 'lowpass'
      lowpass.frequency.value = LOWPASS_HZ
      lowpass.Q.value = Math.SQRT1_2

      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -1
      limiter.knee.value = 0
      limiter.ratio.value = 20
      limiter.attack.value = 0.003
      limiter.release.value = 0.1

      masterGain = ctx.createGain()
      masterGain.gain.setValueAtTime(0.7, now)

      mix.connect(tone)
      tone.connect(highpass)
      highpass.connect(lowpass)
      lowpass.connect(limiter)
      limiter.connect(masterGain)
      masterGain.connect(ctx.destination)

      const voices = buildLogoChordVoices(total)
      for (const v of voices) {
        const start = now + v.delaySeconds
        const peakAt = Math.min(now + total * 0.55, start + v.attackSeconds)
        const end = now + v.releaseEndSeconds

        const osc = ctx.createOscillator()
        osc.type = v.wave
        osc.frequency.setValueAtTime(v.hz, start)
        osc.detune.setValueAtTime(v.detuneCents, start)

        const env = ctx.createGain()
        env.gain.setValueAtTime(0.0001, start)
        env.gain.linearRampToValueAtTime(v.gain, peakAt)
        env.gain.exponentialRampToValueAtTime(0.0001, end)

        const panner = ctx.createStereoPanner()
        panner.pan.setValueAtTime(v.pan, start)

        osc.connect(env)
        env.connect(panner)
        panner.connect(mix)

        osc.start(start)
        osc.stop(end + 0.05)
      }

      closeTimer = setTimeout(cleanup, Math.ceil((fullEnd + 0.3) * 1000))
      return true
    } catch {
      cleanup()
      return false
    }
  })()

  return { played, stop }
}
