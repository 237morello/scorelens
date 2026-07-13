import { LogOut } from 'lucide-react'
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom'

import { ProjectsSidebar } from '@/components/ProjectsSidebar'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { useAuth } from '@/hooks/useAuth'

export function AppLayout() {
  const { projectId } = useParams<{ projectId?: string }>()
  const { signOut, user } = useAuth()
  const navigate = useNavigate()

  return (
    <SidebarProvider defaultOpen style={{ '--sidebar-width': '17rem' } as React.CSSProperties}>
      <ProjectsSidebar activeProjectId={projectId} />
      <SidebarInset className="min-h-svh">
        <header className="bg-background/80 border-border/60 sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b px-4 backdrop-blur-sm">
          <Link to="/app" className="flex items-center gap-2">
            <div className="bg-primary text-primary-foreground grid size-6 place-items-center rounded font-semibold text-xs">
              S
            </div>
            <span className="text-sm font-semibold tracking-tight">ScoreLens</span>
          </Link>
          <Separator orientation="vertical" className="mx-1 h-4" />
          <span className="text-muted-foreground truncate text-xs">{user?.email}</span>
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
        <main className="w-full flex-1 p-6 lg:p-8">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
