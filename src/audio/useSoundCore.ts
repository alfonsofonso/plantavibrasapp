import { useCallback, useEffect, useRef, useState } from 'react'
import { createSoundEngine, type SoundEngine } from './engine'
import { DEFAULT_TONE } from './limits'
import { toneForPoint, type PlaybackMode, type Tone } from './tone'
import { ease, positionAt, type TripPlan, type TripPosition } from '../trip/tripPlan'
import { blendScape, type Scape } from '../scape/scape'
import { createScapePlayer, type ScapePlayer } from './layers/scapePlayer'
import type { NoteEvent } from './layers/ombakLayer'
import { breathAt, createPacerPlan, stepSwellDepth, swellGain, BREATH_SWELL_MAX_DB, type BreathState, type PacerPlan } from '../breath/pacer'
import {
  createSessionClock,
  type SessionClock,
  type SessionSnapshot,
} from '../session/sessionClock'

export interface SoundCore {
  playing: boolean
  /** Playback mode, set automatically from the output (headphones → binaural); null until known. */
  listenMode: PlaybackMode | null
  muted: boolean
  userGainDb: number
  tone: Tone
  session: SessionSnapshot
  /** Where the trip is now (null without a route). */
  position: TripPosition | null
  /** The tone the route asks for; `tone` may trail it under the slew limit. */
  targetTone: Tone | null
  /** The sound right now (blend of A and B), for the readout and visuals. */
  scape: Scape | null
  /** Cross-fade position, 0 = A … 1 = B. */
  mix: number
  /** Live edits from the sound lab. */
  setScapes(a: Scape, b: Scape): void
  /** Breathing guide shown (null: this trip has no pacer). */
  pacerOn: boolean | null
  setPacerOn(on: boolean): void
  /** Opt-in pad swell on the breath (< 2 Hz modulation, AS-9). */
  breathSwell: boolean
  setBreathSwell(on: boolean): void
  /** Where the pacer starts (breaths/min): 12, or the person's tapped rate. */
  pacerStartBpm: number | null
  /** Start the pacer from a measured rate. Only before the session starts. */
  setPacerStartBpm(bpm: number): void
  /** The breath right now, read live for animation; null when not pacing. */
  breathNow(): BreathState | null
  /** Listen to pad notes as they sound (for visuals). Returns unsubscribe. */
  subscribeNotes(listener: (e: NoteEvent) => void): () => void
  notice: string | null
  error: string | null
  /**
   * The output now: headphones (detected natively) → binaural, otherwise the
   * monaural beat. Switches live while playing (the old chain fades out).
   */
  setHeadphones(connected: boolean): void
  play(): Promise<void>
  /** From the play gesture, when play() follows a few seconds later (seed intro). Silent. */
  prepare(): void
  pause(): void
  toggleMute(): void
  setUserGain(db: number): void
  setTone(tone: Tone): void
  endSession(): void
  /** Debug builds: end within a second, started or not (the trip is then saved as complete). */
  finishNow(): void
}

const POLL_MS = 250

/**
 * Thin React wrapper over the engine and the session clock. All audio starts
 * from handlers the user triggers (AS-11); nothing here plays on mount, focus
 * or return from the background.
 */
export interface SoundPlan {
  /** Tone to play (the check-in start point until the trip glide exists). */
  tone: Tone
  /** Selected session length; the clock still stops at 60 minutes. */
  minutes: number
  /** The iso trip; the tone follows it, slew-limited (AS-4). */
  route?: TripPlan
  /** lalluvia-style sounds to travel between (pad + rain). */
  scapes?: { a: Scape; b: Scape }
  /** Seed for every musical choice, so a trip can be replayed. */
  seed?: number
  /** Breathing pacer along the route; shown at start when `pacerOn`. */
  pacer?: PacerPlan
  pacerOn?: boolean
}

export function useSoundCore(initialGainDb: number, plan?: SoundPlan): SoundCore {
  const engineRef = useRef<SoundEngine | null>(null)
  const [clock] = useState<SessionClock>(() =>
    createSessionClock(
      plan
        ? plan.minutes === 0
          ? { infinite: true, hardStop: false }
          : { durationSeconds: Math.round(plan.minutes * 60), hardStop: false }
        : undefined,
    ),
  )

  const [playing, setPlaying] = useState(false)
  const [listenMode, setListenMode] = useState<PlaybackMode | null>(null)
  const [muted, setMuted] = useState(false)
  const [userGainDb, setUserGainDb] = useState(initialGainDb)
  const [tone, setToneState] = useState<Tone>(() => ({ ...(plan?.tone ?? DEFAULT_TONE) }))
  const [session, setSession] = useState<SessionSnapshot>(() => clock.snapshot())
  const handledState = useRef(session.state)
  // The plan is fixed for this screen's lifetime (the parent remounts per trip).
  const [planAtMount] = useState(plan)
  const [position, setPosition] = useState<TripPosition | null>(() =>
    planAtMount?.route ? positionAt(planAtMount.route, 0) : null,
  )
  const [targetTone, setTargetTone] = useState<Tone | null>(() =>
    planAtMount?.route ? toneForPoint(planAtMount.route.start) : null,
  )
  const scapesRef = useRef(planAtMount?.scapes ?? null)
  const playerRef = useRef<ScapePlayer | null>(null)
  const noteListeners = useRef(new Set<(e: NoteEvent) => void>())
  const [scape, setScape] = useState<Scape | null>(() =>
    planAtMount?.scapes ? blendScape(planAtMount.scapes.a, planAtMount.scapes.b, 0) : null,
  )
  const [mix, setMix] = useState(0)
  const mixRef = useRef(0)
  const [pacerOn, setPacerOnState] = useState<boolean | null>(planAtMount?.pacer ? Boolean(planAtMount.pacerOn) : null)
  const [breathSwell, setBreathSwellState] = useState(false)
  const pacerRef = useRef<PacerPlan | null>(planAtMount?.pacer ?? null)
  const [pacerStartBpm, setPacerStartState] = useState<number | null>(planAtMount?.pacer?.startBpm ?? null)
  const swellRef = useRef(false)
  const swellDepthRef = useRef(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function engine(): SoundEngine {
    if (!engineRef.current) {
      const created = createSoundEngine()
      created.setUserGainDb(userGainDb)
      engineRef.current = created
    }
    return engineRef.current
  }

  // Dispose on unmount. The engine itself is created lazily, on first gesture.
  useEffect(() => {
    return () => {
      playerRef.current?.stop(0.05)
      playerRef.current = null
      const current = engineRef.current
      engineRef.current = null
      void current?.dispose()
    }
  }, [])

  const applySnapshot = useCallback((snapshot: SessionSnapshot) => {
    setSession(snapshot)
    if (snapshot.state === handledState.current) return
    handledState.current = snapshot.state
    const current = engineRef.current
    if (snapshot.state === 'fading') {
      if (snapshot.hardStopApplied) {
        current?.stop(Math.max(1, snapshot.remainingSeconds))
      } else {
        // Normal end: fade out Ombak smoothly while rain keeps playing until Finalizar.
        playerRef.current?.fadeOutOmbak(Math.max(1, snapshot.remainingSeconds))
      }
      setPlaying(false)
      setNotice(snapshot.hardStopApplied ? 'Sixty minutes reached. Fading out.' : 'Session ending. Fading out.')
    } else if (snapshot.state === 'ended') {
      if (snapshot.hardStopApplied) {
        current?.stop()
        playerRef.current?.stop(0.3)
        playerRef.current = null
      } else {
        // Ensure Ombak has stopped; rain stays running until Finalizar unmounts the screen.
        playerRef.current?.fadeOutOmbak(0.3)
      }
      setPlaying(false)
      setNotice(
        snapshot.hardStopApplied
          ? 'Sessions stop at 60 minutes. Take a break before the next one.'
          : 'Session complete.',
      )
    }
  }, [])

  // Polled, not scheduled: a backgrounded tab cannot skip the fade or the stop.
  useEffect(() => {
    const route = planAtMount?.route
    const timer = setInterval(() => {
      const snapshot = clock.snapshot()
      applySnapshot(snapshot)
      if (!route || snapshot.state === 'idle') return
      const pos = positionAt(route, snapshot.elapsedSeconds)
      const target = toneForPoint(pos.point)
      setPosition(pos)
      setTargetTone(target)
      // Pads cross-fade along the same eased glide the route uses.
      const k = ease(pos.glide, route.gentle)
      mixRef.current = k
      setMix(k)
      const scapes = scapesRef.current
      if (scapes) {
        setScape(playerRef.current ? playerRef.current.update(k) : blendScape(scapes.a, scapes.b, k))
      }
      // Breath swell: depth eases in and out at the §8.6 depth slew, and the
      // gain ramps to where the breath will be at the next poll.
      const pacer = pacerRef.current
      if (pacer && playerRef.current) {
        const dt = POLL_MS / 1000
        swellDepthRef.current = stepSwellDepth(swellDepthRef.current, swellRef.current ? BREATH_SWELL_MAX_DB : 0, dt)
        const ahead = breathAt(pacer, snapshot.elapsedSeconds + dt)
        playerRef.current.setBreathGain(swellGain(ahead.fullness, swellDepthRef.current), dt)
      }
      // Automatic writes go through the slew limiter, playing or paused, so a
      // resumed trip continues from where the route has moved to.
      const current = engineRef.current
      if (current) {
        const step = current.setAutoTone(target)
        setToneState({ carrierHz: step.carrierHz, beatHz: step.beatHz })
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [applySnapshot, clock, planAtMount])

  // AS-7: hidden → fade ≤ 300 ms and suspend. Coming back never resumes sound.
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState !== 'hidden') return
      const current = engineRef.current
      if (current?.playing) {
        current.suspend()
        setPlaying(false)
        setNotice('Paused while the app was in the background. Tap play to continue.')
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  function setHeadphones(connected: boolean) {
    const next: PlaybackMode = connected ? 'binaural' : 'monaural'
    const current = engineRef.current
    if (current?.playing && current.mode !== next) {
      // Leaving binaural: drop the permission first, so binaural never reaches the speaker.
      current.setHeadphonesVerified(connected)
      void current.start(next).catch((cause) => {
        setPlaying(false)
        setError(cause instanceof Error ? cause.message : 'Could not switch the sound.')
      })
    } else {
      engine().setHeadphonesVerified(connected)
    }
    setListenMode(next)
  }

  async function play() {
    if (!listenMode) {
      setError('Choose headphones or speaker first.')
      return
    }
    let snapshot = clock.snapshot()
    if (snapshot.state === 'fading') {
      setNotice('The session is fading out. Start a new one when it ends.')
      return
    }
    if (snapshot.state === 'ended') {
      playerRef.current?.stop(0.1)
      playerRef.current = null
      clock.restart()
      handledState.current = 'running'
    } else if (snapshot.state === 'idle') {
      clock.start()
      handledState.current = 'running'
    }
    snapshot = clock.snapshot()
    setSession(snapshot)
    setError(null)
    setNotice(null)
    try {
      await engine().start(listenMode, tone)
      setPlaying(true)
      startScapes(listenMode)
    } catch (cause) {
      setPlaying(false)
      setError(cause instanceof Error ? cause.message : 'Could not start the sound.')
    }
  }

  function startScapes(mode: PlaybackMode) {
    const scapes = scapesRef.current
    const out = engineRef.current?.layerOutput()
    if (!scapes || !out || playerRef.current) return
    playerRef.current = createScapePlayer(out.context, out.node, scapes, {
      seed: planAtMount?.seed ?? 1,
      speaker: mode === 'monaural',
      onNote: (e) => {
        for (const listener of noteListeners.current) listener(e)
      },
    })
    setScape(playerRef.current.update(mixRef.current))
  }

  function setScapes(a: Scape, b: Scape) {
    scapesRef.current = { a, b }
    playerRef.current?.setScapes(a, b)
    setScape(blendScape(a, b, mixRef.current))
  }

  // Stable identity: the canvas subscribes once per trip.
  const subscribeNotes = useCallback((listener: (e: NoteEvent) => void) => {
    const listeners = noteListeners.current
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  function setPacerOn(on: boolean) {
    if (pacerOn === null) return
    setPacerOnState(on)
    // The swell belongs to the guide: hiding the guide turns it off.
    if (!on) setBreathSwell(false)
  }

  function setBreathSwell(on: boolean) {
    swellRef.current = on
    setBreathSwellState(on)
  }

  function setPacerStartBpm(bpm: number) {
    const route = planAtMount?.route
    // Changing the rate mid-session would jump the breath phase.
    if (!route || !pacerRef.current || clock.snapshot().state !== 'idle') return
    pacerRef.current = createPacerPlan(route, bpm, pacerRef.current.goalBpm)
    setPacerStartState(pacerRef.current.startBpm)
  }

  const breathNow = useCallback((): BreathState | null => {
    const pacer = pacerRef.current
    if (!pacer) return null
    const snapshot = clock.snapshot()
    if (snapshot.state === 'idle' || snapshot.state === 'ended') return null
    return breathAt(pacer, snapshot.elapsedSeconds)
  }, [clock])

  function pause() {
    engineRef.current?.stop()
    setPlaying(false)
  }

  function toggleMute() {
    const next = !muted
    setMuted(next)
    engine().setMuted(next)
  }

  function setUserGain(db: number) {
    setUserGainDb(db)
    engineRef.current?.setUserGainDb(db)
  }

  function setTone(next: Tone) {
    setToneState(next)
    engineRef.current?.setTone(next)
  }

  function endSession() {
    clock.endNow()
    applySnapshot(clock.snapshot())
  }

  function prepare() {
    engine()
      .prepare()
      .catch(() => {
        // play() reports a real failure when it runs.
      })
  }

  function finishNow() {
    if (clock.snapshot().state === 'idle') clock.start()
    clock.setDuration(clock.snapshot().elapsedSeconds + 1)
    applySnapshot(clock.snapshot())
  }

  return {
    playing,
    listenMode,
    muted,
    userGainDb,
    tone,
    session,
    position,
    targetTone,
    scape,
    mix,
    setScapes,
    pacerOn,
    setPacerOn,
    breathSwell,
    setBreathSwell,
    pacerStartBpm,
    setPacerStartBpm,
    breathNow,
    subscribeNotes,
    notice,
    error,
    setHeadphones,
    play,
    pause,
    toggleMute,
    setUserGain,
    setTone,
    endSession,
    finishNow,
    prepare,
  }
}
