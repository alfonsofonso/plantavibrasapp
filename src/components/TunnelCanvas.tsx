import { useEffect, useRef } from 'react'
import type { NoteEvent } from '../audio/layers/ombakLayer'
import type { AffectPoint } from '../audio/tone'
import { quadrantOf, type Quadrant } from '../checkin/scoring'
import type { Scape } from '../scape/scape'
import { createTunnelScene, type TunnelScene } from '../trip/tunnelScene'
import { visualFromScape } from '../trip/visualMap'

interface TunnelCanvasProps {
  from: AffectPoint
  to: AffectPoint
  /** 0…1 along the trip (session clock). */
  progress: number
  /** The sound at this moment of the trip: drives every speed and size (picture.ts). */
  scape: Scape | null
  playing: boolean
  seed: number
  look?: { palette: [string, string]; glowCap: number; maxEventsPerSecond: number }
  subscribeNotes: (listener: (e: NoteEvent) => void) => () => void
  /** WebGL unavailable: the caller falls back to the planets. */
  onUnavailable: () => void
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

/** Full-bleed 3D tunnel behind the trip screen: the camera rides the route. */
export function TunnelCanvas({ from, to, progress, scape, playing, seed, look, subscribeNotes, onUnavailable }: TunnelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<TunnelScene | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let scene: TunnelScene
    try {
      scene = createTunnelScene(canvas, {
        reducedMotion: reduced,
        seed,
        glowCap: look?.glowCap,
        maxEventsPerSecond: look?.maxEventsPerSecond,
      })
    } catch {
      onUnavailable()
      return
    }
    sceneRef.current = scene
    const ro = new ResizeObserver(() => scene.resize())
    ro.observe(canvas)
    const unsubscribe = subscribeNotes((e) => scene.note(e))
    return () => {
      unsubscribe()
      ro.disconnect()
      scene.dispose()
      sceneRef.current = null
    }
  }, [seed, subscribeNotes, look?.glowCap, look?.maxEventsPerSecond, onUnavailable])

  useEffect(() => {
    sceneRef.current?.setPoints(from, to)
  }, [from.valence, from.arousal, to.valence, to.arousal]) // eslint-disable-line react-hooks/exhaustive-deps

  // Colours follow the theme and the two quadrants (rerun every render, cheap).
  useEffect(() => {
    sceneRef.current?.setColors(
      token(TOKEN[quadrantOf(from)], '#50808e'),
      look ? token(look.palette[0], '#b8fe1e') : token(TOKEN[quadrantOf(to)], '#b8fe1e'),
      token('--ink', '#f0f4ed'),
    )
  })

  useEffect(() => {
    sceneRef.current?.setProgress(progress)
  }, [progress])

  useEffect(() => {
    if (scape) sceneRef.current?.setParams(visualFromScape(scape))
  }, [scape])

  useEffect(() => {
    sceneRef.current?.setPlaying(playing)
  }, [playing])

  return <canvas ref={canvasRef} className="trip-canvas" aria-hidden="true" />
}
