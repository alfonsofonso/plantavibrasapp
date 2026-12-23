/**
 * Plays a trip between two scapes using the stereo Ombak somatic engine
 * alongside the 4-layer oscillating atmospheric noise layer (sea, wind, rain,
 * mist). Everything here joins the engine's layer bus, before the master band
 * limits, loudness gain, limiter, user gain and mute, so session fades and
 * mute cover it all.
 */

import type { DestinationId } from '../../checkin/scoring'
import { blendScape, type Scape } from '../../scape/scape'
import { createOmbakLayer, type NoteEvent, type OmbakLayer } from './ombakLayer'
import { createRainLayer, type RainLayer } from './rainLayer'

export interface ScapePlayer {
  /** k: 0 = all A … 1 = all B. Returns the blended scape for display. */
  update(k: number): Scape
  /** Live edits from the sound lab. */
  setScapes(a: Scape, b: Scape): void
  /** Breath swell on Ombak only (rain stays steady): gain ≤ 1, ramped. */
  setBreathGain(gain: number, seconds: number): void
  /** Fade out Ombak at session end while leaving the rain playing until Finalizar. */
  fadeOutOmbak(fadeSeconds: number): void
  stop(fadeSeconds: number): void
}

/** Rain ramps follow the 250 ms poll with a little smoothing. */
const UPDATE_SECONDS = 0.5

function densityFromVoices(voices: number): number {
  return Math.min(1, Math.max(0, (voices - 2) / 10))
}

function ombakRootFromMidi(rootMidi: number): number {
  return 19 + ((((rootMidi - 48) % 12) + 12) % 12)
}

export function createScapePlayer(
  ctx: AudioContext,
  output: AudioNode,
  scapes: { a: Scape; b: Scape },
  options: {
    seed: number
    speaker: boolean
    onNote?: (e: NoteEvent) => void
    destination?: DestinationId
    arousal?: number
    ombakBaseHz?: number
  },
): ScapePlayer {
  let a = scapes.a
  let b = scapes.b
  let k = 0
  // Ombak → breath swell → layer bus. Unity unless the person opts in (AS-9).
  const breath = ctx.createGain()
  breath.gain.value = 1
  breath.connect(output)

  let lastScale = a.pad.scale
  let lastDensity = densityFromVoices(a.pad.voices)
  let lastRoot = ombakRootFromMidi(a.pad.rootMidi)

  const ombak: OmbakLayer = createOmbakLayer(ctx, breath, {
    rootMidi: lastRoot,
    scale: lastScale,
    ombakBaseHz: options.ombakBaseHz ?? 1.0,
    density: lastDensity,
    destination: options.destination ?? 'calm',
    arousal: options.arousal ?? -0.2,
    speaker: options.speaker,
    seed: options.seed + 29,
    onNote: options.onNote,
  })
  const rain: RainLayer = createRainLayer(ctx, output, a.rain, { seed: options.seed + 13 })

  function apply(seconds: number) {
    const blended = blendScape(a, b, k)
    const nextScale = blended.pad.scale
    const nextDensity = densityFromVoices(blended.pad.voices)
    const nextRoot = ombakRootFromMidi(blended.pad.rootMidi)
    if (nextScale !== lastScale || nextDensity !== lastDensity || nextRoot !== lastRoot) {
      lastScale = nextScale
      lastDensity = nextDensity
      lastRoot = nextRoot
      ombak.update({ scale: nextScale, density: nextDensity, rootMidi: nextRoot })
    }
    rain.setParams(blended.rain, Math.max(seconds, 2))
    return blended
  }

  return {
    update(next) {
      k = Math.min(1, Math.max(0, next))
      return apply(UPDATE_SECONDS)
    },
    setScapes(nextA, nextB) {
      a = nextA
      b = nextB
      apply(1)
    },
    setBreathGain(gain, seconds) {
      const t = ctx.currentTime
      const g = Math.min(1, Math.max(0, gain))
      breath.gain.cancelScheduledValues(t)
      breath.gain.setValueAtTime(breath.gain.value, t)
      breath.gain.linearRampToValueAtTime(g, t + Math.max(0.05, seconds))
    },
    fadeOutOmbak(fadeSeconds) {
      ombak.stop(fadeSeconds)
    },
    stop(fadeSeconds) {
      ombak.stop(fadeSeconds)
      rain.stop(fadeSeconds)
      setTimeout(() => {
        try {
          breath.disconnect()
        } catch {
          // context closed
        }
      }, Math.max(0.02, fadeSeconds) * 1000 + 200)
    },
  }
}
