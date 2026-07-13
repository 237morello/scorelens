import type { ScoreProbabilityBarProps } from './ScoreProbabilityBar.types'

const percentFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'percent',
  maximumFractionDigits: 1,
})

export function ScoreProbabilityBar({ probaGood, probaStandard, probaPoor }: ScoreProbabilityBarProps) {
  const total = probaGood + probaStandard + probaPoor || 1
  const segments = [
    { key: 'good', label: 'Bon', value: probaGood, color: 'var(--score-good)' },
    { key: 'standard', label: 'Standard', value: probaStandard, color: 'var(--score-standard)' },
    { key: 'poor', label: 'Risqué', value: probaPoor, color: 'var(--score-poor)' },
  ] as const

  return (
    <div>
      <div className="border-border/70 flex h-2 w-full overflow-hidden rounded-full border">
        {segments.map((s) => (
          <div
            key={s.key}
            style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
            aria-label={`${s.label} : ${percentFormatter.format(s.value)}`}
          />
        ))}
      </div>
      <ul className="text-muted-foreground mt-3 grid grid-cols-3 gap-3 text-xs">
        {segments.map((s) => (
          <li key={s.key} className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
            <span className="text-foreground tabular-nums text-sm font-medium">
              {percentFormatter.format(s.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
