/**
 * Plays a trip between two scapes: pad A and pad B cross-fade (equal power)
 * while the rain glides from A's rain to B's. The binaural/monaural core keeps
 * running in the engine underneath; everything here joins the engine's layer
 * bus, before the master band limits, loudness gain, limiter, user gain and
 * mute, so session fades and mute cover it all.
 */

import { blendScape, crossfade, type Scape } from '../../scape/scape'
import { createPadLayer, type NoteEvent, type PadLayer } from './padLayer'
import { createRainLayer, type RainLayer } from './rainLayer'

export interface ScapePlayer {
  /** k: 0 = all A … 1 = all B. Returns the blended scape for display. */
  update(k: number): Scape
  /** Live edits from the sound lab. */
  setScapes(a: Scape, b: Scape): void
  /** Breath swell on the pads only (rain stays steady): gain ≤ 1, ramped. */
  setBreathGain(gain: number, seconds: number): void
  stop(fadeSeconds: number): void
}

/** Cross-fade and rain ramps follow the 250 ms poll with a little smoothing. */
const UPDATE_SECONDS = 0.5

export function createScapePlayer(
  ctx: AudioContext,
  output: AudioNode,
  scapes: { a: Scape; b: Scape },
  options: { seed: number; speaker: boolean; onNote?: (e: NoteEvent) => void },
): ScapePlayer {
  let a = scapes.a
  let b = scapes.b
  let k = 0
  // Pads → breath swell → layer bus. Unity unless the person opts in (AS-9).
  const breath = ctx.createGain()
  breath.gain.value = 1
  breath.connect(output)
  const padA: PadLayer = createPadLayer(ctx, breath, a.pad, {
    layer: 'a',
    seed: options.seed,
    level: a.pad.level,
    onNote: options.onNote,
  })
  const padB: PadLayer = createPadLayer(ctx, breath, b.pad, {
    layer: 'b',
    seed: options.seed + 7,
    level: 0,
    onNote: options.onNote,
  })
  // Small speakers cannot play the C3 pad well; lift it an octave like the carrier.
  if (options.speaker) {
    padA.setTranspose(12)
    padB.setTranspose(12)
  }
  const rain: RainLayer = createRainLayer(ctx, output, a.rain, { seed: options.seed + 13 })

  function apply(seconds: number) {
    const g = crossfade(k)
    padA.setLevel(g.a * a.pad.level, seconds)
    padB.setLevel(g.b * b.pad.level, seconds)
    const blended = blendScape(a, b, k)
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
      padA.setParams(a.pad)
      padB.setParams(b.pad)
      apply(1)
    },
    setBreathGain(gain, seconds) {
      const t = ctx.currentTime
      const g = Math.min(1, Math.max(0, gain))
      breath.gain.cancelScheduledValues(t)
      breath.gain.setValueAtTime(breath.gain.value, t)
      breath.gain.linearRampToValueAtTime(g, t + Math.max(0.05, seconds))
    },
    stop(fadeSeconds) {
      padA.stop(fadeSeconds)
      padB.stop(fadeSeconds)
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
