import { describe, expect, it } from 'vitest'
import {
  gustEnvelope,
  makeBrownNoise,
  RAIN_FADE_IN_SECONDS,
  RAIN_LAYER_SPECS,
  RAIN_LOWPASS_HZ,
  RAIN_REFERENCE_DB,
  rainLowpassHz,
  rainMakeupGain,
} from './rainLayer'

describe('rain noise', () => {
  it('loops without a step at the seam', () => {
    const n = makeBrownNoise(48000, 7)
    expect(Math.abs(n[0] - n[n.length - 1])).toBeLessThan(1e-6)
  })

  it('stays within ±1', () => {
    const n = makeBrownNoise(48000 * 8, 3)
    let peak = 0
    for (const v of n) peak = Math.max(peak, Math.abs(v))
    expect(peak).toBeLessThanOrEqual(1)
  })
})

describe('rain makeup gain', () => {
  it('puts lalluvia settings (850 Hz, Q 4, 0.75) at the reference level', () => {
    const db = -30.2 + 20 * Math.log10(0.75) + 20 * Math.log10(rainMakeupGain(850, 4))
    expect(db).toBeCloseTo(RAIN_REFERENCE_DB, 5)
  })

  it('rises with band and Q as √(f·Q)', () => {
    expect(rainMakeupGain(1700, 4) / rainMakeupGain(850, 4)).toBeCloseTo(Math.SQRT2)
    expect(rainMakeupGain(850, 1) / rainMakeupGain(850, 4)).toBeCloseTo(0.5)
  })
})

describe('4-layer deep atmospheric rain engine', () => {
  it('defines 4 distinct deep layers with fade-in, 200 Hz low-pass, and 600–2000 Hz mist', () => {
    expect(RAIN_LAYER_SPECS).toHaveLength(4)
    expect(new Set(RAIN_LAYER_SPECS.map((s) => s.id)).size).toBe(4)
    expect(new Set(RAIN_LAYER_SPECS.map((s) => s.bufferSeconds)).size).toBe(4)
    expect(RAIN_FADE_IN_SECONDS).toBeGreaterThanOrEqual(3)
    expect(rainLowpassHz()).toBe(200)
    expect(RAIN_LOWPASS_HZ).toBe(200)
    const mist = RAIN_LAYER_SPECS.find((s) => s.id === 'mist')!
    expect(mist.minHz).toBe(600)
    expect(mist.maxHz).toBe(2000)
  })

  it('gives rain and mist 2–3 s resonant gusts repeating every 15–20 s', () => {
    const gusts = RAIN_LAYER_SPECS.filter((s) => s.id === 'rain' || s.id === 'mist')
    expect(gusts).toHaveLength(2)
    for (const s of gusts) {
      expect(s.mode).toBe('gust')
      expect(s.gustSeconds).toBeGreaterThanOrEqual(2)
      expect(s.gustSeconds).toBeLessThanOrEqual(3)
      expect(s.cycleSeconds).toBeGreaterThanOrEqual(15)
      expect(s.cycleSeconds).toBeLessThanOrEqual(20)
    }
    // Gust envelope: 0 before start, peaks at 1 mid-burst, back to 0 between cycles, repeats cleanly.
    expect(gustEnvelope(4, 16, 2.5, 6)).toBe(0)
    expect(gustEnvelope(6, 16, 2.5, 6)).toBeCloseTo(0, 5)
    expect(gustEnvelope(7.25, 16, 2.5, 6)).toBeCloseTo(1, 5)
    expect(gustEnvelope(8.5, 16, 2.5, 6)).toBeCloseTo(0, 5)
    expect(gustEnvelope(14, 16, 2.5, 6)).toBe(0)
    expect(gustEnvelope(23.25, 16, 2.5, 6)).toBeCloseTo(1, 5)
  })
})
