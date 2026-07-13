import { LogOut } from 'lucide-react'
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'

import { ProjectsSidebar } from '@/components/ProjectsSidebar'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'

export function AppLayout() {
  const { projectId } = useParams<{ projectId?: string }>()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // Le workspace occupe toute la hauteur (panneaux internes) ; les autres pages
  // (formulaire, résultats autonomes) gardent padding + largeur max + scroll.
  const isWorkspace = /^\/app\/projects\/[^/]+\/?$/.test(pathname)

  return (
    <div className="bg-background flex h-svh flex-col overflow-hidden">
      <header className="border-border/60 bg-background/80 z-20 flex h-12 shrink-0 items-center gap-2 border-b px-4 backdrop-blur-sm">
        <Link to="/app" className="flex items-center gap-2">
          <div className="bg-primary text-primary-foreground grid size-6 place-items-center rounded text-xs font-semibold">
            S
          </div>
          <span className="text-sm font-semibold tracking-tight">ScoreLens</span>
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            onClick={async () => {
              await signOut()
              navigate('/', { replace: true })
            }}
            aria-label="Se déconnecter"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>

      {/* `defaultLayout` + `id` sur chaque panneau : react-resizable-panels calcule
          la taille initiale en mesurant la largeur DOM des panneaux, qui vaut 0 au
          tout premier rendu — sans layout explicite, `defaultSize` est ignoré et
          les panneaux s'effondrent à leur `minSize` (bug constaté en debug). */}
      <ResizablePanelGroup
        orientation="horizontal"
        className="min-h-0 flex-1"
        defaultLayout={{ sidebar: 18, main: 82 }}
      >
        <ResizablePanel id="sidebar" defaultSize="18%" minSize="13%" maxSize="26%" className="min-w-0">
          <ProjectsSidebar activeProjectId={projectId} />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel id="main" defaultSize="82%" className="min-w-0">
          <main className={cn('h-full min-h-0 overflow-y-auto', !isWorkspace && 'p-6 lg:p-8')}>
            {isWorkspace ? (
              <Outlet />
            ) : (
              <div className="mx-auto w-full max-w-5xl">
                <Outlet />
              </div>
            )}
          </main>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
