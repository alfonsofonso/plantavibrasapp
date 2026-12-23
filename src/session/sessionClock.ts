/**
 * Session timing (§8.2, AS-10, AS-11).
 *
 * Defaults to 20 minutes with a 20-second fade (scaled down for sub-minute
 * sessions like 10 s), a soft prompt at 40 minutes, and an optional 60-minute
 * hard stop (default on) or extended/infinite durations when requested.
 */

export const DEFAULT_SESSION_SECONDS = 20 * 60
export const SESSION_FADE_SECONDS = 20
export const SOFT_PROMPT_SECONDS = 40 * 60
export const HARD_STOP_SECONDS = 60 * 60
export const SELECTABLE_SESSION_MINUTES = [5, 20, 30, 40, 60] as const

export type SessionState = 'idle' | 'running' | 'fading' | 'ended'

export interface SessionSnapshot {
  state: SessionState
  /** Seconds since the session began, frozen once it has ended. */
  elapsedSeconds: number
  /** Effective end of the session (Infinity for infinite sessions). */
  endSeconds: number
  remainingSeconds: number
  /** 1 at full level, 0 at silence; only falls during the end fade. */
  fadeGain: number
  softPromptDue: boolean
  hardStopApplied: boolean
}

export interface SessionClock {
  readonly durationSeconds: number
  start(): void
  /** Start a fresh session, optionally with a new selected duration. */
  restart(durationSeconds?: number): void
  /** End now, with the standard 20-second fade. */
  endNow(): void
  setDuration(seconds: number): void
  snapshot(): SessionSnapshot
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function createSessionClock(options?: {
  durationSeconds?: number
  /** Enforce the 60-minute hard stop (default true). */
  hardStop?: boolean
  /** Never auto-end (infinite session). */
  infinite?: boolean
  now?: () => number
}): SessionClock {
  const now = options?.now ?? (() => Date.now())
  const hardStop = options?.hardStop ?? true
  const maxSeconds = hardStop ? HARD_STOP_SECONDS : Number.MAX_SAFE_INTEGER
  let infinite = Boolean(options?.infinite)
  let durationSeconds = infinite
    ? Infinity
    : clamp(options?.durationSeconds ?? DEFAULT_SESSION_SECONDS, 1, maxSeconds)
  let startedAt: number | null = null
  let frozenElapsed: number | null = null

  function endSecondsFor() {
    if (infinite) return Infinity
    return hardStop ? Math.min(durationSeconds, HARD_STOP_SECONDS) : durationSeconds
  }

  function elapsedSeconds() {
    if (frozenElapsed !== null) {
      return frozenElapsed
    }
    if (startedAt === null) {
      return 0
    }
    return Math.max(0, (now() - startedAt) / 1000)
  }

  function snapshot(): SessionSnapshot {
    const elapsed = elapsedSeconds()
    const endSeconds = endSecondsFor()
    if (!Number.isFinite(endSeconds)) {
      return {
        state: startedAt === null ? 'idle' : 'running',
        elapsedSeconds: elapsed,
        endSeconds: Infinity,
        remainingSeconds: Infinity,
        fadeGain: 1,
        softPromptDue: startedAt !== null && elapsed >= SOFT_PROMPT_SECONDS,
        hardStopApplied: false,
      }
    }

    const fadeLen = Math.min(SESSION_FADE_SECONDS, Math.max(1, endSeconds * 0.25))
    const fadeStart = Math.max(0, endSeconds - fadeLen)
    const ended = elapsed >= endSeconds
    const fading = !ended && elapsed >= fadeStart

    let state: SessionState = 'idle'
    if (startedAt !== null) {
      state = ended ? 'ended' : fading ? 'fading' : 'running'
    }

    const fadeGain = ended
      ? 0
      : elapsed < fadeStart
        ? 1
        : clamp((endSeconds - elapsed) / fadeLen, 0, 1)

    return {
      state,
      elapsedSeconds: elapsed,
      endSeconds,
      remainingSeconds: Math.max(0, endSeconds - elapsed),
      fadeGain,
      softPromptDue: startedAt !== null && !ended && elapsed >= SOFT_PROMPT_SECONDS,
      hardStopApplied: hardStop && ended && endSeconds === HARD_STOP_SECONDS,
    }
  }

  return {
    get durationSeconds() {
      return durationSeconds
    },
    start() {
      if (startedAt === null) {
        startedAt = now()
      }
    },
    restart(nextDurationSeconds) {
      if (nextDurationSeconds !== undefined) {
        infinite = !Number.isFinite(nextDurationSeconds)
        durationSeconds = infinite ? Infinity : clamp(nextDurationSeconds, 1, maxSeconds)
      }
      startedAt = now()
      frozenElapsed = null
    },
    endNow() {
      if (startedAt === null) {
        return
      }
      infinite = false
      // Ending now still fades: move the end to fade-length from the present.
      durationSeconds = clamp(
        elapsedSeconds() + SESSION_FADE_SECONDS,
        1,
        maxSeconds,
      )
    },
    setDuration(seconds) {
      infinite = !Number.isFinite(seconds)
      durationSeconds = infinite ? Infinity : clamp(seconds, 1, maxSeconds)
      if (frozenElapsed !== null && Number.isFinite(durationSeconds)) {
        frozenElapsed = Math.min(frozenElapsed, durationSeconds)
      }
    },
    snapshot,
  }
}
