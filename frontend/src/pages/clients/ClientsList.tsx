import { useQuery } from '@tanstack/react-query'
import { Plus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/api'
import type { Client } from '@/types/api'

const currencyFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'XAF',
  maximumFractionDigits: 0,
})

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

export function ClientsList() {
  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: () => api.get<Client[]>('/api/clients'),
  })

  return (
    <div>
      <PageHeader
        title="Clients"
        description="Portefeuille des clients enregistrés dans ScoreLens."
        actions={
          <Button asChild>
            <Link to="/clients/nouveau">
              <Plus className="size-4" /> Nouveau dossier
            </Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-6">
          {clientsQuery.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )}

          {clientsQuery.isError && (
            <EmptyState
              icon={Users}
              title="Impossible de charger les clients"
              description="Vérifie que le backend est démarré et que ta session est valide."
            />
          )}

          {clientsQuery.data?.length === 0 && (
            <EmptyState
              icon={Users}
              title="Aucun client pour l'instant"
              description="Enregistre ton premier client via le formulaire de nouveau dossier."
              action={
                <Button asChild>
                  <Link to="/clients/nouveau">
                    <Plus className="size-4" /> Nouveau dossier
                  </Link>
                </Button>
              }
            />
          )}

          {!!clientsQuery.data?.length && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead className="text-right">Revenus mensuels</TableHead>
                  <TableHead className="text-right">Charges mensuelles</TableHead>
                  <TableHead>Créé le</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {clientsQuery.data.map((client) => (
                  <TableRow key={client.id}>
                    <TableCell className="font-medium">{client.nom}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {currencyFormatter.format(client.revenusMensuels)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {currencyFormatter.format(client.chargesMensuelles)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {dateFormatter.format(new Date(client.createdAt))}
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
