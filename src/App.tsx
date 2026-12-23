import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { toneForPoint, type AffectPoint } from './audio/tone.ts'
import { playButtonTick } from './audio/uiSounds.ts'
import { fillSkipped, scoreCheckIn, withRoute, type CheckInResult, type SessionMinutes } from './checkin/scoring.ts'
import { loadProfile, saveProfile, heavyScreen, type Profile } from './checkin/profile.ts'
import { Aura } from './components/Aura.tsx'
import { TuneScreen } from './screens/TuneScreen.tsx'
import { CheckInSummary } from './screens/CheckInSummary.tsx'
import { ListenScreen } from './screens/ListenScreen.tsx'
import { createPacerPlan, pacerRecommended } from './breath/pacer.ts'
import { RecheckScreen } from './screens/RecheckScreen.tsx'
import { HomeScreen } from './screens/HomeScreen.tsx'
import { LabScreen } from './screens/LabScreen.tsx'
import { ForestScreen } from './screens/ForestScreen.tsx'
import {
  addCheckIn,
  addTrip,
  clearHistory,
  loadHistory,
  resultOf,
  setEntryMinutes,
  setLastTripAfter,
  type HistoryEntry,
} from './history/history.ts'
import { makeDailyHistory, makeMockHistory } from './history/mockHistory.ts'
import { plantLookFrom } from './forest/forest.ts'
import { loadFirstListen, saveFirstListen, type FirstListen } from './safety/firstListen.ts'
import { createTripPlan } from './trip/tripPlan.ts'
import { scapeFromPoint, type Feeds, type Scape } from './scape/scape.ts'
import {
  buildScapes as buildPersonalScapes,
  DESTINATION_BREATH_BPM,
  pacerStartFromAnswers,
  personalize,
  tripOptions,
  visualOptions,
  tripSeed,
} from './scape/personalize.ts'
import { seedFrom } from './scape/random.ts'
import { plantForm } from './trip/plantForm.ts'
import { plannedShape } from './trip/tripShape.ts'
import { SoundLab } from './screens/SoundLab.tsx'
import { LangToggle } from './i18n/i18n.tsx'
import { useT } from './i18n/context.ts'
import './App.css'

type Stage = 'home' | 'lab' | 'forest' | 'tune' | 'summary' | 'trip' | 'recheck'

/**
 * Screen changes crossfade (View Transitions, styled in App.css). Where the
 * browser lacks them, or motion is reduced, the change is instant.
 */
function withTransition(update: () => void) {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce || typeof document === 'undefined' || !document.startViewTransition) return update()
  document.startViewTransition(() => flushSync(update))
}

/**
 * Splash → (first launch: safety) → menu.
 * Menu: Tune = check in → route (pick a length) → trip → re-check; Vibrate =
 * the route for the last check-in (or Tune, if there is none yet) → trip.
 * Every check-in, its trips and re-checks go to the on-device history
 * (history.ts), which the person can review and delete from the menu.
 */
/** The testing toggle's fake histories, in order (index 0: the real one). */
const MOCKS: { label: string; make: () => HistoryEntry[] | null }[] = [
  { label: 'Real', make: () => null },
  { label: 'Mock 50', make: () => makeMockHistory(50) },
  { label: 'Mock 1 week', make: () => makeDailyHistory(7) },
  { label: 'Mock 1 month', make: () => makeDailyHistory(30) },
  { label: 'Mock 3 months', make: () => makeDailyHistory(91) },
  { label: 'Mock 6 months', make: () => makeDailyHistory(182) },
  { label: 'Mock 12 months', make: () => makeDailyHistory(365) },
]

export default function App() {
  const t = useT()

  // Subtle tactile tic on every enabled button click across the app.
  useEffect(() => {
    function onPointerClick(e: MouseEvent) {
      const target = e.target as Element | null
      const btn = target?.closest('button')
      if (!btn || btn.disabled) return
      playButtonTick()
    }
    document.addEventListener('click', onPointerClick, true)
    return () => document.removeEventListener('click', onPointerClick, true)
  }, [])
  const [firstListen, setFirstListen] = useState<FirstListen>(() => loadFirstListen())
  const [stage, setStageNow] = useState<Stage>('home')
  const setStage = (next: Stage) => withTransition(() => setStageNow(next))
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory())
  // Testing: a fake 50-session history shown in the Lab and My forest, never saved.
  const [mockHistory, setMockHistory] = useState<HistoryEntry[] | null>(null)
  const [mockStep, setMockStep] = useState(0)
  // The check-in the next trip uses: the newest one, or one picked in History.
  const [entryId, setEntryId] = useState<string | null>(() => history[0]?.id ?? null)
  const [checkIn, setCheckIn] = useState<CheckInResult | null>(() => (history[0] ? resultOf(history[0]) : null))
  // A new key remounts screens, so each trip gets a fresh engine and check.
  const [round, setRound] = useState(0)
  // Profile questions (asked once, kept on the device). null = never asked.
  const [profile, setProfile] = useState<Profile | null>(() => loadProfile())
  // Two lalluvia-style sounds for the trip (questions v2): A from the inner
  // weather, B from the landscape. `feeds` is A's weather, for the sound lab.
  const [feeds, setFeeds] = useState<Feeds | null>(null)
  const [scapes, setScapes] = useState<{ a: Scape; b: Scape } | null>(null)
  // Vibrate: the person places start and goal on the map; the trip records them.
  const [pickRoute, setPickRoute] = useState(false)

  function buildScapes(result: CheckInResult, liveB: Feeds | null = null) {
    const built = buildPersonalScapes(result, profile, liveB)
    setFeeds(built.feedsA)
    setScapes({ a: built.a, b: built.b })
    return { a: built.a, b: built.b }
  }

  function restart() {
    withTransition(() => {
      setScapes(null)
      setFeeds(null)
      setStageNow('tune')
      setRound((r) => r + 1)
    })
  }

  function goHome() {
    withTransition(() => {
      setStageNow('home')
      setRound((r) => r + 1)
    })
  }

  /** Vibrate: reuse the last check-in, or synthesize default answers if the user hasn't tuned yet (never asks questions). */
  function vibrate(result: CheckInResult | null = checkIn, id: string | null = entryId) {
    const resolved = result ?? scoreCheckIn(fillSkipped({}))
    const resolvedId = result ? id : null
    withTransition(() => {
      setCheckIn(resolved)
      setEntryId(resolvedId)
      buildScapes(resolved)
      setPickRoute(true)
      setRound((r) => r + 1)
      setStageNow('summary')
    })
  }

  /** Vibrate: steer this trip from the start and goal placed on the map. */
  function pickedRoute(start: AffectPoint, goal: AffectPoint) {
    if (!checkIn) return
    const routed = withRoute(checkIn, start, goal)
    setCheckIn(routed)
    buildScapes(routed)
  }

  /** The trip length is picked on the summary, right before each trip. */
  function pickMinutes(minutes: SessionMinutes) {
    if (!checkIn) return
    setCheckIn({ ...checkIn, answers: { ...checkIn.answers, minutes } })
    if (entryId) setHistory((h) => setEntryMinutes(h, entryId, minutes))
  }

  /** After a delete, the next Vibrate uses the newest check-in left. */
  function afterDelete(next: HistoryEntry[]) {
    setHistory(next)
    if (entryId && !next.some((e) => e.id === entryId)) {
      setEntryId(next[0]?.id ?? null)
      setCheckIn(next[0] ? resultOf(next[0]) : null)
    }
  }

  // Testing: the same fake history in the Lab and in My forest.
  // Each press: the next fake history (the forest after a week … a year of daily trips), then back to real.
  const nextMock = MOCKS[(mockStep + 1) % MOCKS.length]
  const mockToggle = (
    <button
      type="button"
      className="pv-quiet mock-toggle"
      onClick={() => {
        setMockStep((mockStep + 1) % MOCKS.length)
        setMockHistory(nextMock.make())
      }}
      title="Testing: show a fake history (not saved)"
    >
      {nextMock.label}
    </button>
  )

  if (stage === 'forest') {
    return (
      <Aura>
        {mockToggle}
        <ForestScreen entries={mockHistory ?? history} profile={profile} onHome={goHome} replay={mockHistory !== null} />
      </Aura>
    )
  }

  if (stage === 'lab') {
    return (
      <Aura>
        {mockToggle}
        {mockHistory ? (
          <LabScreen
            entries={mockHistory}
            onClear={() => setMockHistory([])}
            onHome={goHome}
          />
        ) : (
          <LabScreen
            entries={history}
            onClear={() => afterDelete(clearHistory())}
            onHome={goHome}
          />
        )}
      </Aura>
    )
  }

  if (stage === 'home') {
    return (
      <Aura>
        <HomeScreen
          splash={splash}
          onSplashDone={endSplash}
          onTune={restart}
          onVibrate={() => vibrate()}
          onLab={() => setStage('lab')}
          onForest={() => setStage('forest')}
          topBar={
            <header className="home-top">
              <span className="home-meta">
                <span className="pv-label">v{__APP_VERSION__}</span>
                <a className="pv-label home-privacy" href={`${import.meta.env.BASE_URL}privacy.html`}>
                  {t.home.privacy}
                </a>
              </span>
              <LangToggle />
            </header>
          }
        />
      </Aura>
    )
  }

  const destLabel = checkIn ? t.dest[checkIn.destination.id] : ''

  if (stage === 'trip' && checkIn) {
    const route = createTripPlan({
      start: checkIn.start,
      destination: checkIn.destination.point,
      minutes: checkIn.answers.minutes,
      control: checkIn.factors.d,
      ...tripOptions(checkIn, profile),
    })
    const pacerStart = pacerStartFromAnswers(checkIn.answers)
    const base = visualOptions(checkIn, profile)
    // Each trip of a check-in grows its own plant.
    const seed = tripSeed(base.seed, history.find((e) => e.id === entryId)?.trips.length ?? 0)
    // The trip writes its plant: route, length and breath shape it from the start.
    const planned = plannedShape(route.start, route.destination, checkIn.answers.minutes, pacerStart)
    const look = { ...base, seed, garden: plantForm(checkIn, profile, seed, planned) }
    return (
      <ListenScreen
        key={round}
        plan={{
          tone: toneForPoint(checkIn.start),
          minutes: checkIn.answers.minutes,
          route,
          scapes: scapes ?? buildPersonalScapes(checkIn, profile),
          seed: seedFrom(checkIn.completedAt),
          pacer: createPacerPlan(route, pacerStart ?? undefined, DESTINATION_BREATH_BPM[checkIn.destination.id]),
          pacerOn: pacerRecommended(checkIn.factors, checkIn.destination.id),
        }}
        look={look}
        destinationLabel={destLabel}
        onSessionEnd={(picture, recorded) => {
          const id = entryId ?? checkIn.completedAt
          if (!entryId) setEntryId(id)
          setHistory((h) => {
            const base = h.some((e) => e.id === id) ? h : addCheckIn(h, checkIn)
            return addTrip(
              base,
              id,
              new Date(),
              undefined,
              pickRoute ? { start: checkIn.start, goal: checkIn.destination.point } : undefined,
              // The plant this trip grew, for My forest.
              picture ? { seed: look.seed, ...plantLookFrom(picture), shape: { ...planned, ...recorded } } : undefined,
            )
          })
        }}
        onArrive={() => setStage('recheck')}
        onHome={goHome}
        initialGainDb={firstListen.gainDb}
        onGainCommit={(db) => setFirstListen(saveFirstListen(db))}
      />
    )
  }

  if (stage === 'tune') {
    return (
      <Aura>
        <TuneScreen
          key={round}
          savedProfile={profile}
          onCancel={goHome}
          onDone={(result, asked) =>
            withTransition(() => {
              if (asked) setProfile(saveProfile(asked))
              const built = buildPersonalScapes(result, asked ?? profile)
              setFeeds(built.feedsA)
              setScapes({ a: built.a, b: built.b })
              setCheckIn(result)
              setEntryId(result.completedAt)
              setHistory((h) => addCheckIn(h, result))
              setPickRoute(false)
              setStageNow('summary')
            })
          }
        />
      </Aura>
    )
  }

  return (
    <Aura quadrant={stage === 'summary' && checkIn ? checkIn.startQuadrant : undefined}>
      <header className="home-top">
        <span className="pv-label">{stage === 'recheck' ? t.common.arrived : ''}</span>
        <span className="home-top-actions">
          {stage !== 'recheck' && (
            <button type="button" className="pv-quiet" onClick={goHome}>
              {t.common.menu}
            </button>
          )}
        </span>
      </header>
      {stage === 'recheck' && checkIn ? (
        <RecheckScreen
          checkIn={checkIn}
          destinationLabel={destLabel}
          onAgain={goHome}
          onResult={(after) => entryId && setHistory((h) => setLastTripAfter(h, entryId, after))}
        />
      ) : stage === 'summary' && checkIn ? (
        <CheckInSummary
          key={round}
          result={checkIn}
          onStart={() => setStage('trip')}
          onRedo={restart}
          onMinutes={pickMinutes}
          onRoute={pickRoute ? pickedRoute : undefined}
          profile={profile}
          eyesClosed={heavyScreen(profile)}
        >
          {scapes && feeds && (
            <SoundLab
              a={scapes.a}
              b={scapes.b}
              aLabel="start"
              bLabel={destLabel}
              onChange={(a, b) => setScapes({ a, b })}
              feeds={feeds}
              onFeeds={(f) => {
                // Lab: edit A's weather by hand; B stays as built.
                setFeeds(f)
                const a = personalize(scapeFromPoint(checkIn.start, f), { answers: checkIn.answers, profile }, 'A')
                setScapes({ a, b: scapes.b })
              }}
            />
          )}
        </CheckInSummary>
      ) : null}
    </Aura>
  )
}
