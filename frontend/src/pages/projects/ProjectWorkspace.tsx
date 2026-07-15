import { useParams } from 'react-router-dom'

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { WorkspaceSidebar } from '@/components/WorkspaceSidebar'
import { useSessionAnalyses } from '@/hooks/useSessionAnalyses'

import { ImportChat } from './ImportChat'

/**
 * Workspace projet — disposition validée en maquette : historique à gauche (via
 * AppLayout), chat IA + upload CSV au centre, sidebar de résultats à droite.
 *
 * La sidebar de résultats **n'apparaît qu'après une première analyse terminée**
 * (repliée/absente tant qu'aucun fichier n'a été traité, se déroule automatiquement
 * dès qu'un import se termine). Le panneau chat reste monté en permanence : ajouter
 * la sidebar ne le remonte pas, donc l'état de conversation est préservé.
 *
 * `hasResults` vient de `useSessionAnalyses`, la même source que la sidebar et le
 * chat — une seule définition de "y a-t-il des résultats" dans toute l'app.
 */
export function ProjectWorkspace() {
  const { projectId } = useParams<{ projectId: string }>()
  if (!projectId) return null
  return <Workspace key={projectId} projectId={projectId} />
}

function Workspace({ projectId }: { projectId: string }) {
  const { analyses } = useSessionAnalyses(projectId)
  const hasResults = analyses.length > 0

  return (
    <ResizablePanelGroup
      orientation="horizontal"
      className="h-full"
      defaultLayout={hasResults ? { chat: 70, results: 30 } : undefined}
    >
      <ResizablePanel id="chat" defaultSize={hasResults ? '70%' : '100%'} minSize="42%" className="min-w-0">
        <ImportChat embedded />
      </ResizablePanel>
      {hasResults && <ResizableHandle withHandle />}
      {hasResults && (
        <ResizablePanel id="results" defaultSize="30%" minSize="22%" maxSize="46%" className="min-w-0">
          <WorkspaceSidebar projectId={projectId} />
        </ResizablePanel>
      )}
    </ResizablePanelGroup>
  )
}
