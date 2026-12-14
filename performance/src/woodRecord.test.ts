import { describe, expect, it } from 'vitest'
import { plantCode, randomCode, serializeWood, woodPlants, emptyWood, type Wood } from './wood'
import { readRecord, recordFileName, recordText, woodRecord, RECORD_KIND } from './woodRecord'
import { mulberry32 } from '../../src/scape/random'

function grow(n: number, start: number, gapMs: number): Wood {
  const rng = mulberry32(7)
  let wood = emptyWood()
  for (let i = 0; i < n; i++) {
    const r = plantCode(wood, randomCode(rng), start + i * gapMs)
    if ('error' in r) throw new Error(r.error)
    wood = r.wood
  }
  return wood
}

describe('saving a performance', () => {
  const start = Date.UTC(2026, 11, 14, 20, 0, 0)
  const wood = grow(5, start, 30_000)
  const saved = start + 10 * 60_000
  const record = woodRecord(wood, saved)

  it('records every plant in order, with when and where', () => {
    expect(record.kind).toBe(RECORD_KIND)
    expect(record.count).toBe(5)
    expect(record.durationSeconds).toBe(600)
    expect(record.startedAt).toBe('2026-12-14T20:00:00.000Z')
    const plants = woodPlants(wood)
    record.plants.forEach((p, i) => {
      expect(p.order).toBe(i + 1)
      expect(p.code).toBe(plants[i].code)
      expect(p.secondsFromStart).toBe(i * 30)
      expect(p.x).toBeCloseTo(plants[i].x, 3)
      expect(p.z).toBeCloseTo(plants[i].z, 3)
    })
    expect(record.vibration).not.toBeNull()
  })

  it('names the file by date and time', () => {
    expect(recordFileName(new Date(2026, 11, 14, 21, 5).getTime())).toBe('bosc-2026-12-14-2105.json')
  })

  it('loads back the same plants, aged as they were when saved', () => {
    const later = saved + 3 * 86_400_000
    const r = readRecord(recordText(record), later)
    if ('error' in r) throw new Error(r.error)
    expect(r.wood.entries.map((e) => e.code)).toEqual(wood.entries.map((e) => e.code))
    r.wood.entries.forEach((e, i) => expect(later - e.at).toBe(saved - wood.entries[i].at))
    const back = woodPlants(r.wood)
    back.forEach((p, i) => {
      expect(p.x).toBeCloseTo(record.plants[i].x, 3)
      expect(p.variation).toBe(record.plants[i].variation)
    })
  })

  it('also reads the wood’s own stored form', () => {
    const r = readRecord(serializeWood(wood), wood.entries[4].at + 1000)
    if ('error' in r) throw new Error(r.error)
    expect(r.wood.entries[4].at).toBe(wood.entries[4].at + 1000)
  })

  it('refuses files that are not a wood', () => {
    expect(readRecord('not json', 0)).toEqual({ error: 'unreadable' })
    expect(readRecord('{"hello":1}', 0)).toEqual({ error: 'unreadable' })
    expect(readRecord('{"entries":[{"code":"ZZZZZZ","at":1}]}', 0)).toEqual({ error: 'empty' })
  })
})
