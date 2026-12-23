/**
 * The seed intro (src/wiring/seedIntro.ts): pure timeline and states.
 *
 *   ready ── play (garden) ──▶ seed: the sound and clock start immediately; the
 *                                 seed falls, lands, and sinks into the soil
 *     │                          │ (end of the timeline, or a tap: skip)
 *     └── play (other views) ──▶ sound: the seed intro is over, the plant grows
 */

import { SEED_INTRO as S } from '../wiring/seedIntro'

export type IntroStage = 'ready' | 'seed' | 'sound'
export type IntroState = { stage: 'ready' } | { stage: 'seed'; at: number; reduced: boolean } | { stage: 'sound' }
export type IntroEvent =
  | { type: 'press'; now: number; garden: boolean; reduced: boolean }
  | { type: 'tick'; now: number }
  | { type: 'skip' }

export const INTRO_READY: IntroState = { stage: 'ready' }

/** Seconds from the press to the sound. */
export function introSeconds(reduced: boolean): number {
  const t = reduced ? S.reduced : S
  return t.fallSeconds + t.absorbSeconds + t.pauseSeconds
}

export function introNext(state: IntroState, e: IntroEvent): IntroState {
  if (state.stage === 'sound') return state
  if (state.stage === 'ready') {
    if (e.type !== 'press') return state
    return e.garden ? { stage: 'seed', at: e.now, reduced: e.reduced } : { stage: 'sound' }
  }
  if (e.type === 'skip') return { stage: 'sound' }
  if (e.type === 'tick' && (e.now - state.at) / 1000 >= introSeconds(state.reduced)) return { stage: 'sound' }
  return state
}

/** True on the step where the sound (and the clock) must start: immediately on press. */
export const startsSound = (before: IntroState, after: IntroState) => before.stage === 'ready' && after.stage !== 'ready'

export interface SeedPose {
  phase: 'falling' | 'absorbing' | 'done'
  x: number
  y: number
  z: number
  /** Turn about the seed's long axis, radians. */
  spin: number
  /** 0 … 1 visible size of the seed (shrinks into the soil). */
  scale: number
  /** Soil ripple: radius 0 … rippleRadius and its opacity. */
  ripple: number
  rippleAlpha: number
  /** The seed's soft own light, 0 … glow. */
  glow: number
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeInOut = (t: number) => t * t * (3 - 2 * t)

/** Where the seed is `t` seconds after the press. Lands exactly at the plant's foot (0, 0, 0). */
export function seedPose(t: number, reduced: boolean): SeedPose {
  const T = reduced ? S.reduced : S
  const fall = clamp01(t / T.fallSeconds)
  const absorb = clamp01((t - T.fallSeconds) / T.absorbSeconds)
  const phase = t < T.fallSeconds ? 'falling' : t < T.fallSeconds + T.absorbSeconds ? 'absorbing' : 'done'
  // Falls fast at first, then slows to a soft landing (ease-out, like drifting down onto air).
  const down = 1 - (1 - fall) * (1 - fall)
  const land = S.size * S.stretch
  const y = land + (S.startHeight - land) * (1 - down) - absorb * S.sinkDepth * land
  const drift = reduced ? 0 : S.sway * (1 - down)
  const a = fall * S.sways * Math.PI * 2
  const spin = reduced ? 0 : easeInOut(fall) * S.spinTurns * Math.PI * 2
  // Glow: soft while falling, a gentle swell at landing, gone as the soil closes (no flashing).
  const glow = S.glow * (0.45 + 0.55 * Math.sin(Math.PI * clamp01(fall * 0.5 + absorb * 0.5))) * (1 - easeInOut(absorb))
  return {
    phase,
    x: drift * Math.sin(a),
    y,
    z: drift * 0.5 * Math.sin(a * 0.7),
    spin,
    scale: 1 - easeInOut(clamp01((absorb - 0.35) / 0.65)),
    ripple: S.rippleRadius * easeInOut(absorb),
    rippleAlpha: absorb > 0 ? S.rippleAlpha * Math.sin(Math.PI * absorb) : 0,
    glow: phase === 'done' ? 0 : glow,
  }
}
