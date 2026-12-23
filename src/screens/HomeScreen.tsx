import { useEffect, useRef, useState, type ReactNode } from 'react'
import { playLogoChord, type LogoChordPlayback } from '../audio/uiSounds'
import { useT } from '../i18n/context'

/** How long the splash breathes before settling into the menu (tap skips). */
export const SPLASH_MS = 2800


interface HomeScreenProps {
  /** Start as the splash (app launch) or go straight to the menu. */
  splash: boolean
  onSplashDone: () => void
  /** Shown after the splash instead of the menu (first-launch safety). */
  gate?: ReactNode
  onTune: () => void
  onVibrate: () => void
  onLab: () => void
  onForest: () => void
  topBar: ReactNode
}

/**
 * Splash and main menu are one screen: the ((~)) mark breathes alone in the
 * centre, then the wordmark settles and the two choices fade in beneath it,
 * so the change is one continuous movement rather than a cut.
 * The breath is a slow scale and glow (≈ 15/min, no flashes, ≤ 3 Hz rule).
 */
export function HomeScreen({ splash, onSplashDone, gate, onTune, onVibrate, onLab, onForest, topBar }: HomeScreenProps) {
  const [settled, setSettled] = useState(!splash)
  const chordRef = useRef<LogoChordPlayback | null>(null)
  const chordPlayedRef = useRef(false)
  const t = useT()

  useEffect(() => {
    if (splash) {
      const playback = playLogoChord(SPLASH_MS / 1000)
      chordRef.current = playback
      void playback.played.then((ok) => {
        if (ok) chordPlayedRef.current = true
      })
    }
    return () => {
      chordRef.current?.stop()
      chordRef.current = null
    }
    // Mount-only: play once on splash and clean up on leaving Home.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (settled) return
    const timer = window.setTimeout(() => {
      setSettled(true)
      onSplashDone()
    }, SPLASH_MS)
    return () => window.clearTimeout(timer)
  }, [settled, onSplashDone])

  function playChordNow() {
    chordRef.current?.stop()
    const playback = playLogoChord(SPLASH_MS / 1000)
    chordRef.current = playback
    chordPlayedRef.current = true
  }

  function skip() {
    if (settled) return
    // If browser autoplay blocked the initial chord, trigger it cleanly on this gesture.
    if (!chordPlayedRef.current) playChordNow()
    setSettled(true)
    onSplashDone()
  }

  return (
    <div className={`home ${settled ? 'is-settled' : 'is-splash'}`} onClick={skip}>
      <div className="home-bar" aria-hidden={!settled}>
        {topBar}
      </div>
      {settled && gate ? (
        <div className="home-gate">{gate}</div>
      ) : (
        <main className="home-center">
          <div className="pv-lockup home-lockup">
            <img
              className="pv-logo home-mark"
              src="/logo-mark.svg"
              alt=""
              width={456}
              height={348}
              onClick={(e) => {
                if (!settled) return
                e.stopPropagation()
                playChordNow()
              }}
            />
            <h1 className="pv-wordmark home-wordmark">Plantavibras</h1>
          </div>
          <nav className="home-menu" aria-label={t.home.menu} aria-hidden={!settled}>
            <button type="button" className="pv-primary home-btn" onClick={onVibrate} tabIndex={settled ? 0 : -1}>
              {t.home.vibrate}
            </button>
            <button type="button" className="home-btn home-btn--alt home-btn--tune" onClick={onTune} tabIndex={settled ? 0 : -1}>
              {t.home.tune}
            </button>
            <button type="button" className="home-btn home-btn--alt home-btn--forest" onClick={onForest} tabIndex={settled ? 0 : -1}>
              {t.home.forest}
            </button>
            <button type="button" className="home-btn home-btn--alt home-btn--lab" onClick={onLab} tabIndex={settled ? 0 : -1}>
              {t.home.lab}
            </button>
          </nav>
        </main>
      )}
    </div>
  )
}
