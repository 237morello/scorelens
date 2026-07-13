import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'

import { GithubLogo, GoogleLogo } from './logos'

export function Signup() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nom, setNom] = useState('')
  const [loading, setLoading] = useState<null | 'password' | 'google' | 'github'>(null)

  async function onOAuth(provider: 'google' | 'github') {
    setLoading(provider)
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/app` },
    })
    if (error) {
      toast.error(`Inscription ${provider} impossible`, { description: error.message })
      setLoading(null)
    }
  }

  async function onPassword(e: React.FormEvent) {
    e.preventDefault()
    setLoading('password')
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { nom } },
    })
    setLoading(null)
    if (error) {
      toast.error('Inscription refusée', { description: error.message })
      return
    }
    toast.success('Compte créé', {
      description: 'Vérifiez votre email pour confirmer votre adresse.',
    })
    navigate('/login')
  }

  return (
    <div className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-md flex-col justify-center px-6 py-12">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Créer un compte</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Commencez à scorer vos dossiers en moins de deux minutes.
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
            <Label htmlFor="nom">Nom complet</Label>
            <Input id="nom" required value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="name" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="email">Email professionnel</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="password">Mot de passe</Label>
            <Input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            <p className="text-muted-foreground text-[11px]">Minimum 8 caractères.</p>
          </div>
          <Button type="submit" disabled={!!loading}>
            {loading === 'password' ? 'Création…' : 'Créer mon compte'}
          </Button>
        </form>
      </Card>

      <p className="text-muted-foreground mt-6 text-center text-sm">
        Déjà un compte ?{' '}
        <Link to="/login" className="text-foreground underline underline-offset-4">
          Se connecter
        </Link>
      </p>
    </div>
  )
}
