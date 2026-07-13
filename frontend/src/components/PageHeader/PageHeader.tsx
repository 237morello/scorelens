import type { PageHeaderProps } from './PageHeader.types'

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="border-border/60 mb-6 flex flex-wrap items-end justify-between gap-3 border-b pb-4">
      <div className="min-w-0">
        <h1 className="text-foreground text-xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <p className="text-muted-foreground mt-1 text-sm">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
