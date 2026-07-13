import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'

import { GithubLogo, GoogleLogo } from './logos'

export function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/app'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState<null | 'password' | 'google' | 'github'>(null)

  async function onOAuth(provider: 'google' | 'github') {
    setLoading(provider)
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/app` },
    })
    if (error) {
      toast.error(`Connexion ${provider} impossible`, { description: error.message })
      setLoading(null)
    }
  }

  async function onPassword(e: React.FormEvent) {
    e.preventDefault()
    setLoading('password')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(null)
    if (error) {
      toast.error('Connexion refusée', { description: error.message })
      return
    }
    navigate(from, { replace: true })
  }

  return (
    <div className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-md flex-col justify-center px-6 py-12">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Bon retour</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Connectez-vous pour reprendre vos analyses.
        </p>
      </div>

      <Card className="p-6">
        <div className="grid gap-2">
          <Button variant="outline" onClick={() => onOAuth('google')} disabled={!!loading}>
            <GoogleLogo className="size-4" /> Continuer avec Google
          </Button>
          <Button variant="outline" onClick={() => onOAuth('github')} disabled={!!loading}>
            <GithubLogo className="size-4" /> Continuer avec GitHub
          </Button>
        </div>

        <div className="my-6 flex items-center gap-3">
          <div className="bg-border h-px flex-1" />
          <span className="text-muted-foreground text-[11px] uppercase tracking-widest">ou par email</span>
          <div className="bg-border h-px flex-1" />
        </div>

        <form className="grid gap-4" onSubmit={onPassword}>
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="password">Mot de passe</Label>
            <Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" minLength={8} />
          </div>
          <Button type="submit" disabled={!!loading}>
            {loading === 'password' ? 'Connexion…' : 'Se connecter'}
          </Button>
        </form>
      </Card>

      <p className="text-muted-foreground mt-6 text-center text-sm">
        Pas encore de compte ?{' '}
        <Link to="/signup" className="text-foreground underline underline-offset-4">
          Créer un compte
        </Link>
      </p>
    </div>
  )
}
