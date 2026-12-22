/**
 * Sound → picture. Every visual element takes its colour, speed and shape
 * from the parameters lalluvia's engine uses, so what you see is what plays.
 * The numbers live in src/wiring/picture.ts.
 * Pure functions: tested in Node; the canvas only draws what these return.
 *
 * Safety (design system + spec): nothing flashes faster than 3 per second.
 * New planets and lines are rate-limited to MAX_EVENTS_PER_SECOND, appear
 * with a ≥ 400 ms fade, and the audio beat never drives a visual pulse.
 */

import type { NoteEvent } from '../audio/layers/ombakLayer'
import type { Scape } from '../scape/scape'
import { pictureFromScape } from '../wiring/apply'
import { PICTURE } from '../wiring/picture'
import type { VisualParams } from '../wiring/visuals'

export type { VisualParams } from '../wiring/visuals'

export const MAX_EVENTS_PER_SECOND = 3
export const MIN_FADE_IN_SECONDS = 0.4

/**
 * Sound → picture: every trip animation value comes from the table in
 * src/wiring/picture.ts (the sound expert's file), clamped to the safe ranges
 * in src/wiring/visuals.ts.
 */
function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

export function visualFromScape(s: Scape): VisualParams {
  return pictureFromScape(s, PICTURE)
}

export interface PlanetSpec {
  /** Direction from the centre: the pitch-class wheel (same note, same way). */
  angle: number
  /** 0 dark … 1 light: low notes deep, high notes bright. */
  lightness: number
  startSize: number
  endSize: number
  travelSeconds: number
  fadeInSeconds: number
  /** Which colour: the start quadrant (a) or the destination (b). */
  layer: 'a' | 'b'
  /** Peak opacity: louder notes and louder layers are brighter. */
  alpha: number
}

export function planetFromNote(e: NoteEvent, v: VisualParams): PlanetSpec {
  const range = Math.max(1, e.high - e.low)
  const height = clamp((e.midi - e.low) / range, 0, 1)
  return {
    angle: ((((e.midi % 12) + 12) % 12) / 12) * Math.PI * 2 - Math.PI / 2,
    lightness: 0.35 + 0.5 * height,
    startSize: v.planetEndSize * 0.08,
    // Lower notes grow bigger, like heavier planets.
    endSize: v.planetEndSize * (1.4 - 0.8 * height) * (0.6 + 0.4 * e.velocity),
    travelSeconds: v.planetTravelSeconds,
    fadeInSeconds: Math.max(MIN_FADE_IN_SECONDS, Math.min(2, e.seconds * 0.25)),
    layer: e.layer,
    alpha: clamp(0.35 + 0.65 * e.velocity * e.gain, 0.2, 1),
  }
}

/** x position (0…1) of a note's locator line: low notes left, high right. */
export function lineX(e: NoteEvent): number {
  const range = Math.max(1, e.high - e.low)
  return clamp((e.midi - e.low) / range, 0, 1) * 0.84 + 0.08
}

/** Token bucket: at most `rate` events per second, bursts of 1. */
export function createRateLimiter(rate = MAX_EVENTS_PER_SECOND) {
  let last = -Infinity
  const gap = 1 / rate
  return (nowSeconds: number) => {
    if (nowSeconds - last < gap) return false
    last = nowSeconds
    return true
  }
}

/** Blend two #rrggbb colours. */
export function mixHex(a: string, b: string, t: number): [number, number, number] {
  const pa = parseHex(a)
  const pb = parseHex(b)
  const k = clamp(t, 0, 1)
  return [0, 1, 2].map((i) => Math.round(pa[i] * (1 - k) + pb[i] * k)) as [number, number, number]
}

export function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return [240, 244, 237]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
