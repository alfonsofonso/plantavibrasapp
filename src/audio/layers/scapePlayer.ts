// ... existing code ...
import { blendScape, type Scape } from '../../scape/scape'
import { type NoteEvent } from './padLayer'
import { createRainLayer, type RainLayer } from './rainLayer'
import { createOmbakLayer, type OmbakLayer } from './layers/ombakLayer'

export interface ScapePlayer {
// ... existing code ...
  // Ombak → breath swell → layer bus. Unity unless the person opts in (AS-9).
  const breath = ctx.createGain()
  breath.gain.value = 1
  breath.connect(output)
  const ombak: OmbakLayer = createOmbakLayer(ctx, breath, {
    rootMidi: 19,
    scale: 'pentatonicmajor',
    ombakBaseHz: 1.0,
    density: 0.5,
    destination: 'calm',
    arousal: -0.2,
    speaker: options.speaker,
    seed: options.seed + 29,
  })
  const rain: RainLayer = createRainLayer(ctx, output, a.rain, { seed: options.seed + 13 })

  function apply(seconds: number) {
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
      apply(1)
    },
    setBreathGain(gain, seconds) {
// ... existing code ...
    stop(fadeSeconds) {
      ombak.stop(fadeSeconds)
      rain.stop(fadeSeconds)
      setTimeout(() => {
// ... existing code ...