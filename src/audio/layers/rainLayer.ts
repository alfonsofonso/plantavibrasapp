/**
 * Rain / atmospheric noise engine: 4 independent stereo brown-noise layers
 * (mar / viento / lluvia / bruma), tuned deep and shaped by a 200 Hz master
 * low-pass filter so highs are never harsh.
 *
 * - Smooth linear fade-in (`RAIN_FADE_IN_SECONDS`) on a dedicated fade node so
 *   live `setParams` updates never cut the fade-in short.
 * - `sea` and `wind` oscillate slowly and continuously (13–17 s cycles).
 * - `rain` and `mist` trigger crisp, expressive 2.5–2.8 s resonant filter
 *   oscillations every 16–20 s (`gustEnvelope`), clearly audible over the bed.
 */

import { mulberry32 } from '../../scape/random'
import type { RainParams } from '../../scape/scape'

export interface RainLayer {
  readonly params: RainParams
  setParams(params: RainParams, seconds?: number): void
  stop(fadeSeconds: number): void
}

export interface NoiseBandSpec {
  id: 'sea' | 'wind' | 'rain' | 'mist'
  /** Buffer length in seconds (incommensurate so the 4 loops never align). */
  bufferSeconds: number
  /** Band-pass centre relative to `params.bandHz`. */
  freqRatio: number
  minHz: number
  maxHz: number
  /** Band-pass Q relative to `params.q`. */
  qRatio: number
  /** Relative gain weight inside the 4-layer mix. */
  weight: number
  /** Stereo pan offset (−1 left … +1 right). */
  pan: number
  /** Modulation style: continuous slow LFO (sea/wind) or intermittent 2–3 s gust every 15–20 s (rain/mist). */
  mode: 'continuous' | 'gust'
  /** Cycle period in seconds (continuous LFO period, or interval between gusts). */
  cycleSeconds: number
  /** For `gust` mode: duration of each oscillation burst in seconds (2–3 s). */
  gustSeconds?: number
  /** Resonance (Q) boost multiplier at peak oscillation. */
  qDepth: number
  /** Centre-frequency sweep fraction at peak oscillation. */
  freqDepth: number
  /** Layer gain swell fraction at peak oscillation. */
  swellDepth: number
}

export const RAIN_FADE_IN_SECONDS = 4.5
export const RAIN_LOWPASS_HZ = 200
export const MIST_LOWPASS_HZ = 2200

export const RAIN_LAYER_SPECS: readonly NoiseBandSpec[] = [
  {
    id: 'sea',
    bufferSeconds: 11.3,
    freqRatio: 0.055,
    minHz: 32,
    maxHz: 85,
    qRatio: 0.65,
    weight: 0.85,
    pan: -0.25,
    mode: 'continuous',
    cycleSeconds: 17,
    qDepth: 0.55,
    freqDepth: 0.16,
    swellDepth: 0.30,
  },
  {
    id: 'wind',
    bufferSeconds: 9.7,
    freqRatio: 0.12,
    minHz: 70,
    maxHz: 155,
    qRatio: 1.25,
    weight: 0.38,
    pan: 0.35,
    mode: 'continuous',
    cycleSeconds: 13,
    qDepth: 0.65,
    freqDepth: 0.22,
    swellDepth: 0.25,
  },
  {
    id: 'rain',
    bufferSeconds: 8.3,
    freqRatio: 0.22,
    minHz: 120,
    maxHz: 240,
    qRatio: 1.1,
    weight: 0.30,
    pan: -0.18,
    mode: 'gust',
    cycleSeconds: 16.5,
    gustSeconds: 2.5,
    qDepth: 2.2,
    freqDepth: 0.55,
    swellDepth: 0.85,
  },
  {
    id: 'mist',
    bufferSeconds: 7.1,
    freqRatio: 1.25,
    minHz: 600,
    maxHz: 2000,
    qRatio: 1.0,
    weight: 0.09,
    pan: 0.45,
    mode: 'gust',
    cycleSeconds: 19.5,
    gustSeconds: 2.8,
    qDepth: 2.5,
    freqDepth: 0.65,
    swellDepth: 0.95,
  },
]

const FLOW_TICK_MS = 100

/** p5.sound scales its brown noise by 3.5; same level as lalluvia. */
export const P5_BROWN_GAIN = 3.5

/**
 * Band-passing brown noise keeps very little of it: at lalluvia's 850 Hz, Q 4
 * the rain sits ~30 dB below full scale. The makeup gain lifts a single layer
 * so that level 0.75 at 850 Hz / Q 4 lands at RAIN_REFERENCE_DB, and
 * compensates the band and Q: brown noise power through a band-pass ∝ 1/(f·Q),
 * so gain ∝ √(f·Q) keeps `level` consistent at any setting.
 */
export const RAIN_REFERENCE_DB = -9
const LALLUVIA_BANDPASSED_DB = -30.2
const REF_BAND_HZ = 850
const REF_Q = 4
const REF_LEVEL = 0.75

/**
 * Bus gain on the summed 4-layer deep mix before `engine.ts`'s −20 dB programme
 * bus (compensates the 200 Hz low-pass roll-off while scaling cleanly with `level`).
 */
const RAIN_BUS_GAIN = 3.0

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Master low-pass cutoff (200 Hz) so the atmospheric noise stays deep and warm. */
export function rainLowpassHz(): number {
  return RAIN_LOWPASS_HZ
}

/**
 * Smooth raised-cosine gust envelope (`0 → 1 → 0`) lasting `durationSec` seconds,
 * repeating every `periodSec` seconds starting from `firstAtSec`. Pure.
 */
export function gustEnvelope(
  elapsedSec: number,
  periodSec: number,
  durationSec: number,
  firstAtSec = 0,
): number {
  if (elapsedSec < firstAtSec || periodSec <= 0 || durationSec <= 0) return 0
  const pos = (elapsedSec - firstAtSec) % periodSec
  if (pos > durationSec) return 0
  return 0.5 * (1 - Math.cos((2 * Math.PI * pos) / durationSec))
}

export function rainMakeupGain(bandHz: number, q: number): number {
  const base = 10 ** ((RAIN_REFERENCE_DB - LALLUVIA_BANDPASSED_DB - 20 * Math.log10(REF_LEVEL)) / 20)
  return base * Math.sqrt((Math.max(1, bandHz) * Math.max(0.1, q)) / (REF_BAND_HZ * REF_Q))
}

/** Brown noise with matched ends (detrended), at p5.sound's level. Pure. */
export function makeBrownNoise(length: number, seed: number): Float32Array<ArrayBuffer> {
  const rng = mulberry32(seed)
  const out = new Float32Array(length)
  let last = 0
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    out[i] = last
  }
  // Remove the linear drift so the last sample meets the first: no loop click.
  const first = out[0]
  const drift = out[length - 1] - first
  for (let i = 0; i < length; i++) {
    const v = (out[i] - first - (drift * i) / Math.max(1, length - 1)) * P5_BROWN_GAIN
    out[i] = Math.max(-1, Math.min(1, v))
  }
  return out
}

interface NoiseVoice {
  spec: NoiseBandSpec
  source: AudioBufferSourceNode
  band: BiquadFilterNode
  makeup: GainNode
  swell: GainNode
  panner: StereoPannerNode
  phase: number
  firstGustSec: number
  wander: number
}

function layerFreq(spec: NoiseBandSpec, bandHz: number): number {
  return clamp(bandHz * spec.freqRatio, spec.minHz, spec.maxHz)
}

function layerQ(spec: NoiseBandSpec, q: number): number {
  return clamp(q * spec.qRatio, 0.4, 14)
}

export function createRainLayer(
  ctx: AudioContext,
  output: AudioNode,
  initial: RainParams,
  options: { seed: number },
): RainLayer {
  let params = { ...initial }
  let stopped = false
  const rng = mulberry32(options.seed ^ 0x9e3779b9)

  // Deep 200 Hz low-pass for sea/wind/rain, plus a gentle 2.2 kHz low-pass for
  // the brighter 600–2000 Hz mist layer so highs never turn harsh.
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = rainLowpassHz()
  lowpass.Q.value = Math.SQRT1_2

  const mistLowpass = ctx.createBiquadFilter()
  mistLowpass.type = 'lowpass'
  mistLowpass.frequency.value = MIST_LOWPASS_HZ
  mistLowpass.Q.value = Math.SQRT1_2

  // Level bus (tracks `params.level`) → dedicated fade-in/out bus (0 → 1 over RAIN_FADE_IN_SECONDS).
  const levelGain = ctx.createGain()
  levelGain.gain.value = params.level * RAIN_BUS_GAIN

  const fadeGain = ctx.createGain()
  const t0 = ctx.currentTime
  fadeGain.gain.setValueAtTime(0, t0)
  fadeGain.gain.linearRampToValueAtTime(1, t0 + RAIN_FADE_IN_SECONDS)

  lowpass.connect(levelGain)
  mistLowpass.connect(levelGain)
  levelGain.connect(fadeGain)
  fadeGain.connect(output)

  const voices: NoiseVoice[] = RAIN_LAYER_SPECS.map((spec, idx) => {
    const length = Math.floor(ctx.sampleRate * spec.bufferSeconds)
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
    const baseSeed = options.seed + idx * 101
    buffer.copyToChannel(makeBrownNoise(length, baseSeed), 0)
    buffer.copyToChannel(makeBrownNoise(length, baseSeed + 17), 1)

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true

    const f0 = layerFreq(spec, params.bandHz)
    const q0 = layerQ(spec, params.q)

    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = f0
    band.Q.value = q0

    const makeup = ctx.createGain()
    makeup.gain.value = rainMakeupGain(f0, q0) * spec.weight

    const swell = ctx.createGain()
    swell.gain.value = 1

    const panner = ctx.createStereoPanner()
    panner.pan.value = spec.pan

    source.connect(band)
    band.connect(makeup)
    makeup.connect(swell)
    swell.connect(panner)
    panner.connect(spec.id === 'mist' ? mistLowpass : lowpass)
    source.start()

    // Stagger first gusts of rain (~6–8 s) and mist (~13–16 s) so they alternate organically.
    const firstGustSec = spec.id === 'rain' ? 5.5 + rng() * 2.5 : 12.5 + rng() * 3.5

    return {
      spec,
      source,
      band,
      makeup,
      swell,
      panner,
      phase: rng() * Math.PI * 2,
      firstGustSec,
      wander: (rng() - 0.5) * 0.5,
    }
  })

  const startTime = ctx.currentTime
  const timer = setInterval(() => {
    if (stopped || ctx.state !== 'running') return
    const now = ctx.currentTime
    const elapsed = Math.max(0, now - startTime)
    const flow = Math.max(0.35, params.flow)

    for (const v of voices) {
      const { spec } = v
      const baseQ = layerQ(spec, params.q)
      const baseF = layerFreq(spec, params.bandHz)

      if (spec.mode === 'gust') {
        const pulse = gustEnvelope(elapsed, spec.cycleSeconds, spec.gustSeconds ?? 2.5, v.firstGustSec)
        const strength = 0.65 + 0.35 * flow
        const active = pulse * strength
        const nextQ = clamp(baseQ * (1 + spec.qDepth * active), 0.4, 18)
        const nextF = clamp(baseF * (1 + spec.freqDepth * active), spec.minHz, spec.maxHz)
        const nextSwell = clamp(1 + spec.swellDepth * active, 0.7, 2.2)

        const tc = pulse > 0 ? 0.12 : 0.35
        v.band.Q.setTargetAtTime(nextQ, now, tc)
        v.band.frequency.setTargetAtTime(nextF, now, tc)
        v.swell.gain.setTargetAtTime(nextSwell, now, tc)
      } else {
        v.wander = clamp(v.wander + (rng() - 0.5) * 0.08, -1, 1)
        const lfo = Math.sin((elapsed / spec.cycleSeconds) * Math.PI * 2 + v.phase)
        const mod = 0.7 * lfo + 0.3 * v.wander

        const nextQ = Math.max(0.4, baseQ * (1 + spec.qDepth * flow * mod))
        const nextF = clamp(baseF * (1 + spec.freqDepth * flow * lfo), spec.minHz * 0.8, spec.maxHz * 1.15)
        const nextSwell = clamp(1 + spec.swellDepth * flow * lfo, 0.55, 1.35)

        v.band.Q.setTargetAtTime(nextQ, now, 0.9)
        v.band.frequency.setTargetAtTime(nextF, now, 1.1)
        v.swell.gain.setTargetAtTime(nextSwell, now, 1.0)
      }
    }
  }, FLOW_TICK_MS)

  return {
    get params() {
      return { ...params }
    },
    setParams(next, seconds = 2) {
      params = { ...next }
      const t = ctx.currentTime
      const tc = Math.max(0.1, seconds / 3)
      levelGain.gain.setTargetAtTime(params.level * RAIN_BUS_GAIN, t, tc)
      for (const v of voices) {
        const f = layerFreq(v.spec, params.bandHz)
        const q = layerQ(v.spec, params.q)
        v.makeup.gain.setTargetAtTime(rainMakeupGain(f, q) * v.spec.weight, t, tc)
      }
    },
    stop(fadeSeconds) {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      const t = ctx.currentTime
      const fade = Math.max(0.02, fadeSeconds)
      fadeGain.gain.cancelScheduledValues(t)
      fadeGain.gain.setValueAtTime(fadeGain.gain.value, t)
      fadeGain.gain.linearRampToValueAtTime(0, t + fade)
      for (const v of voices) {
        try {
          v.source.stop(t + fade + 0.05)
        } catch {
          // already stopped
        }
      }
      setTimeout(() => {
        for (const v of voices) {
          try {
            v.source.disconnect()
            v.band.disconnect()
            v.makeup.disconnect()
            v.swell.disconnect()
            v.panner.disconnect()
          } catch {
            // already disconnected
          }
        }
        try {
          lowpass.disconnect()
          mistLowpass.disconnect()
          levelGain.disconnect()
          fadeGain.disconnect()
        } catch {
          // already disconnected
        }
      }, fade * 1000 + 150)
    },
  }
}
