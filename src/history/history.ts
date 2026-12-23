/**
 * The person's own history: every check-in, the trips taken from it and, when
 * they answered the re-check, how they felt after. Kept on this device only
 * (localStorage, Android backup off) so they can look back over it; never
 * sent anywhere. They can delete one entry or everything.
 *
 * Only raw answers and times are stored; results are re-scored on load, so
 * scoring changes apply to old answers too. Pure: storage is injected.
 */

import { parseTripShape, type TripShape } from '../trip/tripShape'
import type { AffectPoint } from '../audio/tone'
import { isAffectPoint, legacyAfterPoint, tripEfficiency, type TripEfficiency } from '../checkin/recheck'
import {
  BODY_SPOTS,
  CAFFEINE_MAX,
  COVID_DOSES_MAX,
  DREAMS_WEEK_MAX,
  ORGASMS_WEEK_MAX,
  DESTINATION_IDS,
  INNER_WEATHERS,
  LANDSCAPES,
  NOISES,
  OPEN_LOOPS_MAX,
  SESSION_MINUTE_CHOICES,
  SLEEP_HOURS_MAX,
  scoreCheckIn,
  type CheckInAnswers,
  type CheckInResult,
} from '../checkin/scoring'
import { TAP_PLAUSIBLE_BPM } from '../breath/pacer'

export const HISTORY_KEY = 'pv.history'
/**
 * Bump when the stored shape changes. 2 = questions v2 (3 Dec 2026); v1
 * answers (mood/energy scales) cannot be re-scored and are dropped.
 */
export const HISTORY_VERSION = 2
/** Oldest entries drop off beyond this, to keep storage small. */
export const HISTORY_MAX_ENTRIES = 200

export interface TripRecord {
  /** ISO time the trip arrived. */
  at: string
  /** Where the person placed themself on the feeling map after the trip, if they did. */
  after?: AffectPoint
  /** The trip's own start and goal, when they differ from the check-in's (picked on the map for Vibrate). */
  start?: AffectPoint
  goal?: AffectPoint
  /** The plant this trip grew (My forest). Older trips have none and are rebuilt from the answers. */
  plant?: PlantRecord
}

/**
 * What the Garden needs to redraw a trip's plant fully grown. The shape comes
 * from the check-in's landscape; these are the seed and the sound's garden
 * values at the end of the trip (src/wiring/picture.ts).
 */
export interface PlantRecord {
  seed: number
  branching: number
  open: number
  bloom: number
  leafSize: number
  /** What the trip was (route, length, breath; played share and notes), since 9 Dec 2026. */
  shape?: TripShape
}

export interface HistoryEntry {
  /** The check-in's completion time; unique per entry. */
  id: string
  answers: CheckInAnswers
  trips: TripRecord[]
}

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function intIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime())
}

const optionalInt = (value: unknown, min: number, max: number) => value === undefined || intIn(value, min, max)
const oneOf = (list: readonly unknown[], value: unknown) => list.includes(value)
const LEGACY_SESSION_MINUTES = [10, 20, 40] as const

export function isAnswers(a: unknown): a is CheckInAnswers {
  if (!a || typeof a !== 'object') return false
  const r = a as Record<string, unknown>
  return (
    oneOf(INNER_WEATHERS, r.weather) &&
    Array.isArray(r.tight) &&
    r.tight.every((s) => oneOf(BODY_SPOTS, s)) &&
    new Set(r.tight).size === r.tight.length &&
    intIn(r.sleepHours, 0, SLEEP_HOURS_MAX) &&
    intIn(r.openLoops, 0, OPEN_LOOPS_MAX) &&
    oneOf(DESTINATION_IDS, r.destination) &&
    oneOf(LANDSCAPES, r.landscape) &&
    (oneOf(SESSION_MINUTE_CHOICES, r.minutes) || oneOf(LEGACY_SESSION_MINUTES, r.minutes)) &&
    oneOf(NOISES, r.noise) &&
    optionalInt(r.heartbeats10s, 1, 40) &&
    optionalInt(r.breaths30s, 1, 30) &&
    (r.breathTapBpm === undefined ||
      (typeof r.breathTapBpm === 'number' && r.breathTapBpm >= TAP_PLAUSIBLE_BPM.min && r.breathTapBpm <= TAP_PLAUSIBLE_BPM.max)) &&
    optionalInt(r.caffeine, 0, CAFFEINE_MAX) &&
    optionalInt(r.dreamsWeek, 0, DREAMS_WEEK_MAX) &&
    optionalInt(r.covidDoses, 0, COVID_DOSES_MAX) &&
    optionalInt(r.orgasmsWeek, 0, ORGASMS_WEEK_MAX)
  )
}

function parseTrip(t: unknown): TripRecord | null {
  if (!t || typeof t !== 'object') return null
  const r = t as Record<string, unknown>
  if (!isTime(r.at)) return null
  const trip: TripRecord = { at: r.at }
  if (isAffectPoint(r.after)) trip.after = point(r.after)
  else {
    const legacy = legacyAfterPoint(r.after)
    if (legacy) trip.after = legacy
  }
  if (isAffectPoint(r.start) && isAffectPoint(r.goal)) {
    trip.start = point(r.start)
    trip.goal = point(r.goal)
  }
  const plant = parsePlant(r.plant)
  if (plant) trip.plant = plant
  return trip
}

const finiteIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

/** A stored plant, or null when it is missing or malformed (the trip then rebuilds it). */
export function parsePlant(p: unknown): PlantRecord | null {
  if (!p || typeof p !== 'object') return null
  const r = p as Record<string, unknown>
  if (!(typeof r.seed === 'number' && Number.isInteger(r.seed))) return null
  if (!finiteIn(r.branching, 0, 1) || !finiteIn(r.open, 0, 3) || !finiteIn(r.bloom, 0, 3) || !finiteIn(r.leafSize, 0, 5)) return null
  const plant: PlantRecord = { seed: r.seed, branching: r.branching, open: r.open, bloom: r.bloom, leafSize: r.leafSize }
  const shape = parseTripShape(r.shape)
  if (shape) plant.shape = shape
  return plant
}

const point = (p: AffectPoint): AffectPoint => ({ valence: p.valence, arousal: p.arousal })

function parseEntry(e: unknown): HistoryEntry | null {
  if (!e || typeof e !== 'object') return null
  const r = e as Record<string, unknown>
  if (!isTime(r.id) || !isAnswers(r.answers)) return null
  const trips = Array.isArray(r.trips) ? r.trips.map(parseTrip).filter((t): t is TripRecord => t !== null) : []
  // No longer kept: the recurring-dream text (asked briefly on 4 Dec 2026) and
  // the listening answer (headphones / speaker / chest, removed 9 Dec 2026).
  const { recurringDream: _dropped, listening: _listening, ...answers } = r.answers as CheckInAnswers & {
    recurringDream?: unknown
    listening?: unknown
  }
  return { id: r.id, answers, trips }
}

/** Newest first. Bad entries are skipped, not fatal. */
export function loadHistory(store: KeyValueStore | null = browserStore()): HistoryEntry[] {
  try {
    const raw = store?.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { version?: unknown; entries?: unknown }
    if (parsed.version !== HISTORY_VERSION || !Array.isArray(parsed.entries)) return []
    return parsed.entries
      .map(parseEntry)
      .filter((e): e is HistoryEntry => e !== null)
      .sort((a, b) => b.id.localeCompare(a.id))
  } catch {
    return []
  }
}

function save(entries: HistoryEntry[], store: KeyValueStore | null): HistoryEntry[] {
  const kept = entries.slice(0, HISTORY_MAX_ENTRIES)
  try {
    store?.setItem(HISTORY_KEY, JSON.stringify({ version: HISTORY_VERSION, entries: kept }))
  } catch {
    // Storage full or blocked: the history shown still updates this session.
  }
  return kept
}

/** The entry re-scored as a check-in result (for the trip). */
export function resultOf(entry: HistoryEntry): CheckInResult {
  return scoreCheckIn(entry.answers, new Date(entry.id))
}

export function addCheckIn(
  entries: HistoryEntry[],
  result: CheckInResult,
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  const entry: HistoryEntry = { id: result.completedAt, answers: result.answers, trips: [] }
  return save([entry, ...entries.filter((e) => e.id !== entry.id)], store)
}

/**
 * A trip from this check-in arrived; `route` when it was steered from points
 * picked on the map; `plant` is the plant it grew, for My forest.
 */
export function addTrip(
  entries: HistoryEntry[],
  id: string,
  at: Date = new Date(),
  store: KeyValueStore | null = browserStore(),
  route?: { start: AffectPoint; goal: AffectPoint },
  plant?: PlantRecord,
): HistoryEntry[] {
  const trip: TripRecord = { at: at.toISOString() }
  if (route) {
    trip.start = point(route.start)
    trip.goal = point(route.goal)
  }
  if (plant) {
    const ok = parsePlant(plant)
    if (ok) trip.plant = ok
  }
  return save(
    entries.map((e) => (e.id === id ? { ...e, trips: [...e.trips, trip] } : e)),
    store,
  )
}

/** The trip length picked for this check-in (chosen before each trip, not in Tune). */
export function setEntryMinutes(
  entries: HistoryEntry[],
  id: string,
  minutes: CheckInAnswers['minutes'],
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  return save(
    entries.map((e) => (e.id === id ? { ...e, answers: { ...e.answers, minutes } } : e)),
    store,
  )
}

/** Where the person was after this check-in's latest trip. */
export function setLastTripAfter(
  entries: HistoryEntry[],
  id: string,
  after: AffectPoint,
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  return save(
    entries.map((e) => {
      if (e.id !== id || e.trips.length === 0) return e
      const trips = e.trips.slice()
      trips[trips.length - 1] = { ...trips[trips.length - 1], after: { valence: after.valence, arousal: after.arousal } }
      return { ...e, trips }
    }),
    store,
  )
}

export function deleteEntry(
  entries: HistoryEntry[],
  id: string,
  store: KeyValueStore | null = browserStore(),
): HistoryEntry[] {
  return save(
    entries.filter((e) => e.id !== id),
    store,
  )
}

export function clearHistory(store: KeyValueStore | null = browserStore()): HistoryEntry[] {
  try {
    store?.removeItem(HISTORY_KEY)
  } catch {
    // Nothing more to do.
  }
  return []
}

export interface MoodChange {
  /** ISO time of the trip. */
  at: string
  /** The check-in's point, the goal it steered toward, and where the person landed. */
  start: AffectPoint
  goal: AffectPoint
  after: AffectPoint
  efficiency: TripEfficiency
}

/** Every trip with a re-check, oldest first: what the trend chart draws. */
export function moodChanges(entries: HistoryEntry[]): MoodChange[] {
  const out: MoodChange[] = []
  for (const e of entries) {
    const trips = e.trips.filter((t) => t.after)
    if (trips.length === 0) continue
    const r = resultOf(e)
    for (const t of trips) {
      const after = t.after as AffectPoint
      const start = t.start ?? r.start
      const goal = t.goal ?? r.destination.point
      out.push({
        at: t.at,
        start,
        goal,
        after,
        efficiency: tripEfficiency(start, goal, after),
      })
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}

export interface HeatPoints {
  /** Every check-in's start, and every start picked on the map. */
  start: AffectPoint[]
  /** Every check-in's goal, and every goal picked on the map. */
  goal: AffectPoint[]
  /** Every re-check: where the person landed after a trip. */
  after: AffectPoint[]
}

/** The points behind the History heatmaps. */
export function heatPoints(entries: HistoryEntry[]): HeatPoints {
  const out: HeatPoints = { start: [], goal: [], after: [] }
  for (const e of entries) {
    const r = resultOf(e)
    out.start.push(r.start)
    out.goal.push(r.destination.point)
    for (const t of e.trips) {
      if (t.start) out.start.push(t.start)
      if (t.goal) out.goal.push(t.goal)
      if (t.after) out.after.push(t.after)
    }
  }
  return out
}
