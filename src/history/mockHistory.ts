/**
 * Dev only: a fake history for visually debugging the History screen. Seeded,
 * so the same 50 sessions come back each time. Never saved to storage.
 */

import type { AffectPoint } from '../audio/tone'
import {
  BODY_SPOTS,
  DESTINATION_IDS,
  INNER_WEATHERS,
  LANDSCAPES,
  NOISES,
  OPEN_LOOP_CHOICES,
  SESSION_MINUTE_CHOICES,
  type CheckInAnswers,
} from '../checkin/scoring'
import { mulberry32, type Rng } from '../scape/random'
import { resultOf, type HistoryEntry, type TripRecord } from './history'

const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]
const clamp = (v: number) => Math.max(-1, Math.min(1, v))

function mockAnswers(rng: Rng): CheckInAnswers {
  const answers: CheckInAnswers = {
    weather: pick(rng, INNER_WEATHERS),
    tight: BODY_SPOTS.filter(() => rng() < 0.3),
    sleepHours: Math.floor(rng() * 11),
    openLoops: pick(rng, OPEN_LOOP_CHOICES),
    destination: pick(rng, DESTINATION_IDS),
    landscape: pick(rng, LANDSCAPES),
    minutes: pick(rng, SESSION_MINUTE_CHOICES),
    // The first draw was the listening answer (removed 9 Dec 2026): kept, so
    // every mock history and forest stays the same.
    noise: (rng(), pick(rng, NOISES)),
  }
  if (rng() < 0.5) answers.heartbeats10s = 9 + Math.floor(rng() * 8)
  if (rng() < 0.4) answers.breaths30s = 5 + Math.floor(rng() * 6)
  if (rng() < 0.6) answers.caffeine = Math.floor(rng() * 5)
  return answers
}

/** Mostly toward the goal, sometimes overshooting or going the wrong way. */
function mockAfter(rng: Rng, start: AffectPoint, goal: AffectPoint): AffectPoint {
  const t = rng() < 0.15 ? -0.5 + rng() * 0.5 : 0.2 + rng() * 1.0
  const jitter = () => (rng() - 0.5) * 0.35
  return {
    valence: Math.round(clamp(start.valence + (goal.valence - start.valence) * t + jitter()) * 100) / 100,
    arousal: Math.round(clamp(start.arousal + (goal.arousal - start.arousal) * t + jitter()) * 100) / 100,
  }
}

/** `count` check-ins spread over the past ~2 months, newest first. */
export function makeMockHistory(count = 50, now: Date = new Date(), seed = 50): HistoryEntry[] {
  const rng = mulberry32(seed)
  const entries: HistoryEntry[] = []
  let at = now.getTime() - 20 * 60_000
  for (let i = 0; i < count; i++) {
    const id = new Date(at).toISOString()
    const entry: HistoryEntry = { id, answers: mockAnswers(rng), trips: [] }
    const { start, destination } = resultOf(entry)
    const roll = rng()
    const tripCount = roll < 0.12 ? 0 : roll < 0.8 ? 1 : roll < 0.95 ? 2 : 3
    const trips: TripRecord[] = []
    for (let k = 0; k < tripCount; k++) {
      const mins = entry.answers.minutes || 30
      const tripAt = new Date(at + (mins + 2 + k * 15) * 60_000).toISOString()
      trips.push(rng() < 0.8 ? { at: tripAt, after: mockAfter(rng, start, destination.point) } : { at: tripAt })
    }
    entries.push({ ...entry, trips })
    // Next (older) check-in: 2 h to 2.5 days earlier.
    at -= (2 + rng() * 58) * 3_600_000
  }
  return entries
}

/**
 * Months of steady use, for the growing forest: a check-in and a 10–20
 * minute trip on most days (about 6 in 7), newest first. Seeded.
 */
export function makeDailyHistory(days: number, now: Date = new Date(), seed = 365): HistoryEntry[] {
  const rng = mulberry32(seed)
  const entries: HistoryEntry[] = []
  for (let d = 0; d < days; d++) {
    if (rng() < 0.14) continue
    const at = now.getTime() - (d * 24 + 2 + rng() * 10) * 3_600_000
    const answers = { ...mockAnswers(rng), minutes: rng() < 0.5 ? 10 : 20 } as CheckInAnswers
    const entry: HistoryEntry = { id: new Date(at).toISOString(), answers, trips: [] }
    const { start, destination } = resultOf(entry)
    const mins = answers.minutes || 30
    const tripAt = new Date(at + (mins + 2) * 60_000).toISOString()
    entries.push({ ...entry, trips: [{ at: tripAt, after: mockAfter(rng, start, destination.point) }] })
  }
  return entries
}
