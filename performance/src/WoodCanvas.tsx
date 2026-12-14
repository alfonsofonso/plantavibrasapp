import { useEffect, useRef } from 'react'
import type { Quadrant } from '../../src/checkin/scoring'
import type { VisualParams } from '../../src/trip/visualMap'
import type { WoodPlant } from './wood'
import { createWoodScene, type WoodScene, type WoodScenePlant } from './woodScene'

const TOKEN: Record<Quadrant, string> = {
  calm: '--teal',
  excited: '--lime',
  tense: '--tense',
  fatigued: '--lavender',
}

function token(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

function drawn(plants: WoodPlant[]): WoodScenePlant[] {
  const ink = token('--ink', '#f0f4ed')
  return plants.map((p) => ({
    key: `${p.code}#${p.variation}@${p.at}`,
    at: p.at,
    form: p.form,
    seed: p.seed,
    branching: p.look.branching,
    open: p.look.open,
    bloom: p.look.bloom,
    leafSize: p.look.leafSize,
    x: p.x,
    z: p.z,
    from: token(TOKEN[p.quadrant], '#50808e'),
    to: token(p.palette[0], token(TOKEN[p.quadrant], '#b8fe1e')),
    to2: token(p.palette[1], ink),
    ink,
    stars: p.stars,
  }))
}

/** Full-bleed 3D wood. One scene for the whole performance; plants are added to it as they are planted. */
export default function WoodCanvas({
  plants,
  look,
  onUnavailable,
}: {
  plants: WoodPlant[]
  /** Wind, light and particles for the wood's sound (woodLook). */
  look: VisualParams | null
  onUnavailable: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<WoodScene | null>(null)
  const unavailableRef = useRef(onUnavailable)
  const plantsRef = useRef(plants)
  const lookRef = useRef(look)
  useEffect(() => {
    unavailableRef.current = onUnavailable
    plantsRef.current = plants
    lookRef.current = look
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let wood: WoodScene
    try {
      wood = createWoodScene(canvas, { reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches })
    } catch {
      unavailableRef.current()
      return
    }
    sceneRef.current = wood
    wood.setPlants(drawn(plantsRef.current))
    wood.setLook(lookRef.current)
    const ro = new ResizeObserver(() => wood.resize())
    ro.observe(canvas)
    return () => {
      ro.disconnect()
      sceneRef.current = null
      wood.dispose()
    }
  }, [])

  useEffect(() => {
    sceneRef.current?.setPlants(drawn(plants))
  }, [plants])

  useEffect(() => {
    sceneRef.current?.setLook(look)
  }, [look])

  return <canvas ref={canvasRef} className="wood-canvas" aria-hidden="true" />
}
