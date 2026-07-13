import { useQuery } from '@tanstack/react-query'
import { BarChart3 } from 'lucide-react'
import { useParams, useSearchParams } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { ResultsPanels, type ResultRow } from '@/components/ResultsPanels'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import type { ApplicationDetail, BulkImport } from '@/types/api'

export function ResultsView() {
  const { resultId } = useParams<{ resultId: string }>()
  const [searchParams] = useSearchParams()
  const type = (searchParams.get('type') as 'application' | 'import' | null) ?? 'application'

  const applicationQuery = useQuery({
    queryKey: ['application', resultId],
    queryFn: () => api.get<ApplicationDetail>(`/api/applications/${resultId}`),
    enabled: !!resultId && type === 'application',
  })

  const importQuery = useQuery({
    queryKey: ['import', resultId, 'results'],
    queryFn: () => api.get<{ import: BulkImport; rows: ResultRow[] }>(`/api/imports/${resultId}/results`),
    enabled: !!resultId && type === 'import',
  })

  const isLoading = applicationQuery.isLoading || importQuery.isLoading
  const rows = normalizeRows(applicationQuery.data, importQuery.data)

  return (
    <div>
      <PageHeader
        title="Résultats"
        description={
          type === 'import'
            ? importQuery.data?.import.fichierOriginal ?? 'Import'
            : applicationQuery.data?.score
              ? 'Dossier scoré'
              : 'Dossier'
        }
      />

      {isLoading && <Skeleton className="h-64 w-full" />}

      {!isLoading && rows.length === 0 && (
        <EmptyState
          icon={BarChart3}
          title="Pas encore de résultats"
          description="Le scoring est peut-être en cours. Revenez dans quelques instants."
        />
      )}

      {!isLoading && rows.length > 0 && <ResultsPanels rows={rows} />}
    </div>
  )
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
