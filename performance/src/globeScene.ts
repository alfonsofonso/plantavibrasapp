/**
 * The globe of woods in 3D (Three.js): the Earth drawn in lime dots on the
 * forest ground, turning slowly, with a pin for every saved wood
 * (globe.ts says where). Drag to turn it, wheel or pinch to zoom; zoom in
 * close on a pin, or tap it, and the page goes into that wood (onEnter).
 *
 * Plantavibras look: forest #032201 sea, land as lime and mist dots like the
 * trip's particles, a teal-to-lime rim of air, hairline graticule, pins in
 * lime with a ring that breathes (a 4-second swell: nothing flashes).
 * Battery: at most 30 frames a second, nothing drawn while hidden or paused.
 */

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { landDots, latLonToVec3, MARKS, pinInView, type GlobePin, type Vec3 } from './globe'
import { createGlobeSky, lissOrbits, orbitParticles, type OrbitStyle, type Sky } from './globeSky'

export interface GlobeSceneOptions {
  reducedMotion: boolean
  /** The background behind the globe (globeSky.ts). */
  sky?: Sky
  /** For the 'orbit-seeds' sky: the saved woods' plant colours. */
  seedColours?: string[]
  /** The pin the camera faces first. */
  start?: { lat: number; lon: number }
  /** Called once when the camera is close on a pin, or a tapped pin has been reached. */
  onEnter: (pin: GlobePin) => void
  /** Each drawn frame: where every pin is on screen (CSS pixels), and whether it faces the camera. */
  onLabels?: (labels: PinLabel[]) => void
}

export interface PinLabel {
  id: string
  x: number
  y: number
  front: boolean
  /** 0 far … 1 close: labels can grow as you come near. */
  near: number
}

export interface GlobeScene {
  setPins(pins: GlobePin[]): void
  /** Fly to a pin, then enter it. */
  flyTo(pin: GlobePin): void
  /** Back from a wood: pull out from where we went in. */
  pullBack(): void
  /** Stop drawing (a wood is open on top). */
  setPaused(paused: boolean): void
  resize(): void
  dispose(): void
}

const FOREST = 0x032201
const LIME = 0xb8fe1e
const MIST = 0xf0f4ed
const TEAL = 0x50808e

const GLOBE = {
  maxFps: 30,
  dots: 70000,
  startDistance: 4.2,
  minDistance: 1.06,
  maxDistance: 5.5,
  /** Closer than this, with a pin in the middle of the view, goes into the wood. */
  enterDistance: 1.16,
  /** And this far out again before a pin can be entered again. */
  rearmDistance: 1.45,
  enterDegrees: 4,
  /** Zooming in closer than this leans the view towards the nearest wood within pullDegrees. */
  pullFrom: 2.6,
  pullDegrees: 40,
  autoRotate: 0.35,
  /** Seconds of rest after a drag before the globe turns by itself again. */
  idleSeconds: 6,
  flySeconds: 2.4,
  pinHeight: 0.06,
}

function dotTexture(): THREE.Texture {
  const size = 64
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.35, 'rgba(255,255,255,0.9)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Ground units of the wood (woodScene) to globe units: a wood ~16 wide spans ~0.02 of the radius. */
const SEED_SPREAD = 0.0013
const SEED_COLOUR: Record<string, number> = { calm: TEAL, excited: LIME, tense: 0xe0566a, fatigued: 0xd2d6ef }

const v3 = (p: Vec3) => new THREE.Vector3(p[0], p[1], p[2])

export function createGlobeScene(canvas: HTMLCanvasElement, options: GlobeSceneOptions): GlobeScene {
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2))
  renderer.setClearColor(0x000000, 0)
  renderer.autoClear = false
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 0.005, 50)
  const sky = createGlobeSky(options.sky ?? 'none')
  // Orbits live around the Earth in its own scene (they pass behind it); they do not turn with it.
  const orbits = options.sky === 'liss-orbits' ? lissOrbits() : null
  if (orbits) scene.add(orbits.group)
  const orbitStyle = options.sky?.startsWith('orbit-') ? (options.sky.slice(6) as OrbitStyle) : null
  const particles = orbitStyle ? orbitParticles(orbitStyle, options.seedColours) : null
  if (particles) scene.add(particles.points)
  // A faint dotted path under pollen, fireflies and seeds, so the orbits keep their shape.
  const path = orbitStyle && orbitStyle !== 'pulse' ? orbitParticles('path') : null
  if (path) scene.add(path.points)
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => {
    disposables.push(x)
    return x
  }

  const globe = new THREE.Group()
  scene.add(globe)

  // The sea: the forest ground, a little lighter towards the rim.
  const seaMat = keep(
    new THREE.ShaderMaterial({
      uniforms: { uDeep: { value: new THREE.Color(FOREST) }, uRim: { value: new THREE.Color(0x0f2c0d) }, uTeal: { value: new THREE.Color(TEAL) } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uDeep; uniform vec3 uRim; uniform vec3 uTeal;
        varying vec3 vN; varying vec3 vView;
        void main() {
          float f = 1.0 - max(dot(normalize(vN), normalize(vView)), 0.0);
          vec3 c = mix(uDeep, uRim, smoothstep(0.0, 0.8, f));
          c = mix(c, uTeal, pow(f, 4.0) * 0.35);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  )
  const sea = new THREE.Mesh(keep(new THREE.SphereGeometry(0.998, 96, 64)), seaMat)
  globe.add(sea)

  // The land, in dots: mostly lime, some mist, a few olive, like the trip's particles.
  const dots = landDots(lowPower ? 40000 : GLOBE.dots)
  const pos = new Float32Array(dots.length * 3)
  const col = new Float32Array(dots.length * 3)
  const size = new Float32Array(dots.length)
  const lime = new THREE.Color(LIME)
  const mist = new THREE.Color(MIST)
  const olive = new THREE.Color(0x8fbf1a)
  const tmp = new THREE.Color()
  let s = 0x2f6b
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  dots.forEach((d, i) => {
    pos.set(d, i * 3)
    const r = rnd()
    tmp.copy(r < 0.72 ? lime : r < 0.9 ? olive : mist)
    col.set([tmp.r, tmp.g, tmp.b], i * 3)
    size[i] = 0.7 + rnd() * 0.6
  })
  const dotGeo = keep(new THREE.BufferGeometry())
  dotGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  dotGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  dotGeo.setAttribute('size', new THREE.BufferAttribute(size, 1))
  const dotTex = keep(dotTexture())
  const dotMat = keep(
    new THREE.ShaderMaterial({
      uniforms: { uMap: { value: dotTex }, uSize: { value: 1 }, uScale: { value: 1 }, uMax: { value: 6 } },
      vertexShader: /* glsl */ `
        attribute float size; attribute vec3 color;
        uniform float uSize; uniform float uScale; uniform float uMax;
        varying vec3 vColor; varying float vFace;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * position);
          vFace = dot(n, normalize(-mv.xyz));
          vColor = color;
          gl_PointSize = min(size * uSize * uScale / -mv.z, uMax * size);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor; varying float vFace;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          float a = t.a * smoothstep(-0.05, 0.35, vFace);
          if (a < 0.02) discard;
          gl_FragColor = vec4(vColor * (0.55 + 0.45 * smoothstep(0.0, 0.7, vFace)), a);
        }`,
      transparent: true,
      depthWrite: false,
    }),
  )
  globe.add(new THREE.Points(dotGeo, dotMat))

  // Hairline graticule every 30°.
  const lines: number[] = []
  for (let lat = -60; lat <= 60; lat += 30)
    for (let lon = -180; lon < 180; lon += 3) lines.push(...latLonToVec3(lat, lon, 1.001), ...latLonToVec3(lat, lon + 3, 1.001))
  for (let lon = -180; lon < 180; lon += 30)
    for (let lat = -87; lat < 87; lat += 3) lines.push(...latLonToVec3(lat, lon, 1.001), ...latLonToVec3(lat + 3, lon, 1.001))
  const gratGeo = keep(new THREE.BufferGeometry())
  gratGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
  const gratMat = keep(new THREE.LineBasicMaterial({ color: LIME, transparent: true, opacity: 0.07, depthWrite: false }))
  globe.add(new THREE.LineSegments(gratGeo, gratMat))

  // The air: a rim glow from teal to lime, behind the globe.
  const airMat = keep(
    new THREE.ShaderMaterial({
      uniforms: { uIn: { value: new THREE.Color(LIME) }, uOut: { value: new THREE.Color(TEAL) } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vView;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uIn; uniform vec3 uOut;
        varying vec3 vN; varying vec3 vView;
        void main() {
          // The shell's far side, seen around the globe: nothing at its own
          // edge, brightest where it meets the globe's edge (about -0.37).
          float d = dot(normalize(vN), normalize(vView));
          float glow = pow(clamp(-d / 0.4, 0.0, 1.0), 2.2);
          gl_FragColor = vec4(mix(uOut, uIn, glow), glow * 0.42);
        }`,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  globe.add(new THREE.Mesh(keep(new THREE.SphereGeometry(1.08, 64, 48)), airMat))

  // Pins.
  interface Placed {
    pin: GlobePin
    dir: THREE.Vector3
    group: THREE.Group
    head: THREE.Sprite
    ring: THREE.Mesh
    ringMat: THREE.MeshBasicMaterial
    seeds: THREE.Points
    seedMat: THREE.PointsMaterial
    phase: number
  }
  let placed: Placed[] = []
  const headMat = keep(new THREE.SpriteMaterial({ map: dotTex, color: LIME, transparent: true, depthWrite: false }))
  const haloMat = keep(new THREE.SpriteMaterial({ map: dotTex, color: LIME, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }))
  const stemMat = keep(new THREE.LineBasicMaterial({ color: LIME, transparent: true, opacity: 0.8 }))
  const ringGeo = keep(new THREE.RingGeometry(0.85, 1, 48))
  const stemGeo = keep(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]))

  // Marked places (MARKS): a vivid green dot with a soft halo that breathes over 6 s.
  const VIVID = 0x2bff4f
  const markMat = keep(new THREE.SpriteMaterial({ map: dotTex, color: VIVID, transparent: true, depthWrite: false }))
  const markHaloMat = keep(new THREE.SpriteMaterial({ map: dotTex, color: VIVID, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }))
  const marks = MARKS.map((m) => {
    const core = new THREE.Sprite(markMat)
    const halo = new THREE.Sprite(markHaloMat)
    const at = v3(latLonToVec3(m.lat, m.lon, 1.004))
    core.position.copy(at)
    halo.position.copy(at)
    globe.add(core, halo)
    return { core, halo }
  })

  function clearPins() {
    for (const p of placed) {
      globe.remove(p.group)
      p.ringMat.dispose()
      p.seedMat.dispose()
      p.seeds.geometry.dispose()
    }
    placed = []
  }

  function setPins(pins: GlobePin[]) {
    clearPins()
    placed = pins.map((pin, i) => {
      const dir = v3(latLonToVec3(pin.lat, pin.lon)).normalize()
      const group = new THREE.Group()
      group.position.copy(dir)
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
      const stem = new THREE.Line(stemGeo, stemMat)
      const head = new THREE.Sprite(headMat)
      const halo = new THREE.Sprite(haloMat)
      head.add(halo)
      halo.scale.setScalar(3)
      const ringMat = new THREE.MeshBasicMaterial({ color: LIME, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })
      const ring = new THREE.Mesh(ringGeo, ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.002
      // The wood's own plants, as coloured seeds on the ground, seen as you come close.
      const seedPos: number[] = []
      const seedCol: number[] = []
      const c = new THREE.Color()
      for (const plant of pin.record.plants ?? []) {
        seedPos.push(plant.x * SEED_SPREAD, 0.0008, plant.z * SEED_SPREAD)
        c.set(SEED_COLOUR[plant.quadrant] ?? LIME)
        seedCol.push(c.r, c.g, c.b)
      }
      const seedGeo = new THREE.BufferGeometry()
      seedGeo.setAttribute('position', new THREE.Float32BufferAttribute(seedPos, 3))
      seedGeo.setAttribute('color', new THREE.Float32BufferAttribute(seedCol, 3))
      const seedMat = new THREE.PointsMaterial({ size: 0.0018, map: dotTex, vertexColors: true, transparent: true, opacity: 0, depthWrite: false })
      const seeds = new THREE.Points(seedGeo, seedMat)
      group.add(stem, head, ring, seeds)
      globe.add(group)
      return { pin, dir, group, head, ring, ringMat, seeds, seedMat, phase: i * 1.7 }
    })
  }

  // Camera and hands.
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.minDistance = GLOBE.minDistance
  controls.maxDistance = GLOBE.maxDistance
  controls.zoomSpeed = 0.9
  controls.autoRotate = !options.reducedMotion
  controls.autoRotateSpeed = GLOBE.autoRotate
  const start = options.start ?? { lat: 30, lon: 10 }
  // Start a little west of and below the first wood, so it turns into view.
  camera.position.copy(v3(latLonToVec3(Math.max(-60, start.lat - 12), start.lon - 35, GLOBE.startDistance)))
  camera.lookAt(0, 0, 0)
  controls.update()

  let lastTouch = -Infinity
  let clock = 0
  controls.addEventListener('start', () => {
    controls.autoRotate = false
    lastTouch = Infinity
  })
  controls.addEventListener('end', () => {
    lastTouch = clock
  })

  // Tap a pin: fly there and go in.
  let downAt: { x: number; y: number } | null = null
  function onDown(e: PointerEvent) {
    downAt = { x: e.clientX, y: e.clientY }
  }
  function onUp(e: PointerEvent) {
    if (!downAt) return
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y)
    downAt = null
    if (moved > 6 || flight) return
    const rect = canvas.getBoundingClientRect()
    let best: Placed | null = null
    let bestD = 28
    for (const p of placed) {
      const sp = screenOf(p)
      if (!sp.front) continue
      const d = Math.hypot(sp.x - (e.clientX - rect.left), sp.y - (e.clientY - rect.top))
      if (d < bestD) {
        best = p
        bestD = d
      }
    }
    if (best) api.flyTo(best.pin)
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)

  const world = new THREE.Vector3()
  const toCam = new THREE.Vector3()
  function screenOf(p: Placed) {
    p.head.getWorldPosition(world)
    toCam.copy(camera.position).sub(world)
    const front = world.clone().normalize().dot(toCam.normalize()) > 0.05
    const ndc = world.clone().project(camera)
    const w = canvas.clientWidth || window.innerWidth
    const h = canvas.clientHeight || window.innerHeight
    return { x: (ndc.x * 0.5 + 0.5) * w, y: (-ndc.y * 0.5 + 0.5) * h, front: front && ndc.z < 1 }
  }

  // A flight: the camera's direction and distance glide from where they are to the target.
  interface Flight {
    fromDir: THREE.Vector3
    toDir: THREE.Vector3
    fromDist: number
    toDist: number
    t: number
    seconds: number
    then?: () => void
  }
  let flight: Flight | null = null
  let armed = true
  let prevDist = Infinity
  let paused = false
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

  function fly(toDir: THREE.Vector3, toDist: number, seconds: number, then?: () => void) {
    controls.enabled = false
    controls.autoRotate = false
    flight = {
      fromDir: camera.position.clone().normalize(),
      toDir: toDir.clone().normalize(),
      fromDist: camera.position.length(),
      toDist,
      t: 0,
      seconds: options.reducedMotion ? Math.min(seconds, 0.8) : seconds,
      then,
    }
  }

  function step(dt: number) {
    clock += dt
    const dist = camera.position.length()

    if (flight) {
      flight.t = Math.min(1, flight.t + dt / flight.seconds)
      const k = ease(flight.t)
      const q = new THREE.Quaternion().setFromUnitVectors(flight.fromDir, flight.toDir)
      const dir = flight.fromDir.clone().applyQuaternion(new THREE.Quaternion().slerp(q, k))
      // Out a little in the middle of a long flight, as a plane would.
      const arc = Math.sin(Math.PI * k) * Math.min(1.2, flight.fromDir.angleTo(flight.toDir)) * 0.6
      camera.position.copy(dir.multiplyScalar(flight.fromDist + (flight.toDist - flight.fromDist) * k + arc))
      camera.lookAt(0, 0, 0)
      if (flight.t >= 1) {
        const then = flight.then
        flight = null
        controls.enabled = true
        controls.update()
        prevDist = camera.position.length()
        lastTouch = clock
        then?.()
      }
    } else {
      if (!options.reducedMotion && !controls.autoRotate && clock - lastTouch > GLOBE.idleSeconds) controls.autoRotate = true
      // Slower turning and spinning the closer we are.
      const near = Math.max(0, Math.min(1, (dist - GLOBE.minDistance) / (GLOBE.startDistance - GLOBE.minDistance)))
      controls.rotateSpeed = 0.15 + 0.85 * near
      controls.autoRotateSpeed = GLOBE.autoRotate * (0.1 + 0.9 * near)
      controls.zoomSpeed = 0.5 + 0.6 * near
      // Zooming in leans towards the nearest wood, so a zoom near a pin
      // lands in it rather than in empty sea (Lina test, 14 Dec).
      if (dist < prevDist - 1e-4 && dist < GLOBE.pullFrom) {
        const wood = pinInView(camera.position.toArray() as Vec3, placed.map((x) => x.pin), GLOBE.pullDegrees)
        if (wood) {
          const to = v3(latLonToVec3(wood.lat, wood.lon)).normalize()
          const from = camera.position.clone().normalize()
          const k = Math.min(1, ((prevDist - dist) / Math.max(0.02, dist - GLOBE.enterDistance + 0.02)) * 1.1)
          const q = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(from, to), k)
          camera.position.copy(from.applyQuaternion(q).multiplyScalar(dist))
          camera.lookAt(0, 0, 0)
        }
      }
      controls.update()
      prevDist = camera.position.length()

      // Close on a pin: go in.
      const camDir = camera.position.toArray() as Vec3
      if (dist > GLOBE.rearmDistance) armed = true
      if (armed && dist < GLOBE.enterDistance) {
        const pin = pinInView(camDir, placed.map((p) => p.pin), GLOBE.enterDegrees)
        if (pin) {
          armed = false
          options.onEnter(pin)
        }
      }
    }

    // Pins keep a steady size on screen-ish: smaller as we come near.
    const pinScale = Math.max(0.0012, Math.min(0.03, (dist - 1) * 0.012))
    const markScale = Math.max(0.0015, Math.min(0.026, (dist - 1) * 0.0095))
    for (const m of marks) {
      m.core.scale.setScalar(markScale)
      m.halo.scale.setScalar(markScale * 3.2)
    }
    markHaloMat.opacity = 0.3 + 0.2 * Math.sin((clock * Math.PI * 2) / 6)
    for (const p of placed) {
      const stemLen = Math.max(0.004, Math.min(GLOBE.pinHeight, (dist - 1) * 0.03))
      p.group.children[0].scale.set(1, stemLen, 1)
      p.head.position.y = stemLen
      p.head.scale.setScalar(pinScale)
      // The ring breathes out over 4 s and fades: a swell, never a flash.
      const b = ((clock * 0.25 + p.phase) % 1 + 1) % 1
      p.ring.scale.setScalar(pinScale * (1.2 + 3.5 * b))
      p.ringMat.opacity = 0.5 * (1 - b)
      p.seedMat.opacity = Math.max(0, Math.min(1, (1.6 - dist) / 0.35))
    }

    const h = canvas.clientHeight || window.innerHeight
    // About a third of the gap between dots, at any zoom.
    dotMat.uniforms.uScale.value = h * renderer.getPixelRatio() * 0.0075
    // Close up the dots stay dots, not blobs.
    dotMat.uniforms.uMax.value = 5 * renderer.getPixelRatio()
    renderer.clear()
    orbits?.update(options.reducedMotion ? clock * 0.3 : clock)
    particles?.update(options.reducedMotion ? clock * 0.3 : clock, renderer.getPixelRatio(), h)
    path?.update(options.reducedMotion ? clock * 0.3 : clock, renderer.getPixelRatio(), h)
    if (sky) {
      // The globe's radius on screen, as a fraction of the height.
      const screenR = Math.tan(Math.asin(Math.min(1, 1 / dist))) / Math.tan((camera.fov * Math.PI) / 360) / 2
      sky.draw(renderer, options.reducedMotion ? clock * 0.3 : clock, screenR, canvas.clientWidth || window.innerWidth, h)
    }
    renderer.render(scene, camera)

    if (options.onLabels) {
      const nearK = Math.max(0, Math.min(1, (GLOBE.startDistance - dist) / (GLOBE.startDistance - GLOBE.minDistance)))
      options.onLabels(placed.map((p) => ({ id: p.pin.id, ...screenOf(p), near: nearK })))
    }
  }

  let last = performance.now()
  let acc = 0
  let raf = 0
  let disposed = false
  function frame() {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now
    if (document.hidden || paused) return
    acc += dt
    if (acc < 1 / GLOBE.maxFps - 0.002) return
    step(Math.min(acc, 0.1))
    acc = 0
  }

  const api: GlobeScene = {
    setPins,
    flyTo(pin) {
      const dir = v3(latLonToVec3(pin.lat, pin.lon))
      armed = false
      const far = camera.position.clone().normalize().angleTo(dir.clone().normalize())
      fly(dir, GLOBE.enterDistance - 0.04, GLOBE.flySeconds * (0.6 + 0.4 * Math.min(1, far / 1.5)), () => options.onEnter(pin))
    },
    pullBack() {
      armed = false
      fly(camera.position.clone(), 1.9, 1.6)
    },
    setPaused(next) {
      paused = next
      last = performance.now()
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
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
      controls.dispose()
      clearPins()
      sky?.dispose()
      orbits?.dispose()
      particles?.dispose()
      path?.dispose()
      for (const d of disposables) d.dispose()
      renderer.dispose()
    },
  }

  api.resize()
  raf = requestAnimationFrame(frame)
  return api
}
