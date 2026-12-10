import { useCallback, useEffect, useRef, useState } from 'react'
import { createSoundEngine, type SoundEngine } from '../../src/audio/engine'
import { createScapePlayer, type ScapePlayer } from '../../src/audio/layers/scapePlayer'
import { toneForPoint } from '../../src/audio/tone'
import { buildScapes } from '../../src/scape/personalize'
import type { Scape } from '../../src/scape/scape'
import type { ShowerSeed } from './showerCode'
import { showerCheckIn } from './showerTrip'
import { restingGlide, retarget, stepGlide, type Glide } from './woodGlide'

const POLL_MS = 250

export interface WoodSound {
  playing: boolean
  muted: boolean
  /** Start, or resume after the page was hidden. Call from a user gesture (AS-11). `from`: the vibration to start on, when it changes in the same gesture. */
  start(from?: ShowerSeed | null): Promise<void>
  /** Fade out (the wood was reset); the next seed starts it again. */
  stop(): void
  toggleMute(): void
  error: string | null
}

/** The scape the wood plays for a vibration: the Shower's sound at that point. */
function scapeFor(v: ShowerSeed): Scape {
  return buildScapes(showerCheckIn(v), null).b
}

/**
 * The Wood's sound: one continuous vibration at the median of every planted
 * code, on the speaker. When the median moves, the tone glides there under
 * the engine's slew limit (AS-4) and the pad and rain cross-fade to the new
 * scape over GLIDE_SECONDS (woodGlide.ts). It never stops by itself: the Wood
 * is the performance exception to the 60-minute stop (Doc, 10 Dec 2026), so
 * there is no session clock here. Everything else in the safety chain stays:
 * no autoplay, speaker only (no binaural), loudness programme and limiter,
 * mute, and a fade and suspend when the page is hidden (AS-7).
 */
export function useWoodSound(vibration: ShowerSeed | null, gainDb: number): WoodSound {
  const engineRef = useRef<SoundEngine | null>(null)
  const playerRef = useRef<ScapePlayer | null>(null)
  const glideRef = useRef<Glide<Scape> | null>(null)
  const vibrationRef = useRef(vibration)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A new median: glide there (or wait for the current glide to end).
  const key = vibration
    ? `${vibration.point.valence.toFixed(3)},${vibration.point.arousal.toFixed(3)},${vibration.weather},${vibration.landscape}`
    : ''
  useEffect(() => {
    vibrationRef.current = vibration
    if (vibration && glideRef.current) glideRef.current = retarget(glideRef.current, scapeFor(vibration))
    // Only the key matters: a new array of the same plants changes nothing.
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // The poll: tone toward the median (slew-limited), pads along the glide.
  useEffect(() => {
    const timer = setInterval(() => {
      const engine = engineRef.current
      const v = vibrationRef.current
      if (!engine?.playing || !v) return
      engine.setAutoTone(toneForPoint(v.point))
      const player = playerRef.current
      const g = glideRef.current
      if (!player || !g) return
      const next = stepGlide(g, POLL_MS / 1000)
      if (next.a !== g.a || next.b !== g.b) player.setScapes(next.a, next.b)
      if (next.k !== g.k || next.a !== g.a || next.b !== g.b) player.update(next.k)
      glideRef.current = next
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [])

  // AS-7: hidden → fade and suspend. Coming back waits for the next gesture.
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState !== 'hidden') return
      const engine = engineRef.current
      if (engine?.playing) {
        engine.suspend()
        setPlaying(false)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Leaving the Wood stops the sound with a short fade.
  useEffect(() => {
    return () => {
      playerRef.current?.stop(0.3)
      playerRef.current = null
      const engine = engineRef.current
      engineRef.current = null
      engine?.stop()
      void engine?.dispose()
    }
  }, [])

  const stop = useCallback(() => {
    playerRef.current?.stop(3)
    playerRef.current = null
    glideRef.current = null
    if (engineRef.current?.playing) engineRef.current.stop(3)
    setPlaying(false)
  }, [])

  const start = useCallback(async (from?: ShowerSeed | null) => {
    const v = from ?? vibrationRef.current
    if (!v) return
    if (engineRef.current?.playing) return
    setError(null)
    try {
      if (!engineRef.current) {
        const engine = createSoundEngine()
        engine.setUserGainDb(gainDb)
        engineRef.current = engine
      }
      const engine = engineRef.current
      // Speaker only: the monaural beat, never binaural without a headphone check (AS-8).
      await engine.start('monaural', toneForPoint(v.point))
      if (!playerRef.current) {
        const out = engine.layerOutput()
        if (out) {
          const scape = scapeFor(v)
          glideRef.current = restingGlide(scape)
          playerRef.current = createScapePlayer(out.context, out.node, { a: scape, b: scape }, { seed: 1, speaker: true })
          playerRef.current.update(0)
        }
      }
      setPlaying(true)
    } catch (cause) {
      setPlaying(false)
      setError(cause instanceof Error ? cause.message : 'Could not start the sound.')
    }
  }, [gainDb])

  const toggleMute = useCallback(() => {
    const engine = engineRef.current
    setMuted((m) => {
      engine?.setMuted(!m)
      return !m
    })
  }, [])

  return { playing, muted, start, stop, toggleMute, error }
}
