export interface ClientDrawerProps {
  applicationId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Clés TanStack Query à invalider après un re-scoring réussi, pour que la
   * sidebar (graphiques + table) reflète immédiatement le nouveau score. */
  invalidateKeys: unknown[][]
}
