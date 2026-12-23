/**
 * Reproductor Web Audio API para la arquitectura Resonancia Somática / Ombak.
 *
 * - `subs` y `bajos`: drones estéreo continuos (pares de senoidales f ± Ombak/2).
 * - `medios` y `agudos`: nubes evolutivas con ADSR, dinámicas, silencios y
 *   armónico superior suave (2ª octava) guiados por `destination` y `arousal`.
 */

import type { DestinationId } from '../../checkin/scoring'
import { mulberry32, type Rng } from '../../scape/random'
import {
  buildOmbakChord,
  envelopeFor,
  INSTRUMENT_IDS,
  type InstrumentId,
  type OmbakChordOptions,
  type OmbakNote,
} from '../../scape/ombak'
export interface NoteEvent {
  /** Which layer emitted it ('a' = start scape, 'b' = destination). */
  layer: 'a' | 'b'
  voice: number
  voices: number
  midi: number
  hz: number
  velocity: number
  /** Note length without the release, seconds. */
  seconds: number
  releaseSeconds: number
  pan: number
  /** Lowest and highest MIDI of the current scale range, for visuals. */
  low: number
  high: number
  /** Layer level when the note was scheduled (0…1). */
  gain: number
}

export interface OmbakLayerOptions extends OmbakChordOptions {
  destination?: DestinationId
  arousal?: number
  seed?: number
  onNote?: (e: NoteEvent) => void
}

export interface OmbakLayer {
  /** Actualiza notas, escala, densidad u Ombak en caliente. */
  update(options: Partial<OmbakLayerOptions>): void
  /** Ajusta la ganancia de un instrumento individual (0…1). */
  setInstrumentGain(id: InstrumentId, gain: number): void
  /** Fade out suave y liberación de recursos. */
  stop(fadeSeconds?: number): void
}

interface DroneHandle {
  oscL: OscillatorNode
  oscR: OscillatorNode
  panL: StereoPannerNode
  panR: StereoPannerNode
  pairGain: GainNode
}

const LOOKAHEAD_S = 0.45
const TICK_MS = 150

/**
 * Calibración de ganancia de la capa antes del bus maestro (`PROGRAMME_GAIN` = −20 dB
 * y `USER_GAIN_DEFAULT_DB` = −6 dB en `engine.ts`). Compensa el ciclo de trabajo ADSR
 * de las nubes (`medios`/`agudos`) y el recorte de graves en altavoz de móvil para
 * aterrizar cerca de −18 dBFS en volumen por defecto (−6 dB) sin saturar el limitador (−1 dBFS).
 */
const OMBAK_MASTER_GAIN = 3.5
const INSTRUMENT_MAKEUP: Record<'headphone' | 'speaker', Record<InstrumentId, number>> = {
  headphone: { subs: 0.85, bajos: 1.3, medios: 5.5, agudos: 6.5 },
  speaker: { subs: 0.65, bajos: 1.5, medios: 7.5, agudos: 8.5 },
}

export function createOmbakLayer(
  ctx: AudioContext,
  output: AudioNode,
  initial: OmbakLayerOptions = {},
): OmbakLayer {
  let opts: OmbakLayerOptions = {
    rootMidi: 19,
    scale: 'pentatonicmajor',
    ombakBaseHz: 1.0,
    density: 0.5,
    destination: 'calm',
    arousal: -0.2,
    speaker: false,
    seed: 1337,
    ...initial,
  }

  let stopped = false
  const rng: Rng = mulberry32(opts.seed ?? 1337)
  let cloudTimer: ReturnType<typeof setInterval> | null = null
  const cloudNext = new Map<string, number>()
  const drones: DroneHandle[] = []

  // Bus maestro de la capa con fade-in suave
  const master = ctx.createGain()
  const now = ctx.currentTime
  master.gain.setValueAtTime(0, now)
  master.gain.linearRampToValueAtTime(OMBAK_MASTER_GAIN, now + 1.2)
  master.connect(output)

  const buses: Record<InstrumentId, GainNode> = {} as Record<InstrumentId, GainNode>
  for (const id of INSTRUMENT_IDS) {
    const bus = ctx.createGain()
    bus.gain.value = 1
    bus.connect(master)
    buses[id] = bus
  }

  function clearVoices(fadeSeconds = 0.12) {
    if (cloudTimer) {
      clearInterval(cloudTimer)
      cloudTimer = null
    }
    cloudNext.clear()
    if (!drones.length) return
    const t = ctx.currentTime
    const batch = drones.splice(0, drones.length)
    for (const d of batch) {
      d.pairGain.gain.cancelScheduledValues(t)
      d.pairGain.gain.setValueAtTime(d.pairGain.gain.value, t)
      d.pairGain.gain.linearRampToValueAtTime(0, t + fadeSeconds)
      try {
        d.oscL.stop(t + fadeSeconds + 0.05)
        d.oscR.stop(t + fadeSeconds + 0.05)
      } catch {
        // Ya detenido
      }
    }
    setTimeout(() => {
      for (const d of batch) {
        try {
          d.oscL.disconnect()
          d.oscR.disconnect()
          d.panL.disconnect()
          d.panR.disconnect()
          d.pairGain.disconnect()
        } catch {
          // Ya desconectado
        }
      }
    }, fadeSeconds * 1000 + 120)
  }

  function scheduleNote(
    note: OmbakNote,
    start: number,
    isDrone: boolean,
    cloudMeta?: { voice: number; voices: number; low: number; high: number },
  ) {
    if (stopped) return
    const env = envelopeFor(opts.destination ?? 'calm', opts.arousal ?? -0.2)
    const oscL = ctx.createOscillator()
    const oscR = ctx.createOscillator()
    oscL.type = 'sine'
    oscR.type = 'sine'
    oscL.frequency.setValueAtTime(note.freqL, start)
    oscR.frequency.setValueAtTime(note.freqR, start)

    const panL = ctx.createStereoPanner()
    const panR = ctx.createStereoPanner()
    panL.pan.setValueAtTime(-note.spread, start)
    panR.pan.setValueAtTime(note.spread, start)

    const pairGain = ctx.createGain()
    const makeup = (opts.speaker ? INSTRUMENT_MAKEUP.speaker : INSTRUMENT_MAKEUP.headphone)[note.instrument]
    const targetGain = note.gain * 0.5 * makeup

    let harmOsc: OscillatorNode | null = null
    let harmGain: GainNode | null = null
    if (!isDrone && env.harmonicMix > 0.01 && (note.instrument === 'medios' || note.instrument === 'agudos')) {
      harmOsc = ctx.createOscillator()
      harmOsc.type = 'sine'
      harmOsc.frequency.setValueAtTime(Math.min(2800, note.hz * 2), start)
      harmGain = ctx.createGain()
      harmGain.gain.setValueAtTime(env.harmonicMix * 0.35, start)
      harmOsc.connect(harmGain).connect(pairGain)
    }

    oscL.connect(panL).connect(pairGain)
    oscR.connect(panR).connect(pairGain)
    pairGain.connect(buses[note.instrument])

    oscL.start(start)
    oscR.start(start)
    if (harmOsc) harmOsc.start(start)

    if (isDrone) {
      pairGain.gain.setValueAtTime(0, start)
      pairGain.gain.linearRampToValueAtTime(targetGain, start + 0.35)
      drones.push({ oscL, oscR, panL, panR, pairGain })
    } else {
      const vel = 0.55 + rng() * 0.45
      const peak = targetGain * vel
      const len = env.noteSec * (0.75 + rng() * 0.55)
      const a = Math.max(0.05, len * env.attack)
      const d = Math.max(0.05, len * env.decay)
      const r = Math.max(0.15, len * env.release)
      const sustainEnd = start + Math.max(len, a + d)

      pairGain.gain.setValueAtTime(0, start)
      pairGain.gain.linearRampToValueAtTime(peak, start + a)
      pairGain.gain.linearRampToValueAtTime(peak * env.sustain, start + Math.min(len, a + d))
      pairGain.gain.setValueAtTime(peak * env.sustain, sustainEnd)
      pairGain.gain.linearRampToValueAtTime(0, sustainEnd + r)

      const stopAt = sustainEnd + r + 0.08
      oscL.stop(stopAt)
      oscR.stop(stopAt)
      if (harmOsc) harmOsc.stop(stopAt)
      oscL.onended = () => {
        try {
          oscL.disconnect()
          oscR.disconnect()
          panL.disconnect()
          panR.disconnect()
          pairGain.disconnect()
          harmOsc?.disconnect()
          harmGain?.disconnect()
        } catch {
          // Ya desconectado
        }
      }

      if (opts.onNote && cloudMeta) {
        const event: NoteEvent = {
          layer: 'a',
          voice: cloudMeta.voice,
          voices: cloudMeta.voices,
          midi: note.midi,
          hz: note.hz,
          velocity: vel,
          seconds: len,
          releaseSeconds: r,
          pan: (rng() * 2 - 1) * note.spread,
          low: cloudMeta.low,
          high: cloudMeta.high,
          gain: Math.min(1, note.gain * 2),
        }
        const delayMs = Math.max(0, (start - ctx.currentTime) * 1000)
        setTimeout(() => {
          if (!stopped) opts.onNote?.(event)
        }, delayMs)
      }
    }
  }

  function startChord() {
    clearVoices(0.12)
    const notes = buildOmbakChord(opts)
    const t = ctx.currentTime

    for (const n of notes) {
      if (n.instrument === 'subs' || n.instrument === 'bajos') {
        scheduleNote(n, t, true)
      }
    }

    const clouds = notes.filter((n) => n.instrument === 'medios' || n.instrument === 'agudos')
    const low = clouds.length ? Math.min(...clouds.map((n) => n.midi)) : 48
    const high = clouds.length ? Math.max(...clouds.map((n) => n.midi)) : 84
    const env = envelopeFor(opts.destination ?? 'calm', opts.arousal ?? -0.2)
    clouds.forEach((n, idx) => {
      const stagger = (idx / Math.max(1, clouds.length)) * env.noteSec * 0.65
      cloudNext.set(n.id, t + 0.05 + stagger)
    })

    cloudTimer = setInterval(() => {
      if (stopped || ctx.state !== 'running') return
      const cur = ctx.currentTime
      const horizon = cur + LOOKAHEAD_S
      const curEnv = envelopeFor(opts.destination ?? 'calm', opts.arousal ?? -0.2)
      clouds.forEach((n, idx) => {
        let nextT = cloudNext.get(n.id) ?? cur + 0.05
        if (nextT < cur) nextT = cur + 0.05
        if (nextT <= horizon) {
          const isRest = rng() < curEnv.restProb
          if (!isRest) {
            scheduleNote(n, nextT, false, { voice: idx, voices: Math.max(1, clouds.length), low, high })
          }
          const gap = isRest
            ? curEnv.noteSec * (0.4 + rng() * 0.7)
            : curEnv.noteSec * (0.75 + rng() * 0.5)
          cloudNext.set(n.id, nextT + gap)
        }
      })
    }, TICK_MS)
  }

  startChord()

  return {
    update(next) {
      if (stopped) return
      opts = { ...opts, ...next }
      startChord()
    },
    setInstrumentGain(id, gain) {
      if (stopped) return
      const bus = buses[id]
      if (!bus) return
      bus.gain.setTargetAtTime(Math.max(0, Math.min(1, gain)), ctx.currentTime, 0.04)
    },
    stop(fadeSeconds = 0.3) {
      if (stopped) return
      stopped = true
      if (cloudTimer) {
        clearInterval(cloudTimer)
        cloudTimer = null
      }
      const t = ctx.currentTime
      const fade = Math.max(0.02, fadeSeconds)
      master.gain.cancelScheduledValues(t)
      master.gain.setValueAtTime(master.gain.value, t)
      master.gain.linearRampToValueAtTime(0, t + fade)
      clearVoices(fade)
      setTimeout(() => {
        try {
          for (const id of INSTRUMENT_IDS) buses[id].disconnect()
          master.disconnect()
        } catch {
          // Ya desconectado
        }
      }, fade * 1000 + 150)
    },
  }
}