import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { api } from '@/lib/api'
import type { ProjectHistoryItem } from '@/types/api'

export interface SessionAnalysis {
  type: 'import' | 'application'
  id: string
  createdAt: string
  label: string
}

/**
 * Liste unique, correctement triée, des analyses TERMINÉES d'une session
 * (imports scorés + dossiers formulaire scorés) — source de vérité partagée
 * par WorkspaceResults, ImportChat et ProjectWorkspace.
 *
 * Corrige deux bugs constatés : (1) chaque composant avait sa propre définition
 * de "dernière analyse" (l'un acceptait un import encore en cours, l'autre non) ;
 * (2) l'ancienne logique cherchait d'abord un import terminé puis, seulement à
 * défaut, un dossier formulaire — même si ce dossier était en réalité plus
 * récent. Ici on filtre simplement le tableau `history`, déjà trié par date
 * réelle côté backend (GET /api/projects/{id}/history), sans reprioriser par type.
 *
 * Expose aussi `importsByFile` / `currentImportFor` : un import réanalysé crée
 * un NOUVEAU BulkImport en base (traçabilité, cf. imports.py) — sans ça, chaque
 * réanalyse d'un même fichier ferait apparaître une tab en double dans la sidebar
 * résultats. Comme `BulkImport` n'a aucun champ de liaison vers un import parent,
 * `fichierOriginal` (nom du fichier) est le seul signal disponible pour regrouper
 * "même fichier, runs successifs" — `analyses` étant déjà trié du plus récent au
 * plus ancien, garder la première occurrence par nom donne directement le run le
 * plus récent de chaque fichier.
 */
export function useSessionAnalyses(projectId: string) {
  const historyQuery = useQuery({
    queryKey: ['project', projectId, 'history'],
    queryFn: () => api.get<ProjectHistoryItem[]>(`/api/projects/${projectId}/history`),
    enabled: !!projectId,
  })

  const analyses = useMemo<SessionAnalysis[]>(() => {
    const history = historyQuery.data ?? []
    return history
      .filter(
        (i) =>
          (i.type === 'import' && i.statut === 'termine') ||
          (i.type === 'application' && i.classeRisque != null),
      )
      .map((i) => ({
        type: i.type,
        id: i.id,
        createdAt: i.createdAt,
        label: i.type === 'import' ? i.fichierOriginal : (i.clientNom ?? 'Dossier'),
      }))
  }, [historyQuery.data])

  const importsByFile = useMemo<SessionAnalysis[]>(() => {
    const seen = new Set<string>()
    const result: SessionAnalysis[] = []
    for (const a of analyses) {
      if (a.type !== 'import' || seen.has(a.label)) continue
      seen.add(a.label)
      result.push(a)
    }
    return result
  }, [analyses])

  // Met à niveau un id d'import potentiellement dépassé (remplacé par une
  // réanalyse plus récente du même fichier) vers l'entrée courante de ce fichier.
  function currentImportFor(importId: string | undefined): SessionAnalysis | null {
    if (!importId) return null
    const raw = analyses.find((a) => a.type === 'import' && a.id === importId)
    if (!raw) return null
    return importsByFile.find((a) => a.label === raw.label) ?? null
  }

  return {
    analyses,
    importsByFile,
    currentImportFor,
    latest: analyses[0] ?? null,
    isLoading: historyQuery.isLoading,
  }
}
