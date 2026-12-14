/**
 * Backgrounds for the globe of woods: "space frequencies" (Doc, 14 Dec 2026).
 * Drawn behind the globe, on its own full-screen layer, in the Plantavibras
 * palette; slow (nothing faster than a slow swell, never a flash).
 *
 * - chladni: sand on a vibrating plate. Dots gather on the nodal lines of a
 *   Chladni pattern whose mode drifts slowly from one shape to the next.
 * - ripples: the Earth as a sound source; dotted rings of a standing wave
 *   move out from it and fade into space.
 * - spectrum: stars, and a circular spectrum around the globe, its bars
 *   breathing like a slow analyser.
 * - lissajous: the pad's Lissajous figures (lalluvia), large and faint,
 *   turning slowly in three ratios, over a field of stars.
 * - liss-orbits: 3D Lissajous knots around the Earth, like orbits, passing
 *   behind and in front of it (drawn in the globe's own scene: lissOrbits).
 * - liss-trace: an oscilloscope pen tracing one figure in dots, its trail
 *   fading, the ratio wandering 3:2 → 5:4 → 4:3.
 * - liss-harmonograph: a damped Lissajous (a pendulum harmonograph), a
 *   rosette that slowly re-draws itself as its phases drift.
 * - liss-table: a Lissajous table, ratios 1–4 by 1–5, small and faint
 *   around the globe, each turning at its own pace.
 * - liss-phosphor: one large figure as glowing phosphor, morphing slowly.
 * - orbit-*: the orbits as particles, like the Wood's pollen and fireflies
 *   and the globe's own dots (orbitParticles): pollen drifting along them,
 *   fireflies barely moving and glowing on and off over 30–50 s, a dotted path with slow pulses of light
 *   travelling along it, or the saved woods' seeds in their quadrant colours.
 */

import * as THREE from 'three'

export const SKIES = ['none', 'chladni', 'ripples', 'spectrum', 'lissajous', 'liss-orbits', 'liss-trace', 'liss-harmonograph', 'liss-table', 'liss-phosphor', 'orbit-pollen', 'orbit-fireflies', 'orbit-pulse', 'orbit-seeds'] as const
export type Sky = (typeof SKIES)[number]

/** The globe's background (Doc picked fireflies on the orbits, 14 Dec 2026). */
export const DEFAULT_SKY: Sky = 'orbit-fireflies'

export function skyOf(value: string | null | undefined): Sky {
  return (SKIES as readonly string[]).includes(value ?? '') ? (value as Sky) : 'none'
}

const MODE: Record<Sky, number> = {
  none: 0,
  chladni: 1,
  ripples: 2,
  spectrum: 3,
  lissajous: 4,
  'liss-orbits': 4,
  'liss-trace': 4,
  'liss-harmonograph': 4,
  'liss-table': 4,
  'liss-phosphor': 4,
  'orbit-pollen': 4,
  'orbit-fireflies': 4,
  'orbit-pulse': 4,
  'orbit-seeds': 4,
}

export interface GlobeSky {
  /** Seconds, the globe's size on screen as a fraction of the height (radius), and the screen size. */
  draw(renderer: THREE.WebGLRenderer, time: number, globeRadius: number, width: number, height: number): void
  dispose(): void
}

const fragment = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec2 uRes;
  uniform float uR;
  uniform int uMode;
  uniform vec3 uLime;
  uniform vec3 uTeal;
  uniform vec3 uMist;
  uniform vec3 uLav;
  #define PI 3.14159265

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(float x) { float i = floor(x); float f = fract(x); return mix(hash(vec2(i, 1.3)), hash(vec2(i + 1.0, 1.3)), f * f * (3.0 - 2.0 * f)); }

  // Stars: one per cell at most, glowing slowly (periods of 8–20 s).
  float stars(vec2 p, float scale, float density) {
    vec2 g = p * scale;
    vec2 cell = floor(g);
    float h = hash(cell);
    if (h > density) return 0.0;
    vec2 at = cell + vec2(hash(cell + 7.1), hash(cell + 3.7));
    float d = length(g - at);
    float tw = 0.55 + 0.45 * sin(uTime * (0.3 + 0.5 * hash(cell + 1.9)) + h * 40.0);
    return smoothstep(0.09, 0.0, d) * tw;
  }

  // A dot grid: 1 at each dot's centre, for "sand".
  float dotAt(vec2 p, float scale, out vec2 cell) {
    vec2 g = p * scale;
    cell = floor(g);
    vec2 at = cell + 0.5 + 0.35 * (vec2(hash(cell), hash(cell + 5.3)) - 0.5);
    return smoothstep(0.2, 0.05, length(g - at));
  }

  void main() {
    vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
    float r = length(p);
    float a = atan(p.y, p.x);
    vec3 col = vec3(0.0);
    float alpha = 0.0;
    float outside = smoothstep(uR * 0.98, uR * 1.04, r);

    if (uMode == 1) {
      // Chladni: cos(n x)cos(m y) - cos(m x)cos(n y) = 0, the mode drifting.
      vec2 q = p * 0.8;
      float t = uTime * 0.035;
      float n = 3.0 + 2.0 * (0.5 + 0.5 * sin(t));
      float m = 5.0 + 3.0 * (0.5 + 0.5 * sin(t * 0.73 + 1.0));
      float c = cos(n * PI * q.x) * cos(m * PI * q.y) - cos(m * PI * q.x) * cos(n * PI * q.y);
      vec2 cell;
      float d = dotAt(p, 220.0, cell);
      float onLine = smoothstep(0.12, 0.0, abs(c));
      float sand = d * onLine * (0.6 + 0.4 * hash(cell + 9.0));
      col = mix(uLime, uMist, step(0.85, hash(cell + 2.0)));
      alpha = sand * 0.95 * outside;
    } else if (uMode == 2) {
      // Rings from the Earth: a slow outgoing wave, dotted, fading into space.
      float x = r - uR;
      float wave = sin(x * 70.0 - uTime * 0.9);
      float ring = smoothstep(0.82, 0.98, wave);
      float dots = smoothstep(0.35, 0.1, abs(fract(a * 90.0 / PI + x * 6.0) - 0.5));
      float fade = exp(-max(x, 0.0) * 2.2);
      float second = smoothstep(0.9, 1.0, sin(x * 23.0 - uTime * 0.4)) * 0.5;
      col = mix(uTeal, uLime, fade);
      alpha = (ring * dots * 0.7 + second * 0.25) * fade * outside;
      alpha += stars(p, 70.0, 0.08) * 0.6 * (1.0 - fade) * outside;
      col = mix(col, uMist, stars(p, 70.0, 0.08) * (1.0 - fade));
    } else if (uMode == 3) {
      // Stars and a circular spectrum hugging the globe.
      float s = stars(p, 60.0, 0.12) + stars(p + 3.1, 130.0, 0.2) * 0.6;
      float bins = 120.0;
      float u = (a + PI) / (2.0 * PI) * bins;
      float bin = floor(u);
      // Low notes at the top, mirrored, like the app's analyser.
      float mirrored = min(bin, bins - 1.0 - bin);
      float level = 0.25 + 0.75 * noise(mirrored * 0.35 + uTime * 0.25) * (1.0 - mirrored / bins);
      float h = uR * (0.06 + 0.32 * level);
      float base = uR * 1.1;
      float inBar = step(base, r) * step(r, base + h) * step(0.25, fract(u)) * step(fract(u), 0.75);
      float k = clamp((r - base) / max(h, 1e-4), 0.0, 1.0);
      vec3 bar = mix(uTeal, uLime, k);
      col = mix(uMist, bar, inBar);
      alpha = max(s * 0.8, inBar * (0.75 - 0.45 * k)) * outside;
      // Faint echo rings at a few harmonics of the globe.
      for (int i = 2; i <= 4; i++) {
        float hr = uR * (1.0 + float(i) * 0.45);
        float e = smoothstep(0.0025, 0.0, abs(r - hr)) * 0.12;
        alpha += e * outside;
        col = mix(col, uLime, e);
      }
    } else if (uMode == 4) {
      float s = stars(p, 60.0, 0.1) + stars(p + 1.7, 140.0, 0.18) * 0.5;
      col = uMist;
      alpha = s * 0.7 * outside;
    }
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`

function dotTexture(): THREE.Texture {
  const size = 32
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')!
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(cv)
}

/**
 * liss-orbits: 3D Lissajous knots around the Earth (x = sin(a t + δ),
 * y = sin(b t), z = sin(c t)), in the globe's own scene so they pass behind it.
 */
export function lissOrbits(): { group: THREE.Group; update(time: number): void; dispose(): void } {
  const group = new THREE.Group()
  const specs = [
    { a: 3, b: 2, c: 5, r: 1.55, colour: 0xb8fe1e, opacity: 0.5, speed: 0.03 },
    { a: 2, b: 3, c: 4, r: 1.9, colour: 0x50808e, opacity: 0.6, speed: -0.02 },
    { a: 5, b: 4, c: 3, r: 2.3, colour: 0xd2d6ef, opacity: 0.22, speed: 0.012 },
  ]
  const lines = specs.map((sp) => {
    const n = 1500
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const mat = new THREE.LineBasicMaterial({ color: sp.colour, transparent: true, opacity: sp.opacity, depthWrite: false })
    const l = new THREE.Line(geo, mat)
    group.add(l)
    return { l, sp, pos: geo.getAttribute('position') as THREE.BufferAttribute }
  })
  return {
    group,
    update(time) {
      for (const { l, sp, pos } of lines) {
        const delta = time * sp.speed
        for (let i = 0; i < pos.count; i++) {
          const t = (i / (pos.count - 1)) * Math.PI * 2
          pos.setXYZ(i, Math.sin(sp.a * t + delta) * sp.r, Math.sin(sp.b * t) * sp.r * 0.8, Math.sin(sp.c * t + delta * 0.5) * sp.r)
        }
        pos.needsUpdate = true
        l.rotation.y = time * sp.speed * 0.5
      }
    },
    dispose() {
      for (const { l } of lines) {
        l.geometry.dispose()
        ;(l.material as THREE.Material).dispose()
      }
    },
  }
}

export function createGlobeSky(sky: Sky): GlobeSky | null {
  if (sky === 'none') return null
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uR: { value: 0.35 },
      uMode: { value: MODE[sky] },
      uLime: { value: new THREE.Color(0xb8fe1e) },
      uTeal: { value: new THREE.Color(0x50808e) },
      uMist: { value: new THREE.Color(0xf0f4ed) },
      uLav: { value: new THREE.Color(0xd2d6ef) },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  scene.add(quad)

  // Lissajous figures as real lines and points, in a camera where the height is 2.
  const lissCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)
  const updates: ((time: number, R: number, aspect: number) => void)[] = []
  const owned: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[] = []
  const dot = dotTexture()

  function line(n: number, colour: number, opacity: number, additive = false) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const mat = new THREE.LineBasicMaterial({
      color: colour,
      transparent: true,
      opacity,
      depthTest: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    const l = new THREE.Line(geo, mat)
    scene.add(l)
    owned.push(l)
    return geo.getAttribute('position') as THREE.BufferAttribute
  }

  function points(n: number, size: number) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const mat = new THREE.PointsMaterial({
      size,
      map: dot,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: false,
    })
    const pts = new THREE.Points(geo, mat)
    scene.add(pts)
    owned.push(pts)
    return { pos: geo.getAttribute('position') as THREE.BufferAttribute, col: geo.getAttribute('color') as THREE.BufferAttribute }
  }

  const lime = new THREE.Color(0xb8fe1e)
  const teal = new THREE.Color(0x50808e)
  const lav = new THREE.Color(0xd2d6ef)
  const c = new THREE.Color()

  if (sky === 'lissajous') {
    const specs = [
      { a: 3, b: 2, colour: 0xb8fe1e, opacity: 0.45, scale: 1.0, phase: 0 },
      { a: 5, b: 4, colour: 0x50808e, opacity: 0.5, scale: 1.25, phase: 1.3 },
      { a: 7, b: 6, colour: 0xd2d6ef, opacity: 0.25, scale: 1.5, phase: 2.1 },
    ]
    for (const sp of specs) {
      const pos = line(1200, sp.colour, sp.opacity)
      updates.push((time, R) => {
        const delta = sp.phase + time * 0.04
        const r = R * 2 * sp.scale
        for (let i = 0; i < pos.count; i++) {
          const t = (i / (pos.count - 1)) * Math.PI * 2
          pos.setXYZ(i, Math.sin(sp.a * t + delta) * r * 1.3, Math.sin(sp.b * t) * r, 0)
        }
        pos.needsUpdate = true
      })
    }
  }

  if (sky === 'liss-trace') {
    // An oscilloscope pen: a bright head and a long fading trail of dots.
    const n = 2600
    const { pos, col } = points(n, 4)
    updates.push((time, R) => {
      // The ratio wanders slowly between 3:2, 5:4 and 4:3.
      const w = 0.5 + 0.5 * Math.sin(time * 0.013)
      const a = 3 + 2 * w
      const b = 2 + 2 * (0.5 + 0.5 * Math.sin(time * 0.009 + 1))
      const head = time * 0.35
      const r = R * 2.3
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1)
        const t = head - (1 - k) * 18
        pos.setXYZ(i, Math.sin(a * t + Math.PI / 2) * r * 1.35, Math.sin(b * t) * r, 0)
        const fade = Math.pow(k, 2.2)
        c.copy(teal).lerp(lime, k).multiplyScalar(0.15 + 0.85 * fade)
        if (i > n - 6) c.copy(lime).lerp(new THREE.Color(0xf0f4ed), 0.5)
        col.setXYZ(i, c.r, c.g, c.b)
      }
      pos.needsUpdate = true
      col.needsUpdate = true
    })
  }

  if (sky === 'liss-harmonograph') {
    const n = 6000
    const pos = line(n, 0xb8fe1e, 0.32, true)
    const pos2 = line(n, 0x50808e, 0.4, true)
    updates.push((time, R) => {
      const r = R * 2.6
      for (const [p, f1, f2, ph] of [
        [pos, 2.01, 3.0, 0],
        [pos2, 3.0, 4.02, 1.7],
      ] as const) {
        const drift = time * 0.03 + ph
        for (let i = 0; i < n; i++) {
          const t = (i / (n - 1)) * 120
          const d = Math.exp(-t * 0.022)
          const x = (Math.sin(f1 * t + drift) + 0.35 * Math.sin(f2 * 1.5 * t + drift * 0.7)) * d
          const y = (Math.sin(f2 * t) + 0.35 * Math.sin(f1 * 1.5 * t + 1.1)) * d
          p.setXYZ(i, x * r * 0.95, y * r * 0.72, 0)
        }
        p.needsUpdate = true
      }
    })
  }

  if (sky === 'liss-table') {
    // Ratios 1–5 across, 1–4 down; the middle cells (behind the globe) left out.
    const cols = 7
    const rows = 4
    const cells: { pos: THREE.BufferAttribute; a: number; b: number; cx: number; cy: number; speed: number }[] = []
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = 1 + (i % 5)
        const b = 1 + j
        const colour = (i + j) % 3 === 0 ? 0xb8fe1e : (i + j) % 3 === 1 ? 0x50808e : 0xd2d6ef
        cells.push({ pos: line(400, colour, 0.4), a, b, cx: i, cy: j, speed: 0.05 + 0.03 * ((i * 7 + j * 3) % 5) })
      }
    }
    updates.push((time, R, aspect) => {
      const w = (2 * aspect) / cols
      const h = 2 / rows
      const size = Math.min(w, h) * 0.32
      for (const cell of cells) {
        const x0 = -aspect + w * (cell.cx + 0.5)
        const y0 = 1 - h * (cell.cy + 0.5)
        // Cells under the globe fade out, the outer ones stay.
        const behind = Math.hypot(x0, y0) < R * 2 * 1.15
        const delta = time * cell.speed
        const s = behind ? 0 : size
        for (let k = 0; k < cell.pos.count; k++) {
          const t = (k / (cell.pos.count - 1)) * Math.PI * 2
          cell.pos.setXYZ(k, x0 + Math.sin(cell.a * t + delta) * s, y0 + Math.sin(cell.b * t) * s, 0)
        }
        cell.pos.needsUpdate = true
      }
    })
  }

  if (sky === 'liss-phosphor') {
    // One big figure as glowing phosphor: many soft dots along it, additive.
    const n = 5000
    const { pos, col } = points(n, 7)
    updates.push((time, R) => {
      const a = 3 + 0.5 * (1 - Math.cos(time * 0.02))
      const b = 2
      const delta = time * 0.05
      const r = R * 2.5
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 4
        pos.setXYZ(i, Math.sin(a * t + delta) * r * 1.35, Math.sin(b * t) * r, 0)
        const g = 0.5 + 0.5 * Math.sin(t * 3 + time * 0.2)
        c.copy(teal).lerp(lime, g).lerp(lav, 0.15).multiplyScalar(0.16)
        col.setXYZ(i, c.r, c.g, c.b)
      }
      pos.needsUpdate = true
      col.needsUpdate = true
    })
  }

  return {
    draw(renderer, time, globeRadius, width, height) {
      material.uniforms.uTime.value = time
      material.uniforms.uRes.value.set(width * renderer.getPixelRatio(), height * renderer.getPixelRatio())
      material.uniforms.uR.value = globeRadius
      if (updates.length) {
        const aspect = width / height
        lissCamera.left = -aspect
        lissCamera.right = aspect
        lissCamera.updateProjectionMatrix()
        for (const u of updates) u(time, globeRadius, aspect)
        renderer.render(scene, lissCamera)
        return
      }
      renderer.render(scene, camera)
    },
    dispose() {
      quad.geometry.dispose()
      material.dispose()
      dot.dispose()
      for (const o of owned) {
        o.geometry.dispose()
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose()
      }
    },
  }
}

export type OrbitStyle = 'pollen' | 'fireflies' | 'pulse' | 'seeds' | 'path'

// The orbits turn very slowly (Doc, 14 Dec 2026: "way more slower fireflies").
const ORBITS = [
  { a: 3, b: 2, c: 5, r: 1.55, speed: 0.006 },
  { a: 2, b: 3, c: 4, r: 1.9, speed: -0.004 },
  { a: 5, b: 4, c: 3, r: 2.3, speed: 0.0025 },
]

/**
 * The orbits as particles, moved on the GPU: each particle knows its orbit
 * (a, b, c, r, turn speed) and where on it it is; the shader places it.
 * Pollen and fireflies glow like the Wood's (periods of 6–16 s, never a flash).
 * `seedColours`: for 'seeds', the colours of the saved woods' plants.
 */
export function orbitParticles(style: OrbitStyle, seedColours: string[] = []): { points: THREE.Points; update(time: number, pixelRatio: number, height: number): void; dispose(): void } {
  const per = style === 'pulse' || style === 'path' ? 2200 : style === 'fireflies' ? 90 : style === 'seeds' ? 260 : 700
  const n = per * ORBITS.length
  const orbit = new Float32Array(n * 4)
  const turn = new Float32Array(n)
  const along = new Float32Array(n)
  const speed = new Float32Array(n)
  const size = new Float32Array(n)
  const seed = new Float32Array(n)
  const colour = new Float32Array(n * 3)
  const palette = [new THREE.Color(0xb8fe1e), new THREE.Color(0x8fbf1a), new THREE.Color(0xf0f4ed), new THREE.Color(0x50808e)]
  const seeds = (seedColours.length ? seedColours : ['#50808e', '#b8fe1e', '#e0566a', '#d2d6ef']).map((h) => new THREE.Color(h))
  let s = 0x51ed
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  let k = 0
  ORBITS.forEach((o, oi) => {
    for (let i = 0; i < per; i++, k++) {
      orbit.set([o.a, o.b, o.c, o.r], k * 4)
      turn[k] = o.speed
      // Pollen and seeds travel in streams, like small flocks along the orbit.
      along[k] = style === 'pulse' || style === 'path' ? i / per : style === 'fireflies' ? rnd() : (Math.floor(rnd() * 5) + rnd() * rnd() * 0.06) / 5
      speed[k] = style === 'pulse' || style === 'path' ? 0 : style === 'fireflies' ? (0.0006 + rnd() * 0.0008) * (rnd() < 0.5 ? -1 : 1) : (0.009 + rnd() * 0.002) * (oi % 2 ? -1 : 1)
      size[k] = style === 'fireflies' ? 3.2 + rnd() * 2 : style === 'seeds' ? 2.4 + rnd() * 1.4 : style === 'pulse' || style === 'path' ? 1.1 : 0.9 + rnd() * 1.4
      seed[k] = rnd()
      const c = style === 'seeds' ? seeds[Math.floor(rnd() * seeds.length)] : style === 'fireflies' ? palette[rnd() < 0.7 ? 0 : 2] : palette[oi === 1 ? 3 : rnd() < 0.7 ? 0 : rnd() < 0.6 ? 1 : 2]
      colour.set([c.r, c.g, c.b], k * 3)
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  geo.setAttribute('orbit', new THREE.BufferAttribute(orbit, 4))
  geo.setAttribute('turn', new THREE.BufferAttribute(turn, 1))
  geo.setAttribute('along', new THREE.BufferAttribute(along, 1))
  geo.setAttribute('speed', new THREE.BufferAttribute(speed, 1))
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1))
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1))
  geo.setAttribute('colour', new THREE.BufferAttribute(colour, 3))
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4)
  const tex = dotTexture()
  const mode = { pollen: 0, fireflies: 1, pulse: 2, seeds: 3, path: 4 }[style]
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uMap: { value: tex }, uMode: { value: mode } },
    vertexShader: /* glsl */ `
      attribute vec4 orbit; attribute float turn; attribute float along; attribute float speed;
      attribute float size; attribute float seed; attribute vec3 colour;
      uniform float uTime; uniform float uScale; uniform int uMode;
      varying vec3 vColour; varying float vGlow;
      #define TAU 6.2831853
      void main() {
        float delta = uTime * turn;
        float t = (along + uTime * speed) * TAU;
        vec3 p = vec3(sin(orbit.x * t + delta), sin(orbit.y * t) * 0.8, sin(orbit.z * t + delta * 0.5)) * orbit.w;
        // Pollen drifts a little off its path, like in the Wood.
        if (uMode == 0) p += 0.035 * vec3(sin(uTime * 0.21 + seed * 40.0), sin(uTime * 0.17 + seed * 23.0), cos(uTime * 0.19 + seed * 31.0));
        float ry = uTime * turn * 0.5;
        p = vec3(p.x * cos(ry) + p.z * sin(ry), p.y, -p.x * sin(ry) + p.z * cos(ry));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float glow;
        if (uMode == 1) glow = smoothstep(0.35, 1.0, 0.5 + 0.5 * sin(uTime * (0.12 + 0.1 * seed) + seed * 50.0));
        else if (uMode == 4) glow = 0.4;
        else if (uMode == 2) glow = 0.18 + 0.82 * pow(0.5 + 0.5 * sin(t * 2.0 - uTime * 0.7), 10.0);
        else glow = 0.55 + 0.45 * sin(uTime * (0.25 + 0.3 * seed) + seed * 30.0);
        vGlow = glow;
        vColour = colour;
        gl_PointSize = size * uScale * (uMode == 2 ? 1.0 + glow * 1.4 : 1.0) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColour; varying float vGlow;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vGlow;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColour, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const points = new THREE.Points(geo, mat)
  return {
    points,
    update(time, pixelRatio, height) {
      mat.uniforms.uTime.value = time
      mat.uniforms.uScale.value = height * pixelRatio * 0.0075
    },
    dispose() {
      geo.dispose()
      mat.dispose()
      tex.dispose()
    },
  }
}
