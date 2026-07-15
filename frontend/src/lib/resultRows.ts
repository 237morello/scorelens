import type { ResultRow } from '@/components/ResultsPanels'
import type { ApplicationDetail } from '@/types/api'

/** Normalise un dossier formulaire scoré en ligne de résultat — même forme que
 * les lignes d'un import, pour réutiliser ResultsPanels/ChartBuilder et le
 * contexte mémoire du chat sans dupliquer cette conversion à chaque endroit. */
export function applicationToResultRows(application: ApplicationDetail | undefined): ResultRow[] {
  if (!application?.score) return []
  return [
    {
      id: application.id,
      clientNom: 'Dossier',
      referenceExterne: null,
      classeRisque: application.score.classeRisque,
      probaGood: application.score.probaGood,
      probaStandard: application.score.probaStandard,
      probaPoor: application.score.probaPoor,
      recommandation: application.score.recommandation,
    },
  ]
}
