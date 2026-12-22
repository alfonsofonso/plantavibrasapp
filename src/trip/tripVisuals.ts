/**
 * Trip canvas: lalluvia's three visual ideas, redrawn calmly.
 *
 *  - Planets (lalluvia `ponEstrella` + `viaja`): one per pad note, born near
 *    the centre and travelling outward while growing, on the note's
 *    pitch-class direction. Colour = start or destination quadrant.
 *  - Locator lines (lalluvia `creaDestello`): a thin vertical line per note at
 *    the note's pitch position, fading over the note's release.
 *  - Rain (lalluvia `sketch.js`): persistent falling streaks whose count,
 *    speed, length, width, opacity and slant follow the rain layer. lalluvia
 *    redrew 33 random lines every frame at 20 fps (a strobe); here each drop
 *    falls continuously, so nothing flickers.
 *
 * Plus one aura glow tinted from the start colour toward the destination.
 *
 * Every size, speed and brightness comes from VisualParams, i.e. from the
 * sound through src/wiring/picture.ts.
 */

import type { NoteEvent } from '../audio/layers/ombakLayer'
import { mulberry32 } from '../scape/random'
import {
  createRateLimiter,
  MAX_EVENTS_PER_SECOND,
  lineX,
  mixHex,
  parseHex,
  planetFromNote,
  type PlanetSpec,
  type VisualParams,
} from './visualMap'

interface Planet extends PlanetSpec {
  born: number
  rgb: [number, number, number]
}

interface Line {
  born: number
  x: number
  seconds: number
  width: number
  alpha: number
}

interface Drop {
  x: number
  y: number
  speed: number
}

export interface TripVisuals {
  setParams(v: VisualParams, mix: number): void
  /** `to2`: B's second colour; B planets blend to → to2 from low to high notes. */
  setColors(from: string, to: string, ink: string, to2?: string): void
  setPlaying(playing: boolean): void
  note(e: NoteEvent): void
  resize(): void
  dispose(): void
}

const MAX_PLANETS = 60
const MAX_LINES = 24

export interface TripVisualsOptions {
  reducedMotion: boolean
  seed: number
  /** New planets per second, at most 3 (safety cap). */
  maxEventsPerSecond?: number
  /** Highest aura glow, 0…1. */
  glowCap?: number
  /** Still points of light instead of falling rain (night sky). */
  stars?: boolean
}

export function createTripVisuals(canvas: HTMLCanvasElement, options: TripVisualsOptions): TripVisuals {
  const ctx = canvas.getContext('2d')
  const rng = mulberry32(options.seed)
  const allow = createRateLimiter(Math.min(MAX_EVENTS_PER_SECOND, options.maxEventsPerSecond ?? MAX_EVENTS_PER_SECOND))
  const glowCap = Math.min(1, Math.max(0, options.glowCap ?? 1))
  const stars = Boolean(options.stars)
  const motion = options.reducedMotion ? 0.35 : 1
  let params: VisualParams | null = null
  let mix = 0
  let from: [number, number, number] = [80, 128, 142]
  let to: [number, number, number] = [184, 254, 30]
  let to2: [number, number, number] = to
  let ink: [number, number, number] = [240, 244, 237]
  let playing = false
  let activity = 0 // eases 0↔1 with play/pause
  let width = 1
  let height = 1
  let raf = 0
  let last = performance.now() / 1000
  let disposed = false
  const planets: Planet[] = []
  const lines: Line[] = []
  const drops: Drop[] = []

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    width = canvas.clientWidth || window.innerWidth
    height = canvas.clientHeight || window.innerHeight
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function syncDrops() {
    // The picture table gives a sliding value (e.g. 47.3): whole drops only.
    const target = params ? Math.max(0, Math.round(params.rainDrops)) : 0
    while (drops.length < target) drops.push({ x: rng(), y: rng(), speed: 0.7 + 0.6 * rng() })
    if (drops.length > target) drops.length = target
  }

  function frame() {
    if (disposed || !ctx) return
    raf = requestAnimationFrame(frame)
    const now = performance.now() / 1000
    const dt = Math.min(0.05, now - last)
    last = now
    activity += ((playing ? 1 : 0) - activity) * Math.min(1, dt * 0.8)

    ctx.clearRect(0, 0, width, height)
    const side = Math.min(width, height)
    const cx = width / 2
    const cy = height * 0.42

    // Aura: one soft glow, start colour → destination colour.
    if (params) {
      const [r, g, b] = mixHex(rgbHex(from), rgbHex(to), mix)
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, side * params.auraSize)
      glow.addColorStop(0, `rgba(${r},${g},${b},${0.22 * Math.min(glowCap, params.glow) * (0.4 + 0.6 * activity)})`)
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, width, height)
    }

    // Locator lines.
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i]
      const age = now - l.born
      if (age > l.seconds) {
        lines.splice(i, 1)
        continue
      }
      const fadeIn = Math.min(1, age / 0.6)
      const fadeOut = 1 - age / l.seconds
      ctx.fillStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},${l.alpha * fadeIn * fadeOut})`
      ctx.fillRect(l.x * width, 0, l.width, height)
    }

    // Planets.
    const maxR = Math.hypot(width, height) / 2
    for (let i = planets.length - 1; i >= 0; i--) {
      const p = planets[i]
      const age = now - p.born
      const t = age / (p.travelSeconds / motion)
      if (t >= 1) {
        planets.splice(i, 1)
        continue
      }
      const travel = Math.pow(t, params?.planetEase ?? 2) // lalluvia: Ease.getPowIn(2)
      const radius = maxR * (0.04 + 0.96 * travel)
      const x = cx + Math.cos(p.angle) * radius
      const y = cy + Math.sin(p.angle) * radius
      const size = side * (p.startSize + (p.endSize - p.startSize) * travel)
      const fadeIn = Math.min(1, age / p.fadeInSeconds)
      const fadeOut = t > 0.8 ? (1 - t) / 0.2 : 1
      const shade = p.lightness
      const [r, g, b] = p.rgb.map((c) => Math.round(c * (0.55 + 0.6 * shade))) as [number, number, number]
      ctx.beginPath()
      ctx.fillStyle = `rgba(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)},${p.alpha * fadeIn * fadeOut})`
      ctx.arc(x, y, Math.max(0.5, size), 0, Math.PI * 2)
      ctx.fill()
    }

    // Night sky: still points instead of rain.
    if (params && stars) {
      syncDrops()
      ctx.fillStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},${params.starAlpha * (0.4 + 0.6 * activity)})`
      for (const d of drops) ctx.fillRect(d.x * width, d.y * height, 1.5, 1.5)
    }

    // Rain.
    if (params && !stars) {
      syncDrops()
      const speed = params.rainSpeed * motion * (0.25 + 0.75 * activity)
      const len = params.rainLength * height
      const dx = Math.sin(params.rainSlant) * len
      ctx.strokeStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},${params.rainAlpha * (0.3 + 0.7 * activity)})`
      ctx.lineWidth = params.rainWidth
      ctx.beginPath()
      for (const d of drops) {
        d.y += speed * d.speed * dt
        d.x += Math.sin(params.rainSlant) * speed * d.speed * dt * (height / width)
        if (d.y > 1.05) {
          d.y = -0.05
          d.x = rng()
        }
        if (d.x > 1.05) d.x -= 1.1
        const x = d.x * width
        const y = d.y * height
        ctx.moveTo(x, y)
        ctx.lineTo(x + dx, y + len)
      }
      ctx.stroke()
    }
  }

  function rgbHex([r, g, b]: [number, number, number]) {
    return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')
  }

  resize()
  raf = requestAnimationFrame(frame)

  return {
    setParams(v, k) {
      params = v
      mix = k
    },
    setColors(fromHex, toHex, inkHex, to2Hex) {
      from = parseHex(fromHex)
      to = parseHex(toHex)
      to2 = to2Hex ? parseHex(to2Hex) : to
      ink = parseHex(inkHex)
    },
    setPlaying(p) {
      playing = p
    },
    note(e) {
      if (!params || !playing) return
      const now = performance.now() / 1000
      // Safety: ≤ 3 new elements per second, whatever the pad does.
      if (!allow(now)) return
      const spec = planetFromNote(e, params)
      planets.push({ ...spec, born: now, rgb: e.layer === 'a' ? from : mixHex(rgbHex(to), rgbHex(to2), (spec.lightness - 0.35) / 0.5) })
      if (planets.length > MAX_PLANETS) planets.shift()
      lines.push({
        born: now,
        x: lineX(e),
        seconds: params.lineSeconds,
        width: 0.5 + e.velocity,
        alpha: params.lineAlpha * e.gain,
      })
      if (lines.length > MAX_LINES) lines.shift()
    },
    resize,
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      planets.length = 0
      lines.length = 0
      drops.length = 0
    },
  }
}
