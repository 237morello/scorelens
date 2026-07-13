import { WorkspaceResults } from '@/components/WorkspaceResults'
import { useAuth } from '@/hooks/useAuth'

import type { WorkspaceSidebarProps } from './WorkspaceSidebar.types'

/**
 * Sidebar droite du workspace — même traitement visuel que la sidebar gauche
 * (fond sidebar, bordure) : identité de l'utilisateur (nom + email) en haut,
 * puis les résultats de la session (graphiques + table). Panneau fixe : seul son
 * contenu défile.
 */
export function WorkspaceSidebar({ projectId }: WorkspaceSidebarProps) {
  const { user } = useAuth()
  const displayName = user?.user_metadata?.nom ?? user?.email?.split('@')[0] ?? 'Vous'

  return (
    <div className="bg-sidebar flex h-full min-h-0 flex-col border-l">
      <div className="border-sidebar-border/50 flex shrink-0 items-center gap-2.5 border-b px-3 py-2.5">
        <div className="bg-primary/15 text-primary grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase">
          {displayName.slice(0, 1)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sidebar-foreground truncate text-[13px] font-medium">{displayName}</div>
          <div className="text-muted-foreground truncate text-[11.5px]">{user?.email}</div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        <WorkspaceResults projectId={projectId} />
      </div>
    </div>
  )
}
