import { describe, expect, it } from 'vitest'
import type { NoteEvent } from '../audio/layers/ombakLayer'
import { scapeFromPoint } from '../scape/scape'
import {
  createRateLimiter,
  lineX,
  MAX_EVENTS_PER_SECOND,
  MIN_FADE_IN_SECONDS,
  mixHex,
  planetFromNote,
  visualFromScape,
} from './visualMap'

const feeds = { tension: 0, rain: 0.3, wind: 0.3, daylight: 0.5 }

function note(over: Partial<NoteEvent> = {}): NoteEvent {
  return {
    layer: 'a', voice: 0, voices: 5, midi: 60, hz: 261.6, velocity: 0.8, seconds: 10,
    releaseSeconds: 5, pan: 0, low: 48, high: 72, gain: 1, ...over,
  }
}

describe('visualFromScape', () => {
  it('slower notes make slower planets', () => {
    const fast = visualFromScape(scapeFromPoint({ valence: 0, arousal: 0.9 }, feeds))
    const slow = visualFromScape(scapeFromPoint({ valence: 0, arousal: -0.9 }, feeds))
    expect(slow.planetTravelSeconds).toBeGreaterThan(fast.planetTravelSeconds)
  })

  it('more rain means more, brighter drops', () => {
    const wet = visualFromScape(scapeFromPoint({ valence: 0, arousal: 0 }, { ...feeds, rain: 1 }))
    const dry = visualFromScape(scapeFromPoint({ valence: 0, arousal: 0 }, { ...feeds, rain: 0 }))
    expect(wet.rainDrops).toBeGreaterThan(dry.rainDrops)
    expect(wet.rainAlpha).toBeGreaterThan(dry.rainAlpha)
  })
})

describe('planetFromNote', () => {
  const v = visualFromScape(scapeFromPoint({ valence: 0.3, arousal: 0 }, feeds))

  it('maps the same pitch class to the same direction', () => {
    expect(planetFromNote(note({ midi: 48 }), v).angle).toBeCloseTo(planetFromNote(note({ midi: 60 }), v).angle)
  })

  it('makes low notes bigger and darker than high notes', () => {
    const low = planetFromNote(note({ midi: 48 }), v)
    const high = planetFromNote(note({ midi: 72 }), v)
    expect(low.endSize).toBeGreaterThan(high.endSize)
    expect(low.lightness).toBeLessThan(high.lightness)
  })

  it('never fades in faster than the safety minimum', () => {
    expect(planetFromNote(note({ seconds: 0.2 }), v).fadeInSeconds).toBeGreaterThanOrEqual(MIN_FADE_IN_SECONDS)
  })
})

describe('safety: event rate', () => {
  it('lets through at most 3 events per second', () => {
    const allow = createRateLimiter()
    let passed = 0
    for (let t = 0; t < 10; t += 0.01) if (allow(t)) passed++
    expect(passed).toBeLessThanOrEqual(10 * MAX_EVENTS_PER_SECOND + 1)
  })
})

describe('helpers', () => {
  it('places low notes left and high notes right', () => {
    expect(lineX(note({ midi: 48 }))).toBeLessThan(lineX(note({ midi: 72 })))
  })
  it('mixes colours', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toEqual([128, 128, 128])
  })
})
