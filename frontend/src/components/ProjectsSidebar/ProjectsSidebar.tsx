import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/hooks/useAuth'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Project } from '@/types/api'

import type {
  ProjectFormValues,
  ProjectMutationMode,
  ProjectsSidebarProps,
} from './ProjectsSidebar.types'

const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' })

export function ProjectsSidebar({ activeProjectId }: ProjectsSidebarProps) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [dialog, setDialog] = useState<ProjectMutationMode | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Project | null>(null)
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<Project[]>('/api/projects'),
  })

  const createMutation = useMutation({
    mutationFn: (values: ProjectFormValues) => api.post<Project>('/api/projects', values),
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      setDialog(null)
      toast.success('Projet créé', { description: project.nom })
      navigate(`/app/projects/${project.id}`)
    },
    onError: (error) => toast.error('Création impossible', { description: (error as Error).message }),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: ProjectFormValues }) =>
      api.patch<Project>(`/api/projects/${id}`, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      setDialog(null)
      toast.success('Projet mis à jour')
    },
    onError: (error) => toast.error('Modification impossible', { description: (error as Error).message }),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/projects/${id}`),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      setConfirmDelete(null)
      toast.success('Projet supprimé')
      if (id === activeProjectId) navigate('/app', { replace: true })
    },
    onError: (error) => toast.error('Suppression impossible', { description: (error as Error).message }),
  })

  const displayName = user?.user_metadata?.nom ?? user?.email?.split('@')[0] ?? 'Vous'

  const { recents, archived } = useMemo(() => {
    const all = projectsQuery.data ?? []
    const q = search.trim().toLowerCase()
    const match = (p: Project) => !q || p.nom.toLowerCase().includes(q)
    return {
      recents: all.filter((p) => !p.archived && match(p)),
      archived: all.filter((p) => p.archived && match(p)),
    }
  }, [projectsQuery.data, search])

  return (
    <>
      <Sidebar side="left" collapsible="none" className="border-r sticky top-0 h-svh shrink-0">
        <SidebarHeader className="gap-2.5 px-3 pb-1 pt-3">
          <Button
            className="h-9 w-full justify-center gap-2 font-medium shadow-sm"
            onClick={() => setDialog({ mode: 'create' })}
          >
            <Plus className="size-4" /> Nouvelle session
          </Button>

          <label className="border-input bg-card focus-within:border-primary focus-within:ring-primary/20 flex h-8 items-center gap-2 rounded-md border px-2.5 transition-colors focus-within:ring-2">
            <Search className="text-muted-foreground size-3.5 shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une session…"
              className="text-sidebar-foreground placeholder:text-muted-foreground/70 w-full border-0 bg-transparent text-[13px] outline-none"
            />
          </label>
        </SidebarHeader>

        <SidebarContent className="gap-0 px-2 py-1">
          <SectionLabel>Récentes</SectionLabel>

          <div className="flex flex-col gap-0.5">
            {projectsQuery.isLoading && (
              <div className="space-y-1 px-1 py-1">
                <Skeleton className="h-11 w-full rounded-lg" />
                <Skeleton className="h-11 w-full rounded-lg" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </div>
            )}

            {!projectsQuery.isLoading && recents.length === 0 && (
              <p className="text-sidebar-foreground/50 px-3 py-2 text-xs">
                {search ? 'Aucune session ne correspond.' : 'Aucune session — créez-en une pour démarrer.'}
              </p>
            )}

            {recents.map((project) => (
              <SessionRow
                key={project.id}
                project={project}
                isActive={project.id === activeProjectId}
                onEdit={() => setDialog({ mode: 'edit', project })}
                onDelete={() => setConfirmDelete(project)}
              />
            ))}
          </div>

          {archived.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="text-muted-foreground hover:bg-card hover:text-sidebar-foreground flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors"
              >
                <ChevronRight className={cn('size-3.5 transition-transform', showArchived && 'rotate-90')} />
                Archivées ({archived.length})
              </button>
              {showArchived && (
                <div className="mt-0.5 flex flex-col gap-0.5">
                  {archived.map((project) => (
                    <SessionRow
                      key={project.id}
                      project={project}
                      isActive={project.id === activeProjectId}
                      onEdit={() => setDialog({ mode: 'edit', project })}
                      onDelete={() => setConfirmDelete(project)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </SidebarContent>

        <SidebarFooter className="border-sidebar-border/50 border-t p-2.5">
          <div className="flex items-center gap-2.5 px-1">
            <div className="bg-primary/15 text-primary grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase">
              {displayName.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sidebar-foreground truncate text-[13px] font-medium">{displayName}</div>
              <div className="text-muted-foreground truncate text-[11.5px]">{user?.email}</div>
            </div>
          </div>
        </SidebarFooter>
      </Sidebar>

      <ProjectFormDialog
        open={!!dialog}
        mode={dialog}
        onClose={() => setDialog(null)}
        onSubmit={(values) => {
          if (dialog?.mode === 'edit') {
            updateMutation.mutate({ id: dialog.project.id, values })
          } else {
            createMutation.mutate(values)
          }
        }}
        submitting={createMutation.isPending || updateMutation.isPending}
      />

      <AlertDialog open={!!confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette session ?</AlertDialogTitle>
            <AlertDialogDescription>
              La session <strong>{confirmDelete?.nom}</strong> sera supprimée. Les analyses passées
              restent conservées (elles seront simplement détachées).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => confirmDelete && deleteMutation.mutate(confirmDelete.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? 'Suppression…' : 'Supprimer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/* ————————————————————————— sous-composants ————————————————————————— */

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground px-3 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-wider">
      {children}
    </p>
  )
}

function SessionRow({
  project,
  isActive,
  onEdit,
  onDelete,
}: {
  project: Project
  isActive: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="group relative">
      <NavLink
        to={`/app/projects/${project.id}`}
        className={cn(
          'relative block rounded-lg border px-2.5 py-2 pr-8 transition-colors',
          isActive
            ? 'border-border bg-card shadow-sm'
            : 'text-sidebar-foreground/90 border-transparent hover:border-border hover:bg-card',
        )}
      >
        {isActive && (
          <span className="bg-primary absolute bottom-2 left-0 top-2 w-[3px] rounded-full" aria-hidden />
        )}
        <div className="text-sidebar-foreground truncate text-[13px] font-medium">{project.nom}</div>
        <div className="text-muted-foreground truncate text-[11.5px]">
          {project.description?.trim() || dateFormatter.format(new Date(project.createdAt))}
        </div>
      </NavLink>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="text-muted-foreground hover:bg-accent hover:text-sidebar-foreground absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"
            aria-label="Actions sur la session"
          >
            <MoreHorizontal className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="size-3.5" /> Renommer
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
            <Trash2 className="size-3.5" /> Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function ProjectFormDialog({
  open,
  mode,
  onClose,
  onSubmit,
  submitting,
}: {
  open: boolean
  mode: ProjectMutationMode | null
  onClose: () => void
  onSubmit: (values: ProjectFormValues) => void
  submitting: boolean
}) {
  const initial = mode?.mode === 'edit' ? mode.project : null

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            onSubmit({
              nom: String(form.get('nom') ?? '').trim(),
              description: String(form.get('description') ?? '').trim(),
            })
          }}
        >
          <DialogHeader>
            <DialogTitle>{mode?.mode === 'edit' ? 'Renommer la session' : 'Nouvelle session'}</DialogTitle>
            <DialogDescription>
              Une session regroupe vos analyses (chat + imports) pour un portefeuille ou une campagne
              donnée.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-1.5">
              <Label htmlFor="nom">Nom</Label>
              <Input
                id="nom"
                name="nom"
                required
                defaultValue={initial?.nom ?? ''}
                placeholder="Portefeuille PME · Q3 2026"
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="description">Description (optionnel)</Label>
              <Textarea
                id="description"
                name="description"
                defaultValue={initial?.description ?? ''}
                rows={3}
                maxLength={1000}
                placeholder="Contexte, objectifs, périmètre…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>
              Annuler
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Enregistrement…' : mode?.mode === 'edit' ? 'Enregistrer' : 'Créer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
