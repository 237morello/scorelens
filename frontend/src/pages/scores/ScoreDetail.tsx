import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, CheckCircle2, MinusCircle, XCircle } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { ScoreBadge } from '@/components/ScoreBadge'
import { ScoreProbabilityBar } from '@/components/ScoreProbabilityBar'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import type { Score } from '@/types/api'

const RECOMMANDATION_META = {
  approuver: {
    label: 'Approuver le dossier',
    tone: 'text-[color:var(--score-good-fg)]',
    bg: 'bg-[color:var(--score-good-bg)]',
    icon: CheckCircle2,
  },
  revision_manuelle: {
    label: 'Revue manuelle',
    tone: 'text-[color:var(--score-standard-fg)]',
    bg: 'bg-[color:var(--score-standard-bg)]',
    icon: MinusCircle,
  },
  rejeter: {
    label: 'Rejeter le dossier',
    tone: 'text-[color:var(--score-poor-fg)]',
    bg: 'bg-[color:var(--score-poor-bg)]',
    icon: XCircle,
  },
} as const

export function ScoreDetail() {
  const { applicationId } = useParams<{ applicationId: string }>()

  const scoreQuery = useQuery({
    queryKey: ['scores', applicationId],
    queryFn: () => api.get<Score>(`/api/scores/${applicationId}`),
    enabled: !!applicationId,
  })

  const score = scoreQuery.data
  const reco = score ? RECOMMANDATION_META[score.recommandation] : null
  const RecoIcon = reco?.icon

  return (
    <div>
      <PageHeader
        title="Résultat du scoring"
        description="Classe de risque, probabilités calibrées et facteurs SHAP dominants."
        actions={
          <Button variant="ghost" asChild>
            <Link to="/">
              <ArrowLeft className="size-4" /> Retour au tableau de bord
            </Link>
          </Button>
        }
      />

      {scoreQuery.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {scoreQuery.isError && (
        <p className="text-destructive text-sm">Impossible de charger le score pour ce dossier.</p>
      )}

      {score && reco && RecoIcon && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardDescription className="text-xs uppercase tracking-wide">
                  Classe de risque
                </CardDescription>
                <div className="mt-2 flex items-center gap-3">
                  <ScoreBadge classeRisque={score.classeRisque} />
                  <span className="text-muted-foreground text-xs">
                    Modèle {score.modelVersion}
                  </span>
                </div>
              </div>
              <div className={cn('flex items-center gap-2 rounded-md px-3 py-1.5', reco.bg)}>
                <RecoIcon className={cn('size-4', reco.tone)} />
                <span className={cn('text-sm font-medium', reco.tone)}>{reco.label}</span>
              </div>
            </CardHeader>
            <CardContent>
              <ScoreProbabilityBar
                probaGood={score.probaGood}
                probaStandard={score.probaStandard}
                probaPoor={score.probaPoor}
              />
            </CardContent>
          </Card>

          {score.explanation && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Explication</CardTitle>
                <CardDescription>Générée par LLM local à partir des facteurs SHAP.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-foreground text-sm leading-relaxed">
                  {score.explanation.texteFr}
                </p>
              </CardContent>
            </Card>
          )}

          {!!score.explanation?.facteursCles?.length && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Facteurs dominants</CardTitle>
                <CardDescription>
                  Variables ayant le plus poussé vers la classe risquée (SHAP).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {score.explanation.facteursCles.map((facteur, idx) => (
                    <li
                      key={idx}
                      className="bg-muted/40 flex items-center justify-between gap-4 rounded-md px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-muted-foreground text-xs">
                          {typeof facteur.feature === 'string' ? facteur.feature : 'facteur'}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-medium tabular-nums',
                          typeof facteur.impact === 'number' && facteur.impact >= 0
                            ? 'text-[color:var(--score-poor-fg)]'
                            : 'text-[color:var(--score-good-fg)]',
                        )}
                      >
                        {typeof facteur.impact === 'number'
                          ? (facteur.impact >= 0 ? '+' : '') + facteur.impact.toFixed(3)
                          : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <div className="flex items-center gap-2">
            <AlertTriangle className="text-muted-foreground size-4" />
            <p className="text-muted-foreground text-xs">
              Recommandation indicative. La décision finale reste à l'agent, conformément au processus interne.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
