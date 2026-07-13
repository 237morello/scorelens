import { useParams } from 'react-router-dom'

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { WorkspaceSidebar } from '@/components/WorkspaceSidebar'

import { ImportChat } from './ImportChat'

/**
 * Workspace projet — disposition validée en maquette : historique à gauche (via
 * AppLayout), chat IA + upload CSV au centre, sidebar de résultats à droite.
 * Les deux panneaux sont redimensionnables (poignée à glisser) ; seuls leurs
 * contenus défilent, les sidebars restent fixes.
 */
export function ProjectWorkspace() {
  const { projectId } = useParams<{ projectId: string }>()
  if (!projectId) return null

  return (
    <ResizablePanelGroup
      orientation="horizontal"
      className="h-full"
      defaultLayout={{ chat: 70, results: 30 }}
    >
      <ResizablePanel id="chat" defaultSize="70%" minSize="42%" className="min-w-0">
        <ImportChat embedded />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel id="results" defaultSize="30%" minSize="22%" maxSize="46%" className="min-w-0">
        <WorkspaceSidebar projectId={projectId} />
      </ResizablePanel>
    </ResizablePanelGroup>
  )
}
