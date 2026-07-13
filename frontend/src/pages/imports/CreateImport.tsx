import { useMutation } from '@tanstack/react-query'
import { FileUp, Upload } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api, ApiError } from '@/lib/api'
import type { BulkImport } from '@/types/api'

export function CreateImport() {
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)

  const mutation = useMutation({
    mutationFn: (selected: File) => {
      const form = new FormData()
      form.append('file', selected)
      return api.postForm<BulkImport>('/api/imports', form)
    },
    onSuccess: (bulkImport) => {
      toast.success('Import lancé')
      navigate(`/imports/${bulkImport.id}`)
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Erreur inattendue')
    },
  })

  return (
    <div>
      <PageHeader
        title="Import en masse"
        description="Charge un fichier CSV ou Excel — chaque ligne sera scorée puis persistée. La progression s'actualise en direct."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Fichier à importer</CardTitle>
          <CardDescription>Formats acceptés : .csv, .xlsx, .xls</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label
            htmlFor="file"
            className="border-border/70 bg-muted/30 hover:bg-muted/50 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors"
          >
            <div className="bg-background text-muted-foreground mb-3 grid size-10 place-items-center rounded-md border">
              <FileUp className="size-5" aria-hidden />
            </div>
            <p className="text-foreground text-sm font-medium">
              {file ? file.name : 'Cliquer pour sélectionner un fichier'}
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              {file
                ? `${(file.size / 1024).toFixed(1)} Ko`
                : 'CSV ou Excel — une ligne par client'}
            </p>
            <Input
              id="file"
              type="file"
              accept=".csv,.xlsx,.xls"
              className="sr-only"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setFile(null)} disabled={!file}>
              Retirer
            </Button>
            <Button
              disabled={!file || mutation.isPending}
              onClick={() => file && mutation.mutate(file)}
            >
              <Upload className="size-4" />
              {mutation.isPending ? 'Envoi…' : "Lancer l'import"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Colonnes attendues</CardTitle>
            <CardDescription>Les colonnes doivent porter exactement ces noms.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
              {['nom', 'age', 'annual_income', 'monthly_inhand_salary', 'outstanding_debt',
                'total_emi_per_month', 'credit_utilization_ratio', 'interest_rate',
                'delay_from_due_date', 'num_of_delayed_payment', 'credit_history_months',
                'num_credit_inquiries', 'credit_mix', 'payment_of_min_amount',
                'payment_behaviour', 'referenceExterne'].map((col) => (
                <code key={col} className="text-muted-foreground font-mono">
                  {col}
                </code>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
