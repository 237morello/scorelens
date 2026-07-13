import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, ApiError } from '@/lib/api'
import type { ApplicationDetail } from '@/types/api'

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

const PAYMENT_BEHAVIOUR_LABELS: Record<(typeof PAYMENT_BEHAVIOUR)[number], string> = {
  High_spent_Large_value_payments: 'Dépenses élevées · gros paiements',
  High_spent_Medium_value_payments: 'Dépenses élevées · paiements moyens',
  High_spent_Small_value_payments: 'Dépenses élevées · petits paiements',
  Low_spent_Large_value_payments: 'Dépenses faibles · gros paiements',
  Low_spent_Medium_value_payments: 'Dépenses faibles · paiements moyens',
  Low_spent_Small_value_payments: 'Dépenses faibles · petits paiements',
}

const clientFormSchema = z.object({
  nom: z.string().min(1, 'Requis'),
  reference_externe: z.string().optional(),
  age: z.number().int().min(18, '≥ 18').max(100),
  annual_income: z.number().min(0),
  monthly_inhand_salary: z.number().min(0),
  outstanding_debt: z.number().min(0),
  total_emi_per_month: z.number().min(0),
  credit_utilization_ratio: z.number().min(0).max(100),
  interest_rate: z.number().min(0).max(100),
  delay_from_due_date: z.number().int().min(0),
  num_of_delayed_payment: z.number().int().min(0),
  credit_history_months: z.number().int().min(0),
  num_credit_inquiries: z.number().int().min(0),
  credit_mix: z.enum(CREDIT_MIX),
  payment_of_min_amount: z.enum(PAYMENT_MIN),
  payment_behaviour: z.enum(PAYMENT_BEHAVIOUR),
})

type FormValues = z.infer<typeof clientFormSchema>

function NumberField({
  register,
  errors,
  name,
  label,
  step = '1',
  suffix,
}: {
  register: ReturnType<typeof useForm<FormValues>>['register']
  errors: Record<string, { message?: string } | undefined>
  name: keyof FormValues
  label: string
  step?: string
  suffix?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name} className="text-xs">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={name}
          type="number"
          step={step}
          className={suffix ? 'pr-10' : undefined}
          {...register(name as never, { valueAsNumber: true })}
        />
        {suffix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs">
            {suffix}
          </span>
        )}
      </div>
      {errors[name]?.message && (
        <p className="text-destructive text-xs">{errors[name]?.message}</p>
      )}
    </div>
  )
}

export function CreateClient() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { projectId } = useParams<{ projectId?: string }>()
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(clientFormSchema),
    defaultValues: {
      credit_mix: 'Standard',
      payment_of_min_amount: 'No',
      payment_behaviour: 'Low_spent_Small_value_payments',
    },
  })

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      api.post<ApplicationDetail>('/api/applications', {
        source: 'FORMULAIRE',
        projectId: projectId ?? null,
        client: {
          nom: values.nom,
          referenceExterne: values.reference_externe || null,
          historiquePaiement: {
            age: values.age,
            annual_income: values.annual_income,
            monthly_inhand_salary: values.monthly_inhand_salary,
            outstanding_debt: values.outstanding_debt,
            total_emi_per_month: values.total_emi_per_month,
            credit_utilization_ratio: values.credit_utilization_ratio,
            interest_rate: values.interest_rate,
            delay_from_due_date: values.delay_from_due_date,
            num_of_delayed_payment: values.num_of_delayed_payment,
            credit_history_months: values.credit_history_months,
            num_credit_inquiries: values.num_credit_inquiries,
            credit_mix: values.credit_mix,
            payment_of_min_amount: values.payment_of_min_amount,
            payment_behaviour: values.payment_behaviour,
          },
        },
      }),
    onSuccess: (application) => {
      toast.success('Dossier créé et scoré')
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'stats'] })
      if (projectId) {
        navigate(`/app/projects/${projectId}/results/${application.id}?type=application`)
      } else {
        navigate(`/app`)
      }
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Erreur inattendue')
    },
  })

  return (
    <div>
      <PageHeader
        title="Nouveau dossier de crédit"
        description="Saisis les informations du client. Le scoring est calculé automatiquement à la soumission."
      />

      <form
        className="space-y-6"
        onSubmit={handleSubmit((values) => mutation.mutate(values))}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Identité du client</CardTitle>
            <CardDescription>Informations administratives.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="nom" className="text-xs">Nom</Label>
              <Input id="nom" {...register('nom')} />
              {errors.nom && <p className="text-destructive text-xs">{errors.nom.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reference_externe" className="text-xs">
                Référence externe <span className="text-muted-foreground">(optionnel)</span>
              </Label>
              <Input id="reference_externe" {...register('reference_externe')} />
            </div>
            <NumberField register={register} errors={errors} name="age" label="Âge" suffix="ans" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Situation financière</CardTitle>
            <CardDescription>Revenus, dette et charges mensuelles.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <NumberField register={register} errors={errors} name="annual_income" label="Revenu annuel" step="0.01" />
            <NumberField register={register} errors={errors} name="monthly_inhand_salary" label="Salaire mensuel net" step="0.01" />
            <NumberField register={register} errors={errors} name="outstanding_debt" label="Dette en cours" step="0.01" />
            <NumberField register={register} errors={errors} name="total_emi_per_month" label="Mensualités de crédit" step="0.01" />
            <NumberField register={register} errors={errors} name="credit_utilization_ratio" label="Taux d'utilisation" step="0.1" suffix="%" />
            <NumberField register={register} errors={errors} name="interest_rate" label="Taux d'intérêt" step="0.1" suffix="%" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historique de paiement</CardTitle>
            <CardDescription>Signaux comportementaux — les plus discriminants pour le modèle.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <NumberField register={register} errors={errors} name="delay_from_due_date" label="Retard moyen" suffix="jours" />
            <NumberField register={register} errors={errors} name="num_of_delayed_payment" label="Paiements en retard" />
            <NumberField register={register} errors={errors} name="credit_history_months" label="Historique de crédit" suffix="mois" />
            <NumberField register={register} errors={errors} name="num_credit_inquiries" label="Demandes de crédit récentes" />
            <div className="space-y-1.5">
              <Label className="text-xs">Qualité du crédit mix</Label>
              <Controller
                control={control}
                name="credit_mix"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CREDIT_MIX.map((v) => (
                        <SelectItem key={v} value={v}>{v}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Paiement du minimum</Label>
              <Controller
                control={control}
                name="payment_of_min_amount"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Yes">Oui</SelectItem>
                      <SelectItem value="No">Non</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label className="text-xs">Comportement de paiement</Label>
              <Controller
                control={control}
                name="payment_behaviour"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PAYMENT_BEHAVIOUR.map((v) => (
                        <SelectItem key={v} value={v}>{PAYMENT_BEHAVIOUR_LABELS[v]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => navigate(-1)}>
            Annuler
          </Button>
          <Button type="submit" disabled={isSubmitting || mutation.isPending}>
            {mutation.isPending ? 'Scoring en cours…' : 'Créer et scorer le dossier'}
          </Button>
        </div>
      </form>
    </div>
  )
}
