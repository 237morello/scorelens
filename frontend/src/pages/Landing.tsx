import { ArrowRight, BarChart3, FileText, MessageSquare, ShieldCheck, Sparkles, Target } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export function Landing() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 pb-24 pt-16">
      {/* Hero */}
      <section className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <Badge variant="outline" className="mb-4 gap-1.5">
            <Sparkles className="size-3" /> Scoring crédit assisté par IA
          </Badge>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Évaluez le risque crédit en <span className="text-primary">quelques secondes</span>, pas en heures.
          </h1>
          <p className="text-muted-foreground mt-5 max-w-xl text-base sm:text-lg">
            ScoreLens outille les institutions financières camerounaises avec un modèle de scoring
            calibré, des explications en français, et un espace de travail pensé pour les analystes.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link to="/signup">
                Créer un compte <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/login">Se connecter</Link>
            </Button>
          </div>
        </div>
        <HeroChart />
      </section>

      <Divider label="Le modèle" />

      {/* Le modèle */}
      <section className="grid gap-6 lg:grid-cols-3">
        <ModelCard
          icon={Target}
          title="Trois classes de risque"
          body="Good, Standard, Poor — calibrées par régression isotonique pour obtenir des probabilités interprétables comme des vraies fréquences observées."
        />
        <ModelCard
          icon={BarChart3}
          title="Signal client agrégé"
          body="Le modèle v2.1 travaille sur l'historique mensuel complet du client (revenus, charges, incidents), pas seulement un instantané."
        />
        <ModelCard
          icon={ShieldCheck}
          title="Explications SHAP en français"
          body="Chaque score est accompagné des facteurs qui l'ont motivé — validé par une couche LLM locale pour la formulation."
        />
      </section>

      <Divider label="Le problème" />

      {/* Le problème */}
      <section className="grid gap-8 rounded-2xl border bg-card/50 p-8 lg:grid-cols-2 lg:p-12">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Le crédit se joue sur le doute.</h2>
          <p className="text-muted-foreground mt-4">
            Dans les banques et sociétés de microfinance camerounaises, la décision d'octroi repose
            sur une intuition d'analyste, des tableaux Excel disparates, et une pression sur le NPL
            qui pèse dans les deux sens : refuser un bon client coûte autant qu'approuver un mauvais.
          </p>
        </div>
        <ul className="space-y-3 text-sm">
          {PROBLEMS.map((p) => (
            <li key={p} className="flex gap-3">
              <span className="bg-primary/20 mt-1 grid size-5 shrink-0 place-items-center rounded-full">
                <span className="bg-primary size-1.5 rounded-full" />
              </span>
              <span className="text-foreground/90">{p}</span>
            </li>
          ))}
        </ul>
      </section>

      <Divider label="Le dashboard" />

      {/* Comment fonctionne le dashboard */}
      <section className="grid gap-6 lg:grid-cols-3">
        <FeatureCard
          icon={FileText}
          title="Import CSV"
          body="Déposez un fichier client, le scoring tourne en tâche de fond, les résultats arrivent en temps réel via Supabase Realtime."
        />
        <FeatureCard
          icon={MessageSquare}
          title="Interface conversationnelle"
          body="Décrivez ce que vous voulez analyser en langage naturel. Groq interprète, ScoreLens exécute."
        />
        <FeatureCard
          icon={BarChart3}
          title="Résultats et graphiques"
          body="Vue tableau détaillée, vue graphique agrégée. Filtres, tri, export. Un seul écran pour un dossier ou pour un batch."
        />
      </section>

      {/* CTA final */}
      <section className="mt-20 rounded-2xl border bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-10 text-center">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Prêt à voir ScoreLens sur vos propres données ?
        </h2>
        <p className="text-muted-foreground mx-auto mt-3 max-w-lg">
          Créez un compte, importez un CSV d'exemple, obtenez vos premiers scores en moins de deux minutes.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button size="lg" asChild>
            <Link to="/signup">Commencer maintenant <ArrowRight className="size-4" /></Link>
          </Button>
        </div>
      </section>
    </main>
  )
}

const PROBLEMS = [
  "Historique de paiement dispersé sur plusieurs outils, difficile à consolider client par client.",
  "Décisions non traçables — impossible de rejouer 6 mois plus tard « pourquoi ce dossier a été approuvé ».",
  "Analystes surchargés sur les gros portefeuilles, plus le temps d'examiner correctement chaque dossier.",
  "Pas de repère objectif pour comparer un dossier à la population des clients passés similaires.",
]

function Divider({ label }: { label: string }) {
  return (
    <div className="my-16 flex items-center gap-4">
      <div className="from-border h-px flex-1 bg-gradient-to-r to-transparent" />
      <span className="text-muted-foreground text-xs uppercase tracking-widest">{label}</span>
      <div className="to-border h-px flex-1 bg-gradient-to-r from-transparent" />
    </div>
  )
}

function ModelCard({ icon: Icon, title, body }: { icon: typeof Target; title: string; body: string }) {
  return (
    <Card className="p-6">
      <div className="bg-primary/10 text-primary mb-4 grid size-10 place-items-center rounded-lg">
        <Icon className="size-5" />
      </div>
      <h3 className="mb-2 text-base font-semibold">{title}</h3>
      <p className="text-muted-foreground text-sm">{body}</p>
    </Card>
  )
}

function FeatureCard({ icon: Icon, title, body }: { icon: typeof Target; title: string; body: string }) {
  return (
    <Card className="hover:border-primary/40 group cursor-default p-6 transition-colors">
      <div className="border-border/60 group-hover:border-primary/40 mb-4 grid size-10 place-items-center rounded-lg border transition-colors">
        <Icon className="text-foreground/80 size-5" />
      </div>
      <h3 className="mb-2 text-base font-semibold">{title}</h3>
      <p className="text-muted-foreground text-sm">{body}</p>
    </Card>
  )
}

/** Courbe de score stylisée, unique élément graphique de la hero. */
function HeroChart() {
  return (
    <div className="relative aspect-[4/3] w-full">
      <div className="from-primary/20 absolute inset-0 rounded-2xl bg-gradient-to-br to-transparent blur-2xl" />
      <div className="border-border/60 bg-card/70 relative flex h-full flex-col rounded-2xl border p-6 backdrop-blur-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-muted-foreground text-xs uppercase tracking-wider">Score client · aperçu</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">0.84</p>
          </div>
          <Badge className="bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/15">Good</Badge>
        </div>
        <svg viewBox="0 0 400 180" className="mt-auto h-40 w-full">
          <defs>
            <linearGradient id="scoreLine" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="1" />
            </linearGradient>
            <linearGradient id="scoreFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.25" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,140 C 40,130 70,120 100,110 S 170,80 200,70 S 280,45 320,35 S 380,25 400,20 L 400,180 L 0,180 Z"
            fill="url(#scoreFill)"
            className="text-primary"
          />
          <path
            d="M0,140 C 40,130 70,120 100,110 S 170,80 200,70 S 280,45 320,35 S 380,25 400,20"
            fill="none"
            stroke="url(#scoreLine)"
            strokeWidth="2.5"
            className="text-primary"
          />
          {[
            [60, 125],
            [140, 92],
            [220, 65],
            [300, 42],
            [370, 25],
          ].map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r={i === 4 ? 5 : 3} className="fill-primary" />
          ))}
        </svg>
        <div className="border-border/40 text-muted-foreground mt-4 grid grid-cols-3 gap-2 border-t pt-3 text-[10px]">
          {['Jan', 'Mar', 'Mai', 'Juil', 'Sep'].slice(0, 3).map((m) => (
            <span key={m} className="text-center">{m}</span>
          ))}
        </div>
      </div>
    </div>
  )
}
