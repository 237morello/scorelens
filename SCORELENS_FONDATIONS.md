# ScoreLens — Fondations techniques (v2)

> Pivot de stack : Laravel abandonné au profit de Python/React/Supabase — cohérent avec ton stack existant (dashboard Winall Tech) et avec le fait que le modèle ML est déjà en Python. Produit B2B solide, single-tenant en v1, schéma DB tenant-ready pour la suite.

---

## 1. Vue d'ensemble de l'architecture

```
┌───────────────────────┐        ┌──────────────────────────┐        ┌──────────────┐
│  Frontend               │        │  Backend FastAPI            │        │  Supabase       │
│  React + Vite (SPA)     │◄──────►│  (métier + scoring ML        │◄──────►│  (Postgres +     │
│  TypeScript              │  REST  │  fusionnés, un seul service) │ Prisma │  Auth)           │
└───────────────────────┘        └──────────────────────────┘        └──────────────┘
                                          │
                                          ▼
                                  XGBoost (in-process)
                                  + Ollama (explications FR)
```

**Changement clé par rapport à la v1 :** plus de séparation Laravel/Flask. Un seul service FastAPI gère tout — réception des données, logique métier, appel direct au modèle XGBoost (chargé en mémoire, pas d'appel réseau), génération d'explication via Ollama, persistance. Ça simplifie énormément le déploiement et la latence (fini les allers-retours HTTP internes).

L'authentification est déléguée à **Supabase Auth** plutôt que réinventée — cohérent avec ton usage Supabase existant, et évite de gérer soi-même le hashing de mots de passe, la réinitialisation, etc.

---

## 2. Stack technique (choix fixés)

| Couche | Choix | Justification |
|---|---|---|
| Frontend | React 18 + Vite + TypeScript | SPA légère, pas de SSR nécessaire pour un dashboard B2B interne |
| Style | Tailwind CSS + Shadcn/ui | Cohérence avec le dashboard Winall Tech |
| Data fetching | TanStack Query | Cache, retry, invalidation — évite de réinventer la gestion d'état serveur |
| Routing | React Router | Standard pour une SPA Vite |
| Validation formulaires | Zod + React Hook Form | Cohérent avec tes habitudes |
| Graphiques | Recharts | Déjà utilisé sur le dashboard Winall Tech |
| Backend | FastAPI (Python 3.12+) | Async natif, Pydantic v2 pour la validation, écosystème ML natif |
| ORM | Prisma (schema.prisma partagé) + **Prisma Client Python** | Un seul schéma source de vérité, cohérent avec tes autres projets Next.js/Prisma |
| Base de données | Supabase (Postgres) | Déjà maîtrisé, gère aussi l'auth et le realtime |
| Auth | Supabase Auth (JWT vérifié côté FastAPI) | Pas de réinvention, gestion native des sessions/refresh tokens |
| ML | XGBoost chargé en mémoire dans FastAPI | Plus de microservice séparé, latence minimale |
| Explications | Ollama (local, appelé depuis le service FastAPI) | Inchangé par rapport au plan initial |
| Tâches asynchrones (import en masse) | `BackgroundTasks` FastAPI + statut en DB, avec **Supabase Realtime** côté frontend pour suivre la progression | Pas besoin de Redis/Celery pour le volume attendu — reste léger, cohérent avec ta contrainte hardware |
| Gestion de paquets | pnpm (frontend), `uv` ou `pip` + venv (backend) | Rapide et cohérent avec tes habitudes |

---

## 3. Modèle de données (Prisma schema — extrait)

```prisma
// schema.prisma

model Institution {
  id        String   @id @default(uuid())
  nom       String
  type      String   // banque | microfinance | societe_credit
  seuils    Json?    // seuils de décision configurables
  createdAt DateTime @default(now())

  utilisateurs Profile[]
  clients      Client[]
}

// Table "profiles" liée à auth.users (géré par Supabase Auth)
model Profile {
  id            String   @id // = auth.users.id (uuid Supabase)
  institutionId String
  nom           String
  role          Role
  actif         Boolean  @default(true)
  createdAt     DateTime @default(now())

  institution Institution @relation(fields: [institutionId], references: [id])
}

enum Role {
  AGENT_CREDIT
  ANALYSTE
  ADMIN_INSTITUTION
  SUPER_ADMIN
}

model Client {
  id                  String   @id @default(uuid())
  institutionId       String
  referenceExterne    String?
  nom                 String
  revenusMensuels     Float
  chargesMensuelles   Float
  historiquePaiement  Json     // structuré selon les features du modèle XGBoost
  createdAt           DateTime @default(now())

  institution  Institution        @relation(fields: [institutionId], references: [id])
  applications CreditApplication[]
}

model CreditApplication {
  id            String   @id @default(uuid())
  clientId      String
  agentId       String   // = Profile.id
  institutionId String
  source        Source   // FORMULAIRE | IMPORT
  statut        Statut   @default(EN_ATTENTE)
  createdAt     DateTime @default(now())

  client Client  @relation(fields: [clientId], references: [id])
  score  Score?
}

enum Source { FORMULAIRE  IMPORT }
enum Statut { EN_ATTENTE  SCORE  APPROUVE  REJETE  EN_REVISION }

model Score {
  id                  String   @id @default(uuid())
  applicationId       String   @unique
  classeRisque        String   // good | standard | poor
  probaGood           Float
  probaStandard       Float
  probaPoor           Float
  recommandation      String   // approuver | rejeter | revision_manuelle
  modelVersion        String
  createdAt           DateTime @default(now())

  application CreditApplication @relation(fields: [applicationId], references: [id])
  explanation Explanation?
}

model Explanation {
  id           String   @id @default(uuid())
  scoreId      String   @unique
  texteFr      String   @db.Text
  facteursCles Json     // top facteurs SHAP
  createdAt    DateTime @default(now())

  score Score @relation(fields: [scoreId], references: [id])
}

model BulkImport {
  id             String   @id @default(uuid())
  institutionId  String
  uploadedBy     String   // Profile.id
  fichierOriginal String
  statut         String   @default("en_attente") // en_attente | en_cours | termine | erreur
  nbLignesTotal  Int      @default(0)
  nbSucces       Int      @default(0)
  nbErreurs      Int      @default(0)
  erreursDetail  Json?
  createdAt      DateTime @default(now())
}

model AuditLog {
  id            String   @id @default(uuid())
  userId        String
  action        String
  entite        String
  entiteId      String
  donneesAvant  Json?
  donneesApres  Json?
  createdAt     DateTime @default(now())
}
```

*Note :* `institutionId` est présent partout dès la v1 (une seule ligne dans `Institution` pour l'instant) — assurance pas chère pour un futur multi-tenant.

---

## 4. Les deux flux principaux

### Flux A — Dossier individuel (formulaire)
1. Agent remplit le formulaire côté React (`pages/clients/CreateClient.tsx`)
2. Requête `POST /api/applications` vers FastAPI, JWT Supabase dans le header `Authorization`
3. FastAPI valide (Pydantic), crée `Client` + `CreditApplication` via Prisma Client Python
4. `scoring_service.predict(features)` appelle directement le modèle XGBoost en mémoire (pas de réseau)
5. `explanation_service.generate(facteurs_shap)` appelle Ollama en local pour le texte FR
6. Persistance `Score` + `Explanation`, entrée `AuditLog`
7. Réponse renvoyée au frontend avec classe + recommandation + explication

### Flux B — Import en masse (CSV/Excel)
1. Agent upload le fichier (`pages/imports/CreateImport.tsx`)
2. `POST /api/imports` — FastAPI crée un `BulkImport` (statut `en_attente`), lance un `BackgroundTask`
3. Le traitement se fait ligne par ligne (ou par batch avec `pandas`), statut mis à jour en DB au fur et à mesure
4. **Le frontend s'abonne au changement de la ligne `BulkImport` via Supabase Realtime** — pas besoin de polling manuel, la progression s'affiche en direct
5. Une fois terminé, l'agent consulte les résultats (`pages/imports/ImportResults.tsx`) filtrables/exportables

---

## 5. Interface interne ScoringService (plus de contrat HTTP — appel direct en Python)

```python
# app/services/scoring_service.py

class ScoringService:
    def __init__(self, model_path: str):
        self.model = joblib.load(model_path)  # ton pipeline XGBoost déjà calibré

    def predict(self, features: ClientFeatures) -> ScoreResult:
        # ... prétraitement identique à l'entraînement (GroupKFold, etc.)
        # retourne classe_risque, probabilités, facteurs SHAP top-N
        ...
```

Comme tout tourne dans le même process, plus besoin de sérialiser/désérialiser sur le réseau — juste à respecter le même prétraitement que celui utilisé à l'entraînement (features, ordre des colonnes, encodage).

---

## 6. Structure de dossiers

```
scorelens/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── routes/
│   │   │   │   ├── clients.py
│   │   │   │   ├── applications.py
│   │   │   │   ├── scores.py
│   │   │   │   └── imports.py
│   │   │   └── deps.py            ← vérification JWT Supabase, session Prisma
│   │   ├── services/
│   │   │   ├── scoring_service.py
│   │   │   ├── explanation_service.py
│   │   │   └── audit_service.py
│   │   ├── schemas/                ← modèles Pydantic request/response
│   │   ├── ml/
│   │   │   └── model.pkl
│   │   └── core/
│   │       ├── config.py
│   │       └── security.py
│   ├── prisma/
│   │   └── schema.prisma
│   ├── pyproject.toml (ou requirements.txt)
│   └── .env
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Dashboard.tsx
│   │   │   ├── clients/
│   │   │   ├── imports/
│   │   │   └── scores/
│   │   ├── components/
│   │   │   └── ScoreBadge/
│   │   │       ├── ScoreBadge.tsx
│   │   │       ├── ScoreBadge.types.ts
│   │   │       └── index.ts
│   │   ├── lib/
│   │   │   ├── api.ts              ← client fetch vers FastAPI
│   │   │   └── supabase.ts         ← client auth Supabase
│   │   ├── routes/
│   │   └── App.tsx
│   ├── package.json
│   └── vite.config.ts
├── CLAUDE.md
└── SCORELENS_FONDATIONS.md
```

---

## 7. Ce qui n'est pas encore tranché

- Format exact des `features` attendues par le modèle (à verrouiller avec ton pipeline d'entraînement — ordre des colonnes, encodage des catégorielles)
- Seuils de décision (Good/Standard/Poor → recommandation) : fixes ou configurables par institution dès la v1 ?
- Hébergement prévu (VPS unique pour backend+frontend, ou séparés ?)
- Gestion des versions du modèle ML (retraining futur — versionner les artefacts `.pkl` ?)

---

## 8. Prochaines étapes concrètes

1. Créer le repo, structure `backend/` + `frontend/`
2. Backend : `uv init` ou `python -m venv venv`, installer `fastapi`, `uvicorn`, `prisma` (client Python)
3. `npx prisma init` dans `backend/prisma/`, écrire le `schema.prisma` (section 3), `npx prisma migrate dev`
4. `prisma generate --generator client-py` pour générer le client Python
5. Frontend : `pnpm create vite frontend --template react-ts`, installer Tailwind, Shadcn/ui, TanStack Query, Supabase JS client
6. Configurer Supabase Auth (projet Supabase déjà existant ou nouveau — à confirmer)
7. Copier le modèle XGBoost déjà entraîné dans `backend/app/ml/`
