import { useEffect, useRef } from 'react'
import type { NoteEvent } from '../audio/layers/ombakLayer'
import type { Quadrant } from '../checkin/scoring'
import type { Scape } from '../scape/scape'
import type { GardenForm } from '../trip/garden'
import { createGardenScene, type GardenScene } from '../trip/gardenScene'
import { visualFromScape } from '../trip/visualMap'

interface GardenCanvasProps {
  /** The sound at this moment of the trip: drives branching, sway, leaves, flowers. */
  scape: Scape | null
  /** 0…1 along the trip (session clock): the plant grows with it. */
  progress: number
  from: Quadrant
  to: Quadrant
  playing: boolean
  seed: number
  look?: { palette: [string, string]; glowCap: number; maxEventsPerSecond: number; stars: boolean; garden: GardenForm }
  /** Without a check-in look: a middling tree. */
  fallbackForm: GardenForm
  subscribeNotes: (listener: (e: NoteEvent) => void) => () => void
  /** WebGL unavailable: the caller falls back to the planets. */
  onUnavailable: () => void
  /** The seed intro (silent, before the sound): when it was pressed, or null. */
  seedIntro?: { at: number; reduced: boolean } | null
}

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

/** Full-bleed 3D Garden behind the trip screen: a plant grows through the trip, the camera circles it. */
export function GardenCanvas({ scape, progress, from, to, playing, seed, look, fallbackForm, subscribeNotes, onUnavailable, seedIntro }: GardenCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gardenRef = useRef<GardenScene | null>(null)
  const form = look?.garden ?? fallbackForm

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let garden: GardenScene
    try {
      garden = createGardenScene(canvas, {
        form,
        seed,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        maxEventsPerSecond: look?.maxEventsPerSecond,
        glowCap: look?.glowCap,
        stars: look?.stars,
      })
    } catch {
      onUnavailable()
      return
    }
    gardenRef.current = garden
    const ro = new ResizeObserver(() => garden.resize())
    ro.observe(canvas)
    const unsubscribe = subscribeNotes((e) => garden.note(e))
    return () => {
      unsubscribe()
      ro.disconnect()
      garden.dispose()
      gardenRef.current = null
    }
  }, [form, seed, subscribeNotes, look?.maxEventsPerSecond, look?.glowCap, look?.stars, onUnavailable])

  // Colours follow the theme and the two quadrants / the landscape palette.
  useEffect(() => {
    const ink = token('--ink', '#f0f4ed')
    gardenRef.current?.setColors(
      token(TOKEN[from], '#50808e'),
      look ? token(look.palette[0], '#b8fe1e') : token(TOKEN[to], '#b8fe1e'),
      ink,
      look ? token(look.palette[1], ink) : undefined,
    )
  })

  useEffect(() => {
    if (scape) gardenRef.current?.setParams(visualFromScape(scape))
  }, [scape])

  useEffect(() => {
    gardenRef.current?.setProgress(progress)
  }, [progress])

  useEffect(() => {
    gardenRef.current?.setPlaying(playing)
  }, [playing])

  const seedAt = seedIntro?.at ?? null
  const seedReduced = seedIntro?.reduced ?? false
  useEffect(() => {
    gardenRef.current?.setSeed(seedAt, seedReduced)
  }, [seedAt, seedReduced, form, seed])

  return <canvas ref={canvasRef} className="trip-canvas" aria-hidden="true" />
}
