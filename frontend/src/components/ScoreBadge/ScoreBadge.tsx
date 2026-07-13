import { cn } from '@/lib/utils'

import type { ClasseRisque, ScoreBadgeProps } from './ScoreBadge.types'

const LABELS: Record<ClasseRisque, string> = {
  good: 'Bon profil',
  standard: 'Standard',
  poor: 'Risqué',
}

const CLASSES: Record<ClasseRisque, string> = {
  good: 'bg-[color:var(--score-good-bg)] text-[color:var(--score-good-fg)]',
  standard: 'bg-[color:var(--score-standard-bg)] text-[color:var(--score-standard-fg)]',
  poor: 'bg-[color:var(--score-poor-bg)] text-[color:var(--score-poor-fg)]',
}

const DOTS: Record<ClasseRisque, string> = {
  good: 'bg-[color:var(--score-good)]',
  standard: 'bg-[color:var(--score-standard)]',
  poor: 'bg-[color:var(--score-poor)]',
}

export function ScoreBadge({ classeRisque, size = 'md' }: ScoreBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        CLASSES[classeRisque],
      )}
    >
      <span className={cn('size-1.5 rounded-full', DOTS[classeRisque])} aria-hidden />
      {LABELS[classeRisque]}
    </span>
  )
}
