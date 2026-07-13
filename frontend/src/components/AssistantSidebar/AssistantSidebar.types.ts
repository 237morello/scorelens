export interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface AssistantSidebarProps {
  title?: string
}

// Liste alignée sur celle acceptée par le backend (Cerebras — voir backend/app/schemas/chat.py).
export const AVAILABLE_MODELS = [
  { value: 'gpt-oss-120b', label: 'gpt-oss-120b' },
  { value: 'gemma-4-31b', label: 'gemma-4-31b' },
  { value: 'zai-glm-4.7', label: 'zai-glm-4.7' },
] as const

export type AssistantModel = (typeof AVAILABLE_MODELS)[number]['value']
