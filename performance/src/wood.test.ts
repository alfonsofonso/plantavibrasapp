import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../src/scape/random'
import { decodeShowerCode, encodeShowerCode } from './showerCode'
import {
  afterGrowth,
  emptyWood,
  MORE_MAX,
  FALL_SECONDS,
  GROW_SECONDS,
  loadWood,
  parseWood,
  plantCode,
  progressOf,
  randomCode,
  saveWood,
  serializeWood,
  woodLook,
  WOOD_MAX,
  WOOD_SPACING,
  WOOD_STORAGE_KEY,
  woodPlants,
  woodVibration,
  type Wood,
} from './wood'

const code = (valence: number, arousal: number, seed = 5) =>
  encodeShowerCode({ point: { valence, arousal }, weather: 'clear', landscape: 'forest', seed })

function plant(wood: Wood, raw: string, at = 1000): Wood {
  const r = plantCode(wood, raw, at)
  if ('error' in r) throw new Error(r.error)
  return r.wood
}

describe('planting codes', () => {
  it('plants a valid code, typed in any way', () => {
    const c = code(0.3, -0.2)
    const typed = `${c.slice(0, 3).toLowerCase()}-${c.slice(3)}`
    const wood = plant(emptyWood(), typed)
    expect(wood.entries).toEqual([{ code: c, at: 1000 }])
  })

  it('plants nothing for an incomplete or mistyped code', () => {
    expect(plantCode(emptyWood(), 'AB', 0)).toEqual({ error: 'incomplete' })
    const c = code(0.3, -0.2)
    const wrong = c.slice(0, 5) + (c[5] === 'Z' ? 'Y' : 'Z')
    expect(plantCode(emptyWood(), wrong, 0)).toEqual({ error: 'mistyped' })
  })

  it(`holds at most ${WOOD_MAX} plants`, () => {
    let wood = emptyWood()
    const rng = mulberry32(7)
    for (let i = 0; i < WOOD_MAX; i++) wood = plant(wood, randomCode(rng), i)
    expect(plantCode(wood, randomCode(rng), 0)).toEqual({ error: 'full' })
  })

  it('makes random codes that are always valid', () => {
    const rng = mulberry32(3)
    for (let i = 0; i < 300; i++) expect(decodeShowerCode(randomCode(rng))).not.toBeNull()
  })
})

describe('the plants', () => {
  it('gives the same code the same family (landscape, colours) but a new seed when planted again', () => {
    const c = code(0.5, 0.5)
    let wood = plant(emptyWood(), c, 1)
    wood = plant(wood, c, 2)
    wood = plant(wood, c, 3)
    const [a, b, d] = woodPlants(wood)
    expect([a.variation, b.variation, d.variation]).toEqual([0, 1, 2])
    expect(b.landscape).toBe(a.landscape)
    expect(b.palette).toEqual(a.palette)
    expect(new Set([a.seed, b.seed, d.seed]).size).toBe(3)
  })

  it('builds the same wood every time from the same codes', () => {
    const rng = mulberry32(11)
    let wood = emptyWood()
    for (let i = 0; i < 20; i++) wood = plant(wood, randomCode(rng), i)
    expect(woodPlants(wood)).toEqual(woodPlants(wood))
  })

  it('never puts two plants on the same spot', () => {
    const rng = mulberry32(5)
    let wood = emptyWood()
    for (let i = 0; i < WOOD_MAX; i++) wood = plant(wood, randomCode(rng), i)
    const plants = woodPlants(wood)
    for (let i = 0; i < plants.length; i++) {
      for (let j = i + 1; j < plants.length; j++) {
        const d = Math.hypot(plants[i].x - plants[j].x, plants[i].z - plants[j].z)
        expect(d).toBeGreaterThan(WOOD_SPACING * 0.4)
      }
    }
  })

  it('grows from a falling seed to a full plant', () => {
    expect(progressOf(0, 0)).toBe(-1)
    expect(progressOf(0, FALL_SECONDS * 1000)).toBe(0)
    let last = -2
    for (let ms = 0; ms <= (FALL_SECONDS + GROW_SECONDS + 10) * 1000; ms += 500) {
      const p = progressOf(0, ms)
      expect(p).toBeGreaterThanOrEqual(last)
      last = p
    }
    expect(last).toBe(1)
  })
})

describe('the sound point', () => {
  it('is silent for an empty wood', () => {
    expect(woodVibration([])).toBeNull()
  })

  it('sits on the median of every plant, each axis on its own', () => {
    let wood = emptyWood()
    for (const [v, a] of [[-1, 1], [0.2, -0.4], [0.6, 0.0], [0.4, 0.8], [1, -1]]) wood = plant(wood, code(v, a))
    const vib = woodVibration(woodPlants(wood))
    expect(vib?.point.valence).toBeCloseTo(0.4)
    expect(vib?.point.arousal).toBeCloseTo(0)
  })

  it('moves only a little when one more seed falls into a full wood', () => {
    const rng = mulberry32(9)
    let wood = emptyWood()
    for (let i = 0; i < 60; i++) wood = plant(wood, randomCode(rng), i)
    const before = woodVibration(woodPlants(wood))!
    const after = woodVibration(woodPlants(plant(wood, code(1, 1))))!
    expect(Math.abs(after.point.valence - before.point.valence)).toBeLessThan(0.15)
    expect(Math.abs(after.point.arousal - before.point.arousal)).toBeLessThan(0.15)
  })

  it('takes the commonest landscape, the newest on a tie', () => {
    const plants = [
      { point: { valence: 0, arousal: 0 }, weather: 'clear', landscape: 'sea' },
      { point: { valence: 0, arousal: 0 }, weather: 'storm', landscape: 'forest' },
    ] as const
    expect(woodVibration([...plants])?.landscape).toBe('forest')
    expect(woodVibration([...plants, plants[0]])?.landscape).toBe('sea')
  })
})

describe('keeping the wood', () => {
  it('saves and loads the same wood', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
    const wood = plant(plant(emptyWood(), code(0.1, 0.1), 5), code(-0.5, 0.2), 9)
    saveWood(wood, storage)
    expect(store.has(WOOD_STORAGE_KEY)).toBe(true)
    expect(loadWood(storage)).toEqual(wood)
    saveWood(emptyWood(), storage)
    expect(store.has(WOOD_STORAGE_KEY)).toBe(false)
  })

  it('keeps only codes and times, and drops anything unreadable', () => {
    const good = code(0.1, 0.1)
    expect(serializeWood({ entries: [{ code: good, at: 1 }] })).toBe(`{"v":1,"entries":[{"code":"${good}","at":1}]}`)
    expect(parseWood('nonsense')).toEqual(emptyWood())
    expect(parseWood(null)).toEqual(emptyWood())
    expect(parseWood(JSON.stringify({ entries: [{ code: good, at: 1 }, { code: 'XXXXXX', at: 2 }, { code: good }] }))).toEqual({
      entries: [{ code: good, at: 1 }],
    })
  })
})

describe('growing on after flowering', () => {
  it('starts where flowering ended and never stops, only slows', () => {
    expect(afterGrowth(0)).toBe(1)
    expect(afterGrowth(-5)).toBe(1)
    const at = [60, 300, 1800, 3600, 7200].map(afterGrowth)
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1])
    // Slower and slower: each later minute adds less than the one before.
    expect(afterGrowth(120) - afterGrowth(60)).toBeLessThan(afterGrowth(60) - afterGrowth(0))
    expect(afterGrowth(3660) - afterGrowth(3600)).toBeLessThan(afterGrowth(660) - afterGrowth(600))
    expect(afterGrowth(3660) - afterGrowth(3600)).toBeGreaterThan(0)
  })

  it('stays in proportion over a long show', () => {
    expect(afterGrowth(60)).toBeCloseTo(1.15, 1)
    expect(afterGrowth(3600)).toBeGreaterThan(2)
    expect(afterGrowth(3600)).toBeLessThan(2.2)
    expect(afterGrowth(1e7)).toBe(MORE_MAX)
  })
})

describe('the picture', () => {
  it('has no wind or rain for an empty wood, and follows the sound once there is one', () => {
    expect(woodLook(null)).toBeNull()
    const calm = woodLook({ point: { valence: 0.5, arousal: -0.6 }, weather: 'clear', landscape: 'forest', seed: 1 })
    const wild = woodLook({ point: { valence: -0.5, arousal: 0.8 }, weather: 'storm', landscape: 'forest', seed: 1 })
    expect(calm).not.toBeNull()
    expect(wild).not.toBeNull()
    for (const v of [calm!, wild!]) {
      expect(v.gardenFlutterHz).toBeLessThanOrEqual(3)
      expect(v.gardenRain).toBeGreaterThanOrEqual(0)
      expect(v.gardenLight).toBeGreaterThan(0)
    }
    expect(calm).not.toEqual(wild)
  })
})
