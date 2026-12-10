import { describe, expect, it } from 'vitest'
import { GLIDE_SECONDS, restingGlide, retarget, stepGlide, type Glide } from './woodGlide'

function run<S>(g: Glide<S>, seconds: number, dt = 0.25) {
  for (let t = 0; t < seconds; t += dt) g = stepGlide(g, dt)
  return g
}

describe('the wood sound glide', () => {
  it('puts a new target on the silent pad and glides to it', () => {
    let g = retarget(restingGlide('x'), 'y')
    expect(g).toMatchObject({ a: 'x', b: 'y', k: 0, toward: 1 })
    g = run(g, GLIDE_SECONDS / 2)
    expect(g.k).toBeCloseTo(0.5, 1)
    g = run(g, GLIDE_SECONDS)
    expect(g.k).toBe(1)
  })

  it('glides back the other way for the next one, never touching the pad that sounds', () => {
    let g = run(retarget(restingGlide('x'), 'y'), GLIDE_SECONDS + 1)
    g = retarget(g, 'z')
    expect(g).toMatchObject({ a: 'z', b: 'y', k: 1, toward: 0 })
    g = run(g, GLIDE_SECONDS + 1)
    expect(g.k).toBe(0)
  })

  it('waits for a glide to finish, then goes on to the latest target', () => {
    let g = run(retarget(restingGlide('x'), 'y'), 5)
    const mid = g.k
    g = retarget(retarget(g, 'p'), 'q')
    expect(g.b).toBe('y')
    expect(g.k).toBe(mid)
    expect(g.pending).toBe('q')
    g = run(g, GLIDE_SECONDS)
    expect(g).toMatchObject({ a: 'q', b: 'y', toward: 0, pending: null })
    g = run(g, GLIDE_SECONDS + 1)
    expect(g.k).toBe(0)
  })

  it('moves the cross-fade by at most one glide per glide time', () => {
    let g = retarget(restingGlide(1), 2)
    let last = g.k
    for (let i = 0; i < 200; i++) {
      g = stepGlide(g, 0.25)
      expect(Math.abs(g.k - last)).toBeLessThanOrEqual(0.25 / GLIDE_SECONDS + 1e-9)
      last = g.k
    }
  })
})
