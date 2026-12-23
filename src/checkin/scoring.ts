/**
 * Check-in scoring, questions v2 (docs/Plantavibras — Check-in questions v2).
 *
 * The answers count real things (inner weather, tight spots, hours slept,
 * open loops), and each one fills one of the five factors the Fusion plan
 * formulas use, all scaled to −1…+1:
 *
 *   h    ← inner weather
 *   aSAM ← inner weather, or the heartbeat count when given; + caffeine
 *   ta   ← number of tight spots (0–4)
 *   ea   ← hours slept (≤4 → 0, 5 → 1, 6 → 2, 7 → 3, 8+ → 4)
 *   d    ← open loops (15+ → 1 … 0 → 5)
 *
 *   v = h − 0.25 · max(0, ta − ea)
 *   a = 0.5 · aSAM + 0.25 · ta + 0.25 · ea
 *
 * Weights and tables are first guesses, to tune in a pilot.
 */

import type { AffectPoint } from '../audio/tone'
import { wireCheckIn, type Wiring } from '../wiring/apply'
import { WIRING } from '../wiring/tuners'

export type DestinationId = 'calm' | 'focus' | 'energy' | 'sleep' | 'connect'
export const DESTINATION_IDS: readonly DestinationId[] = ['calm', 'focus', 'energy', 'sleep', 'connect']
export type Quadrant = 'calm' | 'excited' | 'tense' | 'fatigued'

export const INNER_WEATHERS = ['clear', 'breezy', 'overcast', 'fog', 'drizzle', 'storm', 'starry'] as const
export type InnerWeather = (typeof INNER_WEATHERS)[number]

export const BODY_SPOTS = ['jaw', 'shoulders', 'chest', 'belly', 'head'] as const
export type BodySpot = (typeof BODY_SPOTS)[number]

export const LANDSCAPES = ['forest', 'sea', 'mountain', 'desert', 'nightsky', 'citydawn'] as const
export type Landscape = (typeof LANDSCAPES)[number]


export const NOISES = ['silent', 'murmur', 'street', 'loud'] as const
export type Noise = (typeof NOISES)[number]

/**
 * Selectable trip lengths in minutes:
 * 10 s (1/6), 1 min, 5 min, 15 min, 30 min, 1 hr, 4 hr, 8 hr, 12 hr, 1 day, infinite (0).
 */
export const SESSION_MINUTE_CHOICES = [1 / 6, 1, 5, 15, 30, 60, 240, 480, 720, 1440, 0] as const
export type SessionMinutes = (typeof SESSION_MINUTE_CHOICES)[number]
export const isInfiniteMinutes = (minutes: number) => minutes === 0

/** Open loops 0 … 15, one by one; 15 stands for "15 or more". */
export const OPEN_LOOPS_MAX = 15
/** The old picker's steps (still used by the mock history). */
export const OPEN_LOOP_CHOICES = [0, 1, 3, 7, 15] as const
export type OpenLoops = number

/** 10 stands for "10 or more". */
export const SLEEP_HOURS_MAX = 10
/** 4 stands for "4 or more". */
export const CAFFEINE_MAX = 4

/** From the "Breve test vibracional" form: dreams remembered a week (0–7). */
export const DREAMS_WEEK_MAX = 7
/** Covid vaccine doses (0–6). */
export const COVID_DOSES_MAX = 6
/** Orgasms a week; 10 stands for "10 or more". */
export const ORGASMS_WEEK_MAX = 10
/** The form's "priority need", each one a destination. */
export const NEED_DESTINATIONS = ['calm', 'energy', 'connect'] as const satisfies readonly DestinationId[]

/** Raw answers, exactly as the person gave them. */
export interface CheckInAnswers {
  weather: InnerWeather
  /** Tight spots; empty = nowhere. */
  tight: BodySpot[]
  /** 0 … 10 (10 = 10 or more). */
  sleepHours: number
  openLoops: OpenLoops
  destination: DestinationId
  landscape: Landscape
  minutes: SessionMinutes
  noise: Noise
  /** Optional body counts (health data: on this device only). */
  heartbeats10s?: number
  /** Older check-ins: breaths counted in 30 s. New tunes tap instead (breathTapBpm). */
  breaths30s?: number
  /** Breaths a minute from the breath tuner's taps (one decimal). */
  breathTapBpm?: number
  /** Coffees, teas or mate so far today (4 = 4 or more). */
  caffeine?: number
  /** Form tuners (health and private data: on this device only). Not scored yet. */
  dreamsWeek?: number
  covidDoses?: number
  orgasmsWeek?: number
}

/** Scaled factors, each −1…+1. */
export interface ScaledFactors {
  h: number
  aSAM: number
  ta: number
  ea: number
  d: number
}

export interface CheckInResult {
  answers: CheckInAnswers
  factors: ScaledFactors
  start: AffectPoint
  startQuadrant: Quadrant
  destination: { id: DestinationId; point: AffectPoint }
  /** ISO time the check-in was completed. */
  completedAt: string
}

/** Destination points on the valence/arousal map (to tune). */
export const DESTINATIONS: Record<DestinationId, AffectPoint> = {
  calm: { valence: 0.5, arousal: -0.5 },
  focus: { valence: 0.3, arousal: 0.2 },
  energy: { valence: 0.6, arousal: 0.6 },
  sleep: { valence: 0.2, arousal: -0.85 },
  connect: { valence: 0.6, arousal: 0.3 },
}

/** Inner weather → mood (h), energy (a) and scape A's weather feeds (0…1). */
export const WEATHER_TABLE: Record<
  InnerWeather,
  { h: number; a: number; rain: number; wind: number; daylight: number }
> = {
  clear: { h: 0.8, a: 0.2, rain: 0, wind: 0.1, daylight: 1 },
  breezy: { h: 0.4, a: 0.5, rain: 0, wind: 0.8, daylight: 0.8 },
  overcast: { h: -0.1, a: -0.3, rain: 0.15, wind: 0.2, daylight: 0.5 },
  fog: { h: -0.4, a: -0.6, rain: 0.1, wind: 0, daylight: 0.3 },
  drizzle: { h: -0.4, a: -0.2, rain: 0.55, wind: 0.3, daylight: 0.4 },
  storm: { h: -0.7, a: 0.8, rain: 0.9, wind: 0.9, daylight: 0.3 },
  starry: { h: 0.3, a: -0.7, rain: 0, wind: 0.05, daylight: 0 },
}

/** Resting pulse that maps to aSAM 0, and the bpm per unit. */
export const PULSE_MID_BPM = 66
export const PULSE_SPAN_BPM = 24
export const CAFFEINE_STEP = 0.1
export const CAFFEINE_MAX_BOOST = 0.3

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** Map an integer answer on [min, max] to −1…+1. */
export function scaleAnswer(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new Error('Answer must be a number.')
  const v = clamp(value, min, max)
  return ((v - min) / (max - min)) * 2 - 1
}

/** Hours slept → vitality 0–4. */
export function vitalityFromSleep(hours: number): number {
  if (hours <= 4) return 0
  if (hours >= 8) return 4
  return Math.round(hours) - 4
}

/** Open loops → control 1–5 (more loops, less control). */
export function controlFromLoops(loops: number): number {
  if (loops >= 15) return 1
  if (loops >= 7) return 2
  if (loops >= 3) return 3
  if (loops >= 1) return 4
  return 5
}

export function pulseBpm(heartbeats10s: number): number {
  return heartbeats10s * 6
}

/**
 * The person's breathing rate, breaths a minute: tapped on the breath tuner,
 * or counted on older check-ins; null when skipped.
 */
export function breathRate(answers: Pick<CheckInAnswers, 'breathTapBpm' | 'breaths30s'>): number | null {
  if (answers.breathTapBpm) return answers.breathTapBpm
  return answers.breaths30s ? breathBpm(answers.breaths30s) : null
}

/** Breaths a minute from a 30-second count. */
export function breathBpm(breaths30s: number): number {
  return breaths30s * 2
}

/** aSAM from a pulse: (bpm − 66) / 24, clamped. */
export function arousalFromPulse(bpm: number): number {
  return clamp((bpm - PULSE_MID_BPM) / PULSE_SPAN_BPM, -1, 1)
}

export function caffeineBoost(cups: number | undefined): number {
  if (!cups || cups <= 0) return 0
  return Math.min(CAFFEINE_MAX_BOOST, CAFFEINE_STEP * cups)
}

export function scaleFactors(answers: CheckInAnswers): ScaledFactors {
  const w = WEATHER_TABLE[answers.weather]
  const energy = answers.heartbeats10s ? arousalFromPulse(pulseBpm(answers.heartbeats10s)) : w.a
  return {
    h: w.h,
    aSAM: clamp(energy + caffeineBoost(answers.caffeine), -1, 1),
    ta: scaleAnswer(Math.min(4, answers.tight.length), 0, 4),
    ea: scaleAnswer(vitalityFromSleep(answers.sleepHours), 0, 4),
    d: scaleAnswer(controlFromLoops(answers.openLoops), 1, 5),
  }
}

export function startPoint(f: ScaledFactors): AffectPoint {
  const valence = f.h - 0.25 * Math.max(0, f.ta - f.ea)
  const arousal = 0.5 * f.aSAM + 0.25 * f.ta + 0.25 * f.ea
  return { valence: clamp(valence, -1, 1), arousal: clamp(arousal, -1, 1) }
}

export function quadrantOf(point: AffectPoint): Quadrant {
  if (point.valence >= 0) return point.arousal >= 0 ? 'excited' : 'calm'
  return point.arousal >= 0 ? 'tense' : 'fatigued'
}

/** The destination whose point lies nearest to a point picked on the map. */
export function nearestDestination(point: AffectPoint): DestinationId {
  let best: DestinationId = DESTINATION_IDS[0]
  let bestD = Infinity
  for (const id of DESTINATION_IDS) {
    const p = DESTINATIONS[id]
    const d = Math.hypot(p.valence - point.valence, p.arousal - point.arousal)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

/**
 * The same check-in, steered from a start and to a goal the person placed on
 * the map themself (Vibrate). The goal keeps its exact point; its name, breath
 * target and sound come from the nearest destination.
 */
export function withRoute(result: CheckInResult, start: AffectPoint, goal: AffectPoint): CheckInResult {
  return {
    ...result,
    start,
    startQuadrant: quadrantOf(start),
    destination: { id: nearestDestination(goal), point: goal },
  }
}

/**
 * Score a check-in. The tuner table's start.* and B.landscape lines
 * (src/wiring/tuners.ts) then shift the start point and pick B's landscape;
 * `answers.landscape` carries the result.
 */
export function scoreCheckIn(answers: CheckInAnswers, now: Date = new Date(), wiring: Wiring = WIRING): CheckInResult {
  const factors = scaleFactors(answers)
  const wired = wireCheckIn(answers, startPoint(factors), wiring)
  const start = wired.start
  return {
    answers: wired.landscape === answers.landscape ? answers : { ...answers, landscape: wired.landscape },
    factors,
    start,
    startQuadrant: quadrantOf(start),
    destination: { id: answers.destination, point: DESTINATIONS[answers.destination] },
    completedAt: now.toISOString(),
  }
}

/**
 * What a skipped tuner counts as: a middling, unremarkable answer.
 */
type OptionalAnswer =
  | 'heartbeats10s'
  | 'breaths30s'
  | 'breathTapBpm'
  | 'caffeine'
  | 'dreamsWeek'
  | 'covidDoses'
  | 'orgasmsWeek'

export const SKIP_DEFAULTS: Omit<CheckInAnswers, OptionalAnswer> = {
  weather: 'overcast',
  tight: [],
  sleepHours: 7,
  openLoops: 3,
  destination: 'calm',
  landscape: 'forest',
  minutes: 5,
  noise: 'murmur',
}

/** Fill every skipped required answer with its default; optional counts stay out when skipped. */
export function fillSkipped(draft: Partial<CheckInAnswers>): CheckInAnswers {
  const answers: CheckInAnswers = { ...SKIP_DEFAULTS }
  for (const key of Object.keys(SKIP_DEFAULTS) as (keyof typeof SKIP_DEFAULTS)[]) {
    if (draft[key] !== undefined) (answers as unknown as Record<string, unknown>)[key] = draft[key]
  }
  if (draft.heartbeats10s) answers.heartbeats10s = draft.heartbeats10s
  if (draft.breaths30s) answers.breaths30s = draft.breaths30s
  if (draft.breathTapBpm) answers.breathTapBpm = draft.breathTapBpm
  if (draft.caffeine !== undefined) answers.caffeine = draft.caffeine
  if (draft.dreamsWeek !== undefined) answers.dreamsWeek = draft.dreamsWeek
  if (draft.covidDoses !== undefined) answers.covidDoses = draft.covidDoses
  if (draft.orgasmsWeek !== undefined) answers.orgasmsWeek = draft.orgasmsWeek
  return answers
}
