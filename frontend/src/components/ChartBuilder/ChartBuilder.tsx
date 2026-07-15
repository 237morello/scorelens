import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'

import { type ClasseRisque } from '@/components/ScoreBadge'

import type { ChartBuilderProps, ChartType, Dimension, Measure } from './ChartBuilder.types'

const CLASS_COLOR: Record<string, string> = {
  good: 'var(--score-good)',
  standard: 'var(--score-standard)',
  poor: 'var(--score-poor)',
}
const RECO_COLOR: Record<string, string> = {
  approuver: 'var(--score-good)',
  revision_manuelle: 'var(--score-standard)',
  rejeter: 'var(--score-poor)',
}
const RECO_LABEL: Record<string, string> = {
  approuver: 'Approuver',
  revision_manuelle: 'Réviser',
  rejeter: 'Rejeter',
}
const CLASS_LABEL: Record<string, string> = { good: 'Good', standard: 'Standard', poor: 'Poor' }

const DIMENSIONS: { value: Dimension; label: string }[] = [
  { value: 'classe', label: 'Classe de risque' },
  { value: 'recommandation', label: 'Recommandation' },
]
const CHART_TYPES: { value: ChartType; label: string }[] = [
  { value: 'bar', label: 'Barres' },
  { value: 'scatter', label: 'Nuage de points' },
  { value: 'boxplot', label: 'Boxplot' },
]
const MEASURES: { value: Measure; label: string }[] = [
  { value: 'count', label: 'Nombre de dossiers' },
  { value: 'avgPoor', label: 'P(défaut) moyenne' },
]

/** Ordre + libellé + couleur des catégories pour une dimension donnée. */
function categoriesFor(dim: Dimension): { key: string; label: string; color: string }[] {
  if (dim === 'classe') {
    return (['good', 'standard', 'poor'] as ClasseRisque[]).map((k) => ({
      key: k,
      label: CLASS_LABEL[k],
      color: CLASS_COLOR[k],
    }))
  }
  return ['approuver', 'revision_manuelle', 'rejeter'].map((k) => ({
    key: k,
    label: RECO_LABEL[k] ?? k,
    color: RECO_COLOR[k] ?? 'var(--muted-foreground)',
  }))
}

function catKeyOf(row: { classeRisque: string; recommandation: string }, dim: Dimension): string {
  return dim === 'classe' ? row.classeRisque : row.recommandation
}

/**
 * Constructeur de graphiques léger (tableau croisé dynamique simplifié) : on
 * choisit une dimension, une mesure et un type parmi barres / nuage de points /
 * boxplot. Le nuage montre toujours le nuage clients ; le boxplot la distribution
 * de P(défaut) par catégorie ; les barres le comptage ou la moyenne de P(défaut).
 */
export function ChartBuilder({ rows }: ChartBuilderProps) {
  const [dimension, setDimension] = useState<Dimension>('classe')
  const [measure, setMeasure] = useState<Measure>('count')
  const [chartType, setChartType] = useState<ChartType>('bar')

  const categories = useMemo(() => categoriesFor(dimension), [dimension])

  // Barres — comptage ou moyenne de P(défaut) par catégorie.
  const barData = useMemo(
    () =>
      categories.map((c) => {
        const inCat = rows.filter((r) => catKeyOf(r, dimension) === c.key)
        const value =
          measure === 'count'
            ? inCat.length
            : inCat.length
              ? +((inCat.reduce((s, r) => s + r.probaPoor, 0) / inCat.length) * 100).toFixed(1)
              : 0
        return { key: c.key, label: c.label, color: c.color, value }
      }),
    [rows, categories, dimension, measure],
  )

  // Nuage — 1 point = 1 client, coloré par catégorie de la dimension.
  const scatterByCat = useMemo(() => {
    const map: Record<string, { x: number; y: number; nom: string }[]> = {}
    for (const c of categories) map[c.key] = []
    for (const r of rows) {
      const k = catKeyOf(r, dimension)
      if (!map[k]) map[k] = []
      map[k].push({ x: +(r.probaGood * 100).toFixed(1), y: +(r.probaPoor * 100).toFixed(1), nom: r.clientNom })
    }
    return map
  }, [rows, categories, dimension])

  // Boxplot — distribution de P(défaut) (en %) par catégorie.
  const boxes = useMemo(
    () =>
      categories.map((c) => {
        const values = rows
          .filter((r) => catKeyOf(r, dimension) === c.key)
          .map((r) => r.probaPoor * 100)
        return { label: c.label, color: c.color, box: computeBox(values) }
      }),
    [rows, categories, dimension],
  )

  const measureUnit = measure === 'avgPoor' ? '%' : ''

  return (
    <div className="flex flex-col gap-3">
      {/* Contrôles */}
      <div className="flex flex-wrap items-end gap-3">
        <Selector label="Type" value={chartType} options={CHART_TYPES} onChange={setChartType} />
        <Selector label="Dimension" value={dimension} options={DIMENSIONS} onChange={setDimension} />
        {chartType === 'bar' && (
          <Selector label="Mesure" value={measure} options={MEASURES} onChange={setMeasure} />
        )}
      </div>

      {/* Rendu */}
      {chartType === 'bar' && (
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={barData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
            <YAxis
              allowDecimals={measure === 'avgPoor'}
              tickLine={false}
              axisLine={false}
              fontSize={11}
              width={38}
              unit={measureUnit}
            />
            <Tooltip cursor={{ fillOpacity: 0.06 }} content={<BarTip unit={measureUnit} />} />
            <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={72}>
              {barData.map((d) => (
                <Cell key={d.key} fill={d.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}

      {chartType === 'scatter' && (
        <>
          <ResponsiveContainer width="100%" height={250}>
            <ScatterChart margin={{ top: 12, right: 12, left: -12, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis type="number" dataKey="x" name="P(Good)" unit="%" domain={[0, 100]} tickLine={false} fontSize={11} />
              <YAxis type="number" dataKey="y" name="P(défaut)" unit="%" domain={[0, 100]} tickLine={false} fontSize={11} width={40} />
              <ZAxis range={[42, 42]} />
              <Tooltip cursor={{ strokeOpacity: 0.2 }} content={<ScatterTip />} />
              {categories.map((c) => (
                <Scatter key={c.key} name={c.label} data={scatterByCat[c.key] ?? []} fill={c.color} fillOpacity={0.8} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
          <Legend categories={categories} />
        </>
      )}

      {chartType === 'boxplot' && (
        <>
          <BoxPlot boxes={boxes} />
          <Legend categories={categories} />
        </>
      )}
    </div>
  )
}

/* ————————————————————————— sous-composants ————————————————————————— */

function Selector<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-muted-foreground text-[11px] font-medium">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="border-border bg-card text-foreground focus:border-primary focus:ring-primary/25 h-8 rounded-md border px-2 text-xs outline-none focus:ring-2"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function Legend({ categories }: { categories: { key: string; label: string; color: string }[] }) {
  return (
    <div className="text-muted-foreground flex flex-wrap gap-4 text-xs">
      {categories.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: c.color }} />
          {c.label}
        </span>
      ))}
    </div>
  )
}

interface BoxStats {
  min: number
  q1: number
  median: number
  q3: number
  max: number
  n: number
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0
  const pos = (sorted.length - 1) * q
  const base = Math.floor(pos)
  const rest = pos - base
  const next = sorted[base + 1]
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base]
}

function computeBox(values: number[]): BoxStats {
  const s = [...values].sort((a, b) => a - b)
  return {
    min: s[0] ?? 0,
    q1: quantile(s, 0.25),
    median: quantile(s, 0.5),
    q3: quantile(s, 0.75),
    max: s[s.length - 1] ?? 0,
    n: s.length,
  }
}

/** Boxplot SVG custom (aucun paquet de charting supplémentaire, CLAUDE.md #6).
 * Y = P(défaut) 0-100%, une boîte par catégorie (min · Q1 · médiane · Q3 · max). */
function BoxPlot({ boxes }: { boxes: { label: string; color: string; box: BoxStats }[] }) {
  const W = 340
  const H = 250
  const L = 34
  const R = 12
  const T = 12
  const B = 28
  const y0 = H - B
  const y1 = T
  const yOf = (v: number) => y0 + ((y1 - y0) * v) / 100
  const n = boxes.length || 1
  const slot = (W - L - R) / n
  const bw = Math.min(46, slot * 0.5)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Boxplot de la probabilité de défaut par catégorie">
      {[0, 25, 50, 75, 100].map((p) => (
        <g key={p}>
          <line x1={L} y1={yOf(p)} x2={W - R} y2={yOf(p)} stroke="var(--border)" strokeWidth={1} />
          <text x={L - 6} y={yOf(p) + 3} textAnchor="end" fontSize={9} fill="var(--text-faint, var(--muted-foreground))">
            {p}%
          </text>
        </g>
      ))}
      {boxes.map((b, i) => {
        const cx = L + slot * (i + 0.5)
        if (b.box.n === 0) {
          return (
            <text key={b.label} x={cx} y={(y0 + y1) / 2} textAnchor="middle" fontSize={10} fill="var(--muted-foreground)">
              —
            </text>
          )
        }
        const { min, q1, median, q3, max } = b.box
        return (
          <g key={b.label}>
            {/* moustaches */}
            <line x1={cx} y1={yOf(min)} x2={cx} y2={yOf(max)} stroke={b.color} strokeWidth={1.5} strokeOpacity={0.7} />
            <line x1={cx - bw / 3} y1={yOf(min)} x2={cx + bw / 3} y2={yOf(min)} stroke={b.color} strokeWidth={1.5} />
            <line x1={cx - bw / 3} y1={yOf(max)} x2={cx + bw / 3} y2={yOf(max)} stroke={b.color} strokeWidth={1.5} />
            {/* boîte Q1-Q3 */}
            <rect
              x={cx - bw / 2}
              y={yOf(q3)}
              width={bw}
              height={Math.max(1, yOf(q1) - yOf(q3))}
              fill={b.color}
              fillOpacity={0.18}
              stroke={b.color}
              strokeWidth={1.5}
              rx={3}
            />
            {/* médiane */}
            <line x1={cx - bw / 2} y1={yOf(median)} x2={cx + bw / 2} y2={yOf(median)} stroke={b.color} strokeWidth={2} />
          </g>
        )
      })}
      {boxes.map((b, i) => (
        <text
          key={`lbl-${b.label}`}
          x={L + slot * (i + 0.5)}
          y={H - 8}
          textAnchor="middle"
          fontSize={11}
          fill="var(--muted-foreground)"
        >
          {b.label}
        </text>
      ))}
    </svg>
  )
}

function BarTip({
  active,
  payload,
  unit,
}: {
  active?: boolean
  payload?: { payload: { label: string; value: number } }[]
  unit: string
}) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="border-border bg-popover text-popover-foreground rounded-md border px-2.5 py-1.5 text-xs shadow-md">
      <span className="font-medium">{d.label}</span> ·{' '}
      <span className="tabular-nums">
        {d.value}
        {unit}
      </span>
    </div>
  )
}

function ScatterTip({ active, payload }: { active?: boolean; payload?: { payload: { nom: string; x: number; y: number } }[] }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="border-border bg-popover text-popover-foreground rounded-md border px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium">{d.nom}</div>
      <div className="text-muted-foreground tabular-nums">
        P(Good) {d.x}% · P(défaut) {d.y}%
      </div>
    </div>
  )
}
