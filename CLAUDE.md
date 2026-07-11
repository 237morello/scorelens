# CLAUDE.md — ScoreLens

Ce fichier cadre le travail de Claude Code sur ce projet. À placer à la racine du repo.

## Contexte projet
ScoreLens est une application B2B de scoring crédit pour institutions financières camerounaises. Produit destiné à de vrais clients — pas un prototype jetable. Single-tenant en v1 mais le schéma Prisma garde `institutionId` partout pour rester extensible.

Le modèle XGBoost est déjà entraîné et MVP-ready. Il est chargé **en mémoire dans le service FastAPI** — pas de microservice ML séparé, pas d'appel réseau interne pour scorer un client.

## Stack imposée (ne pas dévier sans validation)
- Backend : FastAPI (Python 3.12+), Pydantic v2
- ORM : Prisma (schema.prisma comme source de vérité) + Prisma Client Python généré
- Frontend : React 18 + Vite + TypeScript (SPA, pas de SSR)
- Style : Tailwind CSS + Shadcn/ui
- Data fetching : TanStack Query
- Base de données / Auth : Supabase (Postgres + Supabase Auth, JWT vérifié côté FastAPI)
- Tâches asynchrones : `BackgroundTasks` FastAPI + statut en DB, suivi via **Supabase Realtime** côté frontend (pas de Redis/Celery pour l'instant)
- Gestion de paquets : pnpm (frontend), `uv` ou pip+venv (backend)

## Règles non négociables
1. **Traçabilité** : toute création/modification de `CreditApplication`, `Score`, ou changement de statut doit écrire une entrée dans `AuditLog`. C'est un produit de scoring crédit — la traçabilité n'est pas optionnelle.
2. **Un seul schéma source de vérité** : `backend/prisma/schema.prisma`. Toute modification de la structure DB passe par une migration Prisma (`prisma migrate dev`), jamais de modification manuelle du schéma Supabase par ailleurs.
3. **Prétraitement ML identique à l'entraînement** : `scoring_service.py` doit répliquer exactement le pipeline utilisé pendant l'entraînement (ordre des colonnes, encodage). Ne jamais modifier ce prétraitement sans validation explicite — ça casserait la cohérence des prédictions.
4. **Validation stricte des inputs** : toujours des schémas Pydantic dédiés en entrée/sortie de chaque route, jamais de dict brut.
5. **Convention composants React** : chaque composant partagé dans `frontend/src/components/` a son propre dossier avec `.tsx` + `.types.ts` + `index.ts`.
6. **Pas de nouveau package** sans le proposer d'abord et attendre validation — la stack est volontairement fixée pour rester légère (contrainte hardware low-spec de l'environnement de dev).
7. **Labels UI en français**, code (variables, fonctions, commits) en anglais.
8. **Tests** : chaque service Python (`scoring_service`, `explanation_service`, `audit_service`) doit avoir des tests unitaires avec les appels externes (Ollama) mockés.

## Workflow attendu
- Une branche par fonctionnalité (`feature/...`)
- Commits atomiques, messages clairs en anglais (`feat:`, `fix:`, `refactor:`)
- Avant toute migration Prisma destructive (drop column, etc.), demander confirmation explicite

## Ce que Claude Code doit demander avant d'avancer
- Le format exact des features attendues par le modèle XGBoost (ordre des colonnes, encodage) doit être validé avec le pipeline d'entraînement existant avant de coder `scoring_service.py`
- Les seuils de décision (Good/Standard/Poor → recommandation) : demander si fixes ou configurables par institution
- Le projet Supabase à utiliser (nouveau ou existant) doit être confirmé avant de lancer `prisma migrate`

## Fichier de référence
Voir `SCORELENS_FONDATIONS.md` à la racine pour l'architecture complète, le modèle de données, et les flux applicatifs détaillés.
