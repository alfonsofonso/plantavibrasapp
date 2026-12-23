import { describe, expect, it } from 'vitest'
import { SEED_INTRO } from '../wiring/seedIntro'
import { INTRO_READY, introNext, introSeconds, seedPose, startsSound, type IntroState } from './seedIntro'
import markSvg from '../../public/logo-mark-small.svg?raw'
import { MARK_PATHS } from './seedMark'
import listenSrc from '../screens/ListenScreen.tsx?raw'

const press = (now = 0, garden = true, reduced = false) => ({ type: 'press' as const, now, garden, reduced })

describe('seed intro: states', () => {
  it('garden: sound starts immediately on press while the seed animation runs', () => {
    const seed = introNext(INTRO_READY, press(1000))
    expect(seed.stage).toBe('seed')
    expect(startsSound(INTRO_READY, seed)).toBe(true)
    const mid = introNext(seed, { type: 'tick', now: 1000 + (introSeconds(false) - 0.1) * 1000 })
    expect(mid.stage).toBe('seed')
    expect(startsSound(seed, mid)).toBe(false)
    const end = introNext(mid, { type: 'tick', now: 1000 + introSeconds(false) * 1000 })
    expect(end.stage).toBe('sound')
    expect(startsSound(mid, end)).toBe(false)
  })

  it('a tap skips the seed animation without restarting sound; other views have no intro', () => {
    const seed = introNext(INTRO_READY, press())
    const skipped = introNext(seed, { type: 'skip' })
    expect(skipped.stage).toBe('sound')
    expect(startsSound(seed, skipped)).toBe(false)
    const planets = introNext(INTRO_READY, press(0, false))
    expect(planets.stage).toBe('sound')
    expect(startsSound(INTRO_READY, planets)).toBe(true)
  })

  it('the sound starts once: later presses, ticks and skips change nothing', () => {
    const sound: IntroState = { stage: 'sound' }
    for (const e of [press(), { type: 'skip' as const }, { type: 'tick' as const, now: 1e9 }]) {
      expect(startsSound(sound, introNext(sound, e))).toBe(false)
    }
    // Ticks and skips before the press do nothing either (no sound without a gesture, AS-11).
    expect(introNext(INTRO_READY, { type: 'tick', now: 1e9 }).stage).toBe('ready')
    expect(introNext(INTRO_READY, { type: 'skip' }).stage).toBe('ready')
  })

  it('a still, silent pause after the seed is gone, before the sound', () => {
    const gone = SEED_INTRO.fallSeconds + SEED_INTRO.absorbSeconds
    expect(seedPose(gone, false).phase).toBe('done')
    expect(introSeconds(false) - gone).toBeCloseTo(3)
    const seed = introNext(INTRO_READY, press(0))
    expect(introNext(seed, { type: 'tick', now: (gone + 2.9) * 1000 }).stage).toBe('seed')
    // Skip still works during the pause.
    expect(introNext(seed, { type: 'skip' }).stage).toBe('sound')
  })

  it('reduced motion: a shorter intro', () => {
    expect(introSeconds(true)).toBeLessThan(introSeconds(false))
    expect(introSeconds(false)).toBeGreaterThanOrEqual(5)
    expect(introSeconds(false)).toBeLessThanOrEqual(9)
    const seed = introNext(INTRO_READY, press(0, true, true))
    expect(introNext(seed, { type: 'tick', now: introSeconds(true) * 1000 }).stage).toBe('sound')
  })
})

describe('seed intro: the fall', () => {
  it('falls from the sky, lands on the plant foot, sinks, and is gone when the sound starts', () => {
    const top = seedPose(0, false)
    expect(top.phase).toBe('falling')
    expect(top.y).toBeCloseTo(SEED_INTRO.startHeight)
    let prev = top.y
    for (let t = 0.25; t <= introSeconds(false); t += 0.25) {
      const p = seedPose(t, false)
      expect(p.y).toBeLessThanOrEqual(prev + 1e-9)
      prev = p.y
    }
    const landed = seedPose(SEED_INTRO.fallSeconds, false)
    expect(Math.hypot(landed.x, landed.z)).toBeLessThan(1e-9)
    expect(landed.phase).toBe('absorbing')
    const done = seedPose(introSeconds(false), false)
    expect(done.phase).toBe('done')
    expect(done.scale).toBeCloseTo(0)
    expect(done.glow).toBe(0)
    expect(done.y).toBeLessThan(0)
  })

  it('no flashing: the glow and ripple change smoothly (well under 3 flashes a second)', () => {
    for (const reduced of [false, true]) {
      let prev = seedPose(0, reduced)
      for (let t = 0.02; t <= introSeconds(reduced); t += 0.02) {
        const p = seedPose(t, reduced)
        expect(Math.abs(p.glow - prev.glow)).toBeLessThan(0.05)
        expect(Math.abs(p.rippleAlpha - prev.rippleAlpha)).toBeLessThan(0.05)
        prev = p
      }
    }
  })

  it('reduced motion: no spin, no sway', () => {
    for (const t of [0.5, 1.5, 2.4]) {
      const p = seedPose(t, true)
      expect(Math.abs(p.spin)).toBe(0)
      expect(Math.abs(p.x)).toBe(0)
      expect(Math.abs(p.z)).toBe(0)
    }
  })

  it('the engraving is the real Plantavibras mark', () => {
    for (const d of MARK_PATHS) expect(markSvg).toContain(`d="${d}"`)
  })
})

describe('seed intro: the trip screen', () => {
  it('first play starts the sound immediately inside advanceIntro while the seed intro runs', () => {
    const press = listenSrc.slice(listenSrc.indexOf("introRef.current.stage === 'ready'"))
    const branch = press.slice(0, press.indexOf('} else {'))
    expect(branch).toContain("advanceIntro({ type: 'press'")
    expect(branch).not.toContain('core.prepare()')
    expect(listenSrc).toMatch(/if \(startsSound\(before, after\)\) void playRef\.current\(\)/)
    expect(listenSrc).toContain("advanceIntro({ type: 'skip' })")
  })
})
