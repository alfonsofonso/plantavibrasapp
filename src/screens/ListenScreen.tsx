import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { DEBUG_TOOLS } from '../debugTools'
import type { TripRecording } from '../trip/tripShape'
import { USER_GAIN_MAX_DB, USER_GAIN_MIN_DB } from '../audio/limits'
import { effectiveBeatHz, effectiveCarrierHz } from '../audio/tone'
import { useSoundCore, type SoundPlan } from '../audio/useSoundCore'
import type { BreathState } from '../breath/pacer'
import { quadrantOf } from '../checkin/scoring'
import { Aura } from '../components/Aura'
import { PlayButton } from '../components/PlayButton'
import { ToneReadout } from '../components/ToneReadout'
import { TripCanvas } from '../components/TripCanvas'
import { loadTripVisual, nextTripVisual, plantOnly, saveTripVisual, type TripVisual } from '../trip/visualChoice'
import { LANDSCAPE_PRESETS } from '../scape/personalize'
import type { VisualOptions } from '../scape/personalize'
import type { Scape } from '../scape/scape'
import { visualFromScape, type VisualParams } from '../trip/visualMap'
import { detectHeadphones, modeFor, onHeadphonesChange, type Detection } from '../audio/headphoneDetect'
import { useT } from '../i18n/context'
import { INTRO_READY, introNext, introSeconds, startsSound, type IntroEvent, type IntroState } from '../trip/seedIntro'

// Three.js is only fetched when the tunnel is chosen.
const TunnelCanvas = lazy(() => import('../components/TunnelCanvas').then((m) => ({ default: m.TunnelCanvas })))
const GardenCanvas = lazy(() => import('../components/GardenCanvas').then((m) => ({ default: m.GardenCanvas })))

interface ListenScreenProps {
  plan: SoundPlan
  /** Questions v2: the visuals' seed, palette, glow cap, planet rate, stars. */
  look?: VisualOptions
  destinationLabel: string
  onArrive: () => void
  /** Cancels the trip (no history entry) and returns to Home. */
  onHome: () => void
  /**
   * Once, when the session ends (arrived, ended early or hard stop), with the
   * sound's picture at that moment: the grown plant keeps its garden values.
   */
  /** At the end: the last sound picture, and what was recorded of the trip (for its plant). */
  onSessionEnd?: (picture: VisualParams | null, recorded: TripRecording) => void
  initialGainDb: number
  onGainCommit: (db: number) => void
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The trip's dreamy rim, breathing with the pacer: the person's own rate from
 * the breath tuner at first, gliding toward the destination's. Transform and
 * opacity are written straight onto the rim's own layer each frame (no React
 * render, no style var to cascade), and only while playing: paused, the rim
 * holds still. Before the first play: the slow default drift. Breaths are at
 * most 16 a minute, far from any flash limit.
 */
function BreathVignette({ breathNow, playing }: { breathNow: () => BreathState | null; playing: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const rimRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    const rim = rimRef.current
    if (!el || !rim || !playing || reducedMotion()) return
    let raf = 0
    let last = -1
    const frame = () => {
      const b = breathNow()
      const paced = b !== null
      if (el.classList.contains('is-paced') !== paced) el.classList.toggle('is-paced', paced)
      if (b) {
        // Three decimals is finer than a pixel of scale; skip identical frames.
        const f = Math.round(b.fullness * 1000) / 1000
        if (f !== last) {
          last = f
          rim.style.transform = `scale(${(0.99 + 0.05 * f).toFixed(4)})`
          rim.style.opacity = (1 - 0.3 * f).toFixed(3)
        }
      } else if (last !== -1) {
        last = -1
        rim.style.transform = ''
        rim.style.opacity = ''
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [breathNow, playing])
  return (
    <div ref={ref} className="trip-vignette" aria-hidden="true">
      <div ref={rimRef} className="trip-vignette-rim" />
    </div>
  )
}

function formatMinutes(seconds: number) {
  if (!Number.isFinite(seconds)) return '∞'
  const s = Math.max(0, Math.round(seconds))
  if (s >= 3600) {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const rem = s % 60
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
  }
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The trip: headphone step, then one play button. The tone follows the route
 * from the check-in point to the destination (meet → glide → arrive), and
 * mute / level / end stay one tap away.
 */
export function ListenScreen({
  plan,
  look,
  destinationLabel,
  onArrive,
  onHome,
  onSessionEnd,
  initialGainDb,
  onGainCommit,
}: ListenScreenProps) {
  const core = useSoundCore(initialGainDb, plan)
  // Freeze the trip's visual identity at mount so saving the trip on `ended`
  // (which increments history.trips.length in App) never recreates the plant.
  const [lookAtMount] = useState(look)
  const t = useT()
  const { session, listenMode, tone, position } = core
  const mode = listenMode ?? 'binaural'
  const beat = effectiveBeatHz(mode, tone.beatHz)
  const carrier = effectiveCarrierHz(mode, tone.carrierHz)
  const sessionLive = session.state === 'running' || session.state === 'fading'
  const ended = session.state === 'ended'
  const reportedEnd = useRef(false)
  // The latest sound, for the end report (synced before the effect below runs).
  const scapeRef = useRef<Scape | null>(null)
  useEffect(() => {
    scapeRef.current = core.scape
  })
  // The trip writes its plant: count the pad's notes as they sound.
  const notesRef = useRef(0)
  /** Debug "Finish trip": save it as played to the end. */
  const finishedRef = useRef(false)
  const subscribeNotes = core.subscribeNotes
  useEffect(() => subscribeNotes(() => void (notesRef.current += 1)), [subscribeNotes])
  const elapsedRef = useRef(0)
  useEffect(() => {
    elapsedRef.current = session.elapsedSeconds
  })
  useEffect(() => {
    if (!ended || reportedEnd.current) return
    reportedEnd.current = true
    const last = scapeRef.current
    const seconds = Math.max(1, elapsedRef.current)
    const finished = finishedRef.current
    onSessionEnd?.(last ? visualFromScape(last) : null, {
      played: finished
        ? 1
        : plan.minutes === 0
          ? Math.min(1, seconds / 1800)
          : Math.min(1, seconds / Math.max(10, plan.minutes * 60)),
      // A debug finish after a few seconds has too few notes to count: a usual rate.
      notesPerMin: finished && seconds < 30 ? 12 : Math.min(1000, (notesRef.current * 60) / seconds),
    })
  }, [ended, onSessionEnd, plan.minutes])
  const route = plan.route
  const here = position?.point ?? route?.start
  const fromQ = route ? quadrantOf(route.start) : 'calm'
  const toQ = route ? quadrantOf(route.destination) : 'calm'
  const s: Scape | null = core.scape
  // While playing, the trip is pure visuals; the logo brings the controls back.
  const [controlsHidden, setControlsHidden] = useState(false)
  // The end fade (last ~20 s) still counts as the trip: the sound stops
  // playing but the visuals and the immersive view carry on to 0:00.
  const fadingOut = session.state === 'fading'
  const flowing = core.playing || fadingOut
  // The seed intro (garden view, first play): the sound starts immediately on
  // Play while the seed falls and the soil takes it in (src/trip/seedIntro.ts).
  const [intro, setIntro] = useState<IntroState>(INTRO_READY)
  const introRef = useRef<IntroState>(INTRO_READY)
  const playRef = useRef(core.play)
  useEffect(() => {
    playRef.current = core.play
  })
  const advanceIntro = useCallback((e: IntroEvent) => {
    const before = introRef.current
    const after = introNext(before, e)
    if (after === before) return
    introRef.current = after
    setIntro(after)
    if (startsSound(before, after)) void playRef.current()
  }, [])
  useEffect(() => {
    if (intro.stage !== 'seed') return
    const wait = intro.at + introSeconds(intro.reduced) * 1000 - performance.now()
    const id = setTimeout(() => advanceIntro({ type: 'tick', now: performance.now() }), Math.max(0, wait) + 20)
    return () => clearTimeout(id)
  }, [intro, advanceIntro])
  const seeding = intro.stage === 'seed'
  const immersive = (flowing || seeding) && controlsHidden && !ended
  const [onlyPlant] = useState(plantOnly)

  // Binaural is automatic, no UI (owner's decision, 9 Dec 2026): headphones
  // detected natively → binaural; otherwise, or on the web, the monaural beat.
  // Unplugging mid-trip switches to monaural at once (never binaural on the speaker).
  const setHeadphones = core.setHeadphones
  const setHeadphonesRef = useRef(setHeadphones)
  useEffect(() => {
    setHeadphonesRef.current = setHeadphones
  })
  useEffect(() => {
    let live = true
    const apply = (d: Detection) => setHeadphonesRef.current(modeFor(d) === 'binaural')
    void detectHeadphones().then((d) => {
      if (live) apply(d)
    })
    const stop = onHeadphonesChange(apply)
    return () => {
      live = false
      stop()
    }
  }, [])
  const [visual, setVisual] = useState<TripVisual>(() => loadTripVisual(onlyPlant))
  // WebGL unavailable (Tunnel or Garden): back to the planets. Not saved: the
  // person may still prefer the 3D view on another device.
  const tunnelUnavailable = useCallback(() => setVisual('planets'), [])
  const toggleVisual = () => {
    const next = nextTripVisual(visual)
    setVisual(next)
    saveTripVisual(next)
  }

  return (
    <Aura quadrant={here ? quadrantOf(here) : undefined}>
      {listenMode && s && visual === 'tunnel' && route && (
        <Suspense fallback={null}>
          <TunnelCanvas
            from={route.start}
            to={route.destination}
            progress={position?.progress ?? 0}
            scape={s}
            playing={flowing || ended}
            seed={lookAtMount?.seed ?? plan.seed ?? 1}
            look={lookAtMount}
            subscribeNotes={core.subscribeNotes}
            onUnavailable={tunnelUnavailable}
          />
        </Suspense>
      )}
      {listenMode && s && visual === 'garden' && route && (
        <Suspense fallback={null}>
          <GardenCanvas
            scape={s}
            progress={position?.progress ?? 0}
            from={fromQ}
            to={toQ}
            playing={flowing || ended}
            seed={lookAtMount?.seed ?? plan.seed ?? 1}
            look={lookAtMount}
            fallbackForm={LANDSCAPE_PRESETS.forest.garden}
            subscribeNotes={core.subscribeNotes}
            onUnavailable={tunnelUnavailable}
            seedIntro={intro.stage === 'seed' ? { at: intro.at, reduced: intro.reduced } : null}
          />
        </Suspense>
      )}
      {listenMode && s && (visual === 'planets' || !route) && (
        <TripCanvas
          scape={s}
          mix={core.mix}
          from={fromQ}
          to={toQ}
          playing={flowing || ended}
          seed={lookAtMount?.seed ?? plan.seed ?? 1}
          look={lookAtMount}
          subscribeNotes={core.subscribeNotes}
        />
      )}
      {/* Dreamy edge: the scene blurs and sinks to black at the rim. The logo sits above it. */}
      {listenMode && s && <BreathVignette breathNow={core.breathNow} playing={core.playing} />}
      {/* While the controls show (before play or called back by the logo) the
          scene dims so they stay readable; at the end the finished plant stays fully visible. */}
      {listenMode && s && (
        <div className={`trip-dim${immersive || ended ? '' : ' is-on'}`} aria-hidden="true" />
      )}
      <main className={`listen-main listen-fade${immersive ? ' is-faded' : ''}`} inert={immersive}>
        {!listenMode ? null : ended ? (
          // The visuals keep drifting; one button on to the re-check.
          // At 0:00 the scene dims very slowly, then the button fades in.
          <button type="button" className="pv-primary listen-end" onClick={onArrive}>
            {t.trip.end}
          </button>
        ) : (
          <>
            {/* Breathing circle (BreathGuide) is off for now. */}
            <ToneReadout label={t.trip.beat} value={beat.toFixed(1)} unit="Hz" detail={t.trip.carrier(Math.round(carrier))} />
            <PlayButton
              playing={core.playing}
              disabled={session.state === 'fading'}
              onPress={() => {
                if (core.playing) {
                  core.pause()
                } else {
                  setControlsHidden(true)
                  if (introRef.current.stage === 'ready' && session.state === 'idle') {
                    // Start sound immediately inside the Play gesture (AS-11) while the seed intro runs.
                    const garden = visual === 'garden' && Boolean(route)
                    advanceIntro({ type: 'press', now: performance.now(), garden, reduced: reducedMotion() })
                  } else {
                    void core.play()
                  }
                }
              }}
            />
            <p className="pv-small">
              {sessionLive
                ? Number.isFinite(session.remainingSeconds)
                  ? t.trip.left(formatMinutes(session.remainingSeconds))
                  : '∞'
                : t.trip.planned(plan.minutes, destinationLabel)}
            </p>
            <div className="listen-controls">
              <button type="button" className="pv-quiet" aria-pressed={core.muted} onClick={core.toggleMute}>
                {core.muted ? t.trip.unmute : t.trip.mute}
              </button>
              <label className="listen-level">
                <span className="visually-hidden">{t.trip.level}</span>
                <input
                  type="range"
                  min={USER_GAIN_MIN_DB}
                  max={USER_GAIN_MAX_DB}
                  step={1}
                  value={core.userGainDb}
                  onChange={(e) => core.setUserGain(Number(e.target.value))}
                  onPointerUp={() => onGainCommit(core.userGainDb)}
                  onKeyUp={() => onGainCommit(core.userGainDb)}
                  aria-valuetext={`${core.userGainDb} dB`}
                />
              </label>
              <span className="pv-num listen-db">{core.userGainDb} dB</span>
              {/* The Android app shows only the plant: no visuals switch there. */}
              {!onlyPlant && (
                <button
                  type="button"
                  className="pv-quiet"
                  onClick={toggleVisual}
                  aria-label={t.trip.visualsAria(t.trip[visual], t.trip[nextTripVisual(visual)])}
                >
                  {t.trip[visual]}
                </button>
              )}
              <button type="button" className="pv-quiet" onClick={onHome}>
                {t.common.home}
              </button>
              {/* Debug builds only (English, dev text): end now, saved as a full-length trip. */}
              {DEBUG_TOOLS && !ended && (
                <button
                  type="button"
                  className="pv-quiet listen-debug-finish"
                  onClick={() => {
                    finishedRef.current = true
                    core.finishNow()
                  }}
                >
                  Finish trip
                </button>
              )}
            </div>
          </>
        )}
        {core.error && (
          <p className="pv-small listen-error" role="alert">
            {core.error}
          </p>
        )}
      </main>

      {seeding && (
        <button type="button" className="listen-intro-skip" onClick={() => advanceIntro({ type: 'skip' })}>
          <span className="pv-small">{t.trip.skipIntro}</span>
        </button>
      )}
      {listenMode && !ended && (
        <button
          type="button"
          className={`listen-logo${flowing ? ' is-shown' : ''}`}
          inert={!flowing}
          aria-label={immersive ? t.trip.showControls : t.trip.hideControls}
          aria-pressed={!immersive}
          onClick={() => setControlsHidden(!controlsHidden)}
        >
          <img src="/logo-mark.svg" alt="" width={456} height={348} />
        </button>
      )}
    </Aura>
  )
}
