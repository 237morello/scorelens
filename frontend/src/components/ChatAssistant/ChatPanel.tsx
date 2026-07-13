import { ArrowUp, Plus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { Button } from '@/components/ui/button'
import {
  PromptInput,
  PromptInputAction,
  PromptInputActions,
  PromptInputTextarea,
} from '@/components/ui/prompt-input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import type { ChatMessage } from './ChatAssistant.types'

interface ChatPanelProps {
  onClose: () => void
  messages: ChatMessage[]
  input: string
  onInputChange: (value: string) => void
  onSubmit: () => void
  isLoading: boolean
}

export function ChatPanel({
  onClose,
  messages,
  input,
  onInputChange,
  onSubmit,
  isLoading,
}: ChatPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  return (
    <div className="bg-popover flex h-full flex-col">
      <div className="border-border/60 flex items-start justify-between gap-2 border-b p-4">
        <div>
          <h2 className="font-heading text-foreground text-base font-medium">Assistant ScoreLens</h2>
          <p className="text-muted-foreground text-sm">Posez une question, l'assistant vous répond.</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Fermer l'assistant">
          <X className="size-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1 px-4">
        <div className="flex flex-col gap-3 py-4">
          {messages.map((message) => (
            <div
              key={message.id}
              className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}
            >
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm',
                  message.role === 'user'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-foreground',
                )}
              >
                {message.content}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <Skeleton className="h-9 w-2/3 rounded-2xl" />
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="border-border/60 border-t p-3">
        <PromptInput
          value={input}
          onValueChange={onInputChange}
          onSubmit={onSubmit}
          isLoading={isLoading}
          className="w-full"
        >
          <PromptInputTextarea placeholder="Écrire un message..." />
          <PromptInputActions className="justify-between px-1 pb-1">
            <PromptInputAction tooltip="Joindre un fichier (bientôt disponible)">
              <Button type="button" variant="ghost" size="icon-sm" disabled>
                <Plus className="size-4" />
              </Button>
            </PromptInputAction>
            <PromptInputAction tooltip="Envoyer">
              <Button
                type="button"
                size="icon-sm"
                onClick={onSubmit}
                disabled={isLoading || !input.trim()}
              >
                <ArrowUp className="size-4" />
              </Button>
            </PromptInputAction>
          </PromptInputActions>
        </PromptInput>
      </div>
    </div>
  )
}
