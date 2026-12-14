/**
 * The Wood in 3D (Three.js): an empty ground where seeds fall and grow into
 * plants, all of them growing at the same time, for as long as the show lasts.
 *
 * - The plants: the same shapes as the trip's Garden and My forest
 *   (garden.ts growPlan + gardenParts.ts). Each plant's full shape is built
 *   once, when its seed is planted, into shared instanced meshes (one draw
 *   call each for bark, leaves, petals and flower centres, whatever the
 *   number of plants). Growth happens on the GPU: every instance carries its
 *   branch's timing, and the vertex shader reveals it at the plant's age, so
 *   nothing is rebuilt per frame and 100 plants grow together as cheaply as one.
 * - Growth: the seed falls (FALL_SECONDS), the trunk and branches grow and
 *   the leaves unfurl along them, the tips flower (GROW_SECONDS), and then the
 *   plant never stops: it goes on growing, slower and slower, taller and wider
 *   for the rest of the performance (afterGrowth in wood.ts, at most MORE_MAX).
 * - Wind, light and particles as in the app's Garden, and like there they
 *   follow the sound (setLook: the wood's median vibration through
 *   src/wiring/picture.ts): sway and tremble with slow gusts that also push
 *   the pollen and dim the sun a little; a circling sun, a sky light drifting
 *   between the wood's colours and a rim light; rain streaks; pollen drifting
 *   up, and on a night-sky wood stars and fireflies that glow slowly.
 *   Nothing flashes; a seed lands at most every few hundred ms.
 * - Camera: circles the wood slowly and pulls back smoothly as it widens.
 *   No touch control, so a stray hand never spins the projection.
 * - Battery: at most 30 frames a second, nothing drawn while the page is hidden.
 *
 * This file is new and only the performance app uses it; My forest and the
 * trip's Garden are untouched.
 */

import * as THREE from 'three'
import { mulberry32 } from '../../src/scape/random'
import { allowed, GROWN_BY, growPlan, type GardenForm } from '../../src/trip/garden'
import {
  along,
  barkTexture,
  bearsFruit,
  DEFAULT_FLOWER,
  newPlantColors,
  plantColors,
  posePetal,
  branchRadius,
  groundTexture,
  leafTexture,
  moteTexture,
  newFrame,
  petalTexture,
  placeBranch,
  STEPS,
  tipFraction,
  UP,
  type Frame,
} from '../../src/trip/gardenParts'
import type { VisualParams } from '../../src/trip/visualMap'
import { afterGrowth, FALL_SECONDS, GROW_SECONDS, MORE_MAX, MORE_RATE, MORE_SECONDS } from './wood'

/** One plant, ready to draw (colours already resolved to hex). */
export interface WoodScenePlant {
  /** Stable identity: the same key is never built twice. */
  key: string
  /** When it was planted (ms since 1970). */
  at: number
  form: GardenForm
  seed: number
  branching: number
  open: number
  bloom: number
  leafSize: number
  x: number
  z: number
  /** Trunk colour, tip colour, second landscape colour, ink. */
  from: string
  to: string
  to2: string
  ink: string
  stars: boolean
}

export interface WoodSceneOptions {
  reducedMotion: boolean
  /** Seconds from landing to flowers (default GROW_SECONDS). */
  growSeconds?: number
}

export interface WoodScene {
  /** The wood's plants, in planting order. New ones at the end fall and grow; a shorter list starts over. */
  setPlants(plants: WoodScenePlant[]): void
  /** Wind, light and particles for the wood's sound (null: the gentle default). Eases there over a few seconds. */
  setLook(look: VisualParams | null): void
  resize(): void
  dispose(): void
}

/** The wood's fixed motion and budgets. */
const WOOD = {
  /** Each plant drawn this much larger than in the trip (as My forest). */
  plantScale: 1.8,
  /** Wood sway per (height)² for the Garden's sway (wood plants are bigger: My forest's 0.012 for the Garden's 0.03). */
  swayPerGarden: 0.4,
  /** Gusts: sway up to × (1 + gust), on two slow waves (periods ~33 s and ~90 s, never a flash). */
  gust: 1.5,
  gustHz: [0.03, 0.011],
  /** The sun dims this much at the top of a gust (a passing cloud). */
  gustShade: 0.15,
  /** Rain drops per square unit of wood for each Garden drop (My forest: 20 for the Garden's 120), capped. */
  rainPerGarden: 1 / 6,
  rainMax: 1500,
  /** Pollen motes for each Garden mote, capped. */
  pollenPerGarden: 4.3,
  pollenMax: 700,
  skyDriftHz: 0.0035,
  barkScale: 1.4,
  orbitHz: 0.006,
  leavesPerPlant: 60,
  leavesPerBranch: 5,
  flowersPerPlant: 14,
  leafScale: 1.35,
  flowerScale: 1.5,
  camLift: 0.32,
  stars: 700,
  /** Seeds falling or settling at once, at most (more just wait to be drawn). */
  seedsMax: 128,
  seedSize: 0.05,
  /** Seconds a landed seed takes to sink into the ground. */
  settleSeconds: 1.5,
  maxFps: 30,
}

/** A colour that disappears on the dark ground falls back to ink. */
function visible(c: THREE.Color, ink: THREE.Color) {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.24 ? c.copy(ink) : c
}

interface Uniforms {
  uNow: { value: number }
  uGrowSec: { value: number }
  uMore: { value: number }
  uMoreSec: { value: number }
  uMoreMax: { value: number }
  uTime: { value: number }
  uSway: { value: number }
  uFlutterT: { value: number }
  uFlutter: { value: number }
}

const KIND = { bark: 0, leaf: 1, flower: 2 } as const

/**
 * Growth and wind in the vertex shader. Per instance:
 *   aGrow = (branch born, branch grow, segment index | leaf position, plant start in seconds)
 *   aRoot = where the plant stands (the point it keeps growing away from)
 */
function addGrowth(mat: THREE.Material, u: Uniforms, kind: number) {
  mat.defines = { ...(mat.defines ?? {}), WOOD_KIND: kind, WOOD_STEPS: `${STEPS}.0`, WOOD_GROWN_BY: GROWN_BY.toFixed(3) }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.vertexShader =
      `attribute vec4 aGrow;
attribute vec3 aRoot;
uniform float uNow;
uniform float uGrowSec;
uniform float uMore;
uniform float uMoreSec;
uniform float uMoreMax;
uniform float uTime;
uniform float uSway;
uniform float uFlutterT;
uniform float uFlutter;
float woodEase( float t ) { t = clamp( t, 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3( position );
float woodAge = uNow - aGrow.w;
float woodProg = clamp( woodAge / uGrowSec, 0.0, 1.0 );
float woodG = woodAge < 0.0 ? 0.0 : woodEase( ( woodProg - aGrow.x ) / max( aGrow.y, 1e-4 ) );
#if WOOD_KIND == 0
  float woodF = clamp( woodG * WOOD_STEPS - aGrow.z, 0.0, 1.0 );
  transformed.y = ( transformed.y + 0.5 ) * woodF - 0.5;
  transformed.xz *= woodF > 0.0 ? 0.35 + 0.65 * woodG : 0.0;
#elif WOOD_KIND == 1
  transformed *= woodEase( ( woodG - aGrow.z ) / 0.2 );
#else
  transformed *= woodAge < 0.0 ? 0.0 : woodEase( ( woodProg - WOOD_GROWN_BY ) / ( 1.0 - WOOD_GROWN_BY - 0.05 ) );
#endif`,
        )
        .replace(
          '#include <project_vertex>',
          `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
float woodAfter = max( 0.0, woodAge - uGrowSec );
float woodMore = min( uMoreMax, 1.0 + uMore * log( 1.0 + woodAfter / uMoreSec ) );
mvPosition.xyz = aRoot + ( mvPosition.xyz - aRoot ) * woodMore;
float windH = max( mvPosition.y, 0.0 );
float windP = uTime + dot( mvPosition.xz, vec2( 0.9, 0.6 ) );
mvPosition.x += uSway * windH * windH * sin( windP );
mvPosition.z += 0.4 * uSway * windH * windH * sin( windP * 1.3 + 1.7 );
float tremble = uFlutter * 0.012 * windH * sin( uFlutterT + dot( mvPosition.xyz, vec3( 23.0, 17.0, 19.0 ) ) );
mvPosition.x += tremble;
mvPosition.y += 0.5 * tremble;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
        )
  }
}

/** A growable instanced mesh with the growth attributes. */
class Batch {
  mesh: THREE.InstancedMesh
  count = 0
  private cap: number
  private grow!: THREE.InstancedBufferAttribute
  private root!: THREE.InstancedBufferAttribute
  private readonly scene: THREE.Scene
  private readonly base: THREE.BufferGeometry
  private readonly material: THREE.Material

  constructor(scene: THREE.Scene, base: THREE.BufferGeometry, material: THREE.Material, cap: number) {
    this.scene = scene
    this.base = base
    this.material = material
    this.cap = cap
    this.mesh = this.make(cap)
    scene.add(this.mesh)
  }

  private make(cap: number) {
    const geo = this.base.clone()
    this.grow = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
    this.root = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
    geo.setAttribute('aGrow', this.grow)
    geo.setAttribute('aRoot', this.root)
    const mesh = new THREE.InstancedMesh(geo, this.material, cap)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
    mesh.count = 0
    // Bounds come from the base geometry, not the spread-out instances: never cull.
    mesh.frustumCulled = false
    return mesh
  }

  /** Room for `extra` more instances, keeping what is there. */
  reserve(extra: number) {
    if (this.count + extra <= this.cap) return
    let cap = this.cap
    while (cap < this.count + extra) cap *= 2
    const old = this.mesh
    const oldGrow = this.grow
    const oldRoot = this.root
    const next = this.make(cap)
    ;(next.instanceMatrix.array as Float32Array).set((old.instanceMatrix.array as Float32Array).subarray(0, this.count * 16))
    ;(next.instanceColor!.array as Float32Array).set((old.instanceColor!.array as Float32Array).subarray(0, this.count * 3))
    ;(this.grow.array as Float32Array).set((oldGrow.array as Float32Array).subarray(0, this.count * 4))
    ;(this.root.array as Float32Array).set((oldRoot.array as Float32Array).subarray(0, this.count * 3))
    this.scene.remove(old)
    old.geometry.dispose()
    old.dispose()
    this.mesh = next
    this.cap = cap
    this.scene.add(next)
  }

  push(m: THREE.Matrix4, c: THREE.Color, g: [number, number, number, number], root: THREE.Vector3) {
    const i = this.count++
    this.mesh.setMatrixAt(i, m)
    this.mesh.setColorAt(i, c)
    this.grow.setXYZW(i, g[0], g[1], g[2], g[3])
    this.root.setXYZ(i, root.x, root.y, root.z)
  }

  commit() {
    this.mesh.count = this.count
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.grow.needsUpdate = true
    this.root.needsUpdate = true
  }

  clear() {
    this.count = 0
    this.commit()
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}

export function createWoodScene(canvas: HTMLCanvasElement, options: WoodSceneOptions): WoodScene {
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4
  const motion = options.reducedMotion ? 0.35 : 1
  const rng = mulberry32(0x0d00d)
  const originMs = Date.now()

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5))
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  const fog = new THREE.FogExp2(0x032201, 0.25)
  scene.fog = fog
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 120)

  let ink = new THREE.Color('#f0f4ed')
  const skyFrom = new THREE.Color(0x50808e)
  const skyTo = new THREE.Color(0xb8fe1e)
  const skyFromGoal = skyFrom.clone()
  const skyToGoal = skyTo.clone()
  const tint = new THREE.Color()
  const hemi = new THREE.HemisphereLight(0xf0f4ed, 0x183516, 1.7)
  const sun = new THREE.DirectionalLight(0xf0f4ed, 1.3)
  const rim = new THREE.DirectionalLight(0xb8fe1e, 0.9)
  scene.add(hemi, sun, rim)

  const u: Uniforms = {
    uNow: { value: 0 },
    uGrowSec: { value: options.growSeconds ?? GROW_SECONDS },
    uMore: { value: MORE_RATE },
    uMoreSec: { value: MORE_SECONDS },
    uMoreMax: { value: MORE_MAX },
    uTime: { value: 0 },
    uSway: { value: 0 },
    uFlutterT: { value: 0 },
    uFlutter: { value: 0 },
  }
  const barkTex = barkTexture(rng)
  const leafTex = leafTexture()
  const petalTex = petalTexture()
  const moteTex = moteTexture()
  const groundTex = groundTexture(rng)
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95, metalness: 0 })
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.7 })
  const petalMat = new THREE.MeshStandardMaterial({
    map: petalTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.5,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.18,
  })
  const centreMat = new THREE.MeshStandardMaterial({ roughness: 0.6 })
  addGrowth(barkMat, u, KIND.bark)
  addGrowth(leafMat, u, KIND.leaf)
  addGrowth(petalMat, u, KIND.flower)
  addGrowth(centreMat, u, KIND.flower)

  const barkGeo = new THREE.CylinderGeometry(0.82, 1, 1, 6, 1, true)
  const leafGeo = new THREE.PlaneGeometry(1, 1)
  leafGeo.translate(0.5, 0, 0)
  const petalGeo = new THREE.PlaneGeometry(1, 0.5)
  petalGeo.translate(0.5, 0, 0)
  const centreGeo = new THREE.SphereGeometry(1, 8, 6)
  const bark = new Batch(scene, barkGeo, barkMat, 4096)
  const leaves = new Batch(scene, leafGeo, leafMat, 1024)
  const petals = new Batch(scene, petalGeo, petalMat, 512)
  const centres = new Batch(scene, centreGeo, centreMat, 128)
  const batches = [bark, leaves, petals, centres]

  // Ground: one mossy disc that widens with the wood.
  groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64),
    new THREE.MeshStandardMaterial({ map: groundTex, transparent: true, depthWrite: false, roughness: 1 }),
  )
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)

  // Stars, shown when most of the wood is a night sky.
  const starPts = new Float32Array(WOOD.stars * 3)
  for (let i = 0; i < WOOD.stars; i++) {
    const th = rng() * Math.PI * 2
    const ph = Math.acos(rng() * 0.9)
    const r = 30 + rng() * 10
    starPts[i * 3] = r * Math.sin(ph) * Math.cos(th)
    starPts[i * 3 + 1] = r * Math.cos(ph)
    starPts[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPts, 3))
  const starMat = new THREE.PointsMaterial({ size: 0.08, color: ink, fog: false, transparent: true, opacity: 0 })
  const stars = new THREE.Points(starGeo, starMat)
  scene.add(stars)
  let starsGoal = 0

  const particleScale = lowPower ? 0.5 : 1

  // Rain: one line buffer, two points per drop; a drop that reaches the ground starts again at the top, anywhere over the wood.
  const rainCap = Math.round(WOOD.rainMax * particleScale)
  const rainPos = new Float32Array(rainCap * 6)
  const rainX = new Float32Array(rainCap)
  const rainY = new Float32Array(rainCap)
  const rainZ = new Float32Array(rainCap)
  const rainV = new Float32Array(rainCap)
  for (let i = 0; i < rainCap; i++) rainV[i] = 0.75 + 0.5 * rng()
  /** Drops below this index have a place; the rest get one, anywhere in the air, when first shown. */
  let rainPlaced = 0
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  rainGeo.setDrawRange(0, 0)
  const rainMat = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0, depthWrite: false })
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  scene.add(rain)

  // Pollen drifting up through the wood (positions in a unit disc, scaled to the wood); fireflies on a night sky.
  const motes = Math.round(WOOD.pollenMax * particleScale)
  const pollenBase = new Float32Array(motes * 3)
  const pollenPhase = new Float32Array(motes)
  for (let i = 0; i < motes; i++) {
    const a = rng() * Math.PI * 2
    const r = Math.sqrt(rng())
    pollenBase[i * 3] = Math.cos(a) * r
    pollenBase[i * 3 + 1] = rng()
    pollenBase[i * 3 + 2] = Math.sin(a) * r
    pollenPhase[i] = rng() * Math.PI * 2
  }
  const pollenPos = new Float32Array(motes * 3)
  const pollenGeo = new THREE.BufferGeometry()
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3).setUsage(THREE.DynamicDrawUsage))
  const pollenMat = new THREE.PointsMaterial({
    map: moteTex,
    size: 0.03,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: skyTo.clone(),
  })
  const pollen = new THREE.Points(pollenGeo, pollenMat)
  pollen.frustumCulled = false
  scene.add(pollen)

  // The sound's picture (gardenScene's START until a sound sets it), and where it is easing to.
  const DEFAULT_LOOK = {
    gardenSway: 0.03,
    gardenSwayHz: 0.08,
    gardenFlutter: 0.08,
    gardenFlutterHz: 1.4,
    gardenRain: 120,
    gardenRainSpeed: 1.4,
    gardenRainSlant: 0.15,
    gardenPollen: 60,
    gardenPollenDrift: 0.02,
    gardenLight: 1,
    gardenLightTurn: 0.02,
  }
  type LookKey = keyof typeof DEFAULT_LOOK
  const look = { ...DEFAULT_LOOK }
  const lookGoal = { ...DEFAULT_LOOK }
  const lookKeys = Object.keys(DEFAULT_LOOK) as LookKey[]

  // Falling seeds: small glowing spheres, placed each frame.
  const seedMat = new THREE.MeshStandardMaterial({ roughness: 0.4, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.9 })
  const seedMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), seedMat, WOOD.seedsMax)
  seedMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(WOOD.seedsMax * 3), 3)
  seedMesh.count = 0
  seedMesh.frustumCulled = false
  scene.add(seedMesh)

  interface Placed {
    key: string
    at: number
    x: number
    z: number
    colour: THREE.Color
    /** Full height of the grown plant (scene units, before the slow growth). */
    height: number
  }
  let placed: Placed[] = []
  let tallest = 0.3
  let radius = 0.6

  // Scratch objects for building.
  const dummy = new THREE.Object3D()
  const place = new THREE.Matrix4()
  const world = new THREE.Matrix4()
  const pa = new THREE.Vector3()
  const pb = new THREE.Vector3()
  const pd = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const rootV = new THREE.Vector3()
  const from = new THREE.Color()
  const to = new THREE.Color()
  const to2 = new THREE.Color()
  const plantInk = new THREE.Color()
  const col = new THREE.Color()
  const colors = newPlantColors()

  /** One plant's full shape, appended to the batches with its growth timing. */
  function build(p: WoodScenePlant): Placed {
    const plan = growPlan(p.form, p.seed)
    const r = mulberry32(p.seed ^ 0x5bd1e995)
    const start = (p.at - originMs) / 1000 + FALL_SECONDS
    plantInk.set(p.ink)
    visible(from.set(p.from), plantInk)
    visible(to.set(p.to), plantInk)
    visible(to2.set(p.to2), plantInk)
    // The plant's own tint (bark reach, leaf hue, petal colour), as in My forest.
    plantColors(p.form.tint, from, to, to2, plantInk, colors)
    rootV.set(p.x, 0, p.z)
    place.compose(
      rootV,
      new THREE.Quaternion().setFromAxisAngle(UP, r() * Math.PI * 2),
      new THREE.Vector3(WOOD.plantScale, WOOD.plantScale, WOOD.plantScale),
    )

    const frames: Frame[] = plan.map(newFrame)
    const hasChild = new Uint8Array(plan.length)
    let top = 0.05
    for (const b of plan) {
      if (b.parent >= 0 && !frames[b.parent].live) continue
      if (!allowed(b, p.branching)) continue
      placeBranch(b, frames, p.form, p.open, 0)
      frames[b.id].live = true
      if (b.parent >= 0) hasChild[b.parent] = 1
      along(frames[b.id], 1, pa, tmp)
      if (pa.y > top) top = pa.y
    }
    const live = plan.filter((b) => frames[b.id].live)

    // Branches: STEPS segments each; segment j shows as the branch grows past it.
    bark.reserve(live.length * STEPS)
    for (const b of live) {
      const fr = frames[b.id]
      const r0 = branchRadius(b) * WOOD.barkScale
      const tipFrac = tipFraction(b, p.form)
      along(fr, 0, pa, tmp)
      for (let j = 0; j < STEPS; j++) {
        along(fr, (j + 1) / STEPS, pb, tmp)
        const rad = r0 * (1 - (1 - tipFrac) * ((j + 0.5) / STEPS))
        dummy.position.copy(pa).add(pb).multiplyScalar(0.5)
        dummy.quaternion.setFromUnitVectors(UP, tmp.copy(pb).sub(pa).normalize())
        dummy.scale.set(rad, Math.max(1e-4, pa.distanceTo(pb)), rad)
        dummy.updateMatrix()
        col.copy(from).lerp(colors.barkTop, Math.min(1, dummy.position.y / Math.max(0.2, top)))
        bark.push(world.multiplyMatrices(place, dummy.matrix), col, [b.born, b.grow, j, start], rootV)
        pa.copy(pb)
      }
    }

    // Leaves along each side branch; each unfurls when the branch has grown past it.
    if (p.form.leaf !== 'none') {
      leaves.reserve(WOOD.leavesPerPlant)
      let count = 0
      for (const b of live) {
        if (b.depth === 0) continue
        for (let k = 0; k < WOOD.leavesPerBranch && count < WOOD.leavesPerPlant; k++) {
          const at = 0.3 + 0.7 * r()
          along(frames[b.id], at, pa, pd)
          dummy.position.copy(pa)
          dummy.quaternion.setFromUnitVectors(UP, pd)
          dummy.rotateY(r() * Math.PI * 2)
          dummy.rotateZ(0.55)
          dummy.rotateX(0.5)
          const s = 0.03 * WOOD.leafScale * (0.7 + 0.5 * r()) * p.leafSize
          if (p.form.leaf === 'long') dummy.scale.set(s * 3.4, s * 0.6, 1)
          else if (p.form.leaf === 'needle') dummy.scale.set(s * 2, s * 0.18, 1)
          else if (p.form.leaf === 'fan') dummy.scale.set(s * 1.5, s * 1.4, 1)
          else if (p.form.leaf === 'frond') dummy.scale.set(s * 3, s * 0.3, 1)
          else dummy.scale.set(s * 1.7, s, 1)
          dummy.updateMatrix()
          if (r() < 0.35) col.copy(colors.leafA)
          else col.copy(colors.leafB).lerp(to2, r())
          leaves.push(world.multiplyMatrices(place, dummy.matrix), col, [b.born, b.grow, at, start], rootV)
          count++
        }
      }
    }

    // Flowers (or fruit) at the tips, in the plant's own style (src/wiring/plants.ts):
    // they open through the end of the growth, as far as the plant's bloom.
    const bloom = Math.min(1, Math.max(0, p.bloom))
    if (bloom > 0.02) {
      const flower = p.form.flower ?? DEFAULT_FLOWER
      petals.reserve(WOOD.flowersPerPlant * flower.petals)
      centres.reserve(WOOD.flowersPerPlant)
      let flowers = 0
      for (const b of live) {
        if (flowers >= WOOD.flowersPerPlant) break
        if (hasChild[b.id]) continue
        along(frames[b.id], 1, pa, pd)
        const rad = 0.05 * WOOD.flowerScale * bloom
        const turn = (b.id * 1.7) % (Math.PI * 2)
        const fruit = bearsFruit(b.id, p.seed, flower.fruit)
        if (!fruit) {
          for (let k = 0; k < flower.petals; k++) {
            posePetal(dummy, pa, pd, flower, k, bloom, turn, 0, rad)
            petals.push(world.multiplyMatrices(place, dummy.matrix), colors.petal, [0, 1, 0, start], rootV)
          }
        }
        dummy.position.copy(pa)
        dummy.quaternion.identity()
        dummy.scale.setScalar(Math.max(0.002, rad * (fruit ? 0.45 : 0.22)))
        dummy.updateMatrix()
        centres.push(world.multiplyMatrices(place, dummy.matrix), fruit ? colors.fruit : plantInk, [0, 1, 0, start], rootV)
        flowers++
      }
    }
    return { key: p.key, at: p.at, x: p.x, z: p.z, colour: to.clone(), height: top * WOOD.plantScale }
  }

  function setPlants(plants: WoodScenePlant[]) {
    const keep = placed.length <= plants.length && placed.every((q, i) => q.key === plants[i].key)
    if (!keep) {
      for (const b of batches) b.clear()
      placed = []
    }
    for (let i = placed.length; i < plants.length; i++) placed.push(build(plants[i]))
    for (const b of batches) b.commit()

    // The wood's look follows its plants: sky colours, ink, stars.
    if (plants.length > 0) {
      ink = new THREE.Color(plants[0].ink)
      skyFromGoal.set(0, 0, 0)
      skyToGoal.set(0, 0, 0)
      let night = 0
      for (const p of plants) {
        skyFromGoal.add(visible(new THREE.Color(p.from), ink))
        skyToGoal.add(visible(new THREE.Color(p.to), ink))
        if (p.stars) night++
      }
      skyFromGoal.multiplyScalar(1 / plants.length)
      skyToGoal.multiplyScalar(1 / plants.length)
      starsGoal = night * 2 > plants.length ? 0.45 : 0
    } else {
      skyFromGoal.set(0x50808e)
      skyToGoal.set(0xb8fe1e)
      starsGoal = 0
    }
    tallest = Math.max(0.3, ...placed.map((q) => q.height))
  }

  let orbit = 0.6
  let dist = 2.4
  let lookY = 0.2
  let time = 0
  let rise = 0
  let windDrift = 0
  let sunAngle = rng() * Math.PI * 2
  let last = performance.now()
  let acc = 0
  let raf = 0
  let disposed = false
  const ease = (t: number) => {
    const x = Math.min(1, Math.max(0, t))
    return x * x * (3 - 2 * x)
  }

  function draw(dt: number) {
    time += dt
    const nowS = (Date.now() - originMs) / 1000
    u.uNow.value = nowS
    const k = Math.min(1, dt * 0.25)
    // The sound's picture eases in over ~8 s (the sound itself glides over 30 s).
    const kl = Math.min(1, dt / 8)
    for (const key of lookKeys) look[key] += (lookGoal[key] - look[key]) * kl
    // Gusts: two slow waves, 0 (calm) … 1 (a gust).
    const g = 0.5 + 0.3 * Math.sin(time * WOOD.gustHz[0] * Math.PI * 2) + 0.2 * Math.sin(time * WOOD.gustHz[1] * Math.PI * 2 + 1.3)
    const gust = g * g
    u.uSway.value = look.gardenSway * WOOD.swayPerGarden * (1 + WOOD.gust * gust) * motion
    u.uFlutter.value = look.gardenFlutter * (0.7 + 0.6 * gust) * motion
    u.uTime.value += dt * motion * look.gardenSwayHz * (1 + 0.5 * gust) * Math.PI * 2
    u.uFlutterT.value += dt * motion * Math.min(3, look.gardenFlutterHz) * Math.PI * 2
    sunAngle += dt * motion * look.gardenLightTurn
    orbit += dt * motion * WOOD.orbitHz * Math.PI * 2
    rise += dt * motion * look.gardenPollenDrift * 1.5
    windDrift += dt * motion * 0.05 * (0.3 + gust)

    // The wood widens as plants arrive; everything that depends on its size eases there.
    const goalRadius = placed.length > 0 ? Math.sqrt(placed.length + 0.35) * 1.1 : 0.6
    radius += (goalRadius - radius) * k
    // Plants never stop growing: frame the oldest one's size now (the tallest is never larger).
    const oldestAfter = placed.length > 0 ? (Date.now() - placed[0].at) / 1000 - FALL_SECONDS - u.uGrowSec.value : 0
    const grownTall = tallest * afterGrowth(oldestAfter)
    const height = Math.max(0.6, grownTall * 1.3)
    ground.scale.setScalar(radius + 0.8)
    fog.density = 0.6 / Math.max(4, radius * 2.4)
    const goalDist = Math.max(2.2, radius * 2.0 + grownTall * 0.9)
    dist += (goalDist - dist) * k
    const goalLook = placed.length > 0 ? tallest * 0.45 : 0.15
    lookY += (goalLook - lookY) * k

    // Seeds: fall from above the wood, land, sink into the ground.
    let n = 0
    const top = Math.max(1.6, height + 1)
    for (let i = placed.length - 1; i >= 0 && n < WOOD.seedsMax; i--) {
      const q = placed[i]
      const age = (Date.now() - q.at) / 1000
      if (age > FALL_SECONDS + WOOD.settleSeconds) {
        // Older plants are planted in order: once one has settled, the earlier ones have too.
        if (age > FALL_SECONDS + WOOD.settleSeconds + 5) break
        continue
      }
      if (age < 0) continue
      const t = Math.min(1, age / FALL_SECONDS)
      const y = top * (1 - t * t)
      const drift = (1 - t) * 0.3
      const sink = age > FALL_SECONDS ? 1 - ease((age - FALL_SECONDS) / WOOD.settleSeconds) : 1
      dummy.position.set(q.x + Math.cos(q.at * 0.001 + age) * drift, y + WOOD.seedSize, q.z + Math.sin(q.at * 0.001 + age) * drift)
      dummy.quaternion.identity()
      dummy.scale.setScalar(WOOD.seedSize * Math.max(0.001, sink))
      dummy.updateMatrix()
      seedMesh.setMatrixAt(n, dummy.matrix)
      seedMesh.setColorAt(n, q.colour)
      n++
    }
    seedMesh.count = n
    seedMesh.instanceMatrix.needsUpdate = true
    if (seedMesh.instanceColor) seedMesh.instanceColor.needsUpdate = true

    const night = starsGoal > 0
    const airRadius = radius + 0.5

    // Rain through the wood, from the sound's rain (none on a night sky, none before the first seed).
    const drops = placed.length === 0 || night ? 0 : Math.min(rainCap, Math.round(Math.PI * airRadius * airRadius * look.gardenRain * WOOD.rainPerGarden * particleScale))
    rainMat.opacity += ((drops > 0 ? 0.28 : 0) - rainMat.opacity) * k
    if (drops > 0 || rainMat.opacity > 0.01) {
      // While the rain fades out, the drops already falling keep falling.
      const shown = drops > 0 ? drops : rainGeo.drawRange.count / 2
      const fall = look.gardenRainSpeed * motion * dt
      const slant = Math.tan(look.gardenRainSlant * (1 + 0.5 * gust))
      const len = 0.04 + 0.03 * look.gardenRainSpeed
      const top = height + 0.5
      for (let i = 0; i < shown; i++) {
        const fresh = i >= rainPlaced
        rainY[i] -= fall * rainV[i]
        rainX[i] += fall * rainV[i] * slant
        if (fresh || rainY[i] < 0) {
          const a = rng() * Math.PI * 2
          const r = Math.sqrt(rng()) * airRadius
          rainY[i] = fresh ? rng() * top : top
          rainX[i] = Math.cos(a) * r - slant * (top - rainY[i])
          rainZ[i] = Math.sin(a) * r
        }
        const o = i * 6
        rainPos[o] = rainX[i]
        rainPos[o + 1] = rainY[i]
        rainPos[o + 2] = rainZ[i]
        rainPos[o + 3] = rainX[i] - slant * len
        rainPos[o + 4] = rainY[i] + len
        rainPos[o + 5] = rainZ[i]
      }
      rainPlaced = Math.max(rainPlaced, shown)
      rainGeo.setDrawRange(0, shown * 2)
      ;(rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }
    rainMat.color.copy(ink)

    // Pollen through the wood, only once there is a wood; pushed along by the gusts. Fireflies on a night sky.
    const shownMotes = Math.min(motes, Math.round(look.gardenPollen * WOOD.pollenPerGarden * particleScale))
    pollenGeo.setDrawRange(0, shownMotes)
    const glow = night ? 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(time * 0.6)) : 0.5 // fireflies: a slow glow, ~0.1 Hz
    pollenMat.opacity += ((placed.length > 0 ? glow : 0) - pollenMat.opacity) * Math.max(k, night ? 0.5 : 0)
    pollenMat.size += ((night ? 0.05 : 0.03) - pollenMat.size) * k
    for (let i = 0; i < shownMotes; i++) {
      const o = i * 3
      const ph = pollenPhase[i]
      let bx = pollenBase[o] + windDrift * (0.7 + 0.3 * Math.sin(ph))
      bx = ((((bx + 1) % 2) + 2) % 2) - 1
      pollenPos[o] = bx * airRadius + 0.08 * Math.sin(time * 0.3 + ph)
      pollenPos[o + 1] = ((pollenBase[o + 1] + rise * (0.6 + 0.4 * Math.sin(ph)) / height) % 1) * height
      pollenPos[o + 2] = pollenBase[o + 2] * airRadius + 0.08 * Math.cos(time * 0.27 + ph * 1.3)
    }
    ;(pollenGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true
    starMat.opacity += (starsGoal - starMat.opacity) * k

    // Light: a circling sun; the sky drifts between the wood's start and destination colours.
    skyFrom.lerp(skyFromGoal, k)
    skyTo.lerp(skyToGoal, k)
    if (night) pollenMat.color.copy(skyTo)
    else pollenMat.color.copy(skyTo).lerp(ink, 0.5)
    tint.copy(skyFrom).lerp(skyTo, 0.5 + 0.5 * Math.sin(time * WOOD.skyDriftHz * Math.PI * 2))
    hemi.color.copy(ink).lerp(tint, 0.35)
    const light = look.gardenLight
    hemi.intensity = 1.6 * light
    sun.color.copy(ink).lerp(tint, 0.2)
    sun.intensity = 1.3 * light * (1 - WOOD.gustShade * gust)
    sun.position.set(Math.cos(sunAngle) * 6, 6 + Math.sin(sunAngle * 0.7), Math.sin(sunAngle) * 6)
    rim.color.copy(skyTo).lerp(ink, 0.3)
    rim.intensity = 0.9 * light
    rim.position.set(-Math.cos(orbit) * 6, tallest + 1.5, -Math.sin(orbit) * 6)

    camera.position.set(Math.cos(orbit) * dist, lookY + dist * WOOD.camLift, Math.sin(orbit) * dist)
    camera.lookAt(0, lookY, 0)
    renderer.render(scene, camera)
  }

  function frame() {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.1)
    last = now
    if (document.hidden) return
    acc += dt
    if (acc < 1 / WOOD.maxFps - 0.002) return
    draw(Math.min(acc, 0.1))
    acc = 0
  }

  const api: WoodScene = {
    setPlants,
    setLook(v) {
      for (const key of lookKeys) lookGoal[key] = v ? v[key] : DEFAULT_LOOK[key]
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
      for (const b of batches) b.dispose()
      scene.traverse((o) => {
        const obj = o as THREE.Mesh
        obj.geometry?.dispose()
        const mat = obj.material as THREE.Material | THREE.Material[] | undefined
        for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.dispose()
      })
      for (const g of [barkGeo, leafGeo, petalGeo, centreGeo]) g.dispose()
      for (const t of [barkTex, leafTex, petalTex, moteTex, groundTex]) t.dispose()
      renderer.dispose()
    },
  }

  api.resize()
  frame()
  return api
}
