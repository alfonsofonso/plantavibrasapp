import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { SPLASH_MS } from '../../src/screens/HomeScreen'
import { useLang, useT } from '../../src/i18n/context'
import type { AffectPoint } from '../../src/audio/tone'
import type { CheckInResult } from '../../src/checkin/scoring'
import { AffectMap } from '../../src/components/AffectMap'
import { CODE_LENGTH, decodeShowerCode, formatCode, midpoint, normalizeCode, type ShowerSeed } from './showerCode'
import { GROUP_NAME, isEmail, joinAddress, sendSignup } from './signup'
import {
  clampShowerSeconds,
  formatShowerTime,
  mapSeed,
  SHOWER_MAX_SECONDS,
  SHOWER_MIN_SECONDS,
  SHOWER_SECONDS,
  SHOWER_STEP_SECONDS,
} from './showerTrip'
import { usePerfT } from './strings'

/**
 * The app's splash and menu (same classes, same breath), with the
 * performance's three choices: Test, Shower and Wood.
 */
export function PerfHome({ splash, onSplashDone, gate, onTest, onShower, onWood, onGlobe, topBar }: {
  splash: boolean
  onSplashDone: () => void
  gate?: ReactNode
  onTest: () => void
  onShower: () => void
  onWood: () => void
  onGlobe: () => void
  topBar: ReactNode
}) {
  const [settled, setSettled] = useState(!splash)
  const p = usePerfT()

  useEffect(() => {
    if (settled) return
    const id = window.setTimeout(() => {
      setSettled(true)
      onSplashDone()
    }, SPLASH_MS)
    return () => window.clearTimeout(id)
  }, [settled, onSplashDone])

  function skip() {
    if (settled) return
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
            <img className="pv-logo home-mark" src="/logo-mark.svg" alt="" width={456} height={348} />
            <h1 className="pv-wordmark home-wordmark">Plantavibras</h1>
          </div>
          <nav className="home-menu" aria-label={p.home.menu} aria-hidden={!settled}>
            <button type="button" className="pv-primary home-btn" onClick={onTest} tabIndex={settled ? 0 : -1}>
              {p.home.test}
            </button>
            <button type="button" className="home-btn home-btn--alt" onClick={onShower} tabIndex={settled ? 0 : -1}>
              {p.home.shower}
            </button>
            <button type="button" className="home-btn home-btn--alt" onClick={onWood} tabIndex={settled ? 0 : -1}>
              {p.home.wood}
            </button>
            <button type="button" className="home-btn home-btn--alt" onClick={onGlobe} tabIndex={settled ? 0 : -1}>
              {p.home.globe}
            </button>
          </nav>
        </main>
      )}
    </div>
  )
}

type MailState = 'idle' | 'sending' | 'failed' | 'thanks'

/**
 * After the tuners: an optional email for future sessions. Only with the
 * consent box ticked; skipping is one tap and changes nothing.
 */
export function MailStep({ onDone }: { onDone: () => void }) {
  const p = usePerfT()
  const { lang } = useLang()
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [touched, setTouched] = useState(false)
  const [state, setState] = useState<MailState>('idle')
  const valid = isEmail(email)
  const doneTimer = useRef<number | null>(null)
  useEffect(() => () => {
    if (doneTimer.current) window.clearTimeout(doneTimer.current)
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (!valid || !consent || state === 'sending') return
    setState('sending')
    try {
      const sent = await sendSignup({ email, lang })
      if (sent === 'not-configured') console.warn('VITE_SIGNUP_URL is not set: the email was not sent anywhere.')
      setState('thanks')
      doneTimer.current = window.setTimeout(onDone, 2600)
    } catch {
      setState('failed')
    }
  }

  return (
    <main className="screen perf-mail" aria-labelledby="perf-mail-title">
      <h1 id="perf-mail-title" className="safety-title">
        {p.mail.title}
      </h1>
      {state === 'thanks' ? (
        <p className="perf-mail-thanks" role="status">
          {p.mail.thanks}
        </p>
      ) : (
        <form className="perf-mail-form" onSubmit={(e) => void submit(e)} noValidate>
          <p className="pv-small">{p.mail.body}</p>
          <label className="perf-field">
            <span className="pv-label">{p.mail.label}</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              className="perf-input"
              placeholder={p.mail.placeholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched(email.length > 0)}
              aria-invalid={touched && !valid}
            />
          </label>
          {touched && !valid && (
            <p className="pv-small perf-error" role="alert">
              {p.mail.invalid}
            </p>
          )}
          <label className="safety-check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{p.mail.consent}</span>
          </label>
          {GROUP_NAME && (
            <p className="pv-small perf-join">
              {p.mail.orJoin} <span className="perf-join-address">{joinAddress(GROUP_NAME)}</span>
            </p>
          )}
          {state === 'failed' && (
            <p className="pv-small perf-error" role="alert">
              {p.mail.failed}
            </p>
          )}
          <div className="summary-go">
            <button type="button" className="pv-link" onClick={onDone}>
              {p.mail.skip}
            </button>
            <button type="submit" className="pv-primary" disabled={!valid || !consent || state === 'sending'}>
              {state === 'sending' ? p.mail.sending : p.mail.join}
            </button>
          </div>
        </form>
      )}
    </main>
  )
}

/**
 * The end of a test: instead of the trip, the feeling map shows where the
 * person started, where they were going, and the point halfway (lime), with
 * the code that carries that point to a shower. One text button: next person.
 */
export function TestResult({ result, code, onNext }: { result: CheckInResult; code: string; onNext: () => void }) {
  const p = usePerfT()
  const t = useT()
  return (
    <main className="screen perf-code" aria-labelledby="perf-code-label">
      <AffectMap
        className="perf-code-map"
        start={result.start}
        destination={result.destination.point}
        destinationLabel={t.dest[result.destination.id]}
        current={midpoint(result.start, result.destination.point)}
      />
      <p id="perf-code-label" className="pv-label">
        {p.code.label}
      </p>
      <p className="perf-code-value" aria-label={code.split('').join(' ')}>
        {formatCode(code)}
      </p>
      <p className="pv-small perf-code-hint">{p.code.hint}</p>
      <button type="button" className="pv-link" onClick={onNext}>
        {p.code.next}
      </button>
    </main>
  )
}

/**
 * Shower: type a code, or tap the feeling map where the shower should be
 * (no code needed). The length starts at one minute and moves 10 seconds a
 * tap. A valid code shows its point on the map; a tap replaces the code.
 */
export function ShowerEntry({ onStart, onBack }: { onStart: (s: ShowerSeed, seconds: number, code: string) => void; onBack: () => void }) {
  const p = usePerfT()
  const t = useT()
  const [raw, setRaw] = useState('')
  const [tapped, setTapped] = useState<AffectPoint | null>(null)
  const [seconds, setSeconds] = useState(SHOWER_SECONDS)
  const code = normalizeCode(raw)
  const decoded = decodeShowerCode(code)
  const complete = code.length >= CODE_LENGTH
  const chosen = decoded ?? (tapped ? mapSeed(tapped) : null)
  const step = (d: number) => setSeconds((s) => clampShowerSeconds(s + d))
  return (
    <main className="screen perf-shower" aria-labelledby="perf-shower-title">
      <h1 id="perf-shower-title" className="safety-title">
        {p.shower.title}
      </h1>
      <form
        className="perf-mail-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (chosen) onStart(chosen, seconds, decoded ? code : '')
        }}
      >
        <label className="perf-field">
          <span className="pv-label">{p.shower.prompt}</span>
          <input
            className="perf-input perf-code-input"
            value={formatCode(raw)}
            onChange={(e) => {
              setRaw(normalizeCode(e.target.value).slice(0, CODE_LENGTH))
              setTapped(null)
            }}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="XXX-XXX"
            aria-invalid={complete && !decoded}
          />
        </label>
        {complete && !decoded && (
          <p className="pv-small perf-error" role="alert">
            {p.shower.invalid}
          </p>
        )}

        <div className="perf-field">
          <span className="pv-label">{p.shower.orTap}</span>
          <AffectMap
            className="perf-shower-map"
            picked={chosen?.point ?? null}
            pickFrom={chosen?.point}
            onPick={(point) => {
              setTapped(point)
              setRaw('')
            }}
          />
          <p className="pv-small perf-shower-from">
            {decoded ? p.shower.fromCode(t.landscape[decoded.landscape]) : tapped ? p.shower.fromMap : p.shower.pickHint}
          </p>
        </div>

        <div className="toggle summary-length" role="group" aria-label={p.shower.length}>
          <span className="toggle-label">{p.shower.length}</span>
          <div className="toggle-row">
            <button
              type="button"
              className="pv-quiet"
              aria-label={p.shower.less}
              disabled={seconds <= SHOWER_MIN_SECONDS}
              onClick={() => step(-SHOWER_STEP_SECONDS)}
            >
              −10 s
            </button>
            <span className="pv-num summary-length-value" aria-live="polite">
              {formatShowerTime(seconds)}
            </span>
            <button
              type="button"
              className="pv-quiet"
              aria-label={p.shower.more}
              disabled={seconds >= SHOWER_MAX_SECONDS}
              onClick={() => step(SHOWER_STEP_SECONDS)}
            >
              +10 s
            </button>
          </div>
        </div>

        <div className="summary-go">
          <button type="button" className="pv-link" onClick={onBack}>
            {p.shower.back}
          </button>
          <button type="submit" className="pv-primary" disabled={!chosen}>
            {p.shower.start}
          </button>
        </div>
      </form>
    </main>
  )
}
