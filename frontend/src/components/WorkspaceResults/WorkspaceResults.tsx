import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart3, FileSpreadsheet, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { EmptyState } from '@/components/EmptyState'
import { ResultsPanels, type ResultRow } from '@/components/ResultsPanels'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSessionAnalyses, type SessionAnalysis } from '@/hooks/useSessionAnalyses'
import { api } from '@/lib/api'
import { applicationToResultRows } from '@/lib/resultRows'
import type { ApplicationDetail, BulkImport } from '@/types/api'

import type { WorkspaceResultsProps } from './WorkspaceResults.types'

const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

/**
 * Panneau droit du workspace — source unique de vérité pour les résultats de la
 * session (remplace l'ancienne route /results/:resultId, supprimée). Affiche par
 * défaut la dernière analyse terminée, avec un sélecteur pour rebasculer sur une
 * analyse antérieure de la même session (le fichier appartient à la session).
 */
export function WorkspaceResults({ projectId }: WorkspaceResultsProps) {
  const {
    analyses,
    importsByFile,
    currentImportFor,
    latest,
    isLoading: historyLoading,
  } = useSessionAnalyses(projectId)
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  // "focus" dans l'URL permet un lien profond vers une analyse précise (ce que
  // fournissait l'ancienne route /results/:resultId) sans page séparée. Pour un
  // import, on résout via currentImportFor : un id "dépassé" (fichier réanalysé
  // depuis) est automatiquement mis à niveau vers le run courant du même fichier,
  // pour que les tabs (une par fichier, cf. importsByFile) restent cohérentes.
  const focusParam = searchParams.get('focus')
  const [focusType, focusId] = focusParam?.split(':') ?? []
  const focused =
    focusType === 'import'
      ? (currentImportFor(focusId) ?? undefined)
      : analyses.find((a) => a.type === focusType && a.id === focusId)
  // Par défaut : le dernier FICHIER ; à défaut (aucun import pour l'instant),
  // retombe sur la dernière analyse toutes types confondus (ex. un dossier
  // manuel seul) pour ne pas afficher un état vide artificiel.
  const selected = focused ?? importsByFile[0] ?? latest

  function selectAnalysis(next: { type: 'import' | 'application'; id: string }) {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.set('focus', `${next.type}:${next.id}`)
        return params
      },
      { replace: true },
    )
  }

  useEffect(() => {
    if (!selected || selected.type !== 'import') return
    if (focusParam === `import:${selected.id}`) return
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.set('focus', `import:${selected.id}`)
        return params
      },
      { replace: true },
    )
  }, [focusParam, selected, setSearchParams])

  const importQuery = useQuery({
    queryKey: ['import', selected?.id, 'results'],
    queryFn: () => api.get<{ import: BulkImport; rows: ResultRow[] }>(`/api/imports/${selected!.id}/results`),
    enabled: selected?.type === 'import',
  })

  const applicationQuery = useQuery({
    queryKey: ['application', selected?.id],
    queryFn: () => api.get<ApplicationDetail>(`/api/applications/${selected!.id}`),
    enabled: selected?.type === 'application',
  })

  const isLoading =
    historyLoading ||
    (selected?.type === 'import' && importQuery.isLoading) ||
    (selected?.type === 'application' && applicationQuery.isLoading)

  const rows = normalizeRows(applicationQuery.data, importQuery.data)

  // L'analyse affichée peut ne couvrir qu'un sous-ensemble du fichier (directive
  // de scoring parsée du prompt, ex. "les 10 premiers enregistrements") —
  // proposer de scorer le reste du fichier directement depuis ce panneau.
  const importData = importQuery.data?.import
  const isPartial =
    selected?.type === 'import' &&
    !!importData &&
    importData.nbLignesFichier != null &&
    importData.nbLignesFichier > importData.nbLignesTotal

  const [fullJobId, setFullJobId] = useState<string | null>(null)

  const fullJobQuery = useQuery({
    queryKey: ['import', fullJobId],
    queryFn: () => api.get<BulkImport>(`/api/imports/${fullJobId}`),
    enabled: !!fullJobId,
    refetchInterval: (query) => {
      const statut = query.state.data?.statut
      return statut === 'termine' || statut === 'erreur' ? false : 1500
    },
  })

  const scoreAllMutation = useMutation({
    mutationFn: (importId: string) => api.post<BulkImport>(`/api/imports/${importId}/reanalyze?full=true`, {}),
    onSuccess: (bulk) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
      setFullJobId(bulk.id)
    },
    onError: (error) => {
      toast.error("Impossible de lancer le scoring complet", { description: (error as Error).message })
    },
  })

  // Dès que le scoring complet se termine, bascule automatiquement dessus pour
  // que graphiques + table reflètent immédiatement le fichier entier. Invalide
  // aussi `history` ici (pas seulement au lancement du job) : sinon la liste de
  // tabs peut mettre du temps à refléter la fin du job, alors que l'URL pointe
  // déjà sur son id.
  useEffect(() => {
    if (fullJobId && fullJobQuery.data?.statut === 'termine') {
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
      selectAnalysis({ type: 'import', id: fullJobId })
      setFullJobId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullJobId, fullJobQuery.data?.statut])

  const isScoringAll =
    scoreAllMutation.isPending ||
    (!!fullJobId && fullJobQuery.data?.statut !== 'termine' && fullJobQuery.data?.statut !== 'erreur')

  return (
    <div className="flex h-full flex-col">
      <div className="border-border/60 flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <BarChart3 className="text-primary size-4" />
        <h2 className="text-sm font-medium">Résultats de la session</h2>
        {rows.length > 0 && (
          <span className="text-muted-foreground ml-auto text-xs tabular-nums">{rows.length} dossiers</span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {isLoading && (
          <div className="space-y-4">
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-56 w-full rounded-xl" />
          </div>
        )}

        {!isLoading && rows.length === 0 && (
          <EmptyState
            icon={BarChart3}
            title="Pas encore de résultats"
            description="Importez un CSV ou lancez une analyse dans le chat — les graphiques et la table s'afficheront ici."
          />
        )}

        {!isLoading && importsByFile.length > 0 && selected?.type === 'import' && (
          <ImportTabs analyses={importsByFile} selected={selected} onSelect={selectAnalysis} />
        )}

        {!isLoading && isPartial && importData && (
          <FullFileBanner
            nbLignesTotal={importData.nbLignesTotal}
            nbLignesFichier={importData.nbLignesFichier!}
            isScoring={isScoringAll}
            progress={fullJobQuery.data}
            onScoreAll={() => scoreAllMutation.mutate(importData.id)}
          />
        )}

        {!isLoading && rows.length > 0 && selected && (
          <ResultsPanels
            key={`${selected.type}:${selected.id}`}
            rows={rows}
            invalidateKeys={[
              ['project', projectId, 'history'],
              selected.type === 'import'
                ? ['import', selected.id, 'results']
                : ['application', selected.id],
            ]}
          />
        )}
      </div>
    </div>
  )
}

function ImportTabs({
  analyses,
  selected,
  onSelect,
}: {
  analyses: SessionAnalysis[]
  selected: SessionAnalysis
  onSelect: (a: SessionAnalysis) => void
}) {
  return (
    <Tabs
      value={`${selected.type}:${selected.id}`}
      onValueChange={(value) => {
        const match = analyses.find((a) => `${a.type}:${a.id}` === value)
        if (match) onSelect(match)
      }}
      className="mb-4"
    >
      <TabsList className="max-w-full justify-start overflow-x-auto" variant="line">
        {analyses.map((a) => (
          <TabsTrigger key={`${a.type}:${a.id}`} value={`${a.type}:${a.id}`} className="max-w-44 shrink-0">
            <FileSpreadsheet className="size-3.5" />
            <span className="truncate">{a.label}</span>
            <span className="text-muted-foreground text-[10px]">
              {dateFormatter.format(new Date(a.createdAt))}
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

/** Bannière affichée quand l'analyse visible ne couvre qu'un sous-ensemble du
 * fichier (directive de scoring) — propose de scorer le reste directement
 * depuis ce panneau, sans repasser par le chat. */
function FullFileBanner({
  nbLignesTotal,
  nbLignesFichier,
  isScoring,
  progress,
  onScoreAll,
}: {
  nbLignesTotal: number
  nbLignesFichier: number
  isScoring: boolean
  progress?: BulkImport
  onScoreAll: () => void
}) {
  return (
    <div className="border-border bg-card mb-4 flex items-center gap-3 rounded-lg border p-3">
      <Sparkles className="text-primary size-4 shrink-0" />
      <div className="min-w-0 flex-1 text-xs">
        {isScoring ? (
          <span className="text-foreground flex items-center gap-1.5">
            <Loader2 className="size-3 shrink-0 animate-spin" />
            Scoring du fichier complet en cours
            {progress ? ` — ${progress.nbSucces + progress.nbErreurs}/${progress.nbLignesTotal}` : '…'}
          </span>
        ) : (
          <span className="text-foreground font-medium">
            Cette analyse porte sur {nbLignesTotal} sur {nbLignesFichier} dossiers du fichier.
          </span>
        )}
      </div>
      {!isScoring && (
        <Button size="sm" onClick={onScoreAll} className="shrink-0">
          Scorer tout le fichier
        </Button>
      )}
    </div>
  )
}

function normalizeRows(
  application?: ApplicationDetail,
  batch?: { import: BulkImport; rows: ResultRow[] },
): ResultRow[] {
  if (batch) return batch.rows
  return applicationToResultRows(application)
}
