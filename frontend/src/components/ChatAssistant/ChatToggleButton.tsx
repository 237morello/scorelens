import { MessageCircle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface ChatToggleButtonProps {
  onClick: () => void
}

export function ChatToggleButton({ onClick }: ChatToggleButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          onClick={onClick}
          className="fixed right-6 bottom-6 z-50 size-12 rounded-full shadow-lg transition-transform hover:scale-105"
          aria-label="Ouvrir l'assistant ScoreLens"
        >
          <MessageCircle className="size-5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="left">Assistant ScoreLens</TooltipContent>
    </Tooltip>
  )
}
