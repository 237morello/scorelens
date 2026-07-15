import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Copy, FileSpreadsheet, Loader2, Paperclip, Pencil, Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'

import { PageHeader } from '@/components/PageHeader'
import type { ResultRow } from '@/components/ResultsPanels'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useSessionAnalyses } from '@/hooks/useSessionAnalyses'
import { api, ApiError, streamChat } from '@/lib/api'
import { applicationToResultRows } from '@/lib/resultRows'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { ApplicationDetail, BulkImport, ChatMessageRecord } from '@/types/api'

interface ImportChatProps {
  /** Rendu dans le workspace : occupe la hauteur du panneau, sans en-tête de page. */
  embedded?: boolean
}

type ChatEntry =
  | { id: string; role: 'user'; content: string; file?: string }
  | { id: string; role: 'assistant'; content: string }
  | { id: string; role: 'job'; jobId: string; fileName: string }

const WELCOME: ChatEntry = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Bonjour. Déposez un CSV et décrivez ce que vous voulez analyser — je lance le scoring en arrière-plan et je vous tiens informé à chaque étape.",
}

// Détection simple, transparente (pas une vraie compréhension du langage) d'une
// demande de relance du scoring sur le fichier déjà présent dans cette session —
// évite d'exiger une syntaxe exacte tout en restant prévisible.
const REANALYZE_PATTERNS = [
  /r[ée]-?analys/i,
  /relance[rz]?\s+l['’]?analyse/i,
  /recommence[rz]?\s+(le\s+)?scoring/i,
  /relance[rz]?\s+(le\s+)?(fichier|import|scoring)/i,
  /refai(s|re)\s+(l['’]?analyse|le\s+scoring)/i,
]

function isReanalyzeIntent(text: string): boolean {
  return REANALYZE_PATTERNS.some((re) => re.test(text))
}

type WorkspaceMode = 'bulk-chat' | 'single-client'

const CREDIT_MIX = ['Bad', 'Standard', 'Good'] as const
const PAYMENT_MIN = ['No', 'Yes'] as const
const PAYMENT_BEHAVIOUR = [
  'High_spent_Large_value_payments',
  'High_spent_Medium_value_payments',
  'High_spent_Small_value_payments',
  'Low_spent_Large_value_payments',
  'Low_spent_Medium_value_payments',
  'Low_spent_Small_value_payments',
] as const

const PAYMENT_BEHAVIOUR_LABELS: Record<(typeof PAYMENT_BEHAVIOUR)[number], string> = {
  High_spent_Large_value_payments: 'Dépenses élevées · gros paiements',
  High_spent_Medium_value_payments: 'Dépenses élevées · paiements moyens',
  High_spent_Small_value_payments: 'Dépenses élevées · petits paiements',
  Low_spent_Large_value_payments: 'Dépenses faibles · gros paiements',
  Low_spent_Medium_value_payments: 'Dépenses faibles · paiements moyens',
  Low_spent_Small_value_payments: 'Dépenses faibles · petits paiements',
}

const clientFormSchema = z.object({
  nom: z.string().min(1, 'Requis'),
  reference_externe: z.string().optional(),
  age: z.number().int().min(18, '≥ 18').max(100),
  annual_income: z.number().min(0),
  monthly_inhand_salary: z.number().min(0),
  outstanding_debt: z.number().min(0),
  total_emi_per_month: z.number().min(0),
  credit_utilization_ratio: z.number().min(0).max(100),
  interest_rate: z.number().min(0).max(100),
  delay_from_due_date: z.number().int().min(0),
  num_of_delayed_payment: z.number().int().min(0),
  credit_history_months: z.number().int().min(0),
  num_credit_inquiries: z.number().int().min(0),
  credit_mix: z.enum(CREDIT_MIX),
  payment_of_min_amount: z.enum(PAYMENT_MIN),
  payment_behaviour: z.enum(PAYMENT_BEHAVIOUR),
})

type ClientFormValues = z.infer<typeof clientFormSchema>

/** Mémoire de session compacte injectée devant la question de l'agent, pour que
 * le cerveau réponde sur des clients précis sans appel d'outil dédié. Rappelle
 * QUEL fichier a été analysé et QUEL sous-ensemble (directive), puis liste les
 * dossiers — à risque (Poor puis Standard) d'abord, les plus susceptibles d'être
 * questionnés, en cas de troncature. Déterministe, borné (pas de résumé LLM). */
function buildResultsContext(rows: ResultRow[], imp?: BulkImport | null): string {
  if (rows.length === 0) return ''
  const counts = { good: 0, standard: 0, poor: 0 }
  for (const r of rows) counts[r.classeRisque] += 1

  const priority: Record<string, number> = { poor: 0, standard: 1, good: 2 }
  const sorted = [...rows].sort((a, b) => priority[a.classeRisque] - priority[b.classeRisque])
  const MAX_ROWS = 25
  const shown = sorted.slice(0, MAX_ROWS)
  const lines = shown.map(
    (r) =>
      `- ${r.clientNom} : ${r.classeRisque} (P(défaut) ${(r.probaPoor * 100).toFixed(0)}%, ${r.recommandation})`,
  )
  const omitted = rows.length - shown.length

  const surFichier =
    imp?.nbLignesFichier != null && imp.nbLignesFichier > rows.length
      ? ` sur ${imp.nbLignesFichier} présents dans le fichier`
      : ''
  const fichierLine = imp
    ? `Fichier analysé dans cette session : « ${imp.fichierOriginal} » — ${rows.length} dossier(s) scoré(s)${surFichier}.\n`
    : ''

  return (
    `[Contexte — mémoire de la session.\n` +
    fichierLine +
    `Résultats de scoring : ${rows.length} dossiers ` +
    `(${counts.good} Good, ${counts.standard} Standard, ${counts.poor} Poor).\n` +
    lines.join('\n') +
    (omitted > 0 ? `\n… et ${omitted} autre(s) dossier(s) non listé(s) ici.` : '') +
    `]\n\n`
  )
}

export function ImportChat({ embedded = false }: ImportChatProps = {}) {
  const { projectId } = useParams<{ projectId: string }>()
  if (!projectId) return null

  // Clé sur projectId : change de session (autre projet) = état de conversation
  // entièrement neuf, plutôt que de conserver par erreur les messages de la
  // session précédente (React Router ne démonte pas ce composant tout seul
  // quand seul le paramètre d'URL change).
  return <ImportChatSession key={projectId} projectId={projectId} embedded={embedded} />
}

function ImportChatSession({ projectId, embedded }: { projectId: string; embedded: boolean }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const [file, setFile] = useState<File | null>(null)
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<WorkspaceMode>('bulk-chat')
  const [messages, setMessages] = useState<ChatEntry[]>([WELCOME])
  const [streaming, setStreaming] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const historyLoadedRef = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Texte chargé dans le composer via "Modifier" sur un ancien message — tant
  // que le contenu du composer lui est identique, l'envoi reste bloqué (on
  // n'autorise le renvoi qu'une fois le message effectivement modifié).
  const [reuseSource, setReuseSource] = useState<string | null>(null)
  const isUnmodifiedReuse = reuseSource !== null && prompt === reuseSource

  function onEditMessage(content: string) {
    setPrompt(content)
    setReuseSource(content)
    textareaRef.current?.focus()
  }

  async function onCopyMessage(content: string) {
    try {
      await navigator.clipboard.writeText(content)
      toast.success('Message copié')
    } catch {
      toast.error('Impossible de copier le message')
    }
  }

  // Historique persisté de la session — restaure la conversation après un
  // rechargement de page ou un changement de session dans la sidebar.
  const messagesQuery = useQuery({
    queryKey: ['project', projectId, 'messages'],
    queryFn: () => api.get<ChatMessageRecord[]>(`/api/projects/${projectId}/messages`),
  })

  // Même source que la sidebar résultats (useSessionAnalyses) — la mémoire du
  // chat doit toujours référencer la MÊME "dernière analyse" que ce que montre
  // la sidebar, sinon le chat parle d'un fichier différent de ce qui s'affiche
  // (bug corrigé : les deux avaient chacun leur propre définition de "dernier").
  const { analyses, importsByFile, currentImportFor, latest } = useSessionAnalyses(projectId)
  // Sélection explicite : si l'utilisateur a choisi un fichier précis dans les tabs
  // de la sidebar résultats (?focus=import:id, même mécanisme que WorkspaceResults),
  // le contexte du chat ET la réanalyse ciblent CE fichier plutôt que le dernier
  // importé chronologiquement. Pour un import, currentImportFor met à niveau un id
  // "dépassé" (fichier réanalysé depuis) vers son run courant — même fichier, même
  // tab côté sidebar, cf. useSessionAnalyses.
  const focusParam = searchParams.get('focus')
  const [focusType, focusId] = focusParam?.split(':') ?? []
  const focusedAnalysis =
    focusType === 'import'
      ? currentImportFor(focusId)
      : (analyses.find((a) => a.type === focusType && a.id === focusId) ?? null)
  const activeAnalysis = focusedAnalysis ?? latest
  // La réanalyse ne s'applique qu'à un import CSV (pas à un dossier formulaire) —
  // le fichier explicitement sélectionné, sinon le fichier le plus récemment actif.
  const reanalyzeTargetId =
    focusedAnalysis?.type === 'import' ? focusedAnalysis.id : (importsByFile[0]?.id ?? null)

  const importResultsQuery = useQuery({
    queryKey: ['import', activeAnalysis?.type === 'import' ? activeAnalysis.id : null, 'results'],
    queryFn: () =>
      api.get<{ import: BulkImport; rows: ResultRow[] }>(`/api/imports/${activeAnalysis!.id}/results`),
    enabled: activeAnalysis?.type === 'import',
  })
  const applicationResultQuery = useQuery({
    queryKey: ['application', activeAnalysis?.type === 'application' ? activeAnalysis.id : null],
    queryFn: () => api.get<ApplicationDetail>(`/api/applications/${activeAnalysis!.id}`),
    enabled: activeAnalysis?.type === 'application',
  })
  const contextRows =
    activeAnalysis?.type === 'import'
      ? (importResultsQuery.data?.rows ?? [])
      : applicationToResultRows(applicationResultQuery.data)
  const contextImport = activeAnalysis?.type === 'import' ? importResultsQuery.data?.import : undefined

  useEffect(() => {
    if (historyLoadedRef.current || !messagesQuery.data) return
    historyLoadedRef.current = true
    if (messagesQuery.data.length === 0) return
    setMessages(
      messagesQuery.data.map((m) =>
        m.role === 'user'
          ? { id: m.id, role: 'user' as const, content: m.content, ...(m.fileName ? { file: m.fileName } : {}) }
          : { id: m.id, role: 'assistant' as const, content: m.content },
      ),
    )
  }, [messagesQuery.data])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  const persistMessage = useMutation({
    mutationFn: (entry: { role: 'user' | 'assistant'; content: string; file?: string }) =>
      api.post(`/api/projects/${projectId}/messages`, {
        role: entry.role,
        content: entry.content,
        fileName: entry.file ?? null,
      }),
  })

  const importMutation = useMutation({
    mutationFn: async ({ file, prompt }: { file: File; prompt: string }) => {
      const form = new FormData()
      form.append('file', file)
      form.append('prompt', prompt)
      form.append('projectId', projectId)
      return api.postForm<BulkImport>('/api/imports', form)
    },
    onSuccess: (bulk) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
      queryClient.setQueryData(['import', bulk.id], bulk)
      // Narration de réception : le cerveau confirme ce qu'il a compris de
      // l'instruction (directive parsée côté backend) avant de lancer le scoring.
      const narration = `J'ai bien reçu « ${bulk.fichierOriginal} ». Je lance le scoring de ${describeDirective(bulk)}…`
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: 'assistant', content: narration },
        { id: crypto.randomUUID(), role: 'job', jobId: bulk.id, fileName: bulk.fichierOriginal },
      ])
      persistMessage.mutate({ role: 'assistant', content: narration })
    },
    onError: (error) => {
      toast.error("L'import n'a pas pu être lancé", { description: (error as Error).message })
    },
  })

  // Diffuse la réponse token par token dans une bulle assistant, puis persiste
  // le texte complet. Utilisé aussi bien pour une question utilisateur que pour
  // le résumé automatique déclenché à la fin d'un import (dans ce cas, le prompt
  // envoyé au modèle reste invisible — seule la réponse de l'IA apparaît).
  // `fallbackText`, s'il est fourni, remplace le message d'interruption générique
  // en cas d'échec réseau/LLM — utilisé pour ne jamais laisser l'agent sans
  // explication après un import terminé (cf. bug constaté : le backend redémarrait
  // pendant qu'un import tournait, la requête échouait, et rien ne s'affichait).
  async function streamAssistantReply(
    promptMessages: { role: 'user' | 'assistant'; content: string }[],
    fallbackText?: string,
  ) {
    // Id stable généré ici et fermé dans la closure : deux résumés IA peuvent se
    // déclencher en parallèle (ex. deux imports qui se terminent presque en même
    // temps) — cibler "le dernier message" par position aurait fait se marcher
    // les flux dessus et laissé une bulle vide, provoquant un 422 côté API au
    // message suivant (content vide interdit par le schéma). On cible par id.
    const id = crypto.randomUUID()
    setStreaming(true)
    setMessages((prev) => [...prev, { id, role: 'assistant', content: '' }])
    let full = ''

    try {
      for await (const evt of streamChat({ messages: promptMessages, model: 'gpt-oss-120b' })) {
        if (evt.error) {
          toast.error("L'assistant n'a pas pu répondre", { description: evt.error })
          appendToMessage(setMessages, id, fallbackText ?? ' _(réponse interrompue)_')
          break
        }
        if (evt.delta) {
          full += evt.delta
          appendToMessage(setMessages, id, evt.delta)
        }
      }
    } catch (error) {
      toast.error("L'assistant n'a pas pu répondre", { description: (error as Error).message })
      appendToMessage(setMessages, id, fallbackText ?? ' _(réponse interrompue)_')
    } finally {
      setStreaming(false)
    }

    if (full.trim()) {
      persistMessage.mutate({ role: 'assistant', content: full })
    } else if (fallbackText) {
      persistMessage.mutate({ role: 'assistant', content: fallbackText })
    }
  }

  // Le backend borne le payload de /api/chat/stream (ChatMessageIn : 4000
  // caractères par message, ChatRequest : 50 messages max) — plus permissif que
  // ce qui est persisté (jusqu'à 8000 caractères, historique illimité). Envoyer
  // tout l'historique tel quel finit donc par déclencher un 422 dès qu'une
  // session s'allonge ou qu'une réponse dépasse 4000 caractères — exactement le
  // "l'assistant ne répond pas toujours" observé. On borne le contexte envoyé.
  const MAX_CONTEXT_MESSAGES = 24
  const MAX_MESSAGE_CHARS = 3800

  function runChat(history: ChatEntry[]) {
    const payloadMessages = history
      .filter(
        (m): m is Extract<ChatEntry, { role: 'user' | 'assistant' }> =>
          (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0,
      )
      .slice(-MAX_CONTEXT_MESSAGES)
      .map(({ role, content }) => ({
        role,
        content: content.length > MAX_MESSAGE_CHARS ? `…${content.slice(-MAX_MESSAGE_CHARS)}` : content,
      }))

    // Injecte les résultats déjà scorés de la session devant la question la plus
    // récente uniquement (pas dans les tours historiques rejoués) — permet de
    // répondre à "quel est le score du client X ?" sans appel d'outil dédié.
    const context = buildResultsContext(contextRows, contextImport)
    const last = payloadMessages[payloadMessages.length - 1]
    if (context && last?.role === 'user') {
      payloadMessages[payloadMessages.length - 1] = { role: 'user', content: context + last.content }
    }

    return streamAssistantReply(payloadMessages)
  }

  // "Réanalyse le fichier" depuis le chat — relance le pipeline de scoring sur
  // le fichier déjà uploadé dans CETTE session (le fichier appartient à une
  // session unique), sans nouvel upload. Le message utilisateur est affiché et
  // persisté normalement ; la suite se comporte comme un import classique
  // (JobBubble de progression + résumé IA automatique à la fin).
  async function onReanalyze(userText: string) {
    const userMessage: ChatEntry = { id: crypto.randomUUID(), role: 'user', content: userText }
    setMessages((prev) => [...prev, userMessage])
    persistMessage.mutate({ role: 'user', content: userText })

    if (!reanalyzeTargetId) {
      const noFileText =
        "Aucun fichier n'a encore été importé dans cette session — déposez d'abord un CSV avant de pouvoir le réanalyser."
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: noFileText }])
      persistMessage.mutate({ role: 'assistant', content: noFileText })
      return
    }

    try {
      const bulk = await api.post<BulkImport>(`/api/imports/${reanalyzeTargetId}/reanalyze`, {
        prompt: userText,
      })
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
      queryClient.setQueryData(['import', bulk.id], bulk)
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: 'job', jobId: bulk.id, fileName: bulk.fichierOriginal },
      ])
    } catch (error) {
      const description =
        error instanceof Error ? error.message : 'Le fichier original de cet import n’est plus disponible.'
      toast.error("Impossible de relancer l'analyse", { description })
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: 'assistant', content: `Je n'ai pas pu relancer l'analyse : ${description}` },
      ])
    }
  }

  // Quand un import se termine, l'IA explique brièvement le résultat dans le
  // chat — sans que l'instruction envoyée au modèle apparaisse comme un message
  // utilisateur (seule sa réponse est visible). La répartition par classe est du
  // pur enrichissement (best-effort) : si ce fetch échoue, on continue quand même
  // avec les compteurs déjà connus du job plutôt que de tout annuler en silence.
  async function onJobCompleted(job: BulkImport) {
    // 1) Handoff déterministe — toujours affiché, même si le LLM est indisponible.
    const surFichier =
      job.nbLignesFichier != null && job.nbLignesFichier > job.nbLignesTotal
        ? ` (sur ${job.nbLignesFichier} du fichier)`
        : ''
    const handoff =
      `Analyse de « ${job.fichierOriginal} » terminée — ${job.nbSucces} dossier(s) scoré(s)${surFichier}. ` +
      `J'affiche les résultats dans le panneau de droite selon ta demande.`
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: handoff }])
    persistMessage.mutate({ role: 'assistant', content: handoff })

    // 2) Résumé LLM (enrichissement best-effort) — la répartition par classe est
    // récupérée si possible ; sinon on résume avec les seuls compteurs du job.
    let counts: Record<string, number> = {}
    try {
      const { rows } = await api.get<{ import: BulkImport; rows: { classeRisque: string }[] }>(
        `/api/imports/${job.id}/results`,
      )
      counts = rows.reduce<Record<string, number>>((acc, r) => {
        acc[r.classeRisque] = (acc[r.classeRisque] ?? 0) + 1
        return acc
      }, {})
    } catch {
      // Détail par classe indisponible (réseau) — résumé possible sans lui.
    }

    const breakdown = Object.keys(counts).length
      ? `${counts.good ?? 0} Good, ${counts.standard ?? 0} Standard, ${counts.poor ?? 0} Poor.`
      : null

    const summaryPrompt =
      `Le scoring du fichier "${job.fichierOriginal}" est terminé : ${job.nbSucces} dossier(s) ` +
      `scoré(s) avec succès sur ${job.nbLignesTotal} (${job.nbErreurs} erreur(s)). ` +
      (breakdown ? `Répartition : ${breakdown} ` : '') +
      `En tant qu'assistant ScoreLens, explique très brièvement ce résultat à l'agent de crédit ` +
      `(2-3 phrases, en français) et signale s'il y a des dossiers à réviser en priorité.`

    await streamAssistantReply(
      [{ role: 'user', content: summaryPrompt }],
      breakdown ? `Répartition : ${breakdown}` : undefined,
    )
  }

  function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.files?.[0]
    if (!next) return
    if (!next.name.toLowerCase().endsWith('.csv')) {
      toast.error('Format non supporté', { description: 'Un fichier CSV est attendu.' })
      return
    }
    if (file) {
      toast.error('Un seul fichier à la fois', { description: "Retirez le fichier actuel avant d'en ajouter un autre." })
      return
    }
    setFile(next)
  }

  function onSubmit() {
    if (!file && !prompt.trim()) return
    if (isUnmodifiedReuse) return

    // Une demande de réanalyse (sans nouveau fichier joint) court-circuite le
    // chat normal : on relance directement le pipeline sur le fichier existant.
    if (!file && isReanalyzeIntent(prompt)) {
      const text = prompt
      setPrompt('')
      setReuseSource(null)
      void onReanalyze(text)
      return
    }

    const userMessage: ChatEntry = {
      id: crypto.randomUUID(),
      role: 'user',
      content: prompt || (file ? '(fichier joint)' : '(sans commentaire)'),
      ...(file ? { file: file.name } : {}),
    }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    persistMessage.mutate({ role: 'user', content: userMessage.content, file: file?.name })

    // Fichier joint = instruction de scoring (interprétée par le backend), PAS une
    // question chat générique — sinon on aurait une réponse LLM redondante en plus
    // du traitement d'import. La narration vient de importMutation + JobBubble.
    if (file) {
      importMutation.mutate({ file, prompt })
    } else {
      void runChat(nextMessages)
    }

    setFile(null)
    setPrompt('')
    setReuseSource(null)
  }

  const lastMessage = messages[messages.length - 1]
  const showThinking =
    (streaming && lastMessage?.role === 'assistant' && lastMessage.content === '') ||
    importMutation.isPending

  return (
    <div className={cn('flex flex-col', embedded ? 'h-full' : 'h-[calc(100svh-3rem-3rem)]')}>
      {!embedded && (
        <PageHeader
          title="Import CSV"
          description="Déposez un fichier, décrivez ce que vous voulez analyser. Le scoring tourne en arrière-plan."
        />
      )}

      <WorkspaceModeHeader mode={mode} onModeChange={setMode} />

      {mode === 'bulk-chat' ? (
        <>
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-6">
              {messages.map((m) =>
                m.role === 'job' ? (
                  <JobBubble
                    key={m.id}
                    jobId={m.jobId}
                    fileName={m.fileName}
                    projectId={projectId}
                    navigate={navigate}
                    onCompleted={onJobCompleted}
                  />
                ) : m.role === 'assistant' && m.content === '' ? null : (
                  <MessageBubble key={m.id} message={m} onEdit={onEditMessage} onCopy={onCopyMessage} />
                ),
              )}
              {showThinking && (
                <div className="flex gap-3">
                  <AiAvatar />
                  <div className="text-muted-foreground flex items-center gap-2 pt-1 text-xs">
                    <span className="flex gap-1">
                      <span className="bg-primary size-1.5 animate-bounce rounded-full [animation-delay:-0.3s]" />
                      <span className="bg-primary size-1.5 animate-bounce rounded-full [animation-delay:-0.15s]" />
                      <span className="bg-primary size-1.5 animate-bounce rounded-full" />
                    </span>
                    Réflexion…
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="border-border/60 border-t px-5 py-3">
            <div className="mx-auto max-w-3xl">
              {file && (
                <div className="border-border bg-card mb-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <FileSpreadsheet className="text-primary size-4 shrink-0" />
                  <span className="flex-1 truncate">{file.name}</span>
                  <span className="text-muted-foreground text-[11px] tabular-nums">{(file.size / 1024).toFixed(0)} Ko</span>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="hover:bg-accent text-muted-foreground hover:text-foreground grid size-6 place-items-center rounded"
                    aria-label="Retirer le fichier"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}
              <div className="border-border bg-card focus-within:border-primary focus-within:ring-primary/20 rounded-2xl border shadow-sm transition-colors focus-within:ring-2">
                {reuseSource !== null && (
                  <div className="border-border/60 text-muted-foreground mx-3 mt-2.5 flex items-center gap-1.5 border-l-2 border-primary/60 pl-2 text-[11px]">
                    <Pencil className="size-3" />
                    Modification d'un message envoyé — changez le texte pour pouvoir le renvoyer.
                  </div>
                )}
                <Textarea
                  ref={textareaRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Posez une question ou joignez un fichier CSV…"
                  rows={1}
                  className="max-h-40 min-h-0 resize-none border-0 bg-transparent px-4 pb-1 pt-3 text-sm shadow-none focus-visible:ring-0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      onSubmit()
                    }
                  }}
                />
                <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
                  <label className="border-border bg-card text-muted-foreground hover:text-foreground flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors">
                    <Paperclip className="size-3.5" />
                    {file ? 'Remplacer' : 'Joindre'}
                    <input type="file" accept=".csv" className="sr-only" onChange={onFileSelected} />
                  </label>
                  <span className="text-muted-foreground border-border bg-card flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium">
                    <span className="bg-primary size-1.5 rounded-full" /> gpt-oss-120b
                  </span>
                  <Button
                    size="icon"
                    onClick={onSubmit}
                    disabled={importMutation.isPending || streaming || (!file && !prompt.trim()) || isUnmodifiedReuse}
                    className="ml-auto size-8 rounded-lg"
                    aria-label="Envoyer"
                    title={isUnmodifiedReuse ? 'Modifiez le message avant de le renvoyer' : undefined}
                  >
                    <Send className="size-4" />
                  </Button>
                </div>
              </div>
              <p className="text-muted-foreground/70 mt-2 text-center text-[11px]">
                ScoreLens peut se tromper — vérifiez les décisions de crédit importantes.
              </p>
            </div>
          </div>
        </>
      ) : (
        <SingleClientScoringForm
          projectId={projectId}
          onScored={(application) => {
            const score = application.score
            const text = score
              ? `Dossier client scoré — classe ${score.classeRisque}, recommandation ${score.recommandation}.`
              : 'Dossier client créé.'
            setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: text }])
            persistMessage.mutate({ role: 'assistant', content: text })
            // Retour au chat : c'est là que la confirmation ci-dessus s'affiche, et
            // l'agent peut enchaîner directement (le mode change l'interface, jamais
            // l'historique de la session).
            setMode('bulk-chat')
            navigate(`/app/projects/${projectId}?focus=application:${application.id}`)
          }}
        />
      )}
    </div>
  )
}

/** Sélecteur de mode de la zone chat — bascule l'interface centrale entre le
 * chat IA (import CSV + conversation) et le formulaire de scoring unitaire,
 * sans jamais toucher à l'historique de conversation de la session. */
function WorkspaceModeHeader({
  mode,
  onModeChange,
}: {
  mode: WorkspaceMode
  onModeChange: (mode: WorkspaceMode) => void
}) {
  return (
    <div className="border-border/60 flex shrink-0 items-center gap-2 border-b px-5 py-2.5">
      <Select value={mode} onValueChange={(v) => onModeChange(v as WorkspaceMode)}>
        <SelectTrigger className="h-8 w-[230px] text-xs" aria-label="Mode du workspace">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="bulk-chat">Chat IA gros fichier</SelectItem>
          <SelectItem value="single-client">Scoring client unitaire</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}

function ClientNumberField({
  register,
  errors,
  name,
  label,
  step = '1',
  suffix,
}: {
  register: ReturnType<typeof useForm<ClientFormValues>>['register']
  errors: Record<string, { message?: string } | undefined>
  name: keyof ClientFormValues
  label: string
  step?: string
  suffix?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name} className="text-xs">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={name}
          type="number"
          step={step}
          className={suffix ? 'pr-10' : undefined}
          {...register(name as never, { valueAsNumber: true })}
        />
        {suffix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs">
            {suffix}
          </span>
        )}
      </div>
      {errors[name]?.message && <p className="text-destructive text-xs">{errors[name]?.message}</p>}
    </div>
  )
}

/** Formulaire de scoring client unitaire, embarqué dans le workspace — même
 * flux que CreateClient.tsx (POST /api/applications, source FORMULAIRE) mais
 * sans navigation intermédiaire : le dossier scoré rejoint directement
 * l'historique de la session (tabs, chat) via invalidation des mêmes clés. */
function SingleClientScoringForm({
  projectId,
  onScored,
}: {
  projectId: string
  onScored: (application: ApplicationDetail) => void
}) {
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientFormSchema),
    defaultValues: {
      credit_mix: 'Standard',
      payment_of_min_amount: 'No',
      payment_behaviour: 'Low_spent_Small_value_payments',
    },
  })

  const mutation = useMutation({
    mutationFn: (values: ClientFormValues) =>
      api.post<ApplicationDetail>('/api/applications', {
        source: 'FORMULAIRE',
        projectId,
        client: {
          nom: values.nom,
          referenceExterne: values.reference_externe || null,
          historiquePaiement: {
            age: values.age,
            annual_income: values.annual_income,
            monthly_inhand_salary: values.monthly_inhand_salary,
            outstanding_debt: values.outstanding_debt,
            total_emi_per_month: values.total_emi_per_month,
            credit_utilization_ratio: values.credit_utilization_ratio,
            interest_rate: values.interest_rate,
            delay_from_due_date: values.delay_from_due_date,
            num_of_delayed_payment: values.num_of_delayed_payment,
            credit_history_months: values.credit_history_months,
            num_credit_inquiries: values.num_credit_inquiries,
            credit_mix: values.credit_mix,
            payment_of_min_amount: values.payment_of_min_amount,
            payment_behaviour: values.payment_behaviour,
          },
        },
      }),
    onSuccess: (application) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'stats'] })
      toast.success('Dossier créé et scoré')
      reset()
      onScored(application)
    },
    onError: (error) => {
      toast.error("Le scoring n'a pas pu être effectué", {
        description: error instanceof ApiError ? error.message : (error as Error).message,
      })
    },
  })

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
      <form
        className="mx-auto max-w-3xl space-y-5"
        onSubmit={handleSubmit((values) => mutation.mutate(values))}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Identité du client</CardTitle>
            <CardDescription>Informations administratives.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="nom" className="text-xs">
                Nom
              </Label>
              <Input id="nom" {...register('nom')} />
              {errors.nom && <p className="text-destructive text-xs">{errors.nom.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reference_externe" className="text-xs">
                Référence externe <span className="text-muted-foreground">(optionnel)</span>
              </Label>
              <Input id="reference_externe" {...register('reference_externe')} />
            </div>
            <ClientNumberField register={register} errors={errors} name="age" label="Âge" suffix="ans" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Situation financière</CardTitle>
            <CardDescription>Revenus, dette et charges mensuelles.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ClientNumberField register={register} errors={errors} name="annual_income" label="Revenu annuel" step="0.01" />
            <ClientNumberField register={register} errors={errors} name="monthly_inhand_salary" label="Salaire mensuel net" step="0.01" />
            <ClientNumberField register={register} errors={errors} name="outstanding_debt" label="Dette en cours" step="0.01" />
            <ClientNumberField register={register} errors={errors} name="total_emi_per_month" label="Mensualités de crédit" step="0.01" />
            <ClientNumberField register={register} errors={errors} name="credit_utilization_ratio" label="Taux d'utilisation" step="0.1" suffix="%" />
            <ClientNumberField register={register} errors={errors} name="interest_rate" label="Taux d'intérêt" step="0.1" suffix="%" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historique de paiement</CardTitle>
            <CardDescription>Signaux comportementaux — les plus discriminants pour le modèle.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ClientNumberField register={register} errors={errors} name="delay_from_due_date" label="Retard moyen" suffix="jours" />
            <ClientNumberField register={register} errors={errors} name="num_of_delayed_payment" label="Paiements en retard" />
            <ClientNumberField register={register} errors={errors} name="credit_history_months" label="Historique de crédit" suffix="mois" />
            <ClientNumberField register={register} errors={errors} name="num_credit_inquiries" label="Demandes de crédit récentes" />
            <div className="space-y-1.5">
              <Label className="text-xs">Qualité du crédit mix</Label>
              <Controller
                control={control}
                name="credit_mix"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CREDIT_MIX.map((v) => (
                        <SelectItem key={v} value={v}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Paiement du minimum</Label>
              <Controller
                control={control}
                name="payment_of_min_amount"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Yes">Oui</SelectItem>
                      <SelectItem value="No">Non</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label className="text-xs">Comportement de paiement</Label>
              <Controller
                control={control}
                name="payment_behaviour"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_BEHAVIOUR.map((v) => (
                        <SelectItem key={v} value={v}>
                          {PAYMENT_BEHAVIOUR_LABELS[v]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-2 pb-2">
          <Button type="submit" disabled={isSubmitting || mutation.isPending}>
            {mutation.isPending ? 'Scoring en cours…' : 'Scorer ce client'}
          </Button>
        </div>
      </form>
    </div>
  )
}

/** Décrit en français le sous-ensemble de dossiers ciblé par la directive de
 * scoring (renvoyée par le backend dans la réponse de création d'import). */
function describeDirective(bulk: BulkImport): string {
  if (bulk.sampleSize != null) return `un échantillon de ${bulk.sampleSize} dossiers`
  if (bulk.rowOffset != null && bulk.rowLimit != null) {
    const start = bulk.rowOffset + 1
    return `les enregistrements ${start} à ${start + bulk.rowLimit - 1}`
  }
  if (bulk.rowLimit != null) return `les ${bulk.rowLimit} premiers enregistrements`
  if (bulk.rowOffset != null) return `les dossiers à partir du n°${bulk.rowOffset + 1}`
  return 'tous les dossiers du fichier'
}

/** Avatar carré de l'assistant — dégradé vert, initiale S (look Claude). */
function AiAvatar() {
  return (
    <div className="from-primary to-primary/80 mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-gradient-to-br text-[11px] font-bold text-white">
      S
    </div>
  )
}

/** Concatène un fragment streamé à la bulle assistant identifiée par `id`
 * (jamais "la dernière" par position — deux streams peuvent être actifs en
 * parallèle si deux résumés d'import se déclenchent presque simultanément). */
function appendToMessage(
  setMessages: React.Dispatch<React.SetStateAction<ChatEntry[]>>,
  id: string,
  delta: string,
) {
  setMessages((prev) =>
    prev.map((m) => (m.id === id && m.role === 'assistant' ? { ...m, content: m.content + delta } : m)),
  )
}

/** Réponse IA à gauche (texte plat, sans bulle) · message utilisateur à droite
 * (bulle teintée, avatar à droite) — disposition de chat classique demandée.
 * Un message utilisateur révèle au survol deux actions : Modifier (recharge le
 * texte dans le composer pour le renvoyer une fois changé) et Copier. */
function MessageBubble({
  message,
  onEdit,
  onCopy,
}: {
  message: Extract<ChatEntry, { role: 'user' | 'assistant' }>
  onEdit: (content: string) => void
  onCopy: (content: string) => void
}) {
  if (message.role === 'user') {
    return (
      <div className="group flex justify-end gap-3">
        <div className="flex max-w-[80%] min-w-0 flex-col items-end">
          <div className="flex items-center gap-2">
            <div className="text-muted-foreground text-xs font-semibold opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={() => onCopy(message.content)}
                className="hover:bg-accent hover:text-foreground mr-1 inline-grid size-5 place-items-center rounded"
                aria-label="Copier le message"
                title="Copier"
              >
                <Copy className="size-3" />
              </button>
              <button
                type="button"
                onClick={() => onEdit(message.content)}
                className="hover:bg-accent hover:text-foreground inline-grid size-5 place-items-center rounded"
                aria-label="Modifier le message"
                title="Modifier et renvoyer"
              >
                <Pencil className="size-3" />
              </button>
            </div>
            <div className="text-muted-foreground text-xs font-semibold">Vous</div>
          </div>
          <div className="bg-primary/10 text-foreground whitespace-pre-wrap rounded-2xl rounded-tr-sm px-3.5 py-2 text-sm leading-relaxed">
            {message.content}
          </div>
          {message.file && (
            <div className="border-border bg-card mt-2 inline-flex items-center gap-2.5 rounded-lg border px-3 py-2 shadow-sm">
              <div className="bg-primary/12 text-primary grid size-7 shrink-0 place-items-center rounded-md">
                <FileSpreadsheet className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold">{message.file}</div>
                <div className="text-muted-foreground text-[11px]">Fichier CSV</div>
              </div>
            </div>
          )}
        </div>
        <div className="border-border bg-muted text-muted-foreground mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border text-[11px] font-bold">
          V
        </div>
      </div>
    )
  }

  return (
    <div className="flex gap-3">
      <AiAvatar />
      <div className="min-w-0 flex-1">
        <div className="text-muted-foreground mb-1 text-xs font-semibold">ScoreLens IA</div>
        <div className="text-foreground whitespace-pre-wrap text-sm leading-relaxed">
          <HighlightedText text={message.content} />
        </div>
      </div>
    </div>
  )
}

// Classes de risque, recommandations et pourcentages colorés directement dans
// le texte de l'IA — via les mêmes tokens sémantiques que ScoreBadge, pour que
// l'information importante saute aux yeux sans attendre le panneau de résultats.
const HIGHLIGHT_RE =
  /\b(good)\b|\b(standard)\b|\b(poor)\b|\b(approuver)\b|\b(rejeter)\b|\b(r[ée]vision(?:\s+manuelle)?|r[ée]viser)\b|(\d{1,3}(?:[.,]\d+)?\s?%)/gi

function HighlightedText({ text }: { text: string }) {
  const re = new RegExp(HIGHLIGHT_RE)
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index))
    const [full, good, standard, poor, approuver, rejeter, revision, percent] = match
    let cls = ''
    if (good || approuver) cls = 'text-score-good font-semibold'
    else if (standard || revision) cls = 'text-score-standard font-semibold'
    else if (poor || rejeter) cls = 'text-score-poor font-semibold'
    else if (percent) cls = 'text-foreground font-semibold tabular-nums'
    parts.push(
      <span key={key++} className={cls}>
        {full}
      </span>,
    )
    lastIndex = match.index + full.length
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex))

  return <>{parts}</>
}

type StepState = 'done' | 'active' | 'error'
interface Step {
  label: string
  state: StepState
}

/** Job en cours — poll toutes les 1.5s (filet de sécurité si Realtime n'est pas
 * configuré côté Supabase) ET écoute Realtime pour une mise à jour instantanée
 * dès qu'elle arrive. Les deux sources écrivent dans le même cache TanStack Query,
 * donc l'UI se met à jour dès que l'une ou l'autre répond — jamais de silence.
 * `onCompleted` déclenche le résumé IA automatique, une seule fois par job. */
function JobBubble({
  jobId,
  fileName,
  projectId,
  navigate,
  onCompleted,
}: {
  jobId: string
  fileName: string
  projectId: string
  navigate: (path: string) => void
  onCompleted: (job: BulkImport) => void
}) {
  const queryClient = useQueryClient()
  const notifiedRef = useRef(false)

  const jobQuery = useQuery({
    queryKey: ['import', jobId],
    queryFn: () => api.get<BulkImport>(`/api/imports/${jobId}`),
    refetchInterval: (query) => {
      const statut = query.state.data?.statut
      return statut === 'termine' || statut === 'erreur' ? false : 1500
    },
  })

  useEffect(() => {
    const channel = supabase
      .channel(`bulk_imports:${jobId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'bulk_imports', filter: `id=eq.${jobId}` },
        (payload) => {
          queryClient.setQueryData(['import', jobId], (prev: BulkImport | undefined) => ({
            ...prev,
            ...(payload.new as Partial<BulkImport>),
          }))
        },
      )
      .subscribe()

    return () => {
      channel.unsubscribe()
    }
  }, [jobId, queryClient])

  useEffect(() => {
    const job = jobQuery.data
    if (!job) return
    if (job.statut === 'termine' || job.statut === 'erreur') {
      // Rafraîchit l'historique du projet → WorkspaceResults (graphiques + table
      // du panneau droit) se recalcule automatiquement pour cette session.
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'history'] })
    }
    if (job.statut === 'termine' && !notifiedRef.current) {
      notifiedRef.current = true
      onCompleted(job)
    }
  }, [jobQuery.data, projectId, queryClient, onCompleted])

  const job = jobQuery.data
  const steps = buildSteps(fileName, job)

  return (
    <div className="flex gap-3">
      <AiAvatar />
      <div className="min-w-0 flex-1">
        <div className="text-muted-foreground mb-1 text-xs font-semibold">ScoreLens IA</div>
        <div className="border-border bg-card rounded-xl border p-3.5 shadow-sm">
          <ul className="space-y-2">
            {steps.map((step, i) => (
              <li key={i} className="flex items-center gap-2">
                <StepIcon state={step.state} />
                <span
                  className={cn(
                    'text-[13px]',
                    step.state === 'active' ? 'text-foreground' : 'text-foreground/80',
                  )}
                >
                  {step.label}
                </span>
              </li>
            ))}
          </ul>

          {job?.statut === 'erreur' && job.erreursDetail?.[0] && (
            <p className="text-destructive mt-2 text-xs">
              {String((job.erreursDetail[0] as { erreur?: string }).erreur ?? 'Erreur inconnue')}
            </p>
          )}

          {job?.statut === 'termine' && (
            <Button
              className="mt-3"
              size="sm"
              onClick={() => navigate(`/app/projects/${projectId}?focus=import:${jobId}`)}
            >
              Voir les résultats
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function StepIcon({ state }: { state: StepState }) {
  if (state === 'done') return <Check className="size-3.5 shrink-0 text-emerald-500" />
  if (state === 'error') return <X className="text-destructive size-3.5 shrink-0" />
  return <Loader2 className="text-muted-foreground size-3.5 shrink-0 animate-spin" />
}

function buildSteps(fileName: string, job: BulkImport | undefined): Step[] {
  const steps: Step[] = [{ label: `Fichier reçu — ${fileName}`, state: 'done' }]

  if (!job || job.statut === 'en_attente') {
    steps.push({ label: 'En attente de traitement…', state: 'active' })
    return steps
  }

  // "sur N du fichier" seulement si un sous-ensemble a été scoré (directive active).
  const surFichier =
    job.nbLignesFichier != null && job.nbLignesFichier > job.nbLignesTotal
      ? ` sur ${job.nbLignesFichier} du fichier`
      : ''
  steps.push({ label: `Lecture et regroupement par client${surFichier}`, state: 'done' })

  if (job.statut === 'en_cours') {
    const done = job.nbSucces + job.nbErreurs
    const total = job.nbLignesTotal || '?'
    steps.push({ label: `Scoring en cours — ${done}/${total} dossiers traités`, state: 'active' })
    return steps
  }

  if (job.statut === 'erreur') {
    steps.push({ label: 'Erreur pendant le traitement', state: 'error' })
    return steps
  }

  // termine
  steps.push({
    label: `Terminé — ${job.nbSucces} scorés, ${job.nbErreurs} erreur(s) sur ${job.nbLignesTotal} dossiers${surFichier}`,
    state: 'done',
  })
  return steps
}
