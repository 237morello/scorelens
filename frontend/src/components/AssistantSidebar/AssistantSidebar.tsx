import { useMutation } from '@tanstack/react-query'
import {
  ChevronDown,
  Crosshair,
  Diamond,
  Loader2,
  Plus,
  Search,
  Send,
  Settings2,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader } from '@/components/ui/sidebar'
import { Textarea } from '@/components/ui/textarea'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

import type { AssistantMessage, AssistantModel, AssistantSidebarProps } from './AssistantSidebar.types'
import { AVAILABLE_MODELS } from './AssistantSidebar.types'

const WELCOME: AssistantMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Je suis l'assistant ScoreLens. Décrivez ce que vous cherchez à faire — importer un CSV, comprendre un score, ou simplement poser une question sur le modèle.",
  createdAt: new Date(0).toISOString(),
}

export function AssistantSidebar({ title = 'Assistant ScoreLens' }: AssistantSidebarProps) {
  const [messages, setMessages] = useState<AssistantMessage[]>([WELCOME])
  const [input, setInput] = useState('')
  const [model, setModel] = useState<AssistantModel>('gpt-oss-120b')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  const mutation = useMutation({
    mutationFn: (history: AssistantMessage[]) =>
      api.post<{ reply: string; model: string }>('/api/chat', {
        messages: history.map(({ role, content }) => ({ role, content })),
        model,
      }),
  })

  function onSubmit() {
    const trimmed = input.trim()
    if (!trimmed || mutation.isPending) return

    const userMsg: AssistantMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    }
    const next = [...messages, userMsg]
    setMessages(next)
    setInput('')

    mutation.mutate(next, {
      onSuccess: (data) =>
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: data.reply,
            createdAt: new Date().toISOString(),
          },
        ]),
      onError: (error) => {
        toast.error(error instanceof ApiError ? error.message : "L'assistant est indisponible")
      },
    })
  }

  function newThread() {
    setMessages([WELCOME])
    setInput('')
  }

  const currentModelLabel = AVAILABLE_MODELS.find((m) => m.value === model)?.label ?? model

  return (
    <Sidebar side="right" collapsible="none" className="border-l sticky top-0 h-svh shrink-0">
      <SidebarHeader className="border-sidebar-border/40 border-b px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Diamond className="text-primary size-3.5" />
            <button
              type="button"
              className="text-sidebar-foreground hover:bg-sidebar-accent flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm font-medium"
            >
              {title}
              <ChevronDown className="text-sidebar-foreground/50 size-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-0.5">
            <HeaderIconBtn icon={Plus} label="Nouvelle conversation" onClick={newThread} />
            <HeaderIconBtn icon={Settings2} label="Paramètres" />
            <HeaderIconBtn icon={Crosshair} label="Cibler un élément" />
            <HeaderIconBtn icon={X} label="Fermer" />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="min-h-0 flex-1 overflow-hidden p-0">
        {/* Bandeau info style Supabase */}
        <div className="border-sidebar-border/40 mx-3 mt-3 flex shrink-0 gap-2 rounded-md border p-3">
          <div className="bg-primary/15 text-primary grid size-6 shrink-0 place-items-center rounded-md">
            <Sparkles className="size-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sidebar-foreground text-xs font-medium">L'assistant peut vous aider</p>
            <p className="text-sidebar-foreground/60 mt-0.5 text-[11px] leading-snug">
              Il connaît vos données mais pas votre stratégie — soyez précis dans vos demandes.
            </p>
          </div>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4">
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
          {mutation.isPending && (
            <div className="text-sidebar-foreground/60 flex items-center gap-2 text-xs">
              <Loader2 className="size-3 animate-spin" />
              Réflexion…
            </div>
          )}
        </div>
      </SidebarContent>

      <SidebarFooter className="border-sidebar-border/40 gap-2 border-t p-3">
        <div className="border-sidebar-border/60 focus-within:border-sidebar-foreground/30 rounded-lg border transition-colors">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                onSubmit()
              }
            }}
            placeholder="Posez une question de suivi…"
            rows={2}
            className="min-h-0 resize-none border-0 bg-transparent px-3 py-2 text-sm shadow-none focus-visible:ring-0"
          />
          <div className="flex items-center justify-between border-t border-transparent px-2 pb-2">
            <ModelPicker value={model} onChange={setModel} label={currentModelLabel} />
            <button
              type="button"
              onClick={onSubmit}
              disabled={!input.trim() || mutation.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary/90 grid size-7 place-items-center rounded-full transition-colors disabled:opacity-40"
              aria-label="Envoyer"
            >
              <Send className="size-3.5" />
            </button>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

function HeaderIconBtn({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Plus
  label: string
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hover:bg-sidebar-accent text-sidebar-foreground/60 hover:text-sidebar-foreground grid size-7 place-items-center rounded-md transition-colors"
      aria-label={label}
      title={label}
    >
      <Icon className="size-3.5" />
    </button>
  )
}

function ModelPicker({
  value,
  onChange,
  label,
}: {
  value: AssistantModel
  onChange: (v: AssistantModel) => void
  label: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="hover:bg-sidebar-accent text-sidebar-foreground/70 hover:text-sidebar-foreground flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
        >
          <Terminal className="size-3" />
          {label}
          <ChevronDown className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[180px]">
        {AVAILABLE_MODELS.map((m) => (
          <DropdownMenuItem key={m.value} onSelect={() => onChange(m.value)}>
            <span className={cn('flex-1', m.value === value && 'font-medium')}>{m.label}</span>
            {m.value === value && <Search className="size-3 opacity-60" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function MessageBubble({ message }: { message: AssistantMessage }) {
  const isUser = message.role === 'user'
  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="bg-primary/10 text-sidebar-foreground max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-sm">
          {message.content}
        </div>
      </div>
    )
  }
  return (
    <div className="flex gap-2">
      <div className="bg-primary/15 text-primary grid size-6 shrink-0 place-items-center rounded-md">
        <Diamond className="size-3" />
      </div>
      <div className="text-sidebar-foreground min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed">
        {message.content}
      </div>
    </div>
  )
}
