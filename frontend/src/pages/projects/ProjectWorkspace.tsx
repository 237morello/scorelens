import { useParams } from 'react-router-dom'

import { WorkspaceResults } from '@/components/WorkspaceResults'

import { ImportChat } from './ImportChat'

/**
 * Workspace projet — la vue centrale du produit : chat IA + upload CSV au centre,
 * panneaux de résultats (graphiques + table) de la session active à droite.
 * Reproduit la disposition validée en maquette (historique à gauche via la sidebar,
 * chat au centre, résultats à droite).
 */
export function ProjectWorkspace() {
  const { projectId } = useParams<{ projectId: string }>()
  if (!projectId) return null

  return (
    <div className="flex h-[calc(100svh-3rem-3rem)] gap-4">
      <div className="min-w-0 flex-1">
        <ImportChat embedded />
      </div>
      <aside className="border-border bg-card hidden w-[400px] shrink-0 overflow-hidden rounded-xl border lg:block">
        <WorkspaceResults projectId={projectId} />
      </aside>
    </div>
  )
}
