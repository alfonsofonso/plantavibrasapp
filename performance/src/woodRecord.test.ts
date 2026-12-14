import { describe, expect, it } from 'vitest'
import { plantCode, randomCode, serializeWood, woodPlants, emptyWood, type Wood } from './wood'
import { defaultName, readRecord, replayCodes, replayGap, REPLAY_MAX_MS, REPLAY_MIN_MS, recordFileName, recordText, woodRecord, RECORD_KIND } from './woodRecord'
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

  it('names the file by its name, date and time', () => {
    const t = new Date(2026, 11, 14, 21, 5).getTime()
    expect(recordFileName(t)).toBe('bosc-2026-12-14-2105.json')
    expect(recordFileName(t, defaultName(t))).toBe('bosc-2026-12-14-2105.json')
    expect(recordFileName(t, 'Festa Major de Gràcia!')).toBe('bosc-festa-major-de-gracia-2026-12-14-2105.json')
    expect(recordFileName(t, 'Bosc del Raval')).toBe('bosc-del-raval-2026-12-14-2105.json')
  })

  it('keeps the name, the save time and where it was saved', () => {
    const r = woodRecord(wood, saved, {
      name: '  Festa Major  ',
      location: { latitude: 41.3874123456, longitude: 2.1686987654, accuracyMeters: 23.6 },
      timeZone: 'Europe/Madrid',
    })
    expect(r.name).toBe('Festa Major')
    expect(r.savedAt).toBe('2026-12-14T20:10:00.000Z')
    expect(r.savedAtLocal).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    expect(r.timeZone).toBe('Europe/Madrid')
    expect(r.location).toEqual({ latitude: 41.387412, longitude: 2.168699, accuracyMeters: 24 })
    expect(r.locationNote).toBeNull()
  })

  it('saves without a place when location is refused, and says why', () => {
    const r = woodRecord(wood, saved, { name: '', location: null, locationNote: 'denied' })
    expect(r.name).toBe(defaultName(saved))
    expect(r.location).toBeNull()
    expect(r.locationNote).toBe('denied')
    const back = readRecord(recordText(r), saved)
    expect('wood' in back).toBe(true)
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

describe('replaying a saved wood', () => {
  it('drops the saved codes in order, 3–10 s apart', () => {
    const wood = grow(6, 0, 1000)
    expect(replayCodes(wood)).toEqual(wood.entries.map((e) => e.code))
    const rng = mulberry32(3)
    for (let i = 0; i < 200; i++) {
      const g = replayGap(rng)
      expect(g).toBeGreaterThanOrEqual(REPLAY_MIN_MS)
      expect(g).toBeLessThanOrEqual(REPLAY_MAX_MS)
    }
    expect(replayGap(() => 0)).toBe(3000)
    expect(replayGap(() => 1)).toBe(10000)
  })

  it('grows the same plants in the same places when replayed', () => {
    const wood = grow(8, 0, 1000)
    let again = emptyWood()
    let t = 5_000_000
    for (const code of replayCodes(wood)) {
      const r = plantCode(again, code, t)
      if ('error' in r) throw new Error(r.error)
      again = r.wood
      t += replayGap()
    }
    const a = woodPlants(wood)
    const b = woodPlants(again)
    b.forEach((p, i) => {
      expect(p.code).toBe(a[i].code)
      expect(p.variation).toBe(a[i].variation)
      expect(p.x).toBe(a[i].x)
      expect(p.seed).toBe(a[i].seed)
    })
  })
})
