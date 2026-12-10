/**
 * How the Wood's sound moves to a new vibration without a seam.
 *
 * The scape player has two pads, A and B, and a cross-fade k (0 = all A,
 * 1 = all B). The wood glides ping-pong: when the sound rests on A, the new
 * scape goes into B (silent, so the change is inaudible) and k slides to 1;
 * the next one goes into A and k slides back to 0. A new target that arrives
 * mid-glide waits for the glide to finish, then the sound glides on to the
 * latest one. Nothing ever cuts or restarts.
 *
 * Pure (tested in Node); generic over the scape so the tests stay small.
 */

/** Seconds one glide takes (slow enough that nobody hears a step). */
export const GLIDE_SECONDS = 30

export interface Glide<S> {
  a: S
  b: S
  /** Where the cross-fade is now. */
  k: number
  /** Where it is going (0 or 1). */
  toward: 0 | 1
  /** Waiting for the current glide to end. */
  pending: S | null
}

export const restingGlide = <S>(s: S): Glide<S> => ({ a: s, b: s, k: 0, toward: 0, pending: null })

const resting = (g: Glide<unknown>) => g.k === g.toward

/** A new vibration to go to: starts a glide now, or queues it. */
export function retarget<S>(g: Glide<S>, next: S): Glide<S> {
  if (!resting(g)) return { ...g, pending: next }
  return g.toward === 0 ? { ...g, b: next, toward: 1, pending: null } : { ...g, a: next, toward: 0, pending: null }
}

/** Advance by `dt` seconds. When a glide ends, the queued target (if any) starts. */
export function stepGlide<S>(g: Glide<S>, dt: number, seconds = GLIDE_SECONDS): Glide<S> {
  if (resting(g)) return g
  const d = dt / Math.max(0.001, seconds)
  const k = g.toward === 1 ? Math.min(1, g.k + d) : Math.max(0, g.k - d)
  const next = { ...g, k }
  if (k === g.toward && g.pending !== null) return retarget({ ...next, pending: null }, g.pending)
  return next
}
