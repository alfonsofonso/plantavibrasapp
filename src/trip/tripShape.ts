/**
 * The trip writes its plant (owner's request, 9 Dec 2026). What a trip was
 * shapes the plant it grows, on top of the check-in's blended form
 * (plantForm.ts):
 *
 * - Where it went on the map: towards more energy → upright and spiky;
 *   towards less → open and weeping. Towards pleasant → bushier.
 * - How long it was planned: a long journey grows a taller, deeper plant.
 * - The breath it started from: a slow breath, a softer, swaying plant.
 *
 * Those are known when the trip starts, so the plant growing in the trip and
 * the one in My forest are the same. Two more are recorded as it plays and
 * show in My forest only: how much of the trip was played (a trip stopped
 * half way stands smaller) and how busy the music was (more notes, more leaves).
 */

import type { AffectPoint } from '../audio/tone'
import type { GardenForm } from './garden'

export interface TripShape {
  /** Goal minus start on the map (each −2 … 2). */
  moveV: number
  moveA: number
  /** Planned minutes. */
  minutes: number
  /** Breaths a minute the pacer started from, when known. */
  breathBpm?: number
  /** Recorded: share of the trip played, 0 … 1. */
  played?: number
  /** Recorded: pad notes a minute. */
  notesPerMin?: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** What the trip screen records as it plays. */
export type TripRecording = Required<Pick<TripShape, 'played' | 'notesPerMin'>>

/** The shape known at the start of a trip. */
export function plannedShape(start: AffectPoint, goal: AffectPoint, minutes: number, breathBpm?: number | null): TripShape {
  const shape: TripShape = {
    moveV: clamp(goal.valence - start.valence, -2, 2),
    moveA: clamp(goal.arousal - start.arousal, -2, 2),
    minutes: minutes === 0 ? 60 : clamp(minutes, 1, 60),
  }
  if (breathBpm && Number.isFinite(breathBpm)) shape.breathBpm = clamp(breathBpm, 2, 40)
  return shape
}

/** Bend a form by the trip. Pure; stays inside growPlan's ranges. */
export function shapeForm(form: GardenForm, shape: TripShape): GardenForm {
  const energy = clamp(shape.moveA / 1.5, -1, 1)
  const joy = clamp(shape.moveV / 1.5, -1, 1)
  const long = clamp((shape.minutes - 5) / 35, 0, 1)
  const slowBreath = shape.breathBpm === undefined ? 0 : clamp((10 - shape.breathBpm) / 5, -1, 1)
  const out = { ...form }
  out.angle = clamp(form.angle * (1 - 0.3 * energy), 0.15, 1.8)
  out.curve = clamp(form.curve - 0.25 * energy + 0.08 * slowBreath, -0.8, 0.6)
  out.lengthDecay = clamp(form.lengthDecay - 0.07 * energy, 0.4, 0.92)
  out.children = clamp(form.children + 0.7 * joy, 2, 4)
  out.trunk = clamp(form.trunk * (0.85 + 0.45 * long), 0.15, 0.75)
  out.depth = clamp(form.depth - 0.4 + 1.0 * long, 1, 6)
  out.swayScale = form.swayScale * (1 + 0.3 * slowBreath)
  return out
}

/** A stored trip shape, or undefined when missing or malformed. */
export function parseTripShape(v: unknown): TripShape | undefined {
  if (!v || typeof v !== 'object') return undefined
  const r = v as Record<string, unknown>
  const num = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi
  if (!num(r.moveV, -2, 2) || !num(r.moveA, -2, 2) || !num(r.minutes, 1, 60)) return undefined
  const s: TripShape = { moveV: r.moveV, moveA: r.moveA, minutes: r.minutes }
  if (num(r.breathBpm, 2, 40)) s.breathBpm = r.breathBpm
  if (num(r.played, 0, 1)) s.played = r.played
  if (num(r.notesPerMin, 0, 1000)) s.notesPerMin = r.notesPerMin
  return s
}

/** My forest: a trip stopped early stands smaller (0.55 … 1). */
export const playedScale = (shape?: TripShape) => 0.55 + 0.45 * clamp(shape?.played ?? 1, 0, 1)

/** My forest: busier music, more leaves (0.4 … 1.6 × the usual). */
export const leafiness = (shape?: TripShape) => (shape?.notesPerMin === undefined ? 1 : clamp(shape.notesPerMin / 12, 0.4, 1.6))
