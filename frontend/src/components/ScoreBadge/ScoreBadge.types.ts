export type ClasseRisque = 'good' | 'standard' | 'poor'

export interface ScoreBadgeProps {
  classeRisque: ClasseRisque
  size?: 'sm' | 'md'
}
