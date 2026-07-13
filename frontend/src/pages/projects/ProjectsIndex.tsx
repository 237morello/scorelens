import { useQuery } from '@tanstack/react-query'
import { FolderKanban } from 'lucide-react'
import { Navigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { api } from '@/lib/api'
import type { Project } from '@/types/api'

export function ProjectsIndex() {
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<Project[]>('/api/projects'),
  })

  if (projectsQuery.isLoading) return null

  const first = projectsQuery.data?.[0]
  if (first) return <Navigate to={`/app/projects/${first.id}`} replace />

  return (
    <EmptyState
      icon={FolderKanban}
      title="Bienvenue sur ScoreLens"
      description="Créez votre premier projet depuis la barre latérale à droite pour commencer à scorer des dossiers."
    />
  )
}
