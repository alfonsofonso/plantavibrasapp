import { describe, expect, it } from 'vitest'
import {
  buildOmbakChord,
  comfortGainForHz,
  consonantNote,
  envelopeFor,
  INSTRUMENT_SPECS,
} from './ombak'
import { SCALES } from './scales'

describe('comfortGainForHz', () => {
  it('keeps full gain at or below 180 Hz', () => {
    expect(comfortGainForHz(40, 1.0)).toBe(1.0)
    expect(comfortGainForHz(180, 0.5)).toBe(0.5)
  })

  it('attenuates smoothly above 180 Hz using (180/f)^0.45', () => {
    const g = comfortGainForHz(720, 0.24)
    expect(g).toBeLessThan(0.24)
    expect(g).toBeCloseTo(0.24 * (180 / 720) ** 0.45, 5)
  })
})

describe('consonantNote', () => {
  it('places notes inside the instrument frequency band', () => {
    for (const spec of Object.values(INSTRUMENT_SPECS)) {
      const { hz } = consonantNote(19, 7, spec)
      expect(hz).toBeGreaterThanOrEqual(spec.minHz)
      expect(hz).toBeLessThanOrEqual(spec.maxHz)
    }
  })

  it('lifts subs and bajos in speaker mode', () => {
    const normal = consonantNote(19, 0, INSTRUMENT_SPECS.subs, false)
    const speaker = consonantNote(19, 0, INSTRUMENT_SPECS.subs, true)
    expect(speaker.hz).toBeGreaterThan(normal.hz)
  })
})

describe('envelopeFor', () => {
  it('is slower and has more rest in sleep than in energy', () => {
    const sleep = envelopeFor('sleep', -0.8)
    const energy = envelopeFor('energy', 0.8)
    expect(sleep.noteSec).toBeGreaterThan(energy.noteSec)
    expect(sleep.restProb).toBeGreaterThan(energy.restProb)
    expect(sleep.harmonicMix).toBeLessThan(energy.harmonicMix)
  })

  it('clamps arousal to safe bounds', () => {
    const low = envelopeFor('calm', -5)
    const high = envelopeFor('calm', 5)
    expect(low.noteSec).toBeGreaterThan(high.noteSec)
    expect(high.attack).toBeGreaterThanOrEqual(0.03)
  })
})

describe('buildOmbakChord', () => {
  it('always builds 1 sub and 2 bajos', () => {
    const notes = buildOmbakChord({ density: 0, scale: 'pentatonicmajor' })
    expect(notes.filter((n) => n.instrument === 'subs')).toHaveLength(1)
    expect(notes.filter((n) => n.instrument === 'bajos')).toHaveLength(2)
  })

  it('scales medios from 2 to 8 notes based on density', () => {
    const min = buildOmbakChord({ density: 0 }).filter((n) => n.instrument === 'medios')
    const max = buildOmbakChord({ density: 1 }).filter((n) => n.instrument === 'medios')
    expect(min).toHaveLength(2)
    expect(max).toHaveLength(8)
  })

  it('populates agudos with all notes of the selected scale (up to 12)', () => {
    const penta = buildOmbakChord({ scale: 'pentatonicmajor' }).filter((n) => n.instrument === 'agudos')
    const chrom = buildOmbakChord({ scale: 'chromatic' }).filter((n) => n.instrument === 'agudos')
    expect(penta).toHaveLength(SCALES.pentatonicmajor.length)
    expect(chrom).toHaveLength(12)
  })

  it('generates exact stereo Ombak pairs (freqR - freqL = ombakHz)', () => {
    const notes = buildOmbakChord({ rootMidi: 19, ombakBaseHz: 1.0 })
    for (const n of notes) {
      expect(n.freqR - n.freqL).toBeCloseTo(n.ombakHz, 4)
    }
  })
})
