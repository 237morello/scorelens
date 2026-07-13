import type { ClasseRisque } from '@/components/ScoreBadge'

export type Recommandation = 'approuver' | 'rejeter' | 'revision_manuelle'
export type Statut = 'EN_ATTENTE' | 'SCORE' | 'APPROUVE' | 'REJETE' | 'EN_REVISION'
export type Source = 'FORMULAIRE' | 'IMPORT'

export interface Client {
  id: string
  institutionId: string
  referenceExterne: string | null
  nom: string
  revenusMensuels: number
  chargesMensuelles: number
  createdAt: string
}

export interface Explanation {
  id: string
  texteFr: string
  facteursCles: Record<string, unknown>[]
  createdAt: string
}

export interface Score {
  id: string
  applicationId: string
  classeRisque: ClasseRisque
  probaGood: number
  probaStandard: number
  probaPoor: number
  recommandation: Recommandation
  modelVersion: string
  createdAt: string
  explanation: Explanation | null
}

export interface Application {
  id: string
  clientId: string
  agentId: string
  institutionId: string
  source: Source
  statut: Statut
  createdAt: string
}

export interface ApplicationDetail extends Application {
  score: Score | null
}

export interface BulkImport {
  id: string
  institutionId: string
  uploadedBy: string
  projectId: string | null
  fichierOriginal: string
  prompt: string | null
  statut: 'en_attente' | 'en_cours' | 'termine' | 'erreur'
  nbLignesTotal: number
  nbSucces: number
  nbErreurs: number
  erreursDetail: Record<string, unknown>[] | null
  createdAt: string
}

export interface Project {
  id: string
  institutionId: string
  ownerId: string
  nom: string
  description: string | null
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface ProjectStats {
  nb_applications: number
  nb_imports: number
  nb_scores: number
  last_activity: string | null
}

/** Message de chat persisté pour un projet ("session") — /api/projects/{id}/messages */
export interface ChatMessageRecord {
  id: string
  role: 'user' | 'assistant'
  content: string
  fileName: string | null
  createdAt: string
}

export type ProjectHistoryItem =
  | {
      type: 'application'
      id: string
      createdAt: string
      statut: Statut
      clientNom: string | null
      classeRisque: ClasseRisque | null
    }
  | {
      type: 'import'
      id: string
      createdAt: string
      statut: BulkImport['statut']
      fichierOriginal: string
      nbSucces: number
      nbErreurs: number
    }
