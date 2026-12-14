import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { GALLERY } from './gallery'
import { pinDate, pinPlace, type GlobePin } from './globe'
import { createGlobeScene, type GlobeScene, type PinLabel } from './globeScene'
import { DEFAULT_SKY, skyOf } from './globeSky'
import { usePerfT } from './strings'
import { useWoodSound } from './useWoodSound'
import { emptyWood, plantCode, woodLook, woodPlants, woodVibration, type Wood } from './wood'
import { readRecord, replayCodes, replayGap } from './woodRecord'

const WoodCanvas = lazy(() => import('./WoodCanvas'))

const QUADRANT_TOKEN: Record<string, string> = { calm: '--teal', excited: '--lime', tense: '--tense', fatigued: '--lavender' }

/** Every saved plant's quadrant colour, from the theme's tokens. */
function seedColours(): string[] {
  const css = getComputedStyle(document.documentElement)
  return GALLERY.flatMap((pin) => (pin.record.plants ?? []).map((pl) => css.getPropertyValue(QUADRANT_TOKEN[pl.quadrant] ?? '--lime').trim() || '#b8fe1e'))
}

/** Scrolling out this far (wheel pixels) inside a wood goes back to the globe. */
const WHEEL_OUT = 360

/**
 * The globe of woods (Doc, 14 Dec 2026): the Earth in Plantavibras dots,
 * turning slowly, with every saved performance's wood pinned where it was
 * saved (gallery.ts). Zoom in close on a pin, or tap it or its name, and
 * the page goes into that wood, grown as it was when it was saved; Replay
 * lets its seeds fall again in order. Back, Esc or zooming out returns to
 * the globe. The globe itself is silent; a wood plays its sound (the median
 * of its plants, as in the show) as soon as you enter it, with a Mute button.
 */
export function GlobeScreen({ gainDb, onBack }: { gainDb: number; onBack: () => void }) {
  const p = usePerfT()
  const [open, setOpen] = useState<GlobePin | null>(null)
  const [noGl, setNoGl] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<GlobeScene | null>(null)
  const labelRefs = useRef(new Map<string, HTMLButtonElement>())
  const openRef = useRef(setOpen)
  const noGlRef = useRef(() => setNoGl(true))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let globe: GlobeScene
    try {
      globe = createGlobeScene(canvas, {
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        // Fireflies on Lissajous orbits (Doc, 14 Dec 2026); ?sky=… shows the other proposals (globeSky.ts).
        sky: skyOf(new URLSearchParams(window.location.search).get('sky') ?? DEFAULT_SKY),
        seedColours: seedColours(),
        start: GALLERY[0],
        onEnter: (pin) => openRef.current(pin),
        onLabels: (labels: PinLabel[]) => {
          for (const l of labels) {
            const el = labelRefs.current.get(l.id)
            if (!el) continue
            el.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px)`
            el.style.opacity = l.front ? String(0.75 + 0.25 * l.near) : '0'
            el.style.pointerEvents = l.front ? 'auto' : 'none'
            el.tabIndex = l.front ? 0 : -1
          }
        },
      })
    } catch {
      noGlRef.current()
      return
    }
    sceneRef.current = globe
    globe.setPins(GALLERY)
    const ro = new ResizeObserver(() => globe.resize())
    ro.observe(canvas)
    return () => {
      ro.disconnect()
      sceneRef.current = null
      globe.dispose()
    }
  }, [])

  // The globe rests while a wood is open over it.
  useEffect(() => {
    sceneRef.current?.setPaused(open !== null)
  }, [open])

  function closeWood() {
    setOpen(null)
    sceneRef.current?.pullBack()
  }

  // Esc: out of the wood, or back to the menu.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (open) closeWood()
      else onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onBack]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`globe ${open ? 'is-in-wood' : ''}`}>
      {noGl ? (
        <p className="wood-nogl pv-small">{p.globe.noWebgl}</p>
      ) : (
        <canvas ref={canvasRef} className="globe-canvas" aria-hidden="true" />
      )}

      <div className="globe-labels" aria-hidden={open !== null}>
        {GALLERY.map((pin) => (
          <button
            key={pin.id}
            type="button"
            className="globe-pin-label"
            ref={(el) => {
              if (el) labelRefs.current.set(pin.id, el)
              else labelRefs.current.delete(pin.id)
            }}
            onClick={() => sceneRef.current?.flyTo(pin)}
          >
            <span className="globe-pin-name">{pin.name}</span>
            <span className="globe-pin-count">{p.globe.plants(pin.count)}</span>
          </button>
        ))}
      </div>

      <header className="globe-top">
        <button type="button" className="wood-tiny" onClick={onBack} aria-label={p.globe.back} title={p.globe.back}>
          ←
        </button>
        <div>
          <h1 className="globe-title">{p.globe.title}</h1>
          <p className="pv-small globe-hint">{GALLERY.length ? p.globe.hint : p.globe.none}</p>
        </div>
      </header>

      <nav className="globe-list" aria-label={p.globe.title}>
        {GALLERY.map((pin) => (
          <button key={pin.id} type="button" className="wood-pill" onClick={() => sceneRef.current?.flyTo(pin)}>
            {pin.name} · {pin.count}
          </button>
        ))}
      </nav>

      {open && <GalleryWood key={open.id} pin={open} gainDb={gainDb} onClose={closeWood} />}
    </div>
  )
}

/** One saved wood from the globe, full screen, grown as when saved. */
function GalleryWood({ pin, gainDb, onClose }: { pin: GlobePin; gainDb: number; onClose: () => void }) {
  const p = usePerfT()
  // Grown as it was when saved: its times shifted to now (readRecord).
  const [saved] = useState<Wood>(() => {
    const r = readRecord(JSON.stringify(pin.record), Date.now())
    return 'wood' in r ? r.wood : emptyWood()
  })
  const [wood, setWood] = useState<Wood>(saved)
  const [replay, setReplay] = useState<string[]>([])
  const [noGl, setNoGl] = useState(false)
  const plants = useMemo(() => woodPlants(wood), [wood])
  const vibration = useMemo(() => woodVibration(plants), [plants])
  const lookKey = vibration ? `${vibration.point.valence},${vibration.point.arousal},${vibration.weather},${vibration.landscape}` : ''
  const look = useMemo(() => woodLook(vibration), [lookKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const sound = useWoodSound(vibration, gainDb)
  const wheel = useRef(0)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  function startReplay() {
    const codes = replayCodes(saved)
    const first = plantCode(emptyWood(), codes[0], Date.now())
    if ('error' in first) return
    setWood(first.wood)
    setReplay(codes.slice(1))
  }

  useEffect(() => {
    if (replay.length === 0) return
    const id = window.setTimeout(() => {
      const now = Date.now()
      setWood((w) => {
        const r = plantCode(w, replay[0], now)
        return 'error' in r ? w : r.wood
      })
      setReplay((q) => q.slice(1))
    }, replayGap())
    return () => window.clearTimeout(id)
  }, [replay])

  // The wood sounds as soon as you are in it (Doc, 14 Dec 2026). Browsers
  // only allow sound after a tap or key on the page: if there has been one
  // (the Globus button, the safety notice, a drag on the globe) it starts
  // now, otherwise at the first tap or key in the wood.
  const startRef = useRef(sound.start)
  useEffect(() => {
    startRef.current = sound.start
  })
  useEffect(() => {
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
    if (active) {
      // A tick later, so a remount (React's dev double effects) starts it once.
      const id = window.setTimeout(() => void startRef.current(), 0)
      return () => window.clearTimeout(id)
    }
    function onGesture() {
      void startRef.current()
    }
    window.addEventListener('pointerdown', onGesture, { once: true })
    window.addEventListener('keydown', onGesture, { once: true })
    return () => {
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('keydown', onGesture)
    }
  }, [])

  // Zoom out (wheel or pinch) far enough and you are back on the globe.
  useEffect(() => {
    function onWheel(e: WheelEvent) {
      if (e.deltaY <= 0) {
        wheel.current = 0
        return
      }
      wheel.current += e.deltaY
      if (wheel.current > WHEEL_OUT) closeRef.current()
    }
    let pinch0 = 0
    function dist(e: TouchEvent) {
      const [a, b] = [e.touches[0], e.touches[1]]
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    }
    function onTouchStart(e: TouchEvent) {
      pinch0 = e.touches.length === 2 ? dist(e) : 0
    }
    function onTouchMove(e: TouchEvent) {
      if (pinch0 && e.touches.length === 2 && dist(e) < pinch0 * 0.6) {
        pinch0 = 0
        closeRef.current()
      }
    }
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
    }
  }, [])

  return (
    <div className="globe-wood">
      {noGl ? (
        <p className="wood-nogl pv-small">{p.wood.noWebgl}</p>
      ) : (
        <Suspense fallback={null}>
          <WoodCanvas plants={plants} look={look} onUnavailable={() => setNoGl(true)} />
        </Suspense>
      )}

      <header className="globe-wood-top">
        <button type="button" className="wood-tiny" onClick={onClose} aria-label={p.globe.toGlobe} title={p.globe.toGlobe}>
          ←
        </button>
        <div>
          <h2 className="globe-wood-name">{pin.name}</h2>
          <p className="pv-small globe-wood-meta">
            {pinDate(pin.savedAtLocal, p.globe.months)} · {p.globe.plants(pin.count)}
            <br />
            {pinPlace(pin.lat, pin.lon)}
          </p>
        </div>
      </header>

      <div className="globe-wood-actions">
        {replay.length > 0 && (
          <span className="pv-small wood-note" aria-live="polite">
            {p.globe.replaying(replay.length)}
          </span>
        )}
        <button type="button" className="wood-pill" onClick={startReplay}>
          ▶ {p.globe.replay}
        </button>
        <button
          type="button"
          className={`wood-pill ${sound.playing && !sound.muted ? 'wood-pill-yes' : ''}`}
          onClick={() => (sound.playing ? sound.toggleMute() : void sound.start())}
          aria-pressed={sound.playing && sound.muted}
        >
          {sound.playing && !sound.muted ? `♪ ${p.globe.mute}` : `· ${p.globe.soundOn}`}
        </button>
      </div>
      <p className="pv-small globe-wood-hint">{p.globe.zoomOut}</p>
    </div>
  )
}
