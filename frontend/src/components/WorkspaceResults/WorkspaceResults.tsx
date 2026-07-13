import { useQuery } from '@tanstack/react-query'
import { BarChart3 } from 'lucide-react'

import { EmptyState } from '@/components/EmptyState'
import { ResultsPanels, type ResultRow } from '@/components/ResultsPanels'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import type { ApplicationDetail, BulkImport, ProjectHistoryItem } from '@/types/api'

import type { WorkspaceResultsProps } from './WorkspaceResults.types'

/**
 * Panneau droit du workspace — affiche les résultats de la session active :
 * les scores du dernier import terminé (ou du dernier dossier scoré) du projet,
 * sous forme de graphiques + table (via ResultsPanels). Se met à jour tout seul
 * quand un nouvel import se termine (le cache d'historique est invalidé côté chat).
 */
export function WorkspaceResults({ projectId }: WorkspaceResultsProps) {
  const historyQuery = useQuery({
    queryKey: ['project', projectId, 'history'],
    queryFn: () => api.get<ProjectHistoryItem[]>(`/api/projects/${projectId}/history`),
    enabled: !!projectId,
  })

  const latest = pickLatest(historyQuery.data)

  const importQuery = useQuery({
    queryKey: ['import', latest?.id, 'results'],
    queryFn: () => api.get<{ import: BulkImport; rows: ResultRow[] }>(`/api/imports/${latest!.id}/results`),
    enabled: latest?.type === 'import',
  })

  const applicationQuery = useQuery({
    queryKey: ['application', latest?.id],
    queryFn: () => api.get<ApplicationDetail>(`/api/applications/${latest!.id}`),
    enabled: latest?.type === 'application',
  })

  const isLoading =
    historyQuery.isLoading ||
    (latest?.type === 'import' && importQuery.isLoading) ||
    (latest?.type === 'application' && applicationQuery.isLoading)

  const rows = normalizeRows(applicationQuery.data, importQuery.data)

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

        {!isLoading && rows.length > 0 && <ResultsPanels rows={rows} />}
      </div>
    </div>
  )
}

/** Dernier import terminé en priorité, sinon dernier dossier scoré. L'historique
 * arrive déjà trié du plus récent au plus ancien. */
function pickLatest(history?: ProjectHistoryItem[]): ProjectHistoryItem | undefined {
  if (!history?.length) return undefined
  const doneImport = history.find((i) => i.type === 'import' && i.statut === 'termine')
  if (doneImport) return doneImport
  const scored = history.find((i) => i.type === 'application' && i.classeRisque != null)
  return scored
}

function normalizeRows(
  application?: ApplicationDetail,
  batch?: { import: BulkImport; rows: ResultRow[] },
): ResultRow[] {
  if (batch) return batch.rows
  if (application?.score)
    return [
      {
        id: application.id,
        clientNom: 'Dossier',
        classeRisque: application.score.classeRisque,
        probaGood: application.score.probaGood,
        probaStandard: application.score.probaStandard,
        probaPoor: application.score.probaPoor,
        recommandation: application.score.recommandation,
      },
    ]
  return []
}
