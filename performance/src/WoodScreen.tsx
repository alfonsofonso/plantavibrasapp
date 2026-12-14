import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { CODE_LENGTH, formatCode, normalizeCode } from './showerCode'
import { usePerfT } from './strings'
import { useWoodSound } from './useWoodSound'
import { emptyWood, loadWood, plantCode, randomCode, saveWood, WOOD_MAX, woodPlants, woodLook, woodVibration, type PlantError, type Wood } from './wood'
import { devicePlace } from './woodPlace'
import { defaultName, readRecord, recordFileName, recordText, replayCodes, replayGap, woodRecord } from './woodRecord'

const WoodCanvas = lazy(() => import('./WoodCanvas'))

/** Never more than ~3 new seeds a second (the visuals' event limit). */
const MIN_PLANT_GAP_MS = 350
/** The reset and load questions go away by themselves after this long. */
const RESET_ASK_MS = 8000

/**
 * The Wood: a full-screen generative forest for the end of the performance.
 * Empty at first; each shower code typed bottom right (or a random seed)
 * drops a seed that grows that person's plant, and all the plants keep
 * growing together. The sound is the median of every planted vibration,
 * gliding as the wood fills, and it never stops by itself. The wood is kept
 * on this device (codes only) until the small Reset button top left is pressed and confirmed.
 * Save downloads the wood as the performance's result (woodRecord.ts); Load
 * replays a saved file: the ground empties and its seeds fall again one by
 * one, in order, 3–10 s apart, each falling and growing as in the show.
 */
export function WoodScreen({ gainDb, onBack }: { gainDb: number; onBack: () => void }) {
  const p = usePerfT()
  const [wood, setWood] = useState<Wood>(() => loadWood())
  const [raw, setRaw] = useState('')
  const [problem, setProblem] = useState<PlantError | null>(null)
  const [noGl, setNoGl] = useState(false)
  const [asking, setAsking] = useState<null | 'reset' | 'load'>(null)
  const [pending, setPending] = useState<Wood | null>(null)
  const [fileError, setFileError] = useState(false)
  /** Codes of a loaded wood still to fall, in order. */
  const [replay, setReplay] = useState<string[]>([])
  const replayTimer = useRef<number | null>(null)
  /** The name being typed for a save (null: not saving). */
  const [naming, setNaming] = useState<string | null>(null)
  const [saveNote, setSaveNote] = useState<null | 'saving' | 'noPlace'>(null)
  const namingRef = useRef(naming)
  useEffect(() => {
    namingRef.current = naming
  })
  const lastPlant = useRef(0)
  const askTimer = useRef<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const plants = useMemo(() => woodPlants(wood), [wood])
  const vibration = useMemo(() => woodVibration(plants), [plants])
  const lookKey = vibration ? `${vibration.point.valence},${vibration.point.arousal},${vibration.weather},${vibration.landscape}` : ''
  // Only a new median changes the picture, not a new array of the same plants.
  const look = useMemo(() => woodLook(vibration), [lookKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const sound = useWoodSound(vibration, gainDb)

  useEffect(() => saveWood(wood), [wood])
  useEffect(() => () => {
    if (askTimer.current) window.clearTimeout(askTimer.current)
    if (replayTimer.current) window.clearTimeout(replayTimer.current)
  }, [])
  // Esc goes back to the menu (the wood stays saved).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      // Esc while naming a save only closes the name box.
      if (namingRef.current !== null) setNaming(null)
      else onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])

  const code = normalizeCode(raw)
  const full = wood.entries.length >= WOOD_MAX

  function plant(text: string): boolean {
    const now = Date.now()
    if (now - lastPlant.current < MIN_PLANT_GAP_MS) return false
    const r = plantCode(wood, text, now)
    if ('error' in r) {
      setProblem(r.error)
      return false
    }
    lastPlant.current = now
    setProblem(null)
    setSaveNote((n) => (n === 'noPlace' ? null : n))
    setWood(r.wood)
    // The planting is the gesture that starts the sound (AS-11).
    if (!sound.playing) void sound.start(woodVibration(woodPlants(r.wood)))
    return true
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (plant(code)) setRaw('')
    inputRef.current?.focus()
  }

  function stopAsking() {
    setAsking(null)
    setPending(null)
    if (askTimer.current) window.clearTimeout(askTimer.current)
    askTimer.current = null
  }

  /** Reset asks first ("Clear the wood?"), so a stray click never empties the wood. */
  function ask(what: 'reset' | 'load') {
    if (askTimer.current) window.clearTimeout(askTimer.current)
    setAsking(what)
    askTimer.current = window.setTimeout(stopAsking, RESET_ASK_MS)
  }

  /** Save, step 1: ask for a name (Doc, 14 Dec 2026: every save is named). */
  function askName() {
    stopAsking()
    setSaveNote(null)
    setNaming(defaultName(Date.now()))
  }

  /** Save, step 2: the wood as a file, the performance's result, with its name, the save time and where it was saved. */
  async function saveFile(e: FormEvent) {
    e.preventDefault()
    if (naming === null) return
    const now = Date.now()
    const name = naming.trim() || defaultName(now)
    const snapshot = wood
    setNaming(null)
    setSaveNote('saving')
    const place = await devicePlace()
    let timeZone: string | undefined
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    } catch {
      timeZone = undefined
    }
    const record = woodRecord(snapshot, now, { name, location: place.location, locationNote: place.note, timeZone })
    const blob = new Blob([recordText(record)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = recordFileName(now, name)
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setSaveNote(place.location ? null : 'noPlace')
  }

  /** Load: read the chosen file; replace the wood straight away if it is empty, otherwise ask first. */
  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const r = readRecord(await file.text(), Date.now())
    if ('error' in r) {
      setFileError(true)
      return
    }
    setFileError(false)
    if (wood.entries.length === 0) takeWood(r.wood)
    else {
      setPending(r.wood)
      ask('load')
    }
  }

  /** Load: empty the ground and replay the saved seeds, the first one now. */
  function takeWood(next: Wood) {
    stopAsking()
    const codes = replayCodes(next)
    const first = plantCode(emptyWood(), codes[0], Date.now())
    setWood('error' in first ? emptyWood() : first.wood)
    setReplay(codes.slice(1))
    setProblem(null)
    inputRef.current?.focus()
    // Loading is a gesture: the sound may start here (AS-11).
    if (!('error' in first)) void sound.start(woodVibration(woodPlants(first.wood)))
  }

  // The replay: the next saved seed falls 3–10 s after the last one.
  useEffect(() => {
    if (replay.length === 0) return
    replayTimer.current = window.setTimeout(() => {
      replayTimer.current = null
      const now = Date.now()
      lastPlant.current = now
      setWood((w) => {
        const r = plantCode(w, replay[0], now)
        return 'error' in r ? w : r.wood
      })
      setReplay((q) => q.slice(1))
    }, replayGap())
    return () => {
      if (replayTimer.current) window.clearTimeout(replayTimer.current)
      replayTimer.current = null
    }
  }, [replay])

  function reset() {
    stopAsking()
    setReplay([])
    setFileError(false)
    setWood(emptyWood())
    sound.stop()
    setProblem(null)
    setRaw('')
    inputRef.current?.focus()
  }

  const message =
    problem === 'full' || (full && !problem)
      ? p.wood.full(WOOD_MAX)
      : problem === 'mistyped'
        ? p.wood.invalid
        : problem === 'incomplete'
          ? p.wood.incomplete
          : fileError
            ? p.wood.badFile
            : saveNote === 'saving'
              ? p.wood.saving
              : saveNote === 'noPlace'
                ? p.wood.savedNoPlace
                : sound.error

  return (
    <div className="wood">
      {noGl ? (
        <p className="wood-nogl pv-small">{p.wood.noWebgl}</p>
      ) : (
        <Suspense fallback={null}>
          <WoodCanvas plants={plants} look={look} onUnavailable={() => setNoGl(true)} />
        </Suspense>
      )}

      <div className="wood-corner">
        <button type="button" className="wood-tiny" onClick={onBack} aria-label={p.wood.back} title={p.wood.back}>
          ←
        </button>
        {naming !== null ? (
          <form className="wood-ask" onSubmit={(e) => void saveFile(e)}>
            <input
              className="wood-name"
              value={naming}
              onChange={(e) => setNaming(e.target.value.slice(0, 80))}
              aria-label={p.wood.saveName}
              placeholder={p.wood.saveName}
              autoFocus
              onFocus={(e) => e.target.select()}
            />
            <button type="submit" className="wood-pill wood-pill-yes">
              {p.wood.saveGo}
            </button>
            <button type="button" className="wood-pill" onClick={() => setNaming(null)}>
              {p.wood.saveCancel}
            </button>
          </form>
        ) : asking ? (
          <span className="wood-ask" role="group" aria-label={asking === 'reset' ? p.wood.resetAsk : p.wood.loadAsk}>
            <span className="wood-ask-q">{asking === 'reset' ? p.wood.resetAsk : p.wood.loadAsk}</span>
            <button
              type="button"
              className="wood-pill wood-pill-yes"
              onClick={() => (asking === 'reset' ? reset() : pending && takeWood(pending))}
            >
              {asking === 'reset' ? p.wood.resetYes : p.wood.loadYes}
            </button>
            <button type="button" className="wood-pill" onClick={stopAsking} autoFocus>
              {p.wood.resetNo}
            </button>
          </span>
        ) : (
          <>
            <button type="button" className="wood-pill" onClick={() => ask('reset')} disabled={plants.length === 0}>
              ↺ {p.wood.reset}
            </button>
            <button type="button" className="wood-pill" onClick={askName} disabled={plants.length === 0 || saveNote === 'saving'}>
              ↓ {p.wood.save}
            </button>
            <button type="button" className="wood-pill" onClick={() => fileRef.current?.click()}>
              ↑ {p.wood.load}
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => void chooseFile(e)} />
          </>
        )}
        {vibration && (
          <button
            type="button"
            className="wood-tiny"
            onClick={() => (sound.playing ? sound.toggleMute() : void sound.start())}
            aria-label={sound.playing && !sound.muted ? p.wood.mute : p.wood.soundOn}
            title={sound.playing && !sound.muted ? p.wood.mute : p.wood.soundOn}
            aria-pressed={sound.playing && !sound.muted}
          >
            {sound.playing && !sound.muted ? '♪' : '·'}
          </button>
        )}
      </div>

      <form className="wood-entry" onSubmit={submit}>
        {replay.length > 0 && (
          <p className="pv-small wood-note" aria-live="polite">
            {p.wood.replaying(replay.length)}
          </p>
        )}
        {message && (
          <p className="pv-small wood-message" role="alert">
            {message}
          </p>
        )}
        <div className="wood-row">
          <span className="pv-label wood-count" aria-live="polite">
            {p.wood.count(wood.entries.length, WOOD_MAX)}
          </span>
          <button
            type="button"
            className="pv-quiet wood-random"
            disabled={full}
            onClick={() => {
              plant(randomCode())
              inputRef.current?.focus()
            }}
          >
            {p.wood.random}
          </button>
        </div>
        <div className="wood-row">
          <input
            ref={inputRef}
            className="perf-input perf-code-input wood-input"
            value={formatCode(raw)}
            onChange={(e) => {
              setRaw(normalizeCode(e.target.value).slice(0, CODE_LENGTH))
              setProblem(null)
            }}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="XXX-XXX"
            aria-label={p.wood.prompt}
            aria-invalid={problem === 'mistyped'}
            disabled={full}
          />
          <button type="submit" className="pv-primary wood-plant" disabled={full}>
            {p.wood.plant}
          </button>
        </div>
      </form>
    </div>
  )
}
