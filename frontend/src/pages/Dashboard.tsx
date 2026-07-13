import { useQuery } from '@tanstack/react-query'
import { FileText, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { ScoreBadge, type ClasseRisque } from '@/components/ScoreBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/api'
import type { Application } from '@/types/api'

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

const STATUT_LABELS: Record<Application['statut'], string> = {
  EN_ATTENTE: 'En attente',
  SCORE: 'Scoré',
  APPROUVE: 'Approuvé',
  REJETE: 'Rejeté',
  EN_REVISION: 'En révision',
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="text-xs uppercase tracking-wide">{label}</CardDescription>
        <CardTitle className="text-foreground text-2xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      {hint && (
        <CardContent className="pt-0">
          <p className="text-muted-foreground text-xs">{hint}</p>
        </CardContent>
      )}
    </Card>
  )
}

export function Dashboard() {
  const applicationsQuery = useQuery({
    queryKey: ['applications', 'recent'],
    queryFn: () => api.get<Application[]>('/api/applications?take=10'),
  })

  const total = applicationsQuery.data?.length ?? 0

  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        description="Vue d'ensemble des dossiers de crédit scorés récemment."
        actions={
          <Button asChild>
            <Link to="/clients/nouveau">
              <Plus className="size-4" /> Nouveau dossier
            </Link>
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Dossiers récents" value={total.toString()} hint="10 derniers dossiers créés" />
        <StatCard label="Modèle actif" value="MVP · v1" hint="XGBoost calibré (isotonic)" />
        <StatCard label="Seuil d'alerte Poor" value="10 %" hint="Escalade en revue manuelle renforcée" />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Derniers dossiers</CardTitle>
            <CardDescription>Suivi des dossiers reçus, scorés ou en attente.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {applicationsQuery.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )}

          {applicationsQuery.isError && (
            <EmptyState
              icon={FileText}
              title="Impossible de charger les dossiers"
              description="Le backend est peut-être hors ligne. Actualise la page ou réessaie dans un instant."
            />
          )}

          {applicationsQuery.data?.length === 0 && (
            <EmptyState
              icon={FileText}
              title="Aucun dossier pour l'instant"
              description="Commence par créer un premier dossier de crédit pour lancer un scoring."
              action={
                <Button asChild>
                  <Link to="/clients/nouveau">
                    <Plus className="size-4" /> Nouveau dossier
                  </Link>
                </Button>
              }
            />
          )}

          {!!applicationsQuery.data?.length && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Statut</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Créé le</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applicationsQuery.data.map((application) => (
                  <TableRow key={application.id}>
                    <TableCell>
                      {application.statut === 'SCORE' || application.statut === 'APPROUVE' ? (
                        <ScoreBadge classeRisque={statutToClasseRisque(application.statut)} size="sm" />
                      ) : (
                        <span className="text-muted-foreground text-xs">{STATUT_LABELS[application.statut]}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {application.source === 'FORMULAIRE' ? 'Formulaire' : 'Import'}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {dateFormatter.format(new Date(application.createdAt))}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link to={`/scores/${application.id}`}>Voir le score</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// Fallback rapide — la vraie classe de risque vient de la table Score (chargée à la demande).
function statutToClasseRisque(_statut: Application['statut']): ClasseRisque {
  return 'standard'
}
