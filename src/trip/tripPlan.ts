/**
 * The trip: iso principle as a timeline. Match the person first (meet), move
 * slowly (glide), then hold at the destination (arrive).
 *
 *   meet 20 % · glide 60 % · arrive 20 %   (Fusion plan defaults)
 *
 * Control `d` (−1…+1) sets the pace: low control → a longer meet and a gentler
 * curve; high control keeps the defaults. Pure functions, driven by elapsed
 * session seconds, so the same plan can be tested without audio.
 */

import type { AffectPoint } from '../audio/tone'

export type TripPhase = 'meet' | 'glide' | 'arrive'

export interface TripPlan {
  start: AffectPoint
  destination: AffectPoint
  durationSeconds: number
  meetSeconds: number
  glideSeconds: number
  arriveSeconds: number
  /** Easing exponent shape: 1 = smoothstep, 2 = gentler smootherstep. */
  gentle: boolean
}

export interface TripPosition {
  phase: TripPhase
  /** 0…1 along the whole trip. */
  progress: number
  /** 0…1 along the glide only. */
  glide: number
  point: AffectPoint
}

export const MEET_FRACTION = 0.2
export const ARRIVE_FRACTION = 0.2
/** Extra meet for the lowest control, taken from the glide. */
export const LOW_CONTROL_EXTRA_MEET = 0.1

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function createTripPlan(options: {
  start: AffectPoint
  destination: AffectPoint
  minutes: number
  /** Scaled control d, −1…+1. */
  control: number
  /** More meet on top of the control's (e.g. lots of caffeine before Sleep). */
  extraMeet?: number
  /** Arrive share instead of 20 % (frequent practitioners: 30 %). */
  arriveFraction?: number
  /** Force the gentler curve. */
  gentle?: boolean
}): TripPlan {
  // Infinite sessions (minutes === 0) glide gently over 30 min then hold at the destination.
  const durationSeconds = Math.max(1, (options.minutes === 0 ? 30 : options.minutes) * 60)
  const lowControl = Math.max(0, -clamp(options.control, -1, 1))
  const meet = MEET_FRACTION + LOW_CONTROL_EXTRA_MEET * lowControl + clamp(options.extraMeet ?? 0, 0, 0.2)
  const arrive = clamp(options.arriveFraction ?? ARRIVE_FRACTION, 0.1, 0.4)
  const glide = Math.max(0, 1 - meet - arrive)
  return {
    start: { ...options.start },
    destination: { ...options.destination },
    durationSeconds,
    meetSeconds: durationSeconds * meet,
    glideSeconds: durationSeconds * glide,
    arriveSeconds: durationSeconds * arrive,
    gentle: lowControl > 0 || Boolean(options.gentle),
  }
}

/** 0→1 ease with zero slope at both ends. */
export function ease(t: number, gentle: boolean): number {
  const x = clamp(t, 0, 1)
  return gentle ? x * x * x * (x * (x * 6 - 15) + 10) : x * x * (3 - 2 * x)
}

export function positionAt(plan: TripPlan, elapsedSeconds: number): TripPosition {
  const t = clamp(elapsedSeconds, 0, plan.durationSeconds)
  const progress = t / plan.durationSeconds
  const glideStart = plan.meetSeconds
  const glideEnd = plan.meetSeconds + plan.glideSeconds

  let phase: TripPhase
  let glide: number
  if (t < glideStart) {
    phase = 'meet'
    glide = 0
  } else if (t < glideEnd) {
    phase = 'glide'
    glide = plan.glideSeconds > 0 ? (t - glideStart) / plan.glideSeconds : 1
  } else {
    phase = 'arrive'
    glide = 1
  }

  const k = ease(glide, plan.gentle)
  return {
    phase,
    progress,
    glide,
    point: {
      valence: plan.start.valence + (plan.destination.valence - plan.start.valence) * k,
      arousal: plan.start.arousal + (plan.destination.arousal - plan.start.arousal) * k,
    },
  }
}
