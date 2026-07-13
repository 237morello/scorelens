import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { api, ApiError } from '@/lib/api'

import { ChatPanel } from './ChatPanel'
import { ChatToggleButton } from './ChatToggleButton'
import type { ChatMessage, ChatResponsePayload } from './ChatAssistant.types'

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content: 'Bonjour ! Je suis l’assistant ScoreLens. Comment puis-je vous aider ?',
  createdAt: new Date(0).toISOString(),
}

interface ChatAssistantProps {
  children: ReactNode
}

export function ChatAssistant({ children }: ChatAssistantProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE])
  const [input, setInput] = useState('')

  const mutation = useMutation({
    mutationFn: (history: ChatMessage[]) =>
      api.post<ChatResponsePayload>('/api/chat', {
        messages: history.map(({ role, content }) => ({ role, content })),
      }),
  })

  function handleSubmit() {
    const trimmed = input.trim()
    if (!trimmed || mutation.isPending) return

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setInput('')

    mutation.mutate(nextMessages, {
      onSuccess: (data) => {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: data.reply,
            createdAt: new Date().toISOString(),
          },
        ])
      },
      onError: (error) => {
        toast.error(error instanceof ApiError ? error.message : "L'assistant est indisponible")
      },
    })
  }

  return (
    <>
      <ResizablePanelGroup orientation="horizontal" className="h-svh w-full flex-1">
        <ResizablePanel id="app-content" minSize={30} className="h-full overflow-y-auto">
          {children}
        </ResizablePanel>
        {isOpen && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel id="chat-panel" defaultSize={360} minSize={320} maxSize={600}>
              <ChatPanel
                onClose={() => setIsOpen(false)}
                messages={messages}
                input={input}
                onInputChange={setInput}
                onSubmit={handleSubmit}
                isLoading={mutation.isPending}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
      {!isOpen && <ChatToggleButton onClick={() => setIsOpen(true)} />}
    </>
  )
}
