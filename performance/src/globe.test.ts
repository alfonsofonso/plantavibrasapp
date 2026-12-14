import { describe, expect, it } from 'vitest'
import { angleBetween, isLand, landDots, latLonToVec3, pinDate, pinInView, pinOf, pinPlace, pinsOf, vec3ToLatLon } from './globe'
import { GALLERY } from './gallery'
import { readRecord } from './woodRecord'

describe('globe geometry', () => {
  it('puts Greenwich on +z and the north pole on +y', () => {
    const g = latLonToVec3(0, 0)
    expect(g[2]).toBeCloseTo(1)
    expect(latLonToVec3(90, 0)[1]).toBeCloseTo(1)
    expect(latLonToVec3(0, 90)[0]).toBeCloseTo(1)
  })

  it('goes back from a point to its latitude and longitude', () => {
    const { lat, lon } = vec3ToLatLon(latLonToVec3(41.37667, 2.17722, 3))
    expect(lat).toBeCloseTo(41.37667, 4)
    expect(lon).toBeCloseTo(2.17722, 4)
  })
})

describe('land mask', () => {
  it('knows land from sea', () => {
    expect(isLand(41.6, 1.8)).toBe(true) // Catalonia, inland
    expect(isLand(48.85, 2.35)).toBe(true) // Paris
    expect(isLand(-15, -55)).toBe(true) // Brazil
    expect(isLand(39.5, 4.5)).toBe(false) // the Balearic sea, between Barcelona and Menorca
    expect(isLand(0, -150)).toBe(false) // the Pacific
    expect(isLand(-85, 0)).toBe(true) // Antarctica
  })

  it('wraps longitude', () => {
    expect(isLand(41.6, 1.8 + 360)).toBe(isLand(41.6, 1.8))
  })

  it('draws about a third of the dots on land', () => {
    const dots = landDots(20000)
    expect(dots.length / 20000).toBeGreaterThan(0.24)
    expect(dots.length / 20000).toBeLessThan(0.36)
    for (const d of dots.slice(0, 50)) expect(Math.hypot(...d)).toBeCloseTo(1)
  })
})

describe('pins', () => {
  const file = {
    kind: 'plantavibras-wood',
    v: 1,
    name: ' plantamonica ',
    savedAt: '2026-12-11T19:15:00.000Z',
    savedAtLocal: '2026-12-11 20:15:00',
    location: { latitude: 41.37667, longitude: 2.17722, accuracyMeters: 20 },
    entries: [{ code: 'Q08ET7', at: 1 }],
  }

  it('reads a saved wood as a pin', () => {
    const pin = pinOf('bosc-x', file)
    expect(pin).toMatchObject({ id: 'bosc-x', name: 'plantamonica', lat: 41.37667, lon: 2.17722, count: 1 })
  })

  it('leaves off files that are not woods or have no place', () => {
    expect(pinOf('a', null)).toBeNull()
    expect(pinOf('a', { ...file, kind: 'other' })).toBeNull()
    expect(pinOf('a', { ...file, location: null, locationNote: 'denied' })).toBeNull()
    expect(pinOf('a', { ...file, entries: [] })).toBeNull()
    expect(pinOf('a', { ...file, location: { latitude: 120, longitude: 0 } })).toBeNull()
  })

  it('takes a glob of modules, oldest first', () => {
    const later = { ...file, name: 'later', savedAt: '2027-01-01T00:00:00.000Z' }
    const pins = pinsOf({ './woods/b.json': { default: later }, './woods/a.json': { default: file }, './woods/c.json': { default: {} } })
    expect(pins.map((p) => p.id)).toEqual(['a', 'b'])
  })

  it('finds the pin the camera looks at', () => {
    const bcn = { lat: 41.38, lon: 2.18 }
    const nyc = { lat: 40.71, lon: -74 }
    expect(pinInView(latLonToVec3(42, 3, 2), [bcn, nyc], 5)).toBe(bcn)
    expect(pinInView(latLonToVec3(0, 100, 2), [bcn, nyc], 5)).toBeNull()
    expect(angleBetween([1, 0, 0], [0, 1, 0])).toBeCloseTo(90)
  })

  it('writes the date and the place', () => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    expect(pinDate('2026-12-11 20:15:00', months)).toBe('11 Dec 2026 · 20:15')
    expect(pinDate('', months)).toBe('')
    expect(pinPlace(41.37667, 2.17722)).toBe('41.3767° N · 2.1772° E')
    expect(pinPlace(-33.9, -70.1)).toBe('33.9000° S · 70.1000° W')
  })
})

describe('the gallery', () => {
  it('has plantamonica at Arts Santa Mònica, and it loads as a wood', () => {
    const pin = GALLERY.find((p) => p.name === 'plantamonica')
    expect(pin).toBeDefined()
    expect(pin!.lat).toBeCloseTo(41.3767, 3)
    expect(pin!.lon).toBeCloseTo(2.1772, 3)
    expect(pin!.count).toBe(48)
    const r = readRecord(JSON.stringify(pin!.record), Date.now())
    expect('wood' in r && r.wood.entries.length).toBe(48)
  })
})

describe('globe backgrounds', () => {
  it('defaults to fireflies on the orbits and reads ?sky=', async () => {
    const { DEFAULT_SKY, skyOf } = await import('./globeSky')
    expect(DEFAULT_SKY).toBe('orbit-fireflies')
    expect(skyOf('ripples')).toBe('ripples')
    expect(skyOf('nonsense')).toBe('none')
    expect(skyOf(null)).toBe('none')
  })
})
