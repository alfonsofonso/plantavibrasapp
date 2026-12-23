import { useRef, useState, type ReactNode } from 'react'
import { toneForPoint, type AffectPoint } from '../audio/tone'
import type { Profile } from '../checkin/profile'
import { breathRate, pulseBpm, SESSION_MINUTE_CHOICES, type CheckInResult, type SessionMinutes } from '../checkin/scoring'
import { AffectMap } from '../components/AffectMap'
import { StateChip } from '../components/StateChip'
import { useT } from '../i18n/context'

interface CheckInSummaryProps {
  result: CheckInResult
  onStart: () => void
  onRedo: () => void
  /** Trip length, picked here right before the trip. */
  onMinutes: (minutes: SessionMinutes) => void
  /** Binaural on (headphones, checked before playing) or off (speaker). */
  profile: Profile | null
  /** Screen-heavy days: suggest closing the eyes. */
  eyesClosed?: boolean
  /** The sound lab (A and B sounds), shown under the variables. */
  children?: ReactNode
  /**
   * Vibrate: instead of the check-in's route, the person places where they
   * are and where they want to go on this map: first touch the start, then
   * the goal; either can be moved again. Called when a placement ends.
   */
  onRoute?: (start: AffectPoint, goal: AffectPoint) => void
}

type PickKind = 'start' | 'goal'

function n(x: number) {
  return (x >= 0 ? '+' : '') + x.toFixed(2)
}

/** Shows where you are, where you are going, and every collected variable. */
export function CheckInSummary({ result, onStart, onRedo, onMinutes, profile, eyesClosed, children, onRoute }: CheckInSummaryProps) {
  // Vibrate: the points placed on the map (null until placed) and which one a touch moves.
  const [pickStart, setPickStart] = useState<AffectPoint | null>(null)
  const [pickGoal, setPickGoal] = useState<AffectPoint | null>(null)
  const [editing, setEditing] = useState<PickKind>('start')
  const { answers: a, factors: f, start, destination } = result
  const from = toneForPoint(start)
  const to = toneForPoint(destination.point)
  const t = useT()
  const dest = t.dest[destination.id]
  const exactIdx = SESSION_MINUTE_CHOICES.indexOf(a.minutes)
  const lengthAt = exactIdx >= 0 ? exactIdx : SESSION_MINUTE_CHOICES.indexOf(5)

  const picking = Boolean(onRoute)
  const routed = !picking || (pickStart !== null && pickGoal !== null)

  // The latest points, read when a touch ends: press and release can land before a re-render.
  const points = useRef<{ start: AffectPoint | null; goal: AffectPoint | null; editing: PickKind }>({
    start: null,
    goal: null,
    editing: 'start',
  })

  function edit(kind: PickKind) {
    points.current.editing = kind
    setEditing(kind)
  }

  function movePoint(p: AffectPoint) {
    if (points.current.editing === 'start') {
      points.current.start = p
      setPickStart(p)
    } else {
      points.current.goal = p
      setPickGoal(p)
    }
  }

  /** A placement ended: steer the trip once both points are down; after the first start, move on to the goal. */
  function placed() {
    const { start: s, goal: g, editing: e } = points.current
    if (s && g) onRoute?.(s, g)
    if (e === 'start' && s && !g) edit('goal')
  }

  const heading = !routed ? (editing === 'goal' ? t.summary.pickGoal : t.recheck.where) : t.summary.title(a.minutes, dest)
  const hint = editing === 'goal' ? t.summary.goalTouch : t.recheck.touch

  return (
    <main className="screen summary" aria-labelledby="summary-title">
      <h1 id="summary-title" className="summary-title">
        {heading}
      </h1>
      {picking ? (
        <p className="pv-small">{hint}</p>
      ) : (
        <>
          <p className="pv-small">
            {t.summary.line(t.weather[a.weather], t.knots(a.tight.length), t.landscape[a.landscape].toLowerCase())}
          </p>
          <div className="summary-chips">
            <StateChip kind={result.startQuadrant}>{t.summary.now(t.quadrant[result.startQuadrant])}</StateChip>
          </div>
        </>
      )}

      {picking ? (
        <AffectMap
          start={pickStart ?? undefined}
          destination={pickGoal ?? undefined}
          destinationLabel={dest}
          onPick={movePoint}
          onPickEnd={placed}
          pickFrom={(editing === 'start' ? pickStart : pickGoal) ?? undefined}
          hideAxisLabels
          axesKey={editing}
        />
      ) : (
        <AffectMap start={start} destination={destination.point} destinationLabel={dest} />
      )}

      <div className="summary-more">
        <details className="summary-vars">
          <summary className="pv-label">{t.summary.variables}</summary>
          <table className="vars">
            <tbody>
              <tr><th>weather → h</th><td>{t.weather[a.weather]}</td><td>{n(f.h)}</td></tr>
              <tr><th>energy aSAM</th><td>{a.heartbeats10s ? `${pulseBpm(a.heartbeats10s)} bpm` : 'weather'}{a.caffeine ? ` +${a.caffeine} cup${a.caffeine === 1 ? '' : 's'}` : ''}</td><td>{n(f.aSAM)}</td></tr>
              <tr><th>tight → ta</th><td>{a.tight.length ? a.tight.join(', ') : 'nowhere'}</td><td>{n(f.ta)}</td></tr>
              <tr><th>slept → ea</th><td>{a.sleepHours} h</td><td>{n(f.ea)}</td></tr>
              <tr><th>loops → d</th><td>{a.openLoops === 15 ? '15+' : a.openLoops}</td><td>{n(f.d)}</td></tr>
              <tr><th>start v, a</th><td colSpan={2}>{n(start.valence)}, {n(start.arousal)}</td></tr>
              <tr><th>destination</th><td colSpan={2}>{dest} ({n(destination.point.valence)}, {n(destination.point.arousal)})</td></tr>
              <tr><th>tone start</th><td colSpan={2}>{from.carrierHz} Hz · {from.beatHz} Hz beat</td></tr>
              <tr><th>tone end</th><td colSpan={2}>{to.carrierHz} Hz · {to.beatHz} Hz beat</td></tr>
              <tr><th>time</th><td colSpan={2}>{t.tune.minutes(a.minutes)}</td></tr>
              <tr><th>landscape</th><td colSpan={2}>{t.landscape[a.landscape]}</td></tr>
              <tr><th>noise</th><td colSpan={2}>{t.noise[a.noise]}</td></tr>
              {breathRate(a) ? <tr><th>breath</th><td colSpan={2}>{breathRate(a)} a minute</td></tr> : null}
              {profile?.fallAsleepTo && <tr><th>sleep sound</th><td colSpan={2}>{t.sleepSound[profile.fallAsleepTo]}</td></tr>}
              {profile?.practicesPerYear !== undefined && <tr><th>practices / yr</th><td colSpan={2}>{profile.practicesPerYear}</td></tr>}
              {profile?.screenHours !== undefined && <tr><th>screen h / day</th><td colSpan={2}>{profile.screenHours}</td></tr>}
              {profile?.plants !== undefined && <tr><th>plants</th><td colSpan={2}>{profile.plants}</td></tr>}
            </tbody>
          </table>
        </details>

        {children && (
          <details className="summary-vars">
            <summary className="pv-label">{t.summary.soundLab}</summary>
            {children}
          </details>
        )}
      </div>

      <div className="toggle summary-length" role="group" aria-label={t.questions.minutes}>
        <span className="toggle-label">{t.questions.minutes}</span>
        <div className="toggle-row">
          <button
            type="button"
            className="pv-quiet"
            aria-label={t.tune.less(t.questions.minutes)}
            disabled={lengthAt === 0}
            onClick={() => onMinutes(SESSION_MINUTE_CHOICES[lengthAt - 1])}
          >
            ‹
          </button>
          <span className="pv-num summary-length-value" aria-live="polite">
            {t.tune.minutes(a.minutes)}
          </span>
          <button
            type="button"
            className="pv-quiet"
            aria-label={t.tune.more(t.questions.minutes)}
            disabled={lengthAt === SESSION_MINUTE_CHOICES.length - 1}
            onClick={() => onMinutes(SESSION_MINUTE_CHOICES[lengthAt + 1])}
          >
            ›
          </button>
        </div>
      </div>

      {eyesClosed && <p className="pv-small">{t.summary.eyesClosed}</p>}

      {(!picking || routed) && (
        <div className="summary-go">
          {!picking && (
            <button type="button" className="pv-link" onClick={onRedo}>
              {t.summary.again}
            </button>
          )}
          <button type="button" className="pv-primary" onClick={onStart}>
            {t.common.continue}
          </button>
        </div>
      )}
    </main>
  )
}
