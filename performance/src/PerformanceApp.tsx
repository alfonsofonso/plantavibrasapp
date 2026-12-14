import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { CheckInResult } from '../../src/checkin/scoring'
import { Aura } from '../../src/components/Aura'
import { Wordmark } from '../../src/components/Wordmark'
import { LangToggle } from '../../src/i18n/i18n'
import { I18nContext, useLang } from '../../src/i18n/context'
import { loadFirstListen, saveFirstListen, type FirstListen } from '../../src/safety/firstListen'
import { ListenScreen } from '../../src/screens/ListenScreen'
import { SafetyScreen } from '../../src/screens/SafetyScreen'
import { TuneScreen } from '../../src/screens/TuneScreen'
import { MailStep, PerfHome, ShowerEntry, TestResult } from './screens'
import { encodeShowerCode, type ShowerSeed } from './showerCode'
import { formatShowerTime, SHOWER_SECONDS, showerPlan, showerSeedOf } from './showerTrip'
import { usePerfT } from './strings'
import { WoodScreen } from './WoodScreen'
import '../../src/App.css'
import './performance.css'

// The globe brings Three.js and the land map: only loaded when opened.
const GlobeScreen = lazy(() => import('./GlobeScreen').then((m) => ({ default: m.GlobeScreen })))

type Stage = 'home' | 'tune' | 'mail' | 'code' | 'shower' | 'showering' | 'wood' | 'globe'

/** The globe has its own address, …/#globe, to open it straight away. */
const GLOBE_HASH = '#globe'
const startStage = (): Stage => (typeof location !== 'undefined' && location.hash === GLOBE_HASH ? 'globe' : 'home')

function setHash(hash: string) {
  if (typeof history === 'undefined' || location.hash === hash) return
  history.replaceState(null, '', `${location.pathname}${location.search}${hash}`)
}

function withTransition(update: () => void) {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce || typeof document === 'undefined' || !document.startViewTransition) return update()
  document.startViewTransition(() => flushSync(update))
}

/**
 * The performance web app: three buttons.
 *
 * Test = the app's tuners → the mail ask → the feeling map with the point
 *   halfway from start to goal, and its shower code. No trip: the shower is
 *   where the sound happens.
 * Shower = type a code, or tap a point on the map → that vibration on the
 *   speaker, one minute unless changed (±10 s).
 * Wood = the end of the performance: a generative forest where each code
 *   typed (or a random seed) grows a plant, all growing together, with the
 *   median of every vibration as one sound that never stops (WoodScreen.tsx).
 * Globe = the saved woods of past performances, pinned on a turning Earth
 *   where they were saved; zoom in to enter one (GlobeScreen.tsx, #globe).
 *
 * The device is shared by many people, so nothing personal is kept on it:
 * no history, no saved profile (the profile tuners are asked each test). Only
 * the safety acknowledgement and the comfortable level are remembered, and
 * the Wood's codes (no answers) so a reload mid-show keeps the forest.
 */
export default function PerformanceApp() {
  const i18n = useLang()
  const t = i18n.t
  const p = usePerfT()
  const [firstListen, setFirstListen] = useState<FirstListen>(() => loadFirstListen())
  const [stage, setStageNow] = useState<Stage>(startStage)
  const setStage = (next: Stage) => withTransition(() => setStageNow(next))
  useEffect(() => setHash(stage === 'globe' ? GLOBE_HASH : ''), [stage])
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])
  const [round, setRound] = useState(0)
  const [checkIn, setCheckIn] = useState<CheckInResult | null>(null)
  const [code, setCode] = useState('')
  const [shower, setShower] = useState<ShowerSeed | null>(null)
  const [showerSeconds, setShowerSeconds] = useState(SHOWER_SECONDS)

  function goHome() {
    withTransition(() => {
      setCheckIn(null)
      setCode('')
      setShower(null)
      setStageNow('home')
      setRound((r) => r + 1)
    })
  }

  function startTest() {
    withTransition(() => {
      setCheckIn(null)
      setStageNow('tune')
      setRound((r) => r + 1)
    })
  }

  const gainCommit = (db: number) => setFirstListen(saveFirstListen(db))

  if (stage === 'home' || !firstListen.done) {
    return (
      <Aura>
        <PerfHome
          splash={splash}
          onSplashDone={endSplash}
          onTest={startTest}
          onShower={() => setStage('shower')}
          onWood={() => setStage('wood')}
          onGlobe={() => setStage('globe')}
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
          gate={
            firstListen.done ? undefined : (
              <div className="first-launch">
                <Wordmark />
                <SafetyScreen onAccept={() => setFirstListen(saveFirstListen(firstListen.gainDb))} />
              </div>
            )
          }
        />
      </Aura>
    )
  }

  if (stage === 'wood') {
    return <WoodScreen gainDb={firstListen.gainDb} onBack={goHome} />
  }

  if (stage === 'globe') {
    return (
      <Suspense fallback={null}>
        <GlobeScreen gainDb={firstListen.gainDb} onBack={goHome} />
      </Suspense>
    )
  }

  if (stage === 'tune') {
    return (
      <Aura>
        <TuneScreen
          key={round}
          savedProfile={null}
          onCancel={goHome}
          onDone={(result) =>
            withTransition(() => {
              setCheckIn(result)
              setCode(encodeShowerCode(showerSeedOf(result)))
              setStageNow('mail')
            })
          }
        />
      </Aura>
    )
  }

  if (stage === 'mail') {
    return (
      <Aura quadrant={checkIn?.startQuadrant}>
        <MailStep onDone={() => setStage('code')} />
      </Aura>
    )
  }

  if (stage === 'code' && checkIn && code) {
    return (
      <Aura quadrant={checkIn.startQuadrant}>
        <TestResult result={checkIn} code={code} onNext={goHome} />
      </Aura>
    )
  }

  if (stage === 'showering' && shower) {
    const { plan, look, result } = showerPlan(shower, showerSeconds)
    // The trip screen says "N-minute trip"; for a shower it says "1:10 shower".
    const showerWords = { ...i18n, t: { ...t, trip: { ...t.trip, planned: (_m: number, dest: string) => p.shower.planned(formatShowerTime(showerSeconds), dest) } } }
    return (
      <I18nContext.Provider value={showerWords}>
        <ListenScreen
          key={`${round}:${code}`}
          plan={plan}
          look={look}
          destinationLabel={t.landscape[result.answers.landscape]}
          onArrive={() => setStage('shower')}
          onHome={() => setStage('shower')}
          initialGainDb={firstListen.gainDb}
          onGainCommit={gainCommit}
        />
      </I18nContext.Provider>
    )
  }

  return (
    <Aura>
      <ShowerEntry
        key={round}
        onBack={goHome}
        onStart={(s, seconds, typed) =>
          withTransition(() => {
            setShower(s)
            setShowerSeconds(seconds)
            setCode(typed)
            setRound((r) => r + 1)
            setStageNow('showering')
          })
        }
      />
    </Aura>
  )
}
