import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { AffectPoint } from '../audio/tone'
import { playAxisSweep } from '../audio/uiSounds'
import { densityGrid } from '../history/heat'
import { useT } from '../i18n/context'

export type HeatKind = 'start' | 'goal' | 'after'
export interface HeatLayer {
  kind: HeatKind
  points: AffectPoint[]
}

interface AffectMapProps {
  /** Omitted while the person is picking: the map shows only its axes. */
  start?: AffectPoint
  destination?: AffectPoint
  destinationLabel?: string
  /** Where the trip is now. */
  current?: AffectPoint
  /** Where the person says they landed after the trip: drawn as the path actually travelled. */
  reached?: AffectPoint
  /** Makes the map a touch surface: the person places themself on it. */
  onPick?: (p: AffectPoint) => void
  /** The point being placed (pick mode). */
  picked?: AffectPoint | null
  /** A touch or key press that placed a point has ended (the drag is over). */
  onPickEnd?: () => void
  /** Where arrow keys move from when nothing is `picked` (start and goal placed in place). */
  pickFrom?: AffectPoint
  /** Density fields drawn under the axes (History): where people started, aimed and landed. */
  heat?: HeatLayer[]
  /** Hide the outer axis labels (charged, quiet, unpleasant, pleasant, valence, arousal). */
  hideAxisLabels?: boolean
  /** Changing this key replays the coordinate axes draw animation. */
  axesKey?: string | number
  className?: string
}

const SIZE = 300
const C = SIZE / 2
/** Half-width of the field: valence/arousal ±1 lands here. */
const R = 108
/** How far the axis arrows reach past the field. */
const OVER = 16
const TICKS = [-1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1]

function toXY(p: AffectPoint) {
  const v = Math.max(-1, Math.min(1, p.valence))
  const a = Math.max(-1, Math.min(1, p.arousal))
  return { x: C + v * R, y: C - a * R }
}

/** A gentle arc from a to b, bowed to one side so the route reads as a journey. */
function routePath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const bow = Math.min(36, len * 0.28)
  const cx = mx - (dy / len) * bow
  const cy = my + (dx / len) * bow
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/** Guides that drop a point onto both axes, with a marker on each ruler. */
function Projection({ p, kind }: { p: { x: number; y: number }; kind: 'start' | 'dest' | 'pick' }) {
  return (
    <g className={`am-proj am-proj--${kind}`}>
      <line x1={p.x} y1={p.y} x2={p.x} y2={C} />
      <line x1={p.x} y1={p.y} x2={C} y2={p.y} />
      <path className="am-proj-mark" d={`M ${p.x} ${C - 5} L ${p.x + 4} ${C} L ${p.x} ${C + 5} L ${p.x - 4} ${C} Z`} />
      <path className="am-proj-mark" d={`M ${C - 5} ${p.y} L ${C} ${p.y - 4} L ${C + 5} ${p.y} L ${C} ${p.y + 4} Z`} />
    </g>
  )
}

const HEAT_N = 24

/** One layer of density cells, blurred into a smooth field by the parent's filter. */
function Heat({ layer, L }: { layer: HeatLayer; L: number }) {
  const grid = densityGrid(layer.points, HEAT_N)
  const cell = (R * 2) / HEAT_N
  return (
    <g className={`am-heat am-heat--${layer.kind}`}>
      {grid.map((d, i) =>
        d < 0.04 ? null : (
          <rect
            key={i}
            x={L + (i % HEAT_N) * cell}
            y={L + Math.floor(i / HEAT_N) * cell}
            width={cell + 0.5}
            height={cell + 0.5}
            opacity={(Math.pow(d, 0.8) * 0.9).toFixed(3)}
          />
        ),
      )}
    </g>
  )
}

/**
 * Valence (→) / arousal (↑) map. The two axes are the instrument: coloured
 * rulers from unpleasant to pleasant and from quiet to charged, with every
 * point projected onto them. Quadrant fields breathe; the route flows.
 */
export function AffectMap({
  start,
  destination,
  destinationLabel,
  current,
  reached,
  onPick,
  picked,
  onPickEnd,
  pickFrom,
  heat,
  hideAxisLabels,
  axesKey,
  className,
}: AffectMapProps) {
  const uid = useId().replace(/:/g, '')
  const t = useT()
  const m = t.map
  const reduced = useReducedMotion()
  const svgRef = useRef<SVGSVGElement>(null)
  const dragging = useRef(false)

  // Soft high-register laser/saber glide synced to the axes draw animation.
  useEffect(() => {
    if (reduced) return
    return playAxisSweep()
  }, [axesKey, reduced])
  const a = start ? toXY(start) : null
  const b = destination ? toXY(destination) : null
  const now = current ? toXY(current) : null
  const got = reached ? toXY(reached) : null
  const pick = picked ? toXY(picked) : null
  const route = a && b ? routePath(a, b) : null
  const travelled = a && got ? routePath(a, got) : null
  const id = (s: string) => `am-${uid}-${s}`

  const L = C - R
  const H = C + R

  function pickAt(e: PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm || !onPick) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    const c = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 100) / 100
    onPick({ valence: c((pt.x - C) / R), arousal: c((C - pt.y) / R) })
  }

  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (!onPick) return
    const step = e.shiftKey ? 0.25 : 0.05
    const p = picked ?? pickFrom ?? { valence: 0, arousal: 0 }
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    }
    const m = d[e.key]
    if (!m) return
    e.preventDefault()
    const c = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 100) / 100
    onPick({ valence: c(p.valence + m[0]), arousal: c(p.arousal + m[1]) })
  }

  const picking = Boolean(onPick)
  const at = (p: AffectPoint) => m.at(p.valence.toFixed(2), p.arousal.toFixed(2))
  const label = picking
    ? `${m.pickAria}${picked ? m.nowAt(at(picked)) : ''}`
    : heat
      ? m.heatAria(heat.map((h) => m.heatWhere[h.kind]).join(', '))
      : m.routeAria(destinationLabel ?? m.goal)

  return (
    <svg
      ref={svgRef}
      className={`affect-map${picking ? ' affect-map--pick' : ''}${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role={picking ? 'slider' : 'img'}
      aria-label={label}
      aria-valuetext={picking && picked ? at(picked) : undefined}
      tabIndex={picking ? 0 : undefined}
      onKeyDown={picking ? onKey : undefined}
      onKeyUp={picking ? () => onPickEnd?.() : undefined}
      onPointerDown={
        picking
          ? (e) => {
              dragging.current = true
              e.currentTarget.setPointerCapture(e.pointerId)
              pickAt(e)
            }
          : undefined
      }
      onPointerMove={picking ? (e) => dragging.current && pickAt(e) : undefined}
      onPointerUp={
        picking
          ? () => {
              dragging.current = false
              onPickEnd?.()
            }
          : undefined
      }
      onPointerCancel={picking ? () => (dragging.current = false) : undefined}
    >
      <defs>
        <radialGradient id={id('excited')} cx="100%" cy="0%" r="110%">
          <stop offset="0%" className="am-stop am-stop--excited" />
          <stop offset="100%" className="am-stop am-stop--excited" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('tense')} cx="0%" cy="0%" r="110%">
          <stop offset="0%" className="am-stop am-stop--tense" />
          <stop offset="100%" className="am-stop am-stop--tense" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('fatigued')} cx="0%" cy="100%" r="110%">
          <stop offset="0%" className="am-stop am-stop--fatigued" />
          <stop offset="100%" className="am-stop am-stop--fatigued" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('calm')} cx="100%" cy="100%" r="110%">
          <stop offset="0%" className="am-stop am-stop--calm" />
          <stop offset="100%" className="am-stop am-stop--calm" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('valence')} x1={L - OVER} y1="0" x2={H + OVER} y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" className="am-stop am-stop--tense" />
          <stop offset="50%" className="am-stop am-stop--ink" />
          <stop offset="100%" className="am-stop am-stop--excited" />
        </linearGradient>
        <linearGradient id={id('arousal')} x1="0" y1={H + OVER} x2="0" y2={L - OVER} gradientUnits="userSpaceOnUse">
          <stop offset="0%" className="am-stop am-stop--fatigued" />
          <stop offset="50%" className="am-stop am-stop--ink" />
          <stop offset="100%" className="am-stop am-stop--charge" />
        </linearGradient>
        {(['tense', 'excited', 'fatigued', 'charge'] as const).map((k) => (
          <marker key={`${k}-${axesKey ?? ''}`} id={id(`arrow-${k}`)} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 L 3 5 Z" className={`am-arrow am-arrow--${k}`} />
          </marker>
        ))}
        <filter id={id('heat-blur')} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <clipPath id={id('field')}>
          <rect x={L} y={L} width={R * 2} height={R * 2} rx="14" />
        </clipPath>
      </defs>

      {/* Field: four breathing quadrant washes inside a soft frame. */}
      <g clipPath={`url(#${id('field')})`}>
        <rect x={L} y={L} width={R * 2} height={R * 2} className="am-frame" />
        <rect x={C} y={L} width={R} height={R} fill={`url(#${id('excited')})`} className="am-wash am-wash--1" />
        <rect x={L} y={L} width={R} height={R} fill={`url(#${id('tense')})`} className="am-wash am-wash--2" />
        <rect x={L} y={C} width={R} height={R} fill={`url(#${id('fatigued')})`} className="am-wash am-wash--3" />
        <rect x={C} y={C} width={R} height={R} fill={`url(#${id('calm')})`} className="am-wash am-wash--4" />
        {[0.33, 0.66, 1].map((k) => (
          <circle key={k} cx={C} cy={C} r={R * k} className="am-ring" />
        ))}
        <circle cx={C} cy={C} r={R * 1.18} className="am-orbit" />
        {heat && heat.length > 0 && (
          <g filter={`url(#${id('heat-blur')})`} className="am-heats">
            {heat.map((h) => (
              <Heat key={h.kind} layer={h} L={L} />
            ))}
          </g>
        )}
      </g>
      <rect x={L} y={L} width={R * 2} height={R * 2} rx="14" className="am-edge" />

      {/* Quadrant names, tucked in the corners. */}
      <text x={H - 10} y={L + 20} textAnchor="end" className="am-q am-q--excited">{t.quadrant.excited}</text>
      <text x={L + 10} y={L + 20} className="am-q am-q--tense">{t.quadrant.tense}</text>
      <text x={L + 10} y={H - 12} className="am-q am-q--fatigued">{t.quadrant.fatigued}</text>
      <text x={H - 10} y={H - 12} textAnchor="end" className="am-q am-q--calm">{t.quadrant.calm}</text>

      {/* The axes: coloured rulers with ticks and arrowheads both ways. */}
      <g key={axesKey} className="am-axes">
        <line
          x1={L - OVER} y1={C} x2={H + OVER} y2={C}
          stroke={`url(#${id('valence')})`}
          markerStart={`url(#${id('arrow-tense')})`} markerEnd={`url(#${id('arrow-excited')})`}
          className="am-axis am-axis--v" pathLength={1}
        />
        <line
          x1={C} y1={H + OVER} x2={C} y2={L - OVER}
          stroke={`url(#${id('arousal')})`}
          markerStart={`url(#${id('arrow-fatigued')})`} markerEnd={`url(#${id('arrow-charge')})`}
          className="am-axis am-axis--a" pathLength={1}
        />
        {TICKS.map((t) => {
          const major = Math.abs(t) === 0.5 || Math.abs(t) === 1
          const s = major ? 6 : 3
          return (
            <g key={t} className={`am-tick${major ? ' am-tick--major' : ''}`}>
              <line x1={C + t * R} y1={C - s} x2={C + t * R} y2={C + s} />
              <line x1={C - s} y1={C - t * R} x2={C + s} y2={C - t * R} />
            </g>
          )
        })}
        <circle cx={C} cy={C} r="3.5" className="am-origin" />
      </g>

      {/* Axis titles, outside the field. */}
      {!hideAxisLabels && (
        <>
          <text x={C} y={L - OVER - 10} textAnchor="middle" className="am-axis-label am-axis-label--charge">
            ▲ {m.charged}
          </text>
          <text x={C} y={H + OVER + 18} textAnchor="middle" className="am-axis-label am-axis-label--fatigued">
            {m.quiet} ▼
          </text>
          <text transform={`translate(${L - OVER - 8} ${C}) rotate(-90)`} textAnchor="middle" className="am-axis-label am-axis-label--tense">
            {m.unpleasant}
          </text>
          <text transform={`translate(${H + OVER + 8} ${C}) rotate(90)`} textAnchor="middle" className="am-axis-label am-axis-label--excited">
            {m.pleasant}
          </text>
          <text x={H + OVER - 2} y={C - 9} textAnchor="end" className="am-axis-name">{m.valence}</text>
          <text transform={`translate(${C + 9} ${L - OVER + 2}) rotate(90)`} className="am-axis-name">{m.arousal}</text>
        </>
      )}

      {/* Where the points sit on each axis. */}
      {a && <Projection p={a} kind="start" />}
      {b && <Projection p={b} kind="dest" />}

      {/* The planned route. */}
      {route && (
        <>
          <path id={id('route')} d={route} className="am-route-glow" />
          <path d={route} className={`am-route${travelled ? ' am-route--plan' : ''}`} />
        </>
      )}

      {/* The route actually travelled, and what is left to the goal. */}
      {travelled && got && b && (
        <g className="am-travelled">
          <line x1={got.x} y1={got.y} x2={b.x} y2={b.y} className="am-gap" />
          <path id={id('travelled')} d={travelled} className="am-travelled-path" pathLength={1} />
        </g>
      )}

      {!reduced && (route || travelled) && (
        <g className="am-comet">
          <circle r="3.5" className="am-comet-head">
            <animateMotion dur="3.2s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1">
              <mpath href={`#${id(travelled ? 'travelled' : 'route')}`} />
            </animateMotion>
          </circle>
        </g>
      )}

      {/* Destination: a target with a ripple. */}
      {b && (
        <g className="am-dest-g" transform={`translate(${b.x} ${b.y})`}>
          <g className="am-pt">
            <circle r="7" className="am-dest-ripple" />
            <circle r="11" className="am-dest-ring" />
            <circle r="6" className="am-dest" />
          </g>
        </g>
      )}

      {/* You were here. */}
      {a && (
        <g className="am-start-g" transform={`translate(${a.x} ${a.y})`}>
          <g className="am-pt">
            <circle r="8" className="am-start-pulse" />
            <circle r="8" className="am-start" />
            <circle r="2.5" className="am-start-core" />
          </g>
        </g>
      )}

      {now && <circle cx={now.x} cy={now.y} r="6" className="am-now" />}

      {/* Where you landed. */}
      {got && (
        <g className="am-got-g" transform={`translate(${got.x} ${got.y})`}>
          <circle r="9" className="am-got-halo" />
          <circle r="6.5" className="am-got" />
        </g>
      )}

      {/* Picking: a crosshair dropped onto both axes. */}
      {picking && !pick && !a && !b && (
        <g className="am-hint" transform={`translate(${C} ${C})`}>
          <circle r="14" className="am-hint-ring" />
          <circle r="14" className="am-hint-ring am-hint-ring--2" />
        </g>
      )}
      {pick && (
        <>
          <Projection p={pick} kind="pick" />
          <g className="am-pick-g" transform={`translate(${pick.x} ${pick.y})`}>
            <circle r="16" className="am-pick-halo" />
            <circle r="6.5" className="am-got" />
          </g>
        </>
      )}
    </svg>
  )
}
