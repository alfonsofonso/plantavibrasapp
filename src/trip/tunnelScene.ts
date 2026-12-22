/**
 * Tunnel: the second trip visualiser (Three.js), ported from the
 * collaborator's world-trip `tripScene.ts` (newcode2import/files) with the
 * fixes listed in docs/trip-visuals-audit.md §1:
 *
 * - Nothing is driven by the audio beat (finding 1). Rings carry one slow
 *   travelling wave at a fixed 0.08 Hz; a pad note brightens the rings just
 *   ahead of the camera, rate-limited to MAX_EVENTS_PER_SECOND with a
 *   ≥ 400 ms rise (same rules as the planets canvas). Constant field of view.
 * - It never writes the tone (finding 2): it only reads the route.
 * - No band names or text labels (finding 3).
 * - Progress is the session clock's trip progress, set from outside; no
 *   ping-pong of its own (finding 4).
 * - Colours are design-system tokens from the two quadrants; the canvas is
 *   transparent so the aura shows through (finding 5).
 * - Fewer particles, no grid scroll, half speed when paused (finding 7).
 */

import * as THREE from 'three'
import type { NoteEvent } from '../audio/layers/ombakLayer'
import type { AffectPoint } from '../audio/tone'
import { mulberry32 } from '../scape/random'
import { MAX_EVENTS_PER_SECOND, MIN_FADE_IN_SECONDS, createRateLimiter, type VisualParams } from './visualMap'

export interface TunnelScene {
  setPoints(from: AffectPoint, to: AffectPoint): void
  /** 0…1 along the whole trip (session clock). */
  setProgress(progress: number): void
  setPlaying(playing: boolean): void
  setColors(from: string, to: string, ink: string): void
  /** The sound at this moment of the trip, as picture values (src/wiring/picture.ts). */
  setParams(v: VisualParams): void
  note(e: NoteEvent): void
  resize(): void
  dispose(): void
}

export interface TunnelOptions {
  reducedMotion?: boolean
  seed?: number
  maxEventsPerSecond?: number
  /** 0…1 cap on ring brightness (screen-heavy days). */
  glowCap?: number
}

const UP = new THREE.Vector3(0, 1, 0)
const SAMPLES = 300
const RINGS = 56
const LENGTH = 150
/**
 * Until the first sound arrives: the fixed values used before 4 Dec 2026.
 * After that, every one comes from the sound (src/wiring/picture.ts). The
 * ring wave stays far below the 3 flashes/s limit (visuals.ts caps it at 0.25 Hz).
 */
const START = {
  ringWaveHz: 0.08,
  ringWobble: 0.05,
  ringSpin: 0.2,
  ringGlowSeconds: 3,
  particleSpeed: 0.035,
  particleSwirl: 0.1,
  particleSize: 0.3,
  particleAlpha: 0.75,
  fogDensity: 0.012,
  starAlpha: 0.45,
  beaconSpin: 0.5,
  glow: 0.6,
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const at = (arr: THREE.Vector3[], i: number) => arr[i] as THREE.Vector3

function sample(arr: THREE.Vector3[], u: number, out: THREE.Vector3) {
  const x = Math.min(Math.max(u, 0), 0.9999) * SAMPLES
  const i = Math.floor(x)
  return out.copy(at(arr, i)).lerp(at(arr, i + 1), x - i)
}

interface Glow {
  /** Ring index the glow is centred on. */
  ring: number
  born: number
  strength: number
  fadeIn: number
  /** Seconds to fade, fixed at the note's birth. */
  decay: number
}

export function createTunnelScene(canvas: HTMLCanvasElement, options: TunnelOptions = {}): TunnelScene {
  const reduced = Boolean(options.reducedMotion)
  const motion = reduced ? 0.35 : 1
  const glowCap = Math.min(1, Math.max(0, options.glowCap ?? 1))
  const allow = createRateLimiter(Math.min(MAX_EVENTS_PER_SECOND, options.maxEventsPerSecond ?? MAX_EVENTS_PER_SECOND))
  const random = mulberry32(options.seed ?? 1)
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4
  const pCount = lowPower ? 400 : 900

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  const fog = new THREE.FogExp2(0x032201, START.fogDensity)
  scene.fog = fog
  let look = { ...START }
  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 700)
  let last = performance.now()

  let fromColor = new THREE.Color(0x50808e)
  let toColor = new THREE.Color(0xb8fe1e)
  const col = new THREE.Color()
  let from: AffectPoint = { valence: -0.5, arousal: -0.5 }
  let to: AffectPoint = { valence: 0.5, arousal: 0.5 }

  const sp: THREE.Vector3[] = []
  const st: THREE.Vector3[] = []
  const sn: THREE.Vector3[] = []
  const sb: THREE.Vector3[] = []
  for (let i = 0; i <= SAMPLES; i++) {
    sp.push(new THREE.Vector3())
    st.push(new THREE.Vector3())
    sn.push(new THREE.Vector3())
    sb.push(new THREE.Vector3())
  }

  // Faint floor grid (static: the floor scroll is gone).
  const grid = new THREE.GridHelper(420, 70, 0xf0f4ed, 0xf0f4ed)
  grid.position.set(0, -13, -LENGTH / 2)
  const gridMat = grid.material as THREE.LineBasicMaterial
  gridMat.transparent = true
  gridMat.opacity = 0.06
  scene.add(grid)

  // Still stars, seeded.
  const stars = new Float32Array(600 * 3)
  for (let i = 0; i < 600; i++) {
    const r = 220 + random() * 260
    const th = random() * Math.PI * 2
    const ph = Math.acos(2 * random() - 1)
    stars[i * 3] = r * Math.sin(ph) * Math.cos(th)
    stars[i * 3 + 1] = r * Math.cos(ph) * 0.6
    stars[i * 3 + 2] = -LENGTH / 2 + r * Math.sin(ph) * Math.sin(th)
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(stars, 3))
  const starMat = new THREE.PointsMaterial({ size: 1.2, color: 0xf0f4ed, fog: false, transparent: true, opacity: START.starAlpha })
  scene.add(new THREE.Points(starGeo, starMat))

  // Hexagonal rings.
  const ringGeo = new THREE.TorusGeometry(1, 0.018, 6, 6)
  const rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = []
  const ringT: number[] = []
  for (let i = 0; i < RINGS; i++) {
    const m = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    scene.add(m)
    rings.push(m)
    ringT.push(0.01 + (i / (RINGS - 1)) * 0.98)
  }

  // Route line.
  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAMPLES + 1) * 3), 3))
  lineGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((SAMPLES + 1) * 3), 3))
  scene.add(
    new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }),
    ),
  )

  // Particles streaming along the tunnel.
  const pPos = new Float32Array(pCount * 3)
  const pCol = new Float32Array(pCount * 3)
  const pT: number[] = []
  const pAng: number[] = []
  const pRad: number[] = []
  for (let i = 0; i < pCount; i++) {
    pT.push(random())
    pAng.push(random() * Math.PI * 2)
    pRad.push(0.25 + random() * 0.75)
  }
  // Soft round dots instead of square points.
  const dot = document.createElement('canvas')
  dot.width = dot.height = 32
  const dctx = dot.getContext('2d')
  if (dctx) {
    const g = dctx.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.5, 'rgba(255,255,255,0.6)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    dctx.fillStyle = g
    dctx.fillRect(0, 0, 32, 32)
  }
  const dotTex = new THREE.CanvasTexture(dot)
  const pGeo = new THREE.BufferGeometry()
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3))
  const pMat = new THREE.PointsMaterial({
    size: START.particleSize,
    map: dotTex,
    vertexColors: true,
    transparent: true,
    opacity: START.particleAlpha,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  scene.add(new THREE.Points(pGeo, pMat))

  // Two beacons: start and destination (no labels).
  function makeBeacon() {
    const group = new THREE.Group()
    const ico = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.2, 1),
      new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending }),
    )
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 16, 16),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }),
    )
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 70, 6, 1, true),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    group.add(ico, core, beam)
    scene.add(group)
    return { group, ico, mats: [ico.material, core.material, beam.material] }
  }
  const beaconA = makeBeacon()
  const beaconB = makeBeacon()

  let progress = 0
  let shown = 0
  let playing = false
  let time = 0
  // Phases accumulate, so a speed that follows the sound never makes anything jump.
  let wavePhase = 0
  let travel = 0
  let swirl = 0
  let raf = 0
  let disposed = false
  const glows: Glow[] = []
  const v1 = new THREE.Vector3()
  const v2 = new THREE.Vector3()
  const v3 = new THREE.Vector3()
  const v4 = new THREE.Vector3()

  function paint() {
    const lc = lineGeo.attributes.color as THREE.BufferAttribute
    for (let i = 0; i <= SAMPLES; i++) {
      col.copy(fromColor).lerp(toColor, i / SAMPLES)
      lc.setXYZ(i, col.r, col.g, col.b)
    }
    lc.needsUpdate = true
    rings.forEach((r, j) => r.material.color.copy(fromColor).lerp(toColor, ringT[j] as number))
    for (const m of beaconA.mats) m.color.copy(fromColor)
    for (const m of beaconB.mats) m.color.copy(toColor)
  }

  function buildPath() {
    const gap = Math.hypot(from.valence - to.valence, from.arousal - to.arousal)
    const a = new THREE.Vector3(from.valence * 14, from.arousal * 8, 0)
    const b = new THREE.Vector3(to.valence * 14, to.arousal * 8, -LENGTH)
    const m1 = new THREE.Vector3(
      mix(a.x, b.x, 0.33) + Math.sin(1.3) * gap * 6,
      mix(a.y, b.y, 0.33) + Math.cos(0.7) * gap * 4,
      -LENGTH * 0.33,
    )
    const m2 = new THREE.Vector3(
      mix(a.x, b.x, 0.66) - Math.sin(0.9) * gap * 6,
      mix(a.y, b.y, 0.66) - Math.cos(1.1) * gap * 4,
      -LENGTH * 0.66,
    )
    const curve = new THREE.CatmullRomCurve3([a, m1, m2, b])
    const lp = lineGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i <= SAMPLES; i++) {
      const p = at(sp, i).copy(curve.getPointAt(i / SAMPLES))
      const t = at(st, i).copy(curve.getTangentAt(i / SAMPLES)).normalize()
      const n = at(sn, i).crossVectors(t, UP).normalize()
      at(sb, i).crossVectors(n, t)
      lp.setXYZ(i, p.x, p.y, p.z)
    }
    lp.needsUpdate = true
    rings.forEach((r, j) => {
      const i = Math.round((ringT[j] as number) * SAMPLES)
      r.position.copy(at(sp, i))
      r.lookAt(v1.copy(at(sp, i)).add(at(st, i)))
    })
    beaconA.group.position.copy(at(sp, 0))
    beaconB.group.position.copy(at(sp, SAMPLES))
  }

  function tunnelRadius(u: number) {
    return 8 - 3 * ((mix(from.arousal, to.arousal, u) + 1) / 2)
  }

  function cameraU() {
    return 0.02 + shown * 0.9
  }

  function frame() {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    time += dt
    // Paused: everything drifts at a quarter speed.
    const pace = motion * (playing ? 1 : 0.25)
    wavePhase += dt * pace * look.ringWaveHz * Math.PI * 2
    travel += dt * pace * look.particleSpeed
    swirl += dt * pace * look.particleSwirl
    // The session clock moves in 250 ms steps; glide the camera between them.
    shown += (progress - shown) * Math.min(dt * 2, 1)

    const camU = cameraU()
    rings.forEach((r, j) => {
      const t = ringT[j] as number
      const wave = 0.5 + 0.5 * Math.sin(wavePhase - j * 0.35)
      let glow = 0
      for (const g of glows) {
        const age = time - g.born
        const rise = Math.min(1, age / g.fadeIn)
        const fall = Math.max(0, 1 - Math.max(0, age - g.fadeIn) / g.decay)
        glow += g.strength * rise * fall * Math.exp(-Math.abs(j - g.ring) * 0.6)
      }
      r.scale.setScalar(tunnelRadius(t) * (1 + look.ringWobble * wave))
      const base = (0.22 + 0.12 * wave) * (0.6 + 0.4 * look.glow)
      r.material.opacity = Math.min(0.85, (base + 0.45 * Math.min(1, glow)) * glowCap + 0.05)
      r.rotateZ(dt * pace * (j % 2 ? look.ringSpin : -look.ringSpin))
    })
    for (let i = glows.length - 1; i >= 0; i--) {
      const g = glows[i] as Glow
      if (time - g.born > g.fadeIn + g.decay) glows.splice(i, 1)
    }

    for (let q = 0; q < pCount; q++) {
      const uu = ((pT[q] as number) + travel) % 1
      sample(sp, uu, v1)
      sample(sn, uu, v2)
      sample(sb, uu, v3)
      const rad = tunnelRadius(uu) * (pRad[q] as number) * 0.95
      const ang = (pAng[q] as number) + swirl
      const ca = Math.cos(ang) * rad
      const sa = Math.sin(ang) * rad
      pPos[q * 3] = v1.x + v2.x * ca + v3.x * sa
      pPos[q * 3 + 1] = v1.y + v2.y * ca + v3.y * sa
      pPos[q * 3 + 2] = v1.z + v2.z * ca + v3.z * sa
      col.copy(fromColor).lerp(toColor, uu)
      pCol[q * 3] = col.r
      pCol[q * 3 + 1] = col.g
      pCol[q * 3 + 2] = col.b
    }
    ;(pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(pGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true

    const spin = dt * pace * look.beaconSpin
    beaconA.ico.rotation.x += spin * 0.8
    beaconA.ico.rotation.y += spin
    beaconB.ico.rotation.x += spin * 0.8
    beaconB.ico.rotation.y -= spin

    // Camera rides the route, looking ahead.
    sample(sp, camU, v1)
    sample(st, camU, v2)
    sample(sb, camU, v3)
    camera.position.copy(v1).addScaledVector(v2, -5).addScaledVector(v3, 0.7)
    v4.copy(v1).addScaledVector(v2, 12)
    camera.up.set(0, 1, 0)
    camera.lookAt(v4)
    renderer.render(scene, camera)
  }

  const api: TunnelScene = {
    setPoints(a, b) {
      from = { ...a }
      to = { ...b }
      buildPath()
    },
    setProgress(p) {
      progress = Math.min(Math.max(p, 0), 1)
    },
    setPlaying(p) {
      playing = p
    },
    setColors(fromHex, toHex, inkHex) {
      fromColor = new THREE.Color(fromHex)
      toColor = new THREE.Color(toHex)
      gridMat.color.set(inkHex)
      starMat.color.set(inkHex)
      paint()
    },
    setParams(v) {
      look = {
        ringWaveHz: v.ringWaveHz,
        ringWobble: v.ringWobble,
        ringSpin: v.ringSpin,
        ringGlowSeconds: v.ringGlowSeconds,
        particleSpeed: v.particleSpeed,
        particleSwirl: v.particleSwirl,
        particleSize: v.particleSize,
        particleAlpha: v.particleAlpha,
        fogDensity: v.fogDensity,
        starAlpha: v.starAlpha,
        beaconSpin: v.beaconSpin,
        glow: v.glow,
      }
      fog.density = look.fogDensity
      starMat.opacity = look.starAlpha
      pMat.size = look.particleSize
      pMat.opacity = look.particleAlpha
    },
    note(e) {
      if (!playing || !allow(time)) return
      // A note lights the rings a little ahead of the camera; higher notes further on.
      const camRing = ((cameraU() - 0.01) / 0.98) * (RINGS - 1)
      const span = Math.max(1, e.high - e.low)
      const ahead = 2 + Math.round(((e.midi - e.low) / span) * 6)
      glows.push({
        ring: Math.min(RINGS - 1, Math.round(camRing) + ahead),
        born: time,
        strength: (0.4 + 0.6 * e.velocity) * Math.max(0.3, e.gain),
        fadeIn: Math.max(MIN_FADE_IN_SECONDS, Math.min(2, e.seconds * 0.25)),
        decay: look.ringGlowSeconds,
      })
    },
    resize() {
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      scene.traverse((o) => {
        const obj = o as THREE.Mesh
        obj.geometry?.dispose()
        const mat = obj.material as THREE.Material | THREE.Material[] | undefined
        for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.dispose()
      })
      // No forceContextLoss(): StrictMode remounts on the same canvas and would
      // get a dead context. The browser frees it with the canvas.
      dotTex.dispose()
      renderer.dispose()
    },
  }

  api.resize()
  buildPath()
  paint()
  frame()
  return api
}
