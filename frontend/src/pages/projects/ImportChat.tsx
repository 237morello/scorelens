import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, FileSpreadsheet, Loader2, Paperclip, Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api, streamChat } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { BulkImport, ChatMessageRecord } from '@/types/api'

interface ImportChatProps {
  /** Rendu dans le workspace : occupe la hauteur du panneau, sans en-tête de page. */
  embedded?: boolean
}

type ChatEntry =
  | { role: 'user'; content: string; file?: string }
  | { role: 'assistant'; content: string }
  | { role: 'job'; jobId: string; fileName: string }

const WELCOME: ChatEntry = {
  role: 'assistant',
  content:
    "Bonjour. Déposez un CSV et décrivez ce que vous voulez analyser — je lance le scoring en arrière-plan et je vous tiens informé à chaque étape.",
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

  const [file, setFile] = useState<File | null>(null)
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState<ChatEntry[]>([WELCOME])
  const [streaming, setStreaming] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const historyLoadedRef = useRef(false)

  // Historique persisté de la session — restaure la conversation après un
  // rechargement de page ou un changement de session dans la sidebar.
  const messagesQuery = useQuery({
    queryKey: ['project', projectId, 'messages'],
    queryFn: () => api.get<ChatMessageRecord[]>(`/api/projects/${projectId}/messages`),
  })

  useEffect(() => {
    if (historyLoadedRef.current || !messagesQuery.data) return
    historyLoadedRef.current = true
    if (messagesQuery.data.length === 0) return
    setMessages(
      messagesQuery.data.map((m) =>
        m.role === 'user'
          ? { role: 'user' as const, content: m.content, ...(m.fileName ? { file: m.fileName } : {}) }
          : { role: 'assistant' as const, content: m.content },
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
      setMessages((prev) => [...prev, { role: 'job', jobId: bulk.id, fileName: bulk.fichierOriginal }])
    },
    onError: (error) => {
      toast.error("L'import n'a pas pu être lancé", { description: (error as Error).message })
    },
  })

  // Diffuse la réponse token par token dans une bulle assistant, puis persiste
  // le texte complet. Utilisé aussi bien pour une question utilisateur que pour
  // le résumé automatique déclenché à la fin d'un import (dans ce cas, le prompt
  // envoyé au modèle reste invisible — seule la réponse de l'IA apparaît).
  async function streamAssistantReply(promptMessages: { role: 'user' | 'assistant'; content: string }[]) {
    setStreaming(true)
    setMessages((prev) => [...prev, { role: 'assistant', content: '' }])
    let full = ''

    try {
      for await (const evt of streamChat({ messages: promptMessages, model: 'gpt-oss-120b' })) {
        if (evt.error) {
          toast.error("L'assistant n'a pas pu répondre", { description: evt.error })
          appendToLastAssistant(setMessages, ' _(réponse interrompue)_')
          break
        }
        if (evt.delta) {
          full += evt.delta
          appendToLastAssistant(setMessages, evt.delta)
        }
      }
    } catch (error) {
      toast.error("L'assistant n'a pas pu répondre", { description: (error as Error).message })
      appendToLastAssistant(setMessages, ' _(réponse interrompue)_')
    } finally {
      setStreaming(false)
    }

    if (full.trim()) {
      persistMessage.mutate({ role: 'assistant', content: full })
    }
  }

  function runChat(history: ChatEntry[]) {
    const payloadMessages = history
      .filter((m): m is Extract<ChatEntry, { role: 'user' | 'assistant' }> =>
        m.role === 'user' || m.role === 'assistant',
      )
      .map(({ role, content }) => ({ role, content }))
    return streamAssistantReply(payloadMessages)
  }

  // Quand un import se termine, l'IA explique brièvement le résultat dans le
  // chat — sans que l'instruction envoyée au modèle apparaisse comme un message
  // utilisateur (seule sa réponse est visible).
  async function onJobCompleted(job: BulkImport) {
    try {
      const { rows } = await api.get<{ import: BulkImport; rows: { classeRisque: string }[] }>(
        `/api/imports/${job.id}/results`,
      )
      const counts = rows.reduce<Record<string, number>>((acc, r) => {
        acc[r.classeRisque] = (acc[r.classeRisque] ?? 0) + 1
        return acc
      }, {})
      const summaryPrompt =
        `Le scoring du fichier "${job.fichierOriginal}" est terminé : ${job.nbSucces} dossier(s) ` +
        `scoré(s) avec succès sur ${job.nbLignesTotal} (${job.nbErreurs} erreur(s)). ` +
        `Répartition : ${counts.good ?? 0} Good, ${counts.standard ?? 0} Standard, ${counts.poor ?? 0} Poor. ` +
        `En tant qu'assistant ScoreLens, explique très brièvement ce résultat à l'agent de crédit ` +
        `(2-3 phrases, en français) et signale s'il y a des dossiers à réviser en priorité.`
      await streamAssistantReply([{ role: 'user', content: summaryPrompt }])
    } catch {
      // Le résumé automatique est un plus, pas un flux critique — on n'affiche
      // pas d'erreur si l'appel échoue, l'agent peut toujours voir les résultats.
    }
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

    const userMessage: ChatEntry = {
      role: 'user',
      content: prompt || '(sans commentaire)',
      ...(file ? { file: file.name } : {}),
    }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    persistMessage.mutate({ role: 'user', content: userMessage.content, file: file?.name })

    if (file) {
      importMutation.mutate({ file, prompt })
    }
    if (prompt.trim()) {
      void runChat(nextMessages)
    }

    setFile(null)
    setPrompt('')
  }

  const lastMessage = messages[messages.length - 1]
  const showThinking =
    streaming && lastMessage?.role === 'assistant' && lastMessage.content === ''

  return (
    <div className={cn('flex flex-col', embedded ? 'h-full' : 'h-[calc(100svh-3rem-3rem)]')}>
      {!embedded && (
        <PageHeader
          title="Import CSV"
          description="Déposez un fichier, décrivez ce que vous voulez analyser. Le scoring tourne en arrière-plan."
        />
      )}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-6">
          {messages.map((m, i) =>
            m.role === 'job' ? (
              <JobBubble
                key={i}
                jobId={m.jobId}
                fileName={m.fileName}
                projectId={projectId}
                navigate={navigate}
                onCompleted={onJobCompleted}
              />
            ) : m.role === 'assistant' && m.content === '' ? null : (
              <MessageBubble key={i} message={m} />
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
            <Textarea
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
                disabled={importMutation.isPending || streaming || (!file && !prompt.trim())}
                className="ml-auto size-8 rounded-lg"
                aria-label="Envoyer"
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
    </div>
  )
}

/** Avatar carré de l'assistant — dégradé vert, initiale S (look Claude). */
function AiAvatar() {
  return (
    <div className="from-primary to-primary/80 mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-gradient-to-br text-[11px] font-bold text-white">
      S
    </div>
  )
}

/** Concatène un fragment streamé à la dernière bulle assistant (immuablement). */
function appendToLastAssistant(
  setMessages: React.Dispatch<React.SetStateAction<ChatEntry[]>>,
  delta: string,
) {
  setMessages((prev) => {
    const copy = prev.slice()
    const i = copy.length - 1
    const last = copy[i]
    if (last && last.role === 'assistant') {
      copy[i] = { role: 'assistant', content: last.content + delta }
    }
    return copy
  })
}

/** Réponse IA à gauche (texte plat, sans bulle) · message utilisateur à droite
 * (bulle teintée, avatar à droite) — disposition de chat classique demandée. */
function MessageBubble({ message }: { message: Extract<ChatEntry, { role: 'user' | 'assistant' }> }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end gap-3">
        <div className="flex max-w-[80%] min-w-0 flex-col items-end">
          <div className="text-muted-foreground mb-1 text-xs font-semibold">Vous</div>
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
        <div className="text-foreground whitespace-pre-wrap text-sm leading-relaxed">{message.content}</div>
      </div>
    </div>
  )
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
              onClick={() => navigate(`/app/projects/${projectId}/results/${jobId}?type=import`)}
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

  steps.push({ label: 'Lecture et regroupement par client', state: 'done' })

  if (job.statut === 'en_cours') {
    const done = job.nbSucces + job.nbErreurs
    const total = job.nbLignesTotal || '?'
    steps.push({ label: `Scoring en cours — ${done}/${total} clients traités`, state: 'active' })
    return steps
  }

  if (job.statut === 'erreur') {
    steps.push({ label: 'Erreur pendant le traitement', state: 'error' })
    return steps
  }

  // termine
  steps.push({
    label: `Terminé — ${job.nbSucces} succès, ${job.nbErreurs} erreurs sur ${job.nbLignesTotal} clients`,
    state: 'done',
  })
  return steps
}
