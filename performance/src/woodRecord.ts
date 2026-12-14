/**
 * A performance's wood as a file: Save writes it when the show ends, Load
 * brings it back (Doc, 14 Dec 2026).
 *
 * The file is plain JSON, readable by people and other programs:
 * - `plants`: every plant in the order it was planted, with its code, when
 *   (clock time and seconds from the first seed), where it stands (x, z on
 *   the ground, the same units as the scene; 0, 0 is the middle) and the
 *   vibration it carries (valence, arousal, weather, landscape).
 * - `vibration`: the median the wood's sound ended on.
 * - `entries`: codes and times only, which is all the wood needs to grow the
 *   same plants again (positions and shapes follow from the order and code).
 *
 * Loading keeps the timing: the wood comes back as it was at the moment it
 * was saved (the last plant as old as it was then), and goes on growing.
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

export interface WoodRecord {
  kind: typeof RECORD_KIND
  v: typeof RECORD_VERSION
  savedAt: string
  savedAtMs: number
  startedAt: string | null
  /** Seconds from the first seed to the save. */
  durationSeconds: number
  count: number
  vibration: { valence: number; arousal: number; weather: string; landscape: string } | null
  plants: WoodRecordPlant[]
  entries: Wood['entries']
}

const round = (v: number, digits = 3) => Math.round(v * 10 ** digits) / 10 ** digits

/** The record of a wood, saved at `now` (ms). */
export function woodRecord(wood: Wood, now: number): WoodRecord {
  const plants = woodPlants(wood)
  const start = plants.length > 0 ? plants[0].at : null
  const v = woodVibration(plants)
  return {
    kind: RECORD_KIND,
    v: RECORD_VERSION,
    savedAt: new Date(now).toISOString(),
    savedAtMs: now,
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

/** `bosc-2026-12-14-2130.json`, in local time. */
export function recordFileName(now: number): string {
  const d = new Date(now)
  const two = (n: number) => String(n).padStart(2, '0')
  return `bosc-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`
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
