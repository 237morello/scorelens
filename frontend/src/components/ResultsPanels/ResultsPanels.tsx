import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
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

import { ScoreBadge, type ClasseRisque } from '@/components/ScoreBadge'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

import type { ResultRow, ResultsPanelsProps, RiskFilter } from './ResultsPanels.types'

const PAGE_SIZE = 10

const CLASS_COLOR: Record<ClasseRisque, string> = {
  good: 'var(--score-good)',
  standard: 'var(--score-standard)',
  poor: 'var(--score-poor)',
}

const CLASS_LABEL: Record<ClasseRisque, string> = {
  good: 'Good',
  standard: 'Standard',
  poor: 'Poor',
}

const RECO_LABEL: Record<string, string> = {
  approuver: 'Approuver',
  rejeter: 'Rejeter',
  revision_manuelle: 'Réviser',
}

const RECO_CLASS: Record<string, string> = {
  approuver: 'text-score-good',
  rejeter: 'text-score-poor',
  revision_manuelle: 'text-score-standard',
}

/**
 * Panneaux Résultats de la session — deux graphiques (répartition + nuage de
 * points clients) puis une table moderne filtrable, recherchable et paginée.
 * Consomme directement les lignes scorées, aucun appel réseau propre.
 */
export function ResultsPanels({ rows }: ResultsPanelsProps) {
  const [filter, setFilter] = useState<RiskFilter>('tous')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)

  const distribution = useMemo(() => {
    const counts: Record<ClasseRisque, number> = { good: 0, standard: 0, poor: 0 }
    for (const r of rows) counts[r.classeRisque] += 1
    return (['good', 'standard', 'poor'] as ClasseRisque[]).map((c) => ({
      classe: CLASS_LABEL[c],
      key: c,
      count: counts[c],
    }))
  }, [rows])

  // Un point = un client : P(Good) en X, P(défaut) en Y, couleur = classe.
  const scatterByClass = useMemo(() => {
    const groups: Record<ClasseRisque, { x: number; y: number; nom: string }[]> = {
      good: [],
      standard: [],
      poor: [],
    }
    for (const r of rows) {
      groups[r.classeRisque].push({
        x: +(r.probaGood * 100).toFixed(1),
        y: +(r.probaPoor * 100).toFixed(1),
        nom: r.clientNom,
      })
    }
    return groups
  }, [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter !== 'tous' && r.classeRisque !== filter) return false
      if (q && !r.clientNom.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, filter, search])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE)

  function applyFilter(next: RiskFilter) {
    setFilter(next)
    setPage(0)
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Panneau 1a — répartition par classe */}
      <Card className="p-5">
        <div className="mb-4 flex items-baseline justify-between">
          <h3 className="text-sm font-medium">Répartition du risque</h3>
          <span className="text-muted-foreground text-xs tabular-nums">{rows.length} dossiers</span>
        </div>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={distribution} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
            <XAxis dataKey="classe" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} width={36} />
            <Tooltip
              cursor={{ fillOpacity: 0.06 }}
              content={<BarTooltip />}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={72}>
              {distribution.map((d) => (
                <Cell key={d.key} fill={CLASS_COLOR[d.key]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      {/* Panneau 1b — nuage de points clients */}
      <Card className="p-5">
        <div className="mb-1 flex items-baseline justify-between">
          <h3 className="text-sm font-medium">Clients × probabilité de défaut</h3>
          <span className="text-muted-foreground text-xs">1 point = 1 client</span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <ScatterChart margin={{ top: 12, right: 12, left: -12, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
            <XAxis
              type="number"
              dataKey="x"
              name="P(Good)"
              unit="%"
              domain={[0, 100]}
              tickLine={false}
              fontSize={11}
              label={{ value: 'P(Good)', position: 'insideBottom', offset: -4, fontSize: 11 }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name="P(défaut)"
              unit="%"
              domain={[0, 100]}
              tickLine={false}
              fontSize={11}
              width={40}
            />
            <ZAxis range={[42, 42]} />
            <Tooltip cursor={{ strokeOpacity: 0.2 }} content={<ScatterTooltip />} />
            {(['good', 'standard', 'poor'] as ClasseRisque[]).map((c) => (
              <Scatter
                key={c}
                name={CLASS_LABEL[c]}
                data={scatterByClass[c]}
                fill={CLASS_COLOR[c]}
                fillOpacity={0.8}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
        <div className="text-muted-foreground mt-1 flex flex-wrap gap-4 text-xs">
          {(['good', 'standard', 'poor'] as ClasseRisque[]).map((c) => (
            <span key={c} className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: CLASS_COLOR[c] }} />
              {CLASS_LABEL[c]}
            </span>
          ))}
        </div>
      </Card>

      {/* Panneau 2 — table moderne */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 p-4 pb-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">Dossiers scorés</h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['tous', 'good', 'standard', 'poor'] as RiskFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => applyFilter(f)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  filter === f
                    ? 'border-transparent bg-primary/12 text-primary'
                    : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground',
                )}
              >
                {f === 'tous' ? 'Tous' : CLASS_LABEL[f as ClasseRisque]}
              </button>
            ))}
          </div>
          <div className="border-input focus-within:border-primary focus-within:ring-primary/25 flex items-center gap-2 rounded-md border px-2.5 transition-colors focus-within:ring-2">
            <Search className="text-muted-foreground size-3.5 shrink-0" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
              placeholder="Rechercher un client…"
              className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Classe</TableHead>
                <TableHead className="text-right">P(défaut)</TableHead>
                <TableHead>Décision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground py-8 text-center text-sm">
                    Aucun dossier ne correspond à ces critères.
                  </TableCell>
                </TableRow>
              )}
              {pageRows.map((row) => (
                <TableRow
                  key={row.id}
                  className={cn(row.classeRisque === 'poor' && 'bg-score-poor-bg/40')}
                >
                  <TableCell className="font-medium">{row.clientNom}</TableCell>
                  <TableCell>
                    <ScoreBadge classeRisque={row.classeRisque} size="sm" />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {(row.probaPoor * 100).toFixed(1)}%
                  </TableCell>
                  <TableCell>
                    <span className={cn('text-xs font-medium', RECO_CLASS[row.recommandation] ?? 'text-muted-foreground')}>
                      {RECO_LABEL[row.recommandation] ?? row.recommandation}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="border-border flex items-center justify-between border-t px-4 py-2.5">
          <span className="text-muted-foreground text-xs tabular-nums">
            {filtered.length === 0
              ? '0 dossier'
              : `${safePage * PAGE_SIZE + 1}–${Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} sur ${filtered.length}`}
          </span>
          <div className="flex items-center gap-1.5">
            <PagerButton
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={safePage === 0}
              aria-label="Page précédente"
            >
              <ChevronLeft className="size-3.5" /> Précédent
            </PagerButton>
            <span className="text-muted-foreground px-1 text-xs tabular-nums">
              {safePage + 1} / {pageCount}
            </span>
            <PagerButton
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Page suivante"
            >
              Suivant <ChevronRight className="size-3.5" />
            </PagerButton>
          </div>
        </div>
      </Card>
    </div>
  )
}

function PagerButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="border-border bg-card text-foreground hover:bg-muted flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs transition-colors disabled:pointer-events-none disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  )
}

function BarTooltip({ active, payload }: { active?: boolean; payload?: { payload: { classe: string; count: number } }[] }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="border-border bg-popover text-popover-foreground rounded-md border px-2.5 py-1.5 text-xs shadow-md">
      <span className="font-medium">{d.classe}</span> · <span className="tabular-nums">{d.count} dossiers</span>
    </div>
  )
}

function ScatterTooltip({ active, payload }: { active?: boolean; payload?: { payload: { nom: string; x: number; y: number } }[] }) {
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

export type { ResultRow }
