import type { ClasseRisque } from '@/components/ScoreBadge'

/** Une ligne de résultat scoré — partagée entre la vue Résultats et les panneaux. */
export interface ResultRow {
  id: string
  clientNom: string
  referenceExterne?: string | null
  classeRisque: ClasseRisque
  probaGood: number
  probaStandard: number
  probaPoor: number
  recommandation: string
}

export interface ResultsPanelsProps {
  rows: ResultRow[]
  /** Clés TanStack Query à invalider quand un dossier est modifié+re-scoré
   * depuis le drawer (ouvert au clic sur une ligne) — permet à la vue
   * appelante (sidebar résultats) de rafraîchir graphiques + table. */
  invalidateKeys?: unknown[][]
}

/** Filtre actif sur la table — 'tous' ou une classe de risque précise. */
export type RiskFilter = 'tous' | ClasseRisque
