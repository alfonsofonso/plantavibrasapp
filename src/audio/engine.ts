/**
 * Plantavibras sound engine.
 *
 * Signal path, per §8 and the safety invariants:
 *
 *   ┌ layer bus ────────┐   ┌ master bus (one per AudioContext) ──────────────────────────┐
 *   ombak (etc.) ───────┼─→ layers → input → 20 Hz HP → 16 kHz LP → programme (−20 LUFS)
 *                       │                   → limiter → user gain → mute → destination
 *
 * Texture/synthesis layers (Ombak, …) join `master.layers` before the high-pass.
 * The master bus is persistent, so mute and user gain hold across stop/start
 * and apply to everything.
 *
 * Safety invariants kept: no AudioContext exists until a user gesture calls
 * start/prepare (AS-11); hiding the app fades within 300 ms and suspends, never
 * resuming on its own (AS-7); automatic tone writes go through the slew limiter (AS-4).
 */

import { createTelemetryLimiter, GAIN_DB_PER_250MS, type ToneStep } from './dsp/slew'
import {
  clamp,
  dbToLinear,
  DEFAULT_TONE,
  HIGHPASS_HZ,
  LOWPASS_HZ,
  MUTE_FADE_SECONDS,
  PROGRAMME_GAIN,
  STOP_FADE_SECONDS,
  USER_GAIN_DEFAULT_DB,
  USER_GAIN_MAX_DB,
  USER_GAIN_MIN_DB,
} from './limits'
import { clampTone, type PlaybackMode, type Tone } from './tone'

interface MasterBus {
  input: GainNode
  /** Synthesis layers (Ombak, …) join here; faded with play / pause. */
  layers: GainNode
  highpass: BiquadFilterNode
  lowpass: BiquadFilterNode
  programme: GainNode
  limiter: DynamicsCompressorNode
  userGain: GainNode
  mute: GainNode
}

export interface SoundEngine {
  readonly playing: boolean
  readonly mode: PlaybackMode | null
  readonly headphonesVerified: boolean
  readonly muted: boolean
  readonly userGainDb: number
  readonly tone: Tone
  readonly contextState: AudioContextState | null
  /** Must be called from a user gesture (AS-11). */
  start(mode: PlaybackMode, tone?: Tone): Promise<void>
  /**
   * From a user gesture (AS-11), when the sound starts a little later (the
   * trip's seed intro): wake the audio context. Silent.
   */
  prepare(): Promise<void>
  /** Fade out (default 300 ms) the layer bus. */
  stop(fadeSeconds?: number): void
  /** Fade ≤ 300 ms, then suspend the context. Never resumes by itself (AS-7). */
  suspend(): void
  /** Deliberate change (user). */
  setTone(tone: Tone): void
  /** Automatic change (trip, telemetry): slew-limited and reported (AS-4). */
  setAutoTone(tone: Tone, nowMs?: number): ToneStep
  setUserGainDb(db: number): void
  setMuted(muted: boolean): void
  /** Where synthesis layers connect (before the master high-pass). Null before the first gesture. */
  layerOutput(): { context: AudioContext; node: AudioNode } | null
  /** Only native headphone detection may call this. In memory only (AS-8). */
  setHeadphonesVerified(verified: boolean): void
  dispose(): Promise<void>
}

export interface EngineOptions {
  createContext?: () => AudioContext
  now?: () => number
}

export function createSoundEngine(options: EngineOptions = {}): SoundEngine {
  const createContext =
    options.createContext ?? (() => new AudioContext({ latencyHint: 'interactive' }))
  const now = options.now ?? (() => performance.now())

  let context: AudioContext | null = null
  let master: MasterBus | null = null
  let playing = false
  let mode: PlaybackMode | null = null
  let headphonesVerified = false
  let muted = false
  let userGainDb = USER_GAIN_DEFAULT_DB
  let tone: Tone = { ...DEFAULT_TONE }
  let limiter = createTelemetryLimiter(tone, now())
  let lastClampLog = -Infinity
  let starting: Promise<void> | null = null
  let suspendTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  function ensureContext(): AudioContext {
    if (disposed) throw new Error('The sound engine has been disposed.')
    if (!context) {
      context = createContext()
      master = buildMaster(context)
    }
    return context
  }

  function buildMaster(ctx: AudioContext): MasterBus {
    const input = ctx.createGain()
    const layers = ctx.createGain()
    layers.gain.value = 0
    layers.connect(input)

    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = HIGHPASS_HZ
    highpass.Q.value = Math.SQRT1_2

    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = LOWPASS_HZ
    lowpass.Q.value = Math.SQRT1_2

    const programme = ctx.createGain()
    programme.gain.value = PROGRAMME_GAIN

    // Web Audio has no true look-ahead limiter. A hard-knee, fast compressor
    // is the backstop; AS-2 (−1 dBTP) is proven offline with loudness.ts.
    const limiterNode = ctx.createDynamicsCompressor()
    limiterNode.threshold.value = -1
    limiterNode.knee.value = 0
    limiterNode.ratio.value = 20
    limiterNode.attack.value = 0.003
    limiterNode.release.value = 0.1

    const userGain = ctx.createGain()
    userGain.gain.value = dbToLinear(userGainDb)

    const mute = ctx.createGain()
    mute.gain.value = muted ? 0 : 1

    input.connect(highpass)
    highpass.connect(lowpass)
    lowpass.connect(programme)
    programme.connect(limiterNode)
    limiterNode.connect(userGain)
    userGain.connect(mute)
    mute.connect(ctx.destination)

    return { input, layers, highpass, lowpass, programme, limiter: limiterNode, userGain, mute }
  }

  async function resume(ctx: AudioContext) {
    if (suspendTimer) {
      clearTimeout(suspendTimer)
      suspendTimer = null
    }
    if (ctx.state !== 'running') await ctx.resume()
  }

  async function doStart(nextMode: PlaybackMode, nextTone: Tone) {
    const ctx = ensureContext()
    await resume(ctx)
    if (disposed || !master) return

    tone = clampTone(nextTone)
    mode = nextMode
    limiter = createTelemetryLimiter(tone, now())
    playing = true
    rampLayers(1, 0.5)
  }

  async function prepare() {
    // ensureContext and ctx.resume() run synchronously inside the gesture.
    const ctx = ensureContext()
    await resume(ctx)
  }

  async function start(nextMode: PlaybackMode, nextTone: Tone = tone) {
    if (nextMode === 'binaural' && !headphonesVerified) {
      throw new Error('Binaural playback needs headphones detected in this session.')
    }
    if (starting) return starting
    starting = doStart(nextMode, nextTone).finally(() => {
      starting = null
    })
    return starting
  }

  function rampLayers(target: number, seconds: number) {
    if (!master || !context) return
    const param = master.layers.gain
    const t = context.currentTime
    param.cancelScheduledValues(t)
    param.setValueAtTime(param.value, t)
    param.linearRampToValueAtTime(target, t + Math.max(0.01, seconds))
  }

  function stop(fadeSeconds = STOP_FADE_SECONDS) {
    if (!playing || !context) return
    const seconds = Math.max(0.01, fadeSeconds)
    rampLayers(0, seconds)
    playing = false
    mode = null
  }

  function suspend() {
    const ctx = context
    if (!ctx) return
    const fade = STOP_FADE_SECONDS
    stop(fade)
    if (suspendTimer) clearTimeout(suspendTimer)
    suspendTimer = setTimeout(() => {
      suspendTimer = null
      if (ctx.state === 'running') void ctx.suspend()
    }, fade * 1000 + 50)
  }

  function setTone(next: Tone) {
    tone = clampTone(next)
    limiter = createTelemetryLimiter(tone, now())
  }

  function setAutoTone(target: Tone, nowMs = now()): ToneStep {
    const step = limiter.step(clampTone(target), nowMs)
    tone = { carrierHz: step.carrierHz, beatHz: step.beatHz }
    if (step.clamped && nowMs - lastClampLog > 1000) {
      lastClampLog = nowMs
      console.info('[slew] automatic tone write clamped to the §8.6 rate limit')
    }
    return step
  }

  function setUserGainDb(db: number) {
    userGainDb = clamp(db, USER_GAIN_MIN_DB, USER_GAIN_MAX_DB)
    if (!master || !context) return
    const param = master.userGain.gain
    const t = context.currentTime
    const fromDb = 20 * Math.log10(Math.max(param.value, 1e-6))
    // §8.6: bus gain moves at most 6 dB per 250 ms.
    const seconds = Math.max(0.02, Math.abs(userGainDb - fromDb) / (GAIN_DB_PER_250MS * 4))
    param.cancelScheduledValues(t)
    param.setValueAtTime(param.value, t)
    param.linearRampToValueAtTime(dbToLinear(userGainDb), t + seconds)
  }

  function setMuted(next: boolean) {
    muted = next
    if (!master || !context) return
    const param = master.mute.gain
    const t = context.currentTime
    param.cancelScheduledValues(t)
    param.setValueAtTime(param.value, t)
    param.linearRampToValueAtTime(muted ? 0 : 1, t + MUTE_FADE_SECONDS)
  }

  async function dispose() {
    disposed = true
    if (suspendTimer) clearTimeout(suspendTimer)
    suspendTimer = null
    playing = false
    mode = null
    headphonesVerified = false
    const ctx = context
    context = null
    master = null
    if (ctx && ctx.state !== 'closed') await ctx.close()
  }

  return {
    get playing() {
      return playing
    },
    get mode() {
      return mode
    },
    get headphonesVerified() {
      return headphonesVerified
    },
    get muted() {
      return muted
    },
    get userGainDb() {
      return userGainDb
    },
    get tone() {
      return { ...tone }
    },
    get contextState() {
      return context?.state ?? null
    },
    start,
    prepare,
    stop,
    suspend,
    setTone,
    setAutoTone,
    setUserGainDb,
    setMuted,
    layerOutput() {
      return context && master ? { context, node: master.layers } : null
    },
    setHeadphonesVerified(verified: boolean) {
      headphonesVerified = verified
    },
    dispose,
  }
}
