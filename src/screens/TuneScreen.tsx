import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  CAFFEINE_OPTIONS,
  PRACTICE_OPTIONS,
  questionsFor,
  SCREEN_HOUR_OPTIONS,
  type ChoiceOption,
  type ChoiceQuestion,
  type ProfileChoiceQuestion,
  type Question,
} from '../checkin/questions'
import { PLANTS_MAX, SLEEP_SOUNDS, type Profile, type SleepSound } from '../checkin/profile'
import {
  NOISES,
  pulseBpm,
  fillSkipped,
  scoreCheckIn,
  type BodySpot,
  type CheckInAnswers,
  type CheckInResult,
  type Noise,
} from '../checkin/scoring'
import { suggestsRest } from '../scape/personalize'
import { rateFromTaps, TAP_MIN, type TapResult } from '../breath/pacer'
import { useT } from '../i18n/context'

interface TuneScreenProps {
  /** The saved profile; null = never asked (the profile tuner, when on, shows then). */
  savedProfile: Profile | null
  /** `profile`: the saved one updated with this tune's profile answers; null when none were given. */
  onDone: (result: CheckInResult, profile: Profile | null) => void
  /** Leave the tune and go back to the menu. */
  onCancel: () => void
}

type Draft = Partial<CheckInAnswers>

const ADVANCE_MS = 320
/** How long a tuner takes to dissolve before the next one drifts in (App.css tune-out). */
const LEAVE_MS = 750

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Tune: the check-in questions ("tuners"), one per screen, no scrolling.
 * Layout: TUNER n/total, progress bar, question, input, Skip, Cancel.
 * Single choices advance on their own; multi-choice and optional screens have
 * a Next button. Skip moves on leaving the answer out: a skipped required
 * answer counts as its default (fillSkipped), so the last Skip still finishes.
 */
export function TuneScreen({ savedProfile, onDone, onCancel }: TuneScreenProps) {
  const t = useT()
  const askProfile = savedProfile === null
  const questions = questionsFor(t).filter((q) => q.kind !== 'profile' || askProfile)
  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState<Draft>({})
  // Profile answers given in this tune (merged over the saved profile on finish).
  const [profile, setProfile] = useState<Profile>({})
  // The current tuner is dissolving; input is ignored until the next appears.
  const [leaving, setLeaving] = useState(false)
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const question = questions[index]
  const last = index === questions.length - 1

  useEffect(() => () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
  }, [])

  /** Dissolve this tuner slowly, then move on (to the next one, or out). */
  function leave(then: () => void) {
    if (leaving) return
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    if (reducedMotion()) return then()
    setLeaving(true)
    advanceTimer.current = setTimeout(() => {
      setLeaving(false)
      then()
    }, LEAVE_MS)
  }

  function finish(d: Draft = draft, p: Profile = profile, saveUnansweredProfile = askProfile) {
    const answered = Object.values(p).some((v) => v !== undefined)
    const merged = answered || saveUnansweredProfile ? { ...(savedProfile ?? {}), ...p } : null
    leave(() => onDone(scoreCheckIn(fillSkipped(d)), merged))
  }

  /** Answer later (skip all): finish now using defaults for every remaining tuner. */
  function answerLater() {
    if (leaving) return
    finish(draft, profile, false)
  }

  function next() {
    if (last) return finish()
    leave(() => setIndex((i) => Math.min(i + 1, questions.length - 1)))
  }

  /** `advance`: move on after ADVANCE_MS (true), after this many ms, or not at all. */
  function set<K extends keyof CheckInAnswers>(key: K, value: CheckInAnswers[K], advance: boolean | number = true) {
    if (leaving) return
    const d = { ...draft, [key]: value }
    setDraft(d)
    if (!advance) return
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    advanceTimer.current = setTimeout(() => (last ? finish(d) : next()), advance === true ? ADVANCE_MS : advance)
  }

  /** A profile answer on its own tuner (a slider: Next moves on). */
  function setProfileChoice(key: ProfileChoiceQuestion['id'], value: number) {
    if (leaving) return
    setProfile(key === 'practicesPerYear' ? { ...profile, practicesPerYear: value } : { ...profile, screenHours: value })
  }

  /** Skip: leave this tuner's answer out and move on. */
  function skip() {
    if (leaving) return
    const d = { ...draft }
    if (question.kind === 'choice') delete d[question.id]
    if (question.kind === 'tight') delete d.tight
    if (question.kind === 'breath') delete d.breathTapBpm
    if (question.kind === 'setting') {
      delete d.noise
    }
    if (question.kind === 'body') {
      delete d.heartbeats10s
      delete d.breaths30s
      delete d.caffeine
    }
    let p = profile
    if (question.kind === 'profile') p = {}
    if (question.kind === 'profileChoice') {
      p = { ...profile }
      delete p[question.id]
    }
    setProfile(p)
    setDraft(d)
    if (last) finish(d, p)
    else next()
  }

  const multi =
    question.kind === 'tight' ||
    question.kind === 'body' ||
    question.kind === 'profile' ||
    question.kind === 'setting' ||
    question.kind === 'profileChoice' ||
    (question.kind === 'choice' && question.layout === 'slider')

  return (
    <main className="screen checkin" aria-labelledby="q-title">
      <p className="tune-head">
        {t.tune.head(index + 1, questions.length)}
      </p>
      <TuneProgress done={index + 1} total={questions.length} label={t.tune.progress} />

      <div key={index} className={`tune-stage${leaving ? ' is-leaving' : ''}`}>
        <h1 id="q-title" className="checkin-title">
          {question.title}
        </h1>

        <QuestionBody
          question={question}
          draft={draft}
          set={set}
          profile={profile}
          setProfile={setProfile}
          setProfileChoice={setProfileChoice}
        />

        <div className="tune-actions">
          {multi && (
            <button type="button" className="pv-primary" onClick={next}>
              {last ? t.tune.seeRoute : question.kind === 'tight' && (draft.tight ?? []).length === 0 ? t.tune.nowhere : t.tune.next}
            </button>
          )}
          <button type="button" className="pv-quiet" onClick={skip}>
            {t.tune.skip}
          </button>
          {!last && (
            <button type="button" className="pv-quiet" onClick={answerLater}>
              {t.tune.answerLater}
            </button>
          )}
          <button type="button" className="pv-link" onClick={onCancel}>
            {t.common.cancel}
          </button>
        </div>
      </div>
    </main>
  )
}

const BAR_W = 300
const BAR_PAD = 6

/**
 * The history trend bar, lying down: a lime line that grows from the last
 * tuner to this one, a dot landing at its tip and a soft light flowing along.
 */
function TuneProgress({ done, total, label }: { done: number; total: number; label: string }) {
  // Tuners only move forward, so each step grows from the one before.
  const from = done - 1
  const x = (n: number) => BAR_PAD + ((BAR_W - BAR_PAD * 2) * n) / total
  return (
    <svg
      key={done}
      className="tune-progress"
      viewBox={`0 0 ${BAR_W} 12`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label={label}
    >
      <line x1={BAR_PAD} x2={BAR_W - BAR_PAD} y1={6} y2={6} className="ht-grid" />
      <g className="ht-up">
        {from > 0 && <line x1={BAR_PAD} x2={x(from)} y1={6} y2={6} className="tp-done" />}
        <line x1={x(from)} x2={x(done)} y1={6} y2={6} pathLength={1} className="ht-bar" />
        <line x1={BAR_PAD} x2={x(done)} y1={6} y2={6} pathLength={1} className="ht-flow" />
        <circle cx={x(done)} cy={6} r="4" className="ht-after" />
      </g>
    </svg>
  )
}

interface BodyProps {
  question: Question
  draft: Draft
  set: <K extends keyof CheckInAnswers>(key: K, value: CheckInAnswers[K], advance?: boolean | number) => void
  profile: Profile
  setProfile: (p: Profile) => void
  setProfileChoice: (key: ProfileChoiceQuestion['id'], value: number) => void
}

function QuestionBody({ question, draft, set, profile, setProfile, setProfileChoice }: BodyProps) {
  const t = useT()
  switch (question.kind) {
    case 'choice':
      return <ChoiceBody question={question} draft={draft} set={set} />
    case 'profileChoice':
      return (
        <TuneSlider
          options={question.options}
          value={profile[question.id]}
          onPick={(v) => setProfileChoice(question.id, v)}
        />
      )
    case 'tight': {
      const tight = draft.tight ?? []
      const toggle = (spot: BodySpot) =>
        set('tight', tight.includes(spot) ? tight.filter((s) => s !== spot) : [...tight, spot], false)
      return (
        <>
          <p className="pv-small">{t.tune.tapAll}</p>
          <div className="choice-grid" role="group" aria-labelledby="q-title">
            {question.options.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={tight.includes(o.value)}
                className={`choice${tight.includes(o.value) ? ' is-on' : ''}`}
                onClick={() => toggle(o.value)}
              >
                <span className="choice-label">{o.label}</span>
              </button>
            ))}
          </div>
        </>
      )
    }
    case 'breath':
      return <BreathBody value={draft.breathTapBpm} onRate={(bpm) => set('breathTapBpm', bpm, BREATH_SHOW_MS)} />
    case 'body':
      return (
        <div className="setting">
          <CountItem
            label={t.tune.heartbeats}
            seconds={10}
            max={40}
            value={draft.heartbeats10s}
            onChange={(v) => set('heartbeats10s', v, false)}
            result={(n) => t.tune.perMinute(pulseBpm(n))}
          />
          <Toggle
            label={t.tune.caffeine}
            options={CAFFEINE_OPTIONS.map((o) => ({ v: o.value, l: o.label }))}
            value={draft.caffeine}
            onChange={(v) => set('caffeine', v, false)}
          />
          <p className="pv-small">{t.tune.bodyNote}</p>
        </div>
      )
    case 'profile':
      return (
        <div className="setting">
          <Toggle
            label={t.tune.practices}
            options={PRACTICE_OPTIONS.map((o) => ({ v: o.value, l: o.label }))}
            value={profile.practicesPerYear}
            onChange={(v) => setProfile({ ...profile, practicesPerYear: v as Profile['practicesPerYear'] })}
          />
          <Toggle<SleepSound>
            label={t.tune.fallAsleep}
            options={SLEEP_SOUNDS.map((s) => ({ v: s, l: t.sleepSound[s] }))}
            value={profile.fallAsleepTo}
            onChange={(v) => setProfile({ ...profile, fallAsleepTo: v })}
          />
          <Toggle
            label={t.tune.screenHours}
            options={SCREEN_HOUR_OPTIONS.map((o) => ({ v: o.value, l: o.label }))}
            value={profile.screenHours}
            onChange={(v) => setProfile({ ...profile, screenHours: v })}
          />
          <Stepper
            label={t.tune.plants}
            max={PLANTS_MAX}
            value={profile.plants}
            onChange={(v) => setProfile({ ...profile, plants: v })}
          />
          <p className="pv-small">{t.tune.profileNote}</p>
        </div>
      )
    case 'setting': {
      return (
        <div className="setting">
          <Toggle<Noise>
            label={t.tune.noiseAround}
            options={NOISES.map((n) => ({ v: n, l: t.noise[n] }))}
            value={draft.noise}
            onChange={(v) => set('noise', v, false)}
          />
        </div>
      )
    }
  }
}

function ChoiceBody({ question, draft, set }: { question: ChoiceQuestion; draft: Draft; set: BodyProps['set'] }) {
  const rest = question.id === 'destination' && draft.sleepHours !== undefined && suggestsRest({ sleepHours: draft.sleepHours })
  const current = draft[question.id]
  const t = useT()
  if (question.layout === 'slider')
    return (
      <TuneSlider
        options={question.options as ChoiceOption<number>[]}
        value={current as number | undefined}
        onPick={(v) => set(question.id, v as never, false)}
      />
    )
  return (
    <>
      {rest && <p className="pv-small">{t.tune.restHint}</p>}
      <div
        className={question.layout === 'list' ? 'choice-list' : `choice-grid${question.options.length > 7 ? ' choice-grid--dense' : ''}`}
        role="radiogroup"
        aria-labelledby="q-title"
      >
        {(question.options as ChoiceOption<CheckInAnswers[typeof question.id]>[]).map((o) => {
          const suggested = rest && (o.value === 'calm' || o.value === 'sleep')
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={current === o.value}
              className={`choice${current === o.value ? ' is-on' : ''}${suggested ? ' is-suggested' : ''}`}
              onClick={() => set(question.id, o.value as never)}
            >
              <span className="choice-label">{o.label}</span>
              {o.hint && <span className="choice-hint">{o.hint}</span>}
            </button>
          )
        })}
      </div>
    </>
  )
}

/** Tick labels under the slider: all of them up to 8, else first, middle and last. */
const tickShown = (i: number, n: number) => n <= 8 || i === 0 || i === n - 1 || i === Math.floor((n - 1) / 2)
/** Above this many steps the dots would crowd into a line: show only the labelled ones. */
const DOTS_MAX = 16

/**
 * A stepped slider for numeric tuners: the picked value as the screen's one
 * big readout, a lime fill growing along the track and a tick per step. It
 * moves one step at a time from min to max. Unanswered, the readout shows "–"
 * and the thumb waits dimmed at the start; a tap or a drag answers.
 */
function TuneSlider({
  options,
  value,
  onPick,
}: {
  options: ChoiceOption<number>[]
  value: number | undefined
  onPick: (v: number) => void
}) {
  const n = options.length
  const found = options.findIndex((o) => o.value === value)
  const index = found < 0 ? 0 : found
  const unset = found < 0
  const p = n > 1 ? index / (n - 1) : 0
  const pick = (i: number) => onPick(options[Math.min(n - 1, Math.max(0, i))].value)

  return (
    <div className={`tune-slider${unset ? ' is-unset' : ''}`} style={{ '--p': p } as CSSProperties}>
      <output className="tune-slider-readout pv-num" htmlFor="tune-slider-input" aria-live="polite">
        {unset ? '–' : options[index].label}
      </output>
      <input
        id="tune-slider-input"
        className="tune-slider-input"
        type="range"
        min={0}
        max={n - 1}
        step={1}
        value={index}
        aria-labelledby="q-title"
        aria-valuetext={unset ? undefined : options[index].label}
        onChange={(e) => pick(Number(e.target.value))}
        // A tap on the current spot (e.g. the start, while unanswered) changes nothing: answer it anyway.
        onPointerUp={(e) => unset && pick(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => unset && (e.key === 'Enter' || e.key === ' ') && pick(index)}
      />
      <div className="tune-slider-ticks" aria-hidden="true">
        {options.map((o, i) =>
          n > DOTS_MAX && !tickShown(i, n) ? null : (
            <span
              key={o.value}
              className={`tune-slider-tick${!unset && i <= index ? ' is-passed' : ''}${!unset && i === index ? ' is-on' : ''}`}
              style={{ left: `${n > 1 ? (i / (n - 1)) * 100 : 0}%` }}
            >
              <i />
              {tickShown(i, n) && <span>{o.label}</span>}
            </span>
          ),
        )}
      </div>
    </div>
  )
}

/** How long the measured rate stays on screen before the next tuner. */
const BREATH_SHOW_MS = 1600

/**
 * The breath tuner: tap the pad at the start of each in-breath. Four steady
 * taps give the rate (pacer.ts rateFromTaps); uneven or implausible taps ask
 * for more. The pad swells with each tap, gently, never a flash.
 */
function BreathBody({ value, onRate }: { value: number | undefined; onRate: (bpm: number) => void }) {
  const [taps, setTaps] = useState<number[]>([])
  const [result, setResult] = useState<TapResult>({ status: 'need-more', taps: 0 })
  const [pulse, setPulse] = useState(0)
  const t = useT()

  function tap() {
    if (value !== undefined) return
    const next = [...taps, performance.now()]
    const r = rateFromTaps(next)
    setTaps(next)
    setResult(r)
    setPulse((n) => n + 1)
    if (r.status === 'ok') onRate(Math.round(r.measuredBpm * 10) / 10)
  }

  const count = result.status === 'need-more' ? result.taps : Math.min(taps.length, TAP_MIN)
  let hint = t.breath.asIs
  if (result.status === 'unsteady') hint = t.breath.unsteady
  if (result.status === 'implausible') hint = t.breath.implausible
  if (value !== undefined) hint = t.breath.about(value)

  return (
    <div className="breath-tuner">
      <button
        type="button"
        className={`breath-pad${value !== undefined ? ' is-done' : ''}`}
        onClick={tap}
        aria-label={t.breath.padLabel}
      >
        <span key={pulse} className="breath-pad-ring" aria-hidden="true" />
        <span className="breath-pad-label">{value !== undefined ? value : t.breath.in}</span>
      </button>
      <span className="breath-dots" aria-hidden="true">
        {Array.from({ length: TAP_MIN }, (_, i) => (
          <i key={i} className={i < count || value !== undefined ? 'is-on' : ''} />
        ))}
      </span>
      <p className="pv-small" aria-live="polite">
        {hint}
      </p>
    </div>
  )
}

interface CountItemProps {
  label: string
  seconds: number
  max: number
  value: number | undefined
  onChange: (value: number | undefined) => void
  result: (n: number) => string
}

/** A timed count: start the timer, count, then enter the number. */
function CountItem({ label, seconds, max, value, onChange, result }: CountItemProps) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (left === null || left <= 0) return
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  const running = left !== null && left > 0
  const t = useT()

  return (
    <div className="toggle">
      <span className="toggle-label">{label}</span>
      <div className="toggle-row">
        <button type="button" className="pv-quiet" disabled={running} onClick={() => setLeft(seconds)}>
          {running ? t.tune.countdown(left) : left === 0 ? t.tune.again : t.tune.startTimer(seconds)}
        </button>
        <Stepper label={t.tune.count} max={max} value={value} onChange={onChange} compact />
      </div>
      {value ? <span className="pv-small">{result(value)}</span> : null}
    </div>
  )
}

interface StepperProps {
  label: string
  max: number
  value: number | undefined
  onChange: (value: number | undefined) => void
  compact?: boolean
}

function Stepper({ label, max, value, onChange, compact }: StepperProps) {
  const t = useT()
  const control = (
    <span className="stepper">
      <button type="button" className="pv-quiet" aria-label={t.tune.less(label)} onClick={() => onChange(value ? value - 1 || undefined : undefined)}>
        −
      </button>
      <input
        className="pv-num stepper-value"
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        aria-label={label}
        value={value ?? ''}
        placeholder="–"
        onChange={(e) => {
          const n = Math.round(Number(e.target.value))
          onChange(e.target.value === '' || !Number.isFinite(n) ? undefined : Math.min(max, Math.max(0, n)))
        }}
      />
      <button type="button" className="pv-quiet" aria-label={t.tune.more(label)} onClick={() => onChange(Math.min(max, (value ?? 0) + 1))}>
        +
      </button>
    </span>
  )
  if (compact) return control
  return (
    <div className="toggle">
      <span className="toggle-label">{label}</span>
      <div className="toggle-row">{control}</div>
    </div>
  )
}

interface ToggleProps<T> {
  label: string
  options: { v: T; l: string }[]
  value: T | undefined
  onChange: (value: T) => void
}

function Toggle<T extends string | number | boolean>({ label, options, value, onChange }: ToggleProps<T>) {
  return (
    <div className="toggle" role="radiogroup" aria-label={label}>
      <span className="toggle-label">{label}</span>
      <div className="toggle-row">
        {options.map((o) => (
          <button
            key={String(o.v)}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            className={`pv-quiet${value === o.v ? ' is-on' : ''}`}
            onClick={() => onChange(o.v)}
          >
            {o.l}
          </button>
        ))}
      </div>
    </div>
  )
}
