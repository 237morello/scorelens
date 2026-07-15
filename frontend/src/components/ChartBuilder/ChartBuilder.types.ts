import type { ResultRow } from '@/components/ResultsPanels'

/** Dimension d'agrégation (axe catégoriel). */
export type Dimension = 'classe' | 'recommandation'

/** Mesure agrégée (pertinente surtout pour les barres). */
export type Measure = 'count' | 'avgPoor'

/** Type de graphique — les trois demandés. */
export type ChartType = 'bar' | 'scatter' | 'boxplot'

export interface ChartBuilderProps {
  rows: ResultRow[]
}
