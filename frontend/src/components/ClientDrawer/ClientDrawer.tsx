import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, MinusCircle, Plus, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { ScoreBadge } from '@/components/ScoreBadge'
import { ScoreProbabilityBar } from '@/components/ScoreProbabilityBar'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { ApplicationDetail, MonthlySnapshot } from '@/types/api'

import type { ClientDrawerProps } from './ClientDrawer.types'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

const CREDIT_MIX = ['Bad', 'Standard', 'Good'] as const
const PAYMENT_MIN = ['No', 'Yes'] as const
const PAYMENT_BEHAVIOUR = [
  'High_spent_Large_value_payments',
  'High_spent_Medium_value_payments',
  'High_spent_Small_value_payments',
  'Low_spent_Large_value_payments',
  'Low_spent_Medium_value_payments',
  'Low_spent_Small_value_payments',
] as const

const MIN_MONTHS = 3
const MAX_MONTHS = 24

// Colonnes numériques du tableau éditable, dans l'ordre du schéma backend
// (MonthlySnapshot) — une seule définition, mappée pour générer les cellules
// plutôt que 16 blocs JSX quasi identiques.
const NUMERIC_FIELDS: { key: keyof MonthlySnapshot; label: string }[] = [
  { key: 'age', label: 'Âge' },
  { key: 'annual_income', label: 'Revenu annuel' },
  { key: 'monthly_inhand_salary', label: 'Salaire net mensuel' },
  { key: 'outstanding_debt', label: 'Dette en cours' },
  { key: 'credit_utilization_ratio', label: "Taux d'utilisation crédit" },
  { key: 'delay_from_due_date', label: 'Retard (jours)' },
  { key: 'num_of_delayed_payment', label: 'Paiements en retard' },
  { key: 'credit_history_months', label: 'Historique crédit (mois)' },
  { key: 'interest_rate', label: "Taux d'intérêt" },
  { key: 'num_credit_inquiries', label: 'Demandes de crédit' },
  { key: 'num_bank_accounts', label: 'Comptes bancaires' },
  { key: 'num_credit_card', label: 'Cartes de crédit' },
  { key: 'num_of_loan', label: 'Prêts en cours' },
  { key: 'total_emi_per_month', label: 'Mensualités totales' },
  { key: 'monthly_balance', label: 'Solde mensuel' },
  { key: 'changed_credit_limit', label: 'Variation plafond crédit' },
]

const RECOMMANDATION_META = {
  approuver: { label: 'Approuver', tone: 'text-score-good', icon: CheckCircle2 },
  revision_manuelle: { label: 'Revue manuelle', tone: 'text-score-standard', icon: MinusCircle },
  rejeter: { label: 'Rejeter', tone: 'text-score-poor', icon: XCircle },
} as const

function emptyMonth(month: (typeof MONTHS)[number]): MonthlySnapshot {
  return { month }
}

/**
 * Drawer plein-largeur / hauteur partielle (ancré en bas) — détail complet d'un
 * dossier client scoré, avec édition de l'identité et de l'historique mensuel
 * (mois par mois) puis re-scoring. Après validation, invalide les clés passées
 * en props pour que la sidebar (graphiques + table) reflète le nouveau score.
 */
export function ClientDrawer({ applicationId, open, onOpenChange, invalidateKeys }: ClientDrawerProps) {
  const queryClient = useQueryClient()

  const detailQuery = useQuery({
    queryKey: ['application', applicationId],
    queryFn: () => api.get<ApplicationDetail>(`/api/applications/${applicationId}`),
    enabled: open && !!applicationId,
  })

  const [nom, setNom] = useState('')
  const [referenceExterne, setReferenceExterne] = useState('')
  const [months, setMonths] = useState<MonthlySnapshot[]>([])

  // Recharge le formulaire à chaque ouverture / changement de dossier.
  useEffect(() => {
    if (detailQuery.data?.client) {
      setNom(detailQuery.data.client.nom)
      setReferenceExterne(detailQuery.data.client.referenceExterne ?? '')
      setMonths(detailQuery.data.client.historiqueMensuel)
    }
  }, [detailQuery.data?.client])

  const saveMutation = useMutation({
    mutationFn: () =>
      api.patch<ApplicationDetail>(`/api/applications/${applicationId}/client`, {
        nom,
        referenceExterne: referenceExterne || nom,
        historiqueMensuel: months,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['application', applicationId], updated)
      for (const key of invalidateKeys) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      toast.success('Dossier mis à jour', { description: 'Nouveau score calculé.' })
    },
    onError: (error) => {
      toast.error('Modification impossible', {
        description: error instanceof ApiError ? error.message : 'Erreur inattendue',
      })
    },
  })

  function updateMonth(index: number, patch: Partial<MonthlySnapshot>) {
    setMonths((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)))
  }

  function addMonth() {
    if (months.length >= MAX_MONTHS) return
    const nextMonthIdx = MONTHS.indexOf((months[months.length - 1]?.month ?? 'January') as never)
    setMonths((prev) => [...prev, emptyMonth(MONTHS[(nextMonthIdx + 1) % 12])])
  }

  function removeMonth(index: number) {
    if (months.length <= MIN_MONTHS) return
    setMonths((prev) => prev.filter((_, i) => i !== index))
  }

  const application = detailQuery.data
  const score = application?.score
  const reco = score ? RECOMMANDATION_META[score.recommandation] : null
  const RecoIcon = reco?.icon
  const canSave = months.length >= MIN_MONTHS && nom.trim().length > 0 && !saveMutation.isPending

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto w-full">
        <DrawerHeader>
          <DrawerTitle>{application?.client?.nom ?? 'Détail du dossier'}</DrawerTitle>
          <DrawerDescription>
            Informations complètes du client — modifiez l'historique mensuel puis validez pour
            recalculer le score.
          </DrawerDescription>
        </DrawerHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          {detailQuery.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          )}

          {application && score && reco && RecoIcon && (
            <div className="space-y-5">
              {/* Résultat actuel */}
              <div className="border-border bg-card flex flex-wrap items-center gap-4 rounded-lg border p-3">
                <ScoreBadge classeRisque={score.classeRisque} />
                <span className="text-muted-foreground text-xs">Modèle {score.modelVersion}</span>
                <span className={cn('ml-auto flex items-center gap-1.5 text-sm font-medium', reco.tone)}>
                  <RecoIcon className="size-4" /> {reco.label}
                </span>
                <div className="w-full">
                  <ScoreProbabilityBar
                    probaGood={score.probaGood}
                    probaStandard={score.probaStandard}
                    probaPoor={score.probaPoor}
                  />
                </div>
              </div>

              {score.explanation && (
                <p className="text-muted-foreground text-sm leading-relaxed">{score.explanation.texteFr}</p>
              )}

              {/* Identité */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="drawer-nom">Nom</Label>
                  <Input id="drawer-nom" value={nom} onChange={(e) => setNom(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="drawer-ref">Référence externe</Label>
                  <Input
                    id="drawer-ref"
                    value={referenceExterne}
                    onChange={(e) => setReferenceExterne(e.target.value)}
                  />
                </div>
              </div>

              {/* Historique mensuel éditable */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-medium">
                    Historique mensuel <span className="text-muted-foreground font-normal">({months.length} mois)</span>
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={addMonth}
                    disabled={months.length >= MAX_MONTHS}
                  >
                    <Plus className="size-3.5" /> Ajouter un mois
                  </Button>
                </div>

                <div className="border-border overflow-auto rounded-lg border">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-border bg-muted/40 border-b">
                        <Th sticky>Mois</Th>
                        {NUMERIC_FIELDS.map((f) => (
                          <Th key={f.key}>{f.label}</Th>
                        ))}
                        <Th>Mix crédit</Th>
                        <Th>Paiement min.</Th>
                        <Th>Comportement</Th>
                        <Th>Occupation</Th>
                        <Th>Type de prêt</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {months.map((m, i) => (
                        <tr key={i} className="border-border border-b last:border-0">
                          <Td sticky>
                            <select
                              value={m.month}
                              onChange={(e) => updateMonth(i, { month: e.target.value as MonthlySnapshot['month'] })}
                              className="border-input bg-card h-7 w-24 rounded border px-1 text-xs"
                            >
                              {MONTHS.map((mo) => (
                                <option key={mo} value={mo}>{mo}</option>
                              ))}
                            </select>
                          </Td>
                          {NUMERIC_FIELDS.map((f) => (
                            <Td key={f.key}>
                              <input
                                type="number"
                                value={(m[f.key] as number | null | undefined) ?? ''}
                                onChange={(e) =>
                                  updateMonth(i, {
                                    [f.key]: e.target.value === '' ? null : Number(e.target.value),
                                  })
                                }
                                className="border-input bg-card h-7 w-20 rounded border px-1.5 text-xs tabular-nums"
                              />
                            </Td>
                          ))}
                          <Td>
                            <select
                              value={m.credit_mix ?? ''}
                              onChange={(e) => updateMonth(i, { credit_mix: (e.target.value || null) as MonthlySnapshot['credit_mix'] })}
                              className="border-input bg-card h-7 w-20 rounded border px-1 text-xs"
                            >
                              <option value="">—</option>
                              {CREDIT_MIX.map((v) => (
                                <option key={v} value={v}>{v}</option>
                              ))}
                            </select>
                          </Td>
                          <Td>
                            <select
                              value={m.payment_of_min_amount ?? ''}
                              onChange={(e) => updateMonth(i, { payment_of_min_amount: (e.target.value || null) as MonthlySnapshot['payment_of_min_amount'] })}
                              className="border-input bg-card h-7 w-16 rounded border px-1 text-xs"
                            >
                              <option value="">—</option>
                              {PAYMENT_MIN.map((v) => (
                                <option key={v} value={v}>{v}</option>
                              ))}
                            </select>
                          </Td>
                          <Td>
                            <select
                              value={m.payment_behaviour ?? ''}
                              onChange={(e) => updateMonth(i, { payment_behaviour: (e.target.value || null) as MonthlySnapshot['payment_behaviour'] })}
                              className="border-input bg-card h-7 w-28 rounded border px-1 text-xs"
                            >
                              <option value="">—</option>
                              {PAYMENT_BEHAVIOUR.map((v) => (
                                <option key={v} value={v}>{v}</option>
                              ))}
                            </select>
                          </Td>
                          <Td>
                            <input
                              value={m.occupation ?? ''}
                              onChange={(e) => updateMonth(i, { occupation: e.target.value || null })}
                              className="border-input bg-card h-7 w-24 rounded border px-1.5 text-xs"
                            />
                          </Td>
                          <Td>
                            <input
                              value={m.type_of_loan ?? ''}
                              onChange={(e) => updateMonth(i, { type_of_loan: e.target.value || null })}
                              className="border-input bg-card h-7 w-24 rounded border px-1.5 text-xs"
                            />
                          </Td>
                          <Td>
                            <button
                              type="button"
                              onClick={() => removeMonth(i)}
                              disabled={months.length <= MIN_MONTHS}
                              className="text-muted-foreground hover:text-destructive grid size-6 place-items-center rounded disabled:pointer-events-none disabled:opacity-30"
                              aria-label="Retirer ce mois"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {months.length <= MIN_MONTHS && (
                  <p className="text-muted-foreground mt-1.5 flex items-center gap-1.5 text-[11px]">
                    <AlertTriangle className="size-3" /> Minimum {MIN_MONTHS} mois requis pour un scoring fiable.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <DrawerFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          <Button
            type="button"
            className="ml-auto"
            onClick={() => saveMutation.mutate()}
            disabled={!canSave}
          >
            {saveMutation.isPending ? 'Recalcul du score…' : 'Enregistrer et recalculer le score'}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}

function Th({ children, sticky }: { children?: React.ReactNode; sticky?: boolean }) {
  return (
    <th
      className={cn(
        'text-muted-foreground whitespace-nowrap px-2 py-2 text-left font-medium',
        sticky && 'bg-muted/40 sticky left-0 z-10',
      )}
    >
      {children}
    </th>
  )
}

function Td({ children, sticky }: { children: React.ReactNode; sticky?: boolean }) {
  return (
    <td className={cn('px-2 py-1.5', sticky && 'bg-card sticky left-0 z-10')}>{children}</td>
  )
}
