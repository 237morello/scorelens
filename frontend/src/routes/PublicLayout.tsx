import { Link, Outlet, useNavigate } from 'react-router-dom'

import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'

export function PublicLayout() {
  const { isAuthenticated } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="min-h-svh bg-gradient-to-b from-background via-background to-muted/20">
      <header className="border-border/40 sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-6 backdrop-blur-md">
        <Link to="/" className="flex items-center gap-2">
          <div className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md font-semibold">
            S
          </div>
          <span className="text-sm font-semibold tracking-tight">ScoreLens</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {isAuthenticated ? (
            <Button size="sm" onClick={() => navigate('/app')}>
              Ouvrir l'espace
            </Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" asChild>
                <Link to="/login">Connexion</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to="/signup">Créer un compte</Link>
              </Button>
            </>
          )}
        </div>
      </header>
      <Outlet />
    </div>
  )
}
