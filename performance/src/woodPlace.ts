import type { LocationNote, WoodLocation } from './woodRecord'

/**
 * Where the device is, for a saved wood: the browser asks the person the
 * first time (a permission prompt); a refusal, no fix in time, or no
 * geolocation at all gives null with the reason, and the wood saves anyway.
 */
export function devicePlace(timeoutMs = 10_000): Promise<{ location: WoodLocation | null; note: LocationNote | null }> {
  const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation
  if (!geo) return Promise.resolve({ location: null, note: 'unsupported' })
  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (pos) =>
        resolve({
          location: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
          },
          note: null,
        }),
      (err) => resolve({ location: null, note: err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    )
  })
}
