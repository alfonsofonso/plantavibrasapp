/**
 * The globe of woods: every saved performance's wood, pinned where it was
 * saved (Doc, 14 Dec 2026). Zoom in on a pin and you are in that wood.
 *
 * Pure (tested in Node): the land dots, lat/lon on the sphere, the gallery's
 * pins from saved files, and which pin the camera is looking at.
 * globeScene.ts draws it; GlobeScreen.tsx is the page.
 *
 * Adding a wood to the globe: put its Save file (bosc-….json) in
 * performance/src/woods/. Files without a location are left off the globe.
 */

import { LAND_MASK, LAND_MASK_PER_DEGREE } from './landMask'
import type { WoodRecord } from './woodRecord'

export type Vec3 = [number, number, number]

const RAD = Math.PI / 180

/**
 * A point on a sphere of radius r. y is north; lon 0 faces +z, lon 90° E faces +x,
 * so a camera on +z looks at Greenwich.
 */
export function latLonToVec3(lat: number, lon: number, r = 1): Vec3 {
  const phi = lat * RAD
  const lambda = lon * RAD
  return [r * Math.cos(phi) * Math.sin(lambda), r * Math.sin(phi), r * Math.cos(phi) * Math.cos(lambda)]
}

/** Back from a point on the sphere (any radius) to latitude and longitude, degrees. */
export function vec3ToLatLon([x, y, z]: Vec3): { lat: number; lon: number } {
  const r = Math.hypot(x, y, z) || 1
  return { lat: Math.asin(Math.max(-1, Math.min(1, y / r))) / RAD, lon: Math.atan2(x, z) / RAD }
}

let mask: Uint8Array | null = null
function maskBits(): Uint8Array {
  if (!mask) {
    const bin = atob(LAND_MASK)
    mask = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) mask[i] = bin.charCodeAt(i)
  }
  return mask
}

/** Is there land at this latitude and longitude (half-degree cells)? */
export function isLand(lat: number, lon: number): boolean {
  const per = LAND_MASK_PER_DEGREE
  const w = 360 * per
  const h = 180 * per
  const row = Math.min(h - 1, Math.max(0, Math.floor((90 - lat) * per)))
  const lonWrapped = ((((lon + 180) % 360) + 360) % 360)
  const col = Math.min(w - 1, Math.floor(lonWrapped * per))
  const i = row * w + col
  return (maskBits()[i >> 3] & (1 << (i & 7))) !== 0
}

/**
 * Evenly spread points over the whole sphere (a Fibonacci lattice), keeping
 * those on land: the globe is drawn in dots, like the app's particles.
 * `count` is for the whole sphere; about 29 % of them fall on land.
 */
export function landDots(count: number): Vec3[] {
  const dots: Vec3[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count
    const ring = Math.sqrt(1 - y * y)
    const theta = golden * i
    const p: Vec3 = [ring * Math.sin(theta), y, ring * Math.cos(theta)]
    const { lat, lon } = vec3ToLatLon(p)
    if (isLand(lat, lon)) dots.push(p)
  }
  return dots
}

/** Places marked on the globe with a vivid green dot, no wood (yet). Doc, 14 Dec 2026: the Salento peninsula. */
export const MARKS: { name: string; lat: number; lon: number }[] = [{ name: 'Salento', lat: 40.15, lon: 18.2 }]

/** One wood on the globe. */
export interface GlobePin {
  /** From the file name, stable: `bosc-plantamonica-2026-12-11-2015`. */
  id: string
  name: string
  lat: number
  lon: number
  count: number
  /** As saved: `2026-12-11 20:15:00`, the place's own clock. */
  savedAtLocal: string
  savedAt: string
  /** The Save file itself, for Load's readRecord. */
  record: WoodRecord
}

/** A saved file as a pin, or null when it is not a wood or has no place. */
export function pinOf(id: string, data: unknown): GlobePin | null {
  if (!data || typeof data !== 'object') return null
  const r = data as Partial<WoodRecord>
  if (r.kind !== 'plantavibras-wood' || !Array.isArray(r.entries) || r.entries.length === 0) return null
  const loc = r.location
  if (!loc || !Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) return null
  if (Math.abs(loc.latitude) > 90 || Math.abs(loc.longitude) > 180) return null
  return {
    id,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : id,
    lat: loc.latitude,
    lon: loc.longitude,
    count: r.entries.length,
    savedAtLocal: typeof r.savedAtLocal === 'string' ? r.savedAtLocal : '',
    savedAt: typeof r.savedAt === 'string' ? r.savedAt : '',
    record: r as WoodRecord,
  }
}

/** Every file in a glob of saved woods (path → module) as pins, oldest first. */
export function pinsOf(files: Record<string, unknown>): GlobePin[] {
  const pins: GlobePin[] = []
  for (const [path, mod] of Object.entries(files)) {
    const id = path.replace(/^.*\//, '').replace(/\.json$/i, '')
    const data = mod && typeof mod === 'object' && 'default' in mod ? (mod as { default: unknown }).default : mod
    const pin = pinOf(id, data)
    if (pin) pins.push(pin)
  }
  return pins.sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id))
}

/** Angle in degrees between two directions from the globe's centre. */
export function angleBetween(a: Vec3, b: Vec3): number {
  const la = Math.hypot(...a) || 1
  const lb = Math.hypot(...b) || 1
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)
  return Math.acos(Math.max(-1, Math.min(1, dot))) / RAD
}

/** The pin nearest to where the camera looks (its direction from the centre), within `maxDegrees`. */
export function pinInView<P extends { lat: number; lon: number }>(camera: Vec3, pins: P[], maxDegrees: number): P | null {
  let best: P | null = null
  let bestAngle = maxDegrees
  for (const p of pins) {
    const a = angleBetween(camera, latLonToVec3(p.lat, p.lon))
    if (a <= bestAngle) {
      best = p
      bestAngle = a
    }
  }
  return best
}

/** `11 Dec 2026 · 20:15` style, from the saved local stamp, without the browser's time zone. */
export function pinDate(savedAtLocal: string, months: readonly string[]): string {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(savedAtLocal)
  if (!m) return ''
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? m[2]} ${m[1]} · ${m[4]}:${m[5]}`
}

/** `41.3767° N · 2.1772° E` */
export function pinPlace(lat: number, lon: number): string {
  const f = (v: number) => Math.abs(v).toFixed(4)
  return `${f(lat)}° ${lat >= 0 ? 'N' : 'S'} · ${f(lon)}° ${lon >= 0 ? 'E' : 'W'}`
}
