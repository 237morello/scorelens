import type { Project } from '@/types/api'

export interface ProjectsSidebarProps {
  activeProjectId?: string
}

export interface ProjectFormValues {
  nom: string
  description: string
}

export type ProjectMutationMode = { mode: 'create' } | { mode: 'edit'; project: Project }
