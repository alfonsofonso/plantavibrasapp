/**
 * A performance's wood as a file: Save writes it when the show ends, Load
 * brings it back (Doc, 14 Dec 2026).
 *
 * The file is plain JSON, readable by people and other programs:
 * - `plants`: every plant in the order it was planted, with its code, when
 *   (clock time and seconds from the first seed), where it stands (x, z on
 *   the ground, the same units as the scene; 0, 0 is the middle) and the
 *   vibration it carries (valence, arousal, weather, landscape).
 * - `name`: what the performer called it when saving (asked at every save).
 * - `savedAt` / `savedAtLocal`: when it was saved (UTC and the device's local time).
 * - `location`: where it was saved (the device's geolocation, asked with the
 *   browser's permission), or null with `locationNote` saying why.
 * - `vibration`: the median the wood's sound ended on.
 * - `entries`: codes and times only, which is all the wood needs to grow the
 *   same plants again (positions and shapes follow from the order and code).
 *
 * Loading replays the performance (Doc, 14 Dec 2026): the ground starts
 * empty and the saved codes fall again one by one, in the saved order, every
 * REPLAY_MIN_MS…REPLAY_MAX_MS (random), each seed falling and growing as live.
 * readRecord still gives the wood as it was when saved (times shifted to
 * now), for the order and for anything that wants it grown at once.
 */

import { parseWood, woodPlants, woodVibration, type Wood } from './wood'

export const RECORD_KIND = 'plantavibras-wood'
export const RECORD_VERSION = 1

export interface WoodRecordPlant {
  /** 1 = the first seed. */
  order: number
  code: string
  /** 0 the first time this code was planted, 1 the next, … */
  variation: number
  plantedAt: string
  /** Seconds after the first seed. */
  secondsFromStart: number
  x: number
  z: number
  valence: number
  arousal: number
  quadrant: string
  weather: string
  landscape: string
}

/** Where the wood was saved. */
export interface WoodLocation {
  latitude: number
  longitude: number
  /** The device's own estimate, metres. */
  accuracyMeters: number | null
}

/** Why a record has no location. */
export type LocationNote = 'denied' | 'unavailable' | 'timeout' | 'unsupported'

export interface WoodRecordInfo {
  name?: string
  location?: WoodLocation | null
  locationNote?: LocationNote | null
  /** The device's time zone, e.g. Europe/Madrid. */
  timeZone?: string
}

export interface WoodRecord {
  kind: typeof RECORD_KIND
  v: typeof RECORD_VERSION
  name: string
  savedAt: string
  /** The save time on the device's clock, e.g. 2026-12-14 21:30:05. */
  savedAtLocal: string
  timeZone: string | null
  savedAtMs: number
  location: WoodLocation | null
  locationNote: LocationNote | null
  startedAt: string | null
  /** Seconds from the first seed to the save. */
  durationSeconds: number
  count: number
  vibration: { valence: number; arousal: number; weather: string; landscape: string } | null
  plants: WoodRecordPlant[]
  entries: Wood['entries']
}

const round = (v: number, digits = 3) => Math.round(v * 10 ** digits) / 10 ** digits

const two = (n: number) => String(n).padStart(2, '0')

/** `2026-12-14 21:30:05`, in the device's local time. */
export function localStamp(now: number): string {
  const d = new Date(now)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

/** The name a save suggests: `Bosc 2026-12-14 21:30`. */
export function defaultName(now: number): string {
  return `Bosc ${localStamp(now).slice(0, 16)}`
}

/** The record of a wood, saved at `now` (ms), with its name and where it was saved. */
export function woodRecord(wood: Wood, now: number, info: WoodRecordInfo = {}): WoodRecord {
  const plants = woodPlants(wood)
  const start = plants.length > 0 ? plants[0].at : null
  const v = woodVibration(plants)
  return {
    kind: RECORD_KIND,
    v: RECORD_VERSION,
    name: info.name?.trim() || defaultName(now),
    savedAt: new Date(now).toISOString(),
    savedAtLocal: localStamp(now),
    timeZone: info.timeZone ?? null,
    savedAtMs: now,
    location: info.location
      ? {
          latitude: round(info.location.latitude, 6),
          longitude: round(info.location.longitude, 6),
          accuracyMeters: info.location.accuracyMeters === null ? null : Math.round(info.location.accuracyMeters),
        }
      : null,
    locationNote: info.location ? null : (info.locationNote ?? null),
    startedAt: start === null ? null : new Date(start).toISOString(),
    durationSeconds: start === null ? 0 : round((now - start) / 1000, 1),
    count: plants.length,
    vibration: v
      ? { valence: round(v.point.valence), arousal: round(v.point.arousal), weather: v.weather, landscape: v.landscape }
      : null,
    plants: plants.map((p) => ({
      order: p.index + 1,
      code: p.code,
      variation: p.variation,
      plantedAt: new Date(p.at).toISOString(),
      secondsFromStart: round((p.at - (start ?? p.at)) / 1000, 1),
      x: round(p.x),
      z: round(p.z),
      valence: round(p.point.valence),
      arousal: round(p.point.arousal),
      quadrant: p.quadrant,
      weather: p.weather,
      landscape: p.landscape,
    })),
    entries: wood.entries.map((e) => ({ ...e })),
  }
}

/** The file's text: indented, so it reads well. */
export function recordText(record: WoodRecord): string {
  return JSON.stringify(record, null, 2) + '\n'
}

/** A name as a safe piece of a file name: `Festa Major!` → `festa-major`. */
function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/** `bosc-festa-major-2026-12-14-2130.json` (`bosc-2026-12-14-2130.json` without a name), in local time. */
export function recordFileName(now: number, name = ''): string {
  const d = new Date(now)
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`
  // The suggested name is only the date again: leave it out.
  const s = name.trim() === defaultName(now) ? '' : slug(name).replace(/^bosc(-|$)/, '')
  return `bosc-${s ? `${s}-` : ''}${stamp}.json`
}

/**
 * A saved file back as a wood, timed as it was when saved and loaded at `now`.
 * Takes a Save file, or the wood's own stored form. Unknown or broken plants
 * are dropped; a file with none left is an error.
 */
export function readRecord(text: string, now: number): { wood: Wood } | { error: 'unreadable' | 'empty' } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { error: 'unreadable' }
  }
  if (!data || typeof data !== 'object' || !Array.isArray((data as { entries?: unknown }).entries)) return { error: 'unreadable' }
  const wood = parseWood(text)
  if (wood.entries.length === 0) return { error: 'empty' }
  // Planting order is the file's order (it sets where each plant stands); the times only age them.
  const lastAt = Math.max(...wood.entries.map((e) => e.at))
  const savedAtMs = (data as { savedAtMs?: unknown }).savedAtMs
  const savedAt = typeof savedAtMs === 'number' && Number.isFinite(savedAtMs) ? Math.max(savedAtMs, lastAt) : lastAt
  const shift = now - savedAt
  return { wood: { entries: wood.entries.map((e) => ({ code: e.code, at: e.at + shift })) } }
}

/** Seconds between replayed seeds: random in this range (Doc: 3–10 s). */
export const REPLAY_MIN_MS = 3000
export const REPLAY_MAX_MS = 10000

/** The wait before the next replayed seed. */
export function replayGap(random: () => number = Math.random): number {
  return Math.round(REPLAY_MIN_MS + random() * (REPLAY_MAX_MS - REPLAY_MIN_MS))
}

/** The codes to replay, in planting order. */
export function replayCodes(wood: Wood): string[] {
  return wood.entries.map((e) => e.code)
}
