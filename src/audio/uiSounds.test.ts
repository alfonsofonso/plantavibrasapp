import { describe, expect, it } from 'vitest'
import {
  AXIS_SWEEP_SPECS,
  buildLogoChordVoices,
  BUTTON_TICK_HZ,
  LOGO_CHORD_MIDI,
  LOGO_RELEASE_TAIL_SECONDS,
} from './uiSounds'

describe('logo spread voicing chord', () => {
  it('has exactly 20 strictly ascending notes with wide open bass intervals', () => {
    expect(LOGO_CHORD_MIDI).toHaveLength(20)
    for (let i = 1; i < LOGO_CHORD_MIDI.length; i++) {
      expect(LOGO_CHORD_MIDI[i]).toBeGreaterThan(LOGO_CHORD_MIDI[i - 1])
    }
    // Wide open spread in the bottom register: G1 → D2 (7 st) → G2 (5 st) → B2 (4 st).
    expect(LOGO_CHORD_MIDI[1] - LOGO_CHORD_MIDI[0]).toBeGreaterThanOrEqual(5)
    expect(LOGO_CHORD_MIDI[2] - LOGO_CHORD_MIDI[1]).toBeGreaterThanOrEqual(4)
  })

  it('builds 20 balanced stereo voices spanning the requested intro duration', () => {
    const voices = buildLogoChordVoices(2.8)
    expect(voices).toHaveLength(20)
    for (const v of voices) {
      expect(v.hz).toBeGreaterThan(40)
      expect(v.hz).toBeLessThan(2000)
      expect(v.pan).toBeGreaterThanOrEqual(-1)
      expect(v.pan).toBeLessThanOrEqual(1)
      expect(v.gain).toBeGreaterThan(0)
      expect(v.gain).toBeLessThan(0.2)
      expect(v.delaySeconds).toBeGreaterThanOrEqual(0)
      expect(v.delaySeconds).toBeLessThan(0.4)
      expect(v.releaseEndSeconds).toBeCloseTo(2.8 + LOGO_RELEASE_TAIL_SECONDS, 5)
    }
  })
})

describe('UI button tics and high laser axis sweeps', () => {
  it('uses a subtle downward G-major high ping for button tics', () => {
    expect(BUTTON_TICK_HZ.start).toBeGreaterThan(BUTTON_TICK_HZ.end)
    expect(BUTTON_TICK_HZ.end).toBeGreaterThanOrEqual(1000)
  })

  it('defines two staggered descending resonant noise sweeps matching both axes', () => {
    expect(AXIS_SWEEP_SPECS).toHaveLength(2)
    const [h, v] = AXIS_SWEEP_SPECS
    expect(h.id).toBe('valence')
    expect(v.id).toBe('arousal')
    expect(v.delaySeconds).toBeGreaterThan(h.delaySeconds)
    for (const s of AXIS_SWEEP_SPECS) {
      expect(s.startHz).toBeGreaterThan(s.peakHz)
      expect(s.peakHz).toBeGreaterThan(s.endHz)
      expect(s.q).toBeGreaterThanOrEqual(4)
      expect(s.gain).toBeGreaterThan(0)
    }
  })
})
