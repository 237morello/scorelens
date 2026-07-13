import { useQuery } from '@tanstack/react-query'
import { Activity, FileText, MessageSquarePlus, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import type { Project, ProjectHistoryItem, ProjectStats } from '@/types/api'

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

// Toutes les analyses restent en base indéfiniment (rien n'est jamais supprimé) —
// on n'affiche par défaut que les DEFAULT_HISTORY_VISIBLE plus récentes pour garder
// la page lisible, avec un bouton pour dérouler le reste à la demande.
const DEFAULT_HISTORY_VISIBLE = 3

export function ProjectHome() {
  const { projectId } = useParams<{ projectId: string }>()
  const [showAllHistory, setShowAllHistory] = useState(false)

  const projectQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.get<Project>(`/api/projects/${projectId}`),
    enabled: !!projectId,
  })

  const statsQuery = useQuery({
    queryKey: ['project', projectId, 'stats'],
    queryFn: () => api.get<ProjectStats>(`/api/projects/${projectId}/stats`),
    enabled: !!projectId,
  })

  const historyQuery = useQuery({
    queryKey: ['project', projectId, 'history'],
    queryFn: () => api.get<ProjectHistoryItem[]>(`/api/projects/${projectId}/history`),
    enabled: !!projectId,
  })

  if (!projectId) return null

  return (
    <div>
      <PageHeader
        title={projectQuery.data?.nom ?? 'Projet'}
        description={projectQuery.data?.description ?? "Vue d'ensemble et actions rapides."}
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link to={`/app/projects/${projectId}/manual`}>
                <MessageSquarePlus className="size-4" /> Saisie manuelle
              </Link>
            </Button>
            <Button asChild>
              <Link to={`/app/projects/${projectId}/import`}>
                <Upload className="size-4" /> Nouvel import
              </Link>
            </Button>
          </div>
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Analyses" value={statsQuery.data?.nb_applications ?? 0} loading={statsQuery.isLoading} />
        <StatCard label="Imports" value={statsQuery.data?.nb_imports ?? 0} loading={statsQuery.isLoading} />
        <StatCard label="Scores générés" value={statsQuery.data?.nb_scores ?? 0} loading={statsQuery.isLoading} />
        <StatCard
          label="Dernière activité"
          value={statsQuery.data?.last_activity ? dateFormatter.format(new Date(statsQuery.data.last_activity)) : '—'}
          loading={statsQuery.isLoading}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="size-4" /> Activité récente
          </CardTitle>
          <CardDescription>Analyses et imports du projet, du plus récent au plus ancien.</CardDescription>
        </CardHeader>
        <CardContent>
          {historyQuery.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          )}

          {historyQuery.data?.length === 0 && (
            <EmptyState
              icon={FileText}
              title="Aucune activité pour l'instant"
              description="Lancez un premier import ou une saisie manuelle pour voir apparaître vos analyses ici."
              action={
                <Button asChild>
                  <Link to={`/app/projects/${projectId}/import`}>
                    <Upload className="size-4" /> Nouvel import
                  </Link>
                </Button>
              }
            />
          )}

          {!!historyQuery.data?.length && (
            <>
              <ul className="divide-border/60 divide-y">
                {(showAllHistory
                  ? historyQuery.data
                  : historyQuery.data.slice(0, DEFAULT_HISTORY_VISIBLE)
                ).map((item) => (
                  <li key={`${item.type}-${item.id}`} className="flex items-center gap-4 py-3">
                    <div className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {dateFormatter.format(new Date(item.createdAt))}
                    </div>
                    <Badge variant="outline" className="shrink-0">
                      {item.type === 'application' ? 'Dossier' : 'Import'}
                    </Badge>
                    <div className="min-w-0 flex-1 truncate text-sm">
                      {item.type === 'application'
                        ? item.clientNom ?? 'Dossier'
                        : item.fichierOriginal}
                    </div>
                    <Button asChild size="sm" variant="ghost">
                      <Link
                        to={
                          item.type === 'application'
                            ? `/app/projects/${projectId}/results/${item.id}?type=application`
                            : `/app/projects/${projectId}/results/${item.id}?type=import`
                        }
                      >
                        Voir
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
              {historyQuery.data.length > DEFAULT_HISTORY_VISIBLE && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={() => setShowAllHistory((v) => !v)}
                >
                  {showAllHistory
                    ? 'Réduire'
                    : `Voir tout l'historique (${historyQuery.data.length})`}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function StatCard({ label, value, loading }: { label: string; value: string | number; loading?: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="text-[11px] uppercase tracking-wider">{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
          {loading ? <Skeleton className="h-8 w-16" /> : value}
        </CardTitle>
      </CardHeader>
    </Card>
  )
}
