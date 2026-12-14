/**
 * The Wood: a generative forest for the end of the performance. It starts
 * empty; each shower code typed in (or a random seed) drops a seed that grows
 * that person's plant, and every plant keeps growing at the same time.
 *
 * Pure (tested in Node): which codes are in the wood, each plant's shape,
 * seed, colours and spot, the median point the sound sits on, and saving.
 * woodScene.ts draws it; useWoodSound.ts plays it.
 *
 * - A code typed again plants a variation: the same family (form, colours,
 *   sound look) with a new seed, a sister plant, never a twin.
 * - At most WOOD_MAX plants. Only codes and times are saved, never answers.
 */

import type { AffectPoint } from '../../src/audio/tone'
import { INNER_WEATHERS, LANDSCAPES, quadrantOf, type InnerWeather, type Landscape, type Quadrant } from '../../src/checkin/scoring'
import { plantLookFrom, type PlantLook } from '../../src/forest/forest'
import { buildScapes, visualOptions } from '../../src/scape/personalize'
import { seedFrom } from '../../src/scape/random'
import type { GardenForm } from '../../src/trip/garden'
import { plantForm } from '../../src/trip/plantForm'
import { visualFromScape, type VisualParams } from '../../src/trip/visualMap'
import type { Scape } from '../../src/scape/scape'
import { decodeShowerCode, encodeShowerCode, normalizeCode, CODE_LENGTH, type ShowerSeed } from './showerCode'
import { showerCheckIn } from './showerTrip'

/** No more plants than this in one wood (Doc, 10 Dec 2026). */
export const WOOD_MAX = 100
/** Seconds a seed takes to fall before its plant starts. */
export const FALL_SECONDS = 2.5
/** Seconds from the seed landing to the full plant in flower. */
export const GROW_SECONDS = 90
/**
 * After flowering a plant never stops: it goes on growing, slower and slower
 * (Doc, 14 Dec 2026). Its size is × (1 + MORE_RATE · ln(1 + t / MORE_SECONDS))
 * t seconds after flowering: about +20 % in the first minute, ×1.4 after
 * 5 minutes, ×1.9 after half an hour, ×2.1 after an hour, and never more than
 * MORE_MAX (reached after about 2½ hours).
 */
export const MORE_RATE = 0.3
export const MORE_SECONDS = 90
export const MORE_MAX = 2.4

/** How much larger than at flowering a plant is, `afterSeconds` after flowering. The shader in woodScene.ts does the same sum. */
export function afterGrowth(afterSeconds: number): number {
  return Math.min(MORE_MAX, 1 + MORE_RATE * Math.log1p(Math.max(0, afterSeconds) / MORE_SECONDS))
}

/** Average distance between neighbouring plants (as in My forest). */
export const WOOD_SPACING = 1.1
/** Where the wood is kept between reloads. */
export const WOOD_STORAGE_KEY = 'pv.wood'

/** One planting: what is saved. */
export interface WoodEntry {
  /** Normalized code, 6 characters. */
  code: string
  /** When it was planted (ms since 1970). */
  at: number
}

export interface Wood {
  entries: WoodEntry[]
}

export interface WoodPlant {
  code: string
  /** Order in the wood: 0 stands in the middle. */
  index: number
  /** How many times this code was planted before (0 = the first). */
  variation: number
  at: number
  x: number
  z: number
  point: AffectPoint
  weather: InnerWeather
  landscape: Landscape
  form: GardenForm
  seed: number
  look: PlantLook
  quadrant: Quadrant
  /** The landscape's colour tokens (leaves, petals). */
  palette: [string, string]
  stars: boolean
}

export type PlantError = 'incomplete' | 'mistyped' | 'full'

export const emptyWood = (): Wood => ({ entries: [] })

/** Golden angle: neighbours on the spiral never line up in rows. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/** Where the i-th plant stands: a sunflower spiral from the middle out (as My forest). */
export function woodSpot(i: number, spacing = WOOD_SPACING): { x: number; z: number } {
  const r = spacing * Math.sqrt(i + 0.35)
  const a = i * GOLDEN
  return { x: Math.cos(a) * r, z: Math.sin(a) * r }
}

/** The ground's radius for `count` plants. */
export const woodRadius = (count: number, spacing = WOOD_SPACING) => spacing * Math.sqrt(Math.max(1, count) + 0.35)

/** Plant a typed code (any case, with or without the dash). */
export function plantCode(wood: Wood, raw: string, now: number): { wood: Wood } | { error: PlantError } {
  const code = normalizeCode(raw)
  if (code.length < CODE_LENGTH) return { error: 'incomplete' }
  if (!decodeShowerCode(code)) return { error: 'mistyped' }
  if (wood.entries.length >= WOOD_MAX) return { error: 'full' }
  return { wood: { entries: [...wood.entries, { code, at: now }] } }
}

/** A random vibration, as a valid code: any point, weather, landscape and seed. */
export function randomCode(random: () => number = Math.random): string {
  const pick = <T,>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))]
  const step = () => Math.round((random() * 2 - 1) * 10) / 10
  const s: ShowerSeed = {
    point: { valence: step(), arousal: step() },
    weather: pick(INNER_WEATHERS),
    landscape: pick(LANDSCAPES),
    seed: Math.floor(random() * 1024),
  }
  return encodeShowerCode(s)
}

/** A code's plant, its n-th planting. Null for a code that no longer decodes. */
export function plantOf(entry: WoodEntry, index: number, variation: number): WoodPlant | null {
  const s = decodeShowerCode(entry.code)
  if (!s) return null
  const result = showerCheckIn(s)
  const look = visualOptions(result, null)
  const spot = woodSpot(index)
  // The first planting keeps the code's own plant; each repeat is a sister.
  const seed = variation === 0 ? look.seed : seedFrom(`${entry.code}#${variation}`)
  return {
    code: entry.code,
    index,
    variation,
    at: entry.at,
    x: spot.x,
    z: spot.z,
    point: s.point,
    weather: s.weather,
    landscape: s.landscape,
    // The app's own plant variety (growth type, flowers, colours), varied by the seed.
    form: plantForm(result, null, seed),
    seed,
    look: plantLookFrom(visualFromScape(buildScapes(result, null).b)),
    quadrant: quadrantOf(s.point),
    palette: look.palette,
    stars: look.stars,
  }
}

/** Every plant in the wood, in planting order. */
export function woodPlants(wood: Wood): WoodPlant[] {
  const seen = new Map<string, number>()
  const out: WoodPlant[] = []
  for (const e of wood.entries) {
    const n = seen.get(e.code) ?? 0
    seen.set(e.code, n + 1)
    const p = plantOf(e, out.length, n)
    if (p) out.push(p)
  }
  return out
}

/** How far a plant has grown, 0 (seed landed) … 1 (in flower); negative while the seed falls. */
export function progressOf(at: number, now: number, growSeconds = GROW_SECONDS): number {
  const t = (now - at) / 1000 - FALL_SECONDS
  if (t < 0) return t / FALL_SECONDS
  return Math.min(1, t / growSeconds)
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function commonest<T>(values: T[]): T {
  const counts = new Map<T, number>()
  let best = values[0]
  let bestN = 0
  // Ties go to the most recent, so the newest seed can tip the balance.
  for (const v of values) {
    const n = (counts.get(v) ?? 0) + 1
    counts.set(v, n)
    if (n >= bestN) {
      best = v
      bestN = n
    }
  }
  return best
}

/**
 * The vibration the wood's sound sits on: the median valence and the median
 * arousal of every plant (each axis on its own), and the commonest weather
 * and landscape. Null for an empty wood (the wood is silent then).
 */
export function woodVibration(plants: Pick<WoodPlant, 'point' | 'weather' | 'landscape'>[]): ShowerSeed | null {
  if (plants.length === 0) return null
  return {
    point: {
      valence: median(plants.map((p) => p.point.valence)),
      arousal: median(plants.map((p) => p.point.arousal)),
    },
    weather: commonest(plants.map((p) => p.weather)),
    landscape: commonest(plants.map((p) => p.landscape)),
    seed: 1,
  }
}

/** The scape the wood plays for a vibration: the Shower's sound at that point. */
export function woodScape(v: ShowerSeed): Scape {
  return buildScapes(showerCheckIn(v), null).b
}

/**
 * The wood's wind, light and particles for a vibration: the same picture the
 * app's Garden shows for that sound (src/wiring/picture.ts), so what you see
 * is what plays. Null for an empty wood.
 */
export function woodLook(v: ShowerSeed | null): VisualParams | null {
  return v ? visualFromScape(woodScape(v)) : null
}

/** The saved form: only codes and times. */
export function serializeWood(wood: Wood): string {
  return JSON.stringify({ v: 1, entries: wood.entries })
}

/** A saved wood, or an empty one for anything unreadable. Bad entries are dropped. */
export function parseWood(text: string | null): Wood {
  if (!text) return emptyWood()
  try {
    const data = JSON.parse(text) as { entries?: unknown }
    if (!Array.isArray(data.entries)) return emptyWood()
    const entries: WoodEntry[] = []
    for (const e of data.entries) {
      if (!e || typeof e !== 'object') continue
      const { code, at } = e as { code?: unknown; at?: unknown }
      if (typeof code !== 'string' || typeof at !== 'number' || !Number.isFinite(at)) continue
      const c = normalizeCode(code)
      if (!decodeShowerCode(c)) continue
      entries.push({ code: c, at })
      if (entries.length >= WOOD_MAX) break
    }
    return { entries }
  } catch {
    return emptyWood()
  }
}

export function loadWood(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Wood {
  try {
    return parseWood(storage?.getItem(WOOD_STORAGE_KEY) ?? null)
  } catch {
    return emptyWood()
  }
}

export function saveWood(wood: Wood, storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage) {
  try {
    if (wood.entries.length === 0) storage?.removeItem(WOOD_STORAGE_KEY)
    else storage?.setItem(WOOD_STORAGE_KEY, serializeWood(wood))
  } catch {
    // Private mode or full storage: the wood still runs, it just is not kept.
  }
}
