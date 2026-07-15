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

export type CreditMix = 'Bad' | 'Standard' | 'Good'
export type PaymentOfMinAmount = 'No' | 'Yes'
export type PaymentBehaviour =
  | 'High_spent_Large_value_payments'
  | 'High_spent_Medium_value_payments'
  | 'High_spent_Small_value_payments'
  | 'Low_spent_Large_value_payments'
  | 'Low_spent_Medium_value_payments'
  | 'Low_spent_Small_value_payments'
export type Month =
  | 'January' | 'February' | 'March' | 'April' | 'May' | 'June'
  | 'July' | 'August' | 'September' | 'October' | 'November' | 'December'

/** Un mois d'historique client — miroir de MonthlySnapshot (backend/app/schemas/scoring_v2.py).
 * Tous les champs sont optionnels sauf `month`. ⚠️ Champs volontairement en snake_case : ce
 * schéma backend n'a pas d'alias camelCase (il sert aussi au parsing des colonnes CSV brutes,
 * ne pas y toucher sans validation — CLAUDE.md #3, prétraitement du modèle). */
export interface MonthlySnapshot {
  month: Month
  age?: number | null
  annual_income?: number | null
  monthly_inhand_salary?: number | null
  outstanding_debt?: number | null
  credit_utilization_ratio?: number | null
  delay_from_due_date?: number | null
  num_of_delayed_payment?: number | null
  credit_history_months?: number | null
  interest_rate?: number | null
  num_credit_inquiries?: number | null
  num_bank_accounts?: number | null
  num_credit_card?: number | null
  num_of_loan?: number | null
  total_emi_per_month?: number | null
  monthly_balance?: number | null
  changed_credit_limit?: number | null
  credit_mix?: CreditMix | null
  payment_of_min_amount?: PaymentOfMinAmount | null
  payment_behaviour?: PaymentBehaviour | null
  occupation?: string | null
  type_of_loan?: string | null
}

/** Détail complet d'un client — historique mensuel inclus, utilisé par le drawer d'édition. */
export interface ClientDetail {
  id: string
  nom: string
  referenceExterne: string | null
  historiqueMensuel: MonthlySnapshot[]
}

export interface ApplicationDetail extends Application {
  score: Score | null
  client: ClientDetail | null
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
  /** Total de dossiers du fichier avant découpe par directive (null si non renseigné). */
  nbLignesFichier: number | null
  nbSucces: number
  nbErreurs: number
  erreursDetail: Record<string, unknown>[] | null
  createdAt: string
  /** Directive de scoring parsée du prompt — présente seulement dans la réponse de création. */
  rowLimit?: number | null
  rowOffset?: number | null
  sampleSize?: number | null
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
