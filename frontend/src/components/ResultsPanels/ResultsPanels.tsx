import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ChartBuilder } from '@/components/ChartBuilder'
import { ClientDrawer } from '@/components/ClientDrawer'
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
 * Panneaux Résultats de la session — un constructeur de graphiques (barres /
 * nuage / boxplot) puis une table moderne enrichie, filtrable, recherchable et
 * paginée. Consomme directement les lignes scorées, aucun appel réseau propre.
 */
export function ResultsPanels({ rows, invalidateKeys = [] }: ResultsPanelsProps) {
  const [filter, setFilter] = useState<RiskFilter>('tous')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter !== 'tous' && r.classeRisque !== filter) return false
      if (q && !`${r.clientNom} ${r.referenceExterne ?? ''}`.toLowerCase().includes(q)) return false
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
      {/* Constructeur de graphiques */}
      <Card className="p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h3 className="text-sm font-medium">Graphiques</h3>
          <span className="text-muted-foreground text-xs tabular-nums">{rows.length} dossiers</span>
        </div>
        <ChartBuilder rows={rows} />
      </Card>

      {/* Table moderne enrichie */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-col gap-3 p-4 pb-3">
          <h3 className="text-sm font-medium">Dossiers scorés</h3>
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
              placeholder="Rechercher un client ou une référence…"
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
                <TableHead className="text-right">P(Good)</TableHead>
                <TableHead className="text-right">P(Std)</TableHead>
                <TableHead className="text-right">P(défaut)</TableHead>
                <TableHead>Décision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground py-8 text-center text-sm">
                    Aucun dossier ne correspond à ces critères.
                  </TableCell>
                </TableRow>
              )}
              {pageRows.map((row) => (
                <TableRow
                  key={row.id}
                  onClick={() => setSelectedApplicationId(row.id)}
                  className={cn(
                    'cursor-pointer',
                    row.classeRisque === 'poor' && 'bg-score-poor-bg/40',
                  )}
                >
                  <TableCell>
                    <div className="font-medium">{row.clientNom}</div>
                    {row.referenceExterne && (
                      <div className="text-muted-foreground text-[11px] tabular-nums">
                        {row.referenceExterne}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <ScoreBadge classeRisque={row.classeRisque} size="sm" />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {(row.probaGood * 100).toFixed(1)}%
                  </TableCell>
                  <TableCell className="text-muted-foreground text-right tabular-nums">
                    {(row.probaStandard * 100).toFixed(1)}%
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {(row.probaPoor * 100).toFixed(1)}%
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        'text-xs font-medium',
                        RECO_CLASS[row.recommandation] ?? 'text-muted-foreground',
                      )}
                    >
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

      <ClientDrawer
        applicationId={selectedApplicationId}
        open={!!selectedApplicationId}
        onOpenChange={(next) => !next && setSelectedApplicationId(null)}
        invalidateKeys={invalidateKeys}
      />
    </div>
  )
}

function PagerButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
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

export type { ResultRow }
