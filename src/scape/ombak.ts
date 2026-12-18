/**
 * Resonancia Somática / Ombak — Modelo puro y determinista.
 *
 * 4 instrumentos estéreo basados en pares de ondas senoidales (f ± Ombak/2):
 *   - subs   (20–60 Hz)     : 1 nota (fundamental)
 *   - bajos  (50–120 Hz)    : 2 notas (fundamental y quinta)
 *   - medios (100–450 Hz)   : 2–8 notas según densidad
 *   - agudos (300–1400 Hz)  : todas las notas de la escala elegida (hasta 12)
 *
 * Sin exclusión de 4–8 Hz por ahora. Todo cuantizado a 12-TET (extensible).
 */

import type { DestinationId } from '../checkin/scoring'
import { midiToHz, SCALES, type ScaleName } from './scales'

export type InstrumentId = 'subs' | 'bajos' | 'medios' | 'agudos'
export const INSTRUMENT_IDS: readonly InstrumentId[] = ['subs', 'bajos', 'medios', 'agudos']

export type TuningSystem = '12tet' | 'free'

export interface InstrumentSpec {
  id: InstrumentId
  minHz: number
  maxHz: number
  /** Ganancia base antes del master, decreciente en agudos. */
  maxGain: number
  /** Apertura estéreo del par de senoidales (0 = centro, 1 = L/R completo). */
  spread: number
  /** Intervalos fijos en semitonos (para `subs`, `bajos` y `medios`). */
  offsets?: readonly number[]
}

export const INSTRUMENT_SPECS: Record<InstrumentId, InstrumentSpec> = {
  subs: {
    id: 'subs',
    minHz: 20,
    maxHz: 60,
    maxGain: 1.0,
    spread: 0.25,
    offsets: [0], // Siempre 1 nota: fundamental
  },
  bajos: {
    id: 'bajos',
    minHz: 50,
    maxHz: 120,
    maxGain: 0.65,
    spread: 0.45,
    offsets: [0, 7], // Siempre 2 notas: fundamental y quinta
  },
  medios: {
    id: 'medios',
    minHz: 100,
    maxHz: 450,
    maxGain: 0.28,
    spread: 0.75,
    offsets: [0, 2, 4, 7, 9, 12, 14, 16], // 2–8 notas según densidad
  },
  agudos: {
    id: 'agudos',
    minHz: 300,
    maxHz: 1400,
    maxGain: 0.24,
    spread: 0.95,
    // Las notas vienen de la escala elegida en `SCALES[scaleName]` (hasta 12)
  },
}

/** Perfiles base de ADSR, duración, silencios y armónicos superiores según destination. */
export interface EnvelopeParams {
  noteSec: number
  attack: number
  decay: number
  sustain: number
  release: number
  restProb: number
  harmonicMix: number
}

export const DESTINATION_PROFILES: Record<DestinationId, EnvelopeParams> = {
  sleep:   { noteSec: 18, attack: 0.40, decay: 0.25, sustain: 0.55, release: 0.90, restProb: 0.45, harmonicMix: 0.04 },
  calm:    { noteSec: 12, attack: 0.32, decay: 0.28, sustain: 0.58, release: 0.78, restProb: 0.32, harmonicMix: 0.10 },
  connect: { noteSec: 9,  attack: 0.24, decay: 0.30, sustain: 0.62, release: 0.65, restProb: 0.22, harmonicMix: 0.16 },
  focus:   { noteSec: 6,  attack: 0.12, decay: 0.35, sustain: 0.45, release: 0.45, restProb: 0.18, harmonicMix: 0.22 },
  energy:  { noteSec: 4,  attack: 0.06, decay: 0.32, sustain: 0.40, release: 0.35, restProb: 0.10, harmonicMix: 0.30 },
}

export interface OmbakNote {
  id: string
  instrument: InstrumentId
  midi: number
  hz: number
  freqL: number
  freqR: number
  multiplier: number
  ombakHz: number
  spread: number
  gain: number
}

export interface OmbakChordOptions {
  /** Nota fundamental en `subs` (MIDI 16–34, por defecto G0 = 19 ≈ 24.5 Hz). */
  rootMidi?: number
  /** Escala para el instrumento `agudos` (hasta 12 notas). */
  scale?: ScaleName
  /** Ritmo base del Ombak en Hz (0.1–8+ Hz). */
  ombakBaseHz?: number
  /** 0…1: controla la densidad de `medios` (2 a 8 notas). */
  density?: number
  /** Si true (modo altavoz), eleva las notas subs/bajos para ser audibles. */
  speaker?: boolean
  /** Sistema de afinación (12-TET por ahora). */
  tuning?: TuningSystem
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/**
 * Atenuación de confort suave por encima de 180 Hz: tilt = (180 / f)^0.45
 * para mantener los agudos presentes y dulces sin pitidos molestos.
 */
export function comfortGainForHz(hz: number, maxGain: number): number {
  const safeHz = Math.max(20, hz)
  const tilt = safeHz <= 180 ? 1 : (180 / safeHz) ** 0.45
  return Math.min(maxGain, maxGain * tilt)
}

/**
 * Ajusta una nota relativa a `rootMidi` a la octava adecuada dentro de [minHz, maxHz].
 */
export function consonantNote(
  rootMidi: number,
  semitoneOffset: number,
  spec: InstrumentSpec,
  speaker = false,
): { midi: number; hz: number } {
  let midi = rootMidi + semitoneOffset + (speaker && (spec.id === 'subs' || spec.id === 'bajos') ? 12 : 0)
  let hz = midiToHz(midi)
  const minHz = speaker && spec.id === 'subs' ? spec.minHz * 2 : spec.minHz
  const maxHz = speaker && spec.id === 'subs' ? spec.maxHz * 2 : spec.maxHz

  while (hz < minHz && midi < 127) {
    midi += 12
    hz = midiToHz(midi)
  }
  while (hz > maxHz && midi > 0) {
    midi -= 12
    hz = midiToHz(midi)
  }
  return { midi, hz: clamp(hz, minHz, maxHz) }
}

/**
 * Combina el perfil base de `destination` con `arousal` (−1 reposo … +1 activo).
 */
export function envelopeFor(destination: DestinationId, arousal: number): EnvelopeParams {
  const base = DESTINATION_PROFILES[destination] ?? DESTINATION_PROFILES.calm
  const aNorm = (clamp(arousal, -1, 1) + 1) / 2
  const speedScale = 1.4 - aNorm * 0.85
  return {
    noteSec: clamp(base.noteSec * speedScale, 2.2, 28),
    attack: clamp(base.attack * (1.25 - aNorm * 0.55), 0.03, 0.55),
    decay: base.decay,
    sustain: clamp(base.sustain, 0.2, 0.9),
    release: clamp(base.release * (1.2 - aNorm * 0.45), 0.15, 1.0),
    restProb: clamp(base.restProb * (1.25 - aNorm * 0.65), 0.05, 0.6),
    harmonicMix: clamp(base.harmonicMix * (0.6 + aNorm * 0.8), 0, 0.4),
  }
}

/**
 * Construye el mapa completo de notas estéreo con sus pares L/R (f ± Ombak/2).
 */
export function buildOmbakChord(options: OmbakChordOptions = {}): OmbakNote[] {
  const rootMidi = Math.round(clamp(options.rootMidi ?? 19, 12, 48))
  const scaleName = options.scale ?? 'pentatonicmajor'
  const ombakBaseHz = Math.max(0.1, options.ombakBaseHz ?? 1.0)
  const density = clamp(options.density ?? 0.5, 0, 1)
  const speaker = Boolean(options.speaker)

  const mediosCount = Math.round(2 + density * 6) // 2–8
  const scaleOffsets = (SCALES[scaleName] ?? SCALES.pentatonicmajor).slice(0, 12)

  const plan: { id: InstrumentId; offsets: readonly number[] }[] = [
    { id: 'subs', offsets: INSTRUMENT_SPECS.subs.offsets! }, // 1
    { id: 'bajos', offsets: INSTRUMENT_SPECS.bajos.offsets! }, // 2
    { id: 'medios', offsets: INSTRUMENT_SPECS.medios.offsets!.slice(0, mediosCount) }, // 2–8
    { id: 'agudos', offsets: scaleOffsets }, // hasta 12
  ]

  const notes: OmbakNote[] = []
  for (const { id, offsets } of plan) {
    const spec = INSTRUMENT_SPECS[id]
    const count = offsets.length
    for (let i = 0; i < count; i++) {
      const { midi, hz } = consonantNote(rootMidi, offsets[i], spec, speaker)

      // Multiplicadores rítmicos de Ombak (provisionales)
      let multiplier = 1
      if (id === 'bajos' && i === count - 1) multiplier = 2
      else if (id === 'medios') multiplier = i % 3 === 2 ? 2 : 1
      else if (id === 'agudos') multiplier = i % 3 === 0 ? 3 : 2

      const ombakHz = ombakBaseHz * multiplier
      const half = ombakHz / 2
      const gain = comfortGainForHz(hz, spec.maxGain) / Math.sqrt(Math.max(1, count))

      notes.push({
        id: `${id}-${i}`,
        instrument: id,
        midi,
        hz,
        freqL: Math.max(10, hz - half),
        freqR: hz + half,
        multiplier,
        ombakHz,
        spread: spec.spread,
        gain,
      })
    }
  }
  return notes
}