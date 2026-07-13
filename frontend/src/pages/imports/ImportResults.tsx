import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { useParams } from 'react-router-dom'

import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { BulkImport } from '@/types/api'

const STATUT_META: Record<
  BulkImport['statut'],
  { label: string; icon: typeof Clock; tone: string }
> = {
  en_attente: { label: 'En attente', icon: Clock, tone: 'text-muted-foreground' },
  en_cours: { label: 'En cours', icon: Loader2, tone: 'text-[color:var(--brand)]' },
  termine: { label: 'Terminé', icon: CheckCircle2, tone: 'text-[color:var(--score-good)]' },
  erreur: { label: 'Erreur', icon: AlertTriangle, tone: 'text-destructive' },
}

function StatItem({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs uppercase tracking-wide">{label}</p>
      <p className={cn('mt-1 text-lg font-medium tabular-nums', tone)}>{value}</p>
    </div>
  )
}

export function ImportResults() {
  const { importId } = useParams<{ importId: string }>()
  const queryClient = useQueryClient()

  const importQuery = useQuery({
    queryKey: ['imports', importId],
    queryFn: () => api.get<BulkImport>(`/api/imports/${importId}`),
    enabled: !!importId,
  })

  // Progression suivie via Supabase Realtime (cf. §4 SCORELENS_FONDATIONS.md).
  useEffect(() => {
    if (!importId) return

    const channel = supabase
      .channel(`bulk-import-${importId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'bulk_imports', filter: `id=eq.${importId}` },
        (payload) => {
          queryClient.setQueryData(['imports', importId], payload.new as BulkImport)
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [importId, queryClient])

  const bulkImport = importQuery.data
  const meta = bulkImport ? STATUT_META[bulkImport.statut] : null
  const Icon = meta?.icon

  return (
    <div>
      <PageHeader
        title="Résultat de l'import"
        description="La progression est mise à jour en temps réel via Supabase Realtime."
      />

      {importQuery.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {bulkImport && (
        <>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{bulkImport.fichierOriginal}</CardTitle>
                  <CardDescription>
                    Import lancé le{' '}
                    {new Date(bulkImport.createdAt).toLocaleString('fr-FR')}
                  </CardDescription>
                </div>
                {Icon && meta && (
                  <span className={cn('flex items-center gap-1.5 text-sm font-medium', meta.tone)}>
                    <Icon
                      className={cn('size-4', bulkImport.statut === 'en_cours' && 'animate-spin')}
                    />
                    {meta.label}
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <StatItem label="Lignes totales" value={bulkImport.nbLignesTotal} />
              <StatItem
                label="Succès"
                value={bulkImport.nbSucces}
                tone="text-[color:var(--score-good)]"
              />
              <StatItem
                label="Erreurs"
                value={bulkImport.nbErreurs}
                tone={bulkImport.nbErreurs > 0 ? 'text-destructive' : undefined}
              />
              <StatItem
                label="Taux de succès"
                value={
                  bulkImport.nbLignesTotal > 0
                    ? `${Math.round((bulkImport.nbSucces / bulkImport.nbLignesTotal) * 100)} %`
                    : '—'
                }
              />
            </CardContent>
          </Card>

          {!!bulkImport.erreursDetail?.length && (
            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="text-base">Détail des erreurs</CardTitle>
                <CardDescription>
                  Ces lignes n'ont pas été scorées — corrige-les puis relance un import.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">Ligne</TableHead>
                      <TableHead>Erreur</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bulkImport.erreursDetail.map((erreur, index) => (
                      <TableRow key={index}>
                        <TableCell className="tabular-nums">{String(erreur.ligne)}</TableCell>
                        <TableCell className="text-destructive text-xs">
                          {String(erreur.erreur)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
