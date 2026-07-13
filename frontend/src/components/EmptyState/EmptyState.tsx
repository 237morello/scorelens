import type { EmptyStateProps } from './EmptyState.types'

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="border-border/70 bg-muted/30 flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-12 text-center">
      <div className="bg-background text-muted-foreground mb-3 grid size-10 place-items-center rounded-md border">
        <Icon className="size-5" aria-hidden />
      </div>
      <h3 className="text-foreground text-base font-medium">{title}</h3>
      {description && (
        <p className="text-muted-foreground mt-1 max-w-md text-sm">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
