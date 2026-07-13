# Backlog Produit — Dashboard IA ScoreLens (Workspace de scoring conversationnel)

> Document de cadrage produit pour l'interface « workspace IA ».
> Source de vérité fonctionnelle. Toute story terminée doit respecter la **Definition of Done** (§9).
> Rédigé en s'appuyant sur le scaffold existant (`frontend/src/components/*`, `pages/projects/*`, `backend/app/services/chat_service.py`).

---

## 1. Vision produit

> Offrir à l'agent de crédit un **espace de travail conversationnel** — pas un simple chat — où il dépose des fichiers CSV clients, dialogue avec l'IA pour comprendre et scorer les dossiers, voit les résultats se matérialiser en **graphiques** et en **table exploitable** en temps réel, le tout dans une expérience du niveau de Claude Code : streaming, actions traçables, léger et pro, en clair comme en sombre.

**Utilisateur cible :** `AGENT_CREDIT` et `ANALYSTE` (voir enum `Role`, schema.prisma).
**Contrainte produit :** produit B2B réel, traçabilité obligatoire (`AuditLog`), stack figée (voir `CLAUDE.md`).

---

## 2. Layout cible (architecture de l'information)

Interprétation des 3 « sidebars » décrites → **3 panneaux autour de la zone centrale**. Le positionnement gauche/droite est une décision de design (à valider) ; la proposition ci-dessous suit les conventions Claude/Claude Code.

> ✅ **Référence de design validée** : l'app **Claude Code** elle-même sert de modèle (« comme Claude Code », « les mêmes couleurs que Claude »). Elle confirme le layout ci-dessous — rail historique à gauche (« Récents »), conversation au centre, panneaux à droite (équivalents des Terminaux / « Tâches en arrière-plan »).

```
┌────────────┬──────────────────────────────────┬─────────────────────┐
│ RAIL 1     │        ZONE CENTRALE (chat IA)     │   PANNEAUX RÉSULTATS │
│ Historique │                                    │   (session active)   │
│            │  ┌──────────────────────────────┐  │  ┌───────────────┐  │
│ • Session  │  │ messages (streaming, markdown,│  │  │ PANNEAU 1      │  │
│   active   │  │ blocs outils, cartes CSV,     │  │  │ Graphes: barres│  │
│ • Sessions │  │ scores inline)                │  │  │ + nuage points │  │
│   passées  │  │                              │  │  │ (1 pt=1 client │  │
│  (supprim.)│  └──────────────────────────────┘  │  │  lié à target) │  │
│            │  ┌──────────────────────────────┐  │  ├───────────────┤  │
│ [+ Nouv.]  │  │ prompt-input + upload CSV +   │  │  │ PANNEAU 2      │  │
│ [thème]    │  │ sélecteur modèle             │  │  │ Table moderne  │  │
│            │  │                              │  │  │ 10 lignes,     │  │
│            │  │                              │  │  │ filtre/prev-next│  │
└────────────┴──────────────────────────────────┴─────────────────────┘
    RAIL 1                  CENTRE                      PANNEAUX 1+2
 ProjectsSidebar         ChatAssistant              AssistantSidebar
```

- **Rail 1 — Historique** : liste des sessions/conversations, création, suppression. Repli en mode icônes (mobile/étroit). → `ProjectsSidebar` + `AppSidebar`.
- **Zone centrale — Chat IA avancé** : cœur du produit. → `ChatAssistant` / `ChatPanel`.
- **Panneaux Résultats — 2 panneaux distincts** (empilés, redimensionnables), contextualisés à la **session active** :
  - **Panneau 1 — Graphiques** : diagramme en **barres** (répartition des classes de risque) + **nuage de points où 1 point = 1 client, positionné par rapport à la target** (score/classe). → `AssistantSidebar` + `Recharts`.
  - **Panneau 2 — Table moderne** : table paginée 10 lignes, filtrable/recherchable. → `AssistantSidebar` + `components/ui/table`.

---

## 3. Charte graphique & Design System (Épic transverse)

Objectif : « master class » pro, look Claude, clair **et** sombre.

**Principes** (observés sur la référence Claude Code)
- Surfaces **neutres chaudes** : fond crème/off-white en clair, quasi-noir chaud en sombre. Texte anthracite, pas de noir pur.
- **Densité aérée** : listes de sessions compactes mais respirantes, séparateurs fins plutôt que cartes lourdes, coins arrondis discrets, ombres quasi absentes.
- **Accent « vert innovant »** comme couleur primaire d'action (CTA, focus ring, session active, additions) ; **liens en teal**. Contraste AA garanti sur les deux thèmes.
- Rail latéral légèrement contrasté par rapport à la zone centrale (comme le rail « Récents » de la référence).
- Sémantique risque cohérente avec `ScoreBadge` : `good` / `standard` / `poor` (le vert d'accent ≠ le vert « good » — définir 2 verts distincts pour éviter la confusion sémantique).

**Tokens à définir** (`frontend/src/index.css`, variables CSS déjà en place via `ThemeToggle`) — valeurs indicatives à figer en design review :

| Rôle | Clair | Sombre |
|---|---|---|
| `--background` | crème chaud (#F7F6F2) | noir chaud (#1A1A18) |
| `--foreground` | anthracite | crème |
| `--primary` (vert innovant) | vert saturé AA | vert clair AA |
| `--accent` / focus ring | dérivé du primary | dérivé du primary |
| `--risk-good` | vert sémantique | vert sémantique clair |
| `--risk-standard` | ambre | ambre clair |
| `--risk-poor` | rouge/terracotta | rouge clair |

> Décision ouverte : le vert primaire s'écarte de l'orange terracotta de la marque Claude. On assume ce choix car explicitement demandé (« vert innovant »). À valider en revue design.

---

## 4. Épics

| # | Épic | Objectif | Priorité |
|---|---|---|---|
| E1 | **Design System & thème** | Tokens, light/dark, primitives Shadcn cohérentes | Must |
| E2 | **Shell applicatif 3 panneaux** | Layout responsive redimensionnable | Must |
| E3 | **Historique des sessions** | Lister / créer / supprimer / reprendre | Must |
| E4 | **Zone de chat IA avancée** | Streaming, markdown, upload CSV, actions | Must |
| E5 | **Ingestion & compréhension CSV** | Parsing, aperçu, mapping colonnes, scoring | Must |
| E6 | **Panneau 1 — Graphiques** | Barres + nuage de points (1 pt = 1 client / target) | Should |
| E7 | **Panneau 2 — Table moderne** | Table 10 lignes, filtre/recherche/pagination | Must |
| E8 | **Traçabilité & persistance** | AuditLog, persistance sessions/messages | Must |
| E9 | **Qualité, accessibilité, tests** | A11y, tests services mockés, perf low-spec | Must |

---

## 5. User Stories détaillées

> Format : `US-x — En tant que <rôle>, je veux <action> afin de <valeur>.`
> `CA` = Critères d'acceptation. `SP` = story points (échelle Fibonacci). `P` = priorité MoSCoW.

### E1 — Design System & thème

**US-1.1 — Tokens de couleur clair/sombre** · P: Must · SP: 3
CA :
- Variables CSS `--background/--foreground/--primary/--muted/--border/--ring` + tokens risque définies pour les 2 thèmes dans `index.css`.
- `ThemeToggle` bascule sans flash (FOUC), préférence persistée (localStorage) + respect `prefers-color-scheme` au premier chargement.
- Contraste texte/fond et primary/fond ≥ AA (4.5:1 texte, 3:1 UI).

**US-1.2 — Primitives Shadcn harmonisées** · P: Must · SP: 2
CA :
- `button`, `input`, `card`, `badge`, `dialog`, `dropdown-menu`, `tabs`, `table`, `scroll-area` alignés sur les tokens (focus ring vert, radius unifié).
- `ScoreBadge` et `ScoreProbabilityBar` utilisent les tokens risque, pas de couleurs en dur.

**US-1.3 — Convention composant respectée** · P: Must · SP: 1
CA : chaque nouveau composant partagé = dossier `Nom/` avec `Nom.tsx` + `Nom.types.ts` + `index.ts` (règle CLAUDE.md §5).

### E2 — Shell applicatif 3 panneaux

**US-2.1 — Layout 3 zones redimensionnable** · P: Must · SP: 5
CA :
- Rail historique + zone centrale + panneau résultats via `components/ui/resizable`.
- Largeurs redimensionnables par l'utilisateur, bornes min/max, persistées.
- Le chat central reste toujours la zone dominante.

**US-2.2 — Responsive / repli** · P: Must · SP: 3
CA :
- < `md` : rail et panneau résultats deviennent des `Sheet` (drawers) déclenchés par boutons ; le chat occupe 100 %.
- `use-mobile` pilote le comportement. Aucune scroll horizontale du body.

**US-2.3 — Panneaux repliables** · P: Should · SP: 2
CA : rail réductible en barre d'icônes ; panneau résultats masquable ; état persisté.

### E3 — Historique des sessions

**US-3.1 — Lister les sessions** · P: Must · SP: 3
CA :
- Le rail liste les sessions de l'utilisateur (les plus récentes en haut), titre auto-généré depuis le 1er message.
- Session active mise en évidence (accent vert).
- **Règle rétention** (issue de la discussion en cours) : afficher les **3 dernières**, le reste **archivé** et repliable sous un séparateur « Archivées ».

**US-3.2 — Créer une nouvelle session** · P: Must · SP: 2
CA : bouton « + Nouvelle session » ; ouvre un chat vierge ; devient la session active ; persistée dès le 1er message.

**US-3.3 — Supprimer une session** · P: Must · SP: 3
CA :
- Action suppression par session (menu `dropdown-menu`) avec **confirmation** (`alert-dialog`).
- Suppression logique côté DB, retrait immédiat de la liste (optimistic update TanStack Query + rollback si erreur).
- Écrit une entrée `AuditLog` (action `DELETE_SESSION`).

**US-3.4 — Reprendre une session** · P: Must · SP: 3
CA : clic sur une session recharge messages + état du panneau résultats (graphes + table) correspondant à cette session.

### E4 — Zone de chat IA avancée (cœur produit — « comme Claude Code »)

**US-4.1 — Envoi & réponse en streaming** · P: Must · SP: 5
CA :
- `prompt-input` multi-lignes, `Entrée` envoie / `Maj+Entrée` nouvelle ligne, auto-resize.
- Réponse **streamée token par token** (SSE) via `chat_service.py` (Cerebras). Indicateur « en train d'écrire ».
- Bouton **Stop** interrompt le stream ; le partiel reste affiché.
- Historique borné (`ChatRequest` max 50 messages) — troncature/résumé au-delà.

**US-4.2 — Rendu riche des messages** · P: Must · SP: 5
CA :
- Markdown : titres, listes, **tableaux**, blocs de code avec coloration + bouton copier.
- Rendu sûr (sanitize, pas d'HTML arbitraire injecté).
- Distinction visuelle claire user / assistant (esprit Claude, pas de bulles criardes).

**US-4.3 — Sélecteur de modèle** · P: Should · SP: 2
CA : `select` listant les modèles autorisés (`AllowedModel` : `gpt-oss-120b`, `gemma-4-31b`, `zai-glm-4.7`) ; choix envoyé dans `ChatRequest.model` ; défaut sensé.

**US-4.4 — Actions sur messages** · P: Should · SP: 3
CA : par message assistant → copier, régénérer, (optionnel) éditer le dernier prompt utilisateur et relancer.

**US-4.5 — États vides & erreurs** · P: Must · SP: 2
CA :
- État vide accueillant (`EmptyState`) avec 2-3 suggestions de prompts métier (« Score ce fichier », « Explique les dossiers à risque »).
- Erreur réseau/API → message inline non bloquant + bouton réessayer ; jamais de crash blanc.

**US-4.6 — Blocs « outil / action » type Claude Code** · P: Should · SP: 5
CA :
- Quand l'IA déclenche une action (parser CSV, scorer, générer un graphe), un **bloc d'action pliable** s'affiche dans le fil (titre, statut en cours/terminé/erreur, résultat résumé).
- Les résultats de ces actions alimentent le panneau Résultats (§E6/E7). Traçabilité `AuditLog` pour tout scoring déclenché.

### E5 — Ingestion & compréhension CSV

**US-5.1 — Upload de fichier dans le chat** · P: Must · SP: 5
CA :
- Glisser-déposer **et** bouton trombone dans `prompt-input`. Formats : `.csv`, `.xlsx`.
- Validation taille/type côté client ; barre de progression ; **confirmation explicite avant upload** (nom, taille).
- Le fichier apparaît comme **carte-pièce-jointe** dans le message.

**US-5.2 — Aperçu & mapping colonnes** · P: Must · SP: 5
CA :
- Après upload : aperçu des N premières lignes + colonnes détectées.
- **Mapping** des colonnes CSV → features attendues par le modèle XGBoost. ⚠️ Dépend du **format exact des features** (ordre/encodage) — bloquant, voir §11.
- Signalement des colonnes manquantes/ambiguës avant tout scoring.

**US-5.3 — Scoring par lot depuis le chat** · P: Must · SP: 8
CA :
- Déclenche le flux d'import en masse (`BulkImport`, `BackgroundTasks`) ; suivi de progression **Supabase Realtime** (pas de polling).
- **Scoring + seuils de décision déjà gérés par le modèle en place** (`scoring_service_v21`, `ml/ordinal_pipeline.py`) — on **consomme** son output, on ne recode ni le prétraitement ni les seuils (CLAUDE.md §3).
- Chaque score persisté (`Score`, `Explanation`) + `AuditLog`. Résultats poussés vers les panneaux Graphiques/Table.

**US-5.4 — Explications FR par dossier** · P: Should · SP: 3
CA : sur demande, l'IA restitue l'explication FR (`explanation_service`) et les facteurs SHAP clés d'un dossier ; appels externes mockables en test.

### E6 — Panneau 1 · Graphiques

**US-6.1 — Diagramme en barres des classes de risque** · P: Should · SP: 3
CA : Recharts — barres `good/standard/poor` de la session active, couleurs sémantiques, tooltip FR, mise à jour temps réel quand de nouveaux scores arrivent.

**US-6.2 — Nuage de points clients ↔ target** · P: Should · SP: 5
CA :
- Scatter Recharts où **chaque point = 1 client** de la session, positionné selon la **target** (ex. proba de défaut / classe en Y, une feature clé ou l'index en X).
- Couleur du point = classe de risque (`good/standard/poor`).
- Survol → tooltip client (référence, nom, proba). **Clic sur un point → sélectionne/filtre la ligne correspondante dans la table (§E7)** et ouvre le détail.
- Performant pour ≥ quelques centaines de points (low-spec).

**US-6.3 — États vides / chargement** · P: Must · SP: 2
CA : skeletons pendant calcul ; état vide clair « Aucun résultat pour cette session ».

### E7 — Panneau 2 · Table moderne

**US-7.1 — Table 10 lignes paginée** · P: Must · SP: 5
CA :
- `components/ui/table`, style **moderne** (en-têtes sticky, lignes zébrées discrètes, hover accent, densité confortable), **10 lignes/page**, colonnes : référence, nom, classe (`ScoreBadge`), proba, recommandation, statut.
- Pagination **Précédent / Suivant** + indicateur « page X / Y ». Pagination **serveur** (ne pas tout charger).

**US-7.2 — Recherche** · P: Must · SP: 3
CA : champ recherche (nom / référence) **débouncé** ; réinitialise à la page 1 ; état vide « Aucun résultat ».

**US-7.3 — Filtres** · P: Must · SP: 3
CA : filtres par classe de risque, recommandation, statut ; combinables ; badges de filtres actifs + « effacer ».

**US-7.4 — Ligne → détail** · P: Should · SP: 3
CA : clic sur une ligne ouvre le détail du score (`ScoreDetail` / `dialog`) : probabilités, explication FR, facteurs SHAP.

**US-7.5 — Export** · P: Could · SP: 2
CA : export CSV du résultat filtré courant (confirmation avant téléchargement).

### E8 — Traçabilité & persistance

**US-8.1 — Persistance sessions & messages** · P: Must · SP: 5
CA :
- Modèles Prisma pour session de chat + messages (migration Prisma, jamais de modif manuelle Supabase — CLAUDE.md §2). `institutionId` présent.
- Chargement paresseux de l'historique des messages à la reprise.

**US-8.2 — AuditLog systématique** · P: Must · SP: 3
CA : toute création/modif de `CreditApplication`/`Score`, changement de statut, suppression de session → entrée `AuditLog` (`donneesAvant`/`donneesApres`). Non négociable (CLAUDE.md §1).

**US-8.3 — Schémas Pydantic dédiés** · P: Must · SP: 2
CA : chaque route in/out a un schéma Pydantic (jamais de dict brut — CLAUDE.md §4).

### E9 — Qualité, accessibilité, tests

**US-9.1 — Accessibilité** · P: Must · SP: 3
CA : navigation clavier complète (chat, table, dialogs), focus visible (ring vert), rôles ARIA, contraste AA clair/sombre, `Échap` ferme dialogs/sheets.

**US-9.2 — Tests services backend** · P: Must · SP: 3
CA : `scoring_service`, `explanation_service`, `audit_service`, `chat_service` testés unitairement, **appels externes (Cerebras/Ollama) mockés** (CLAUDE.md §8).

**US-9.3 — Perf environnement low-spec** · P: Must · SP: 3
CA : listes/table virtualisées si besoin, pas de re-render inutile, bundle raisonnable, **aucun nouveau package sans validation** (CLAUDE.md §6).

---

## 6. Cartographie stories → scaffold existant

| Story | Fichiers/composants concernés |
|---|---|
| E2, E3 | `components/ProjectsSidebar`, `AppSidebar`, `routes/AppLayout.tsx`, `ui/resizable`, `ui/sidebar`, `ui/sheet` |
| E4 | `components/ChatAssistant/*` (`ChatPanel`, `ChatToggleButton`), `ui/prompt-input`, `backend/app/services/chat_service.py`, `schemas/chat.py`, `api/routes/chat.py` |
| E5 | `pages/projects/ImportChat.tsx`, `api/routes/imports.py`, `services/scoring_service_v21.py`, `ml/ordinal_pipeline.py` |
| E6 | `components/AssistantSidebar`, `pages/projects/ResultsView.tsx`, Recharts |
| E7 | `components/AssistantSidebar`, `ui/table`, `ScoreBadge`, `ScoreProbabilityBar`, `pages/scores/ScoreDetail.tsx` |
| E8 | `prisma/schema.prisma`, `services/audit_service.py`, `schemas/*` |
| E1, E9 | `index.css`, `components/ui/*`, `ThemeToggle`, `tests/*` |

---

## 7. Découpage en incréments (proposition)

**Release 1 — Squelette utilisable (MVP conversationnel)**
E1 (1.1, 1.2), E2 (2.1, 2.2), E3 (3.1, 3.2, 3.3), E4 (4.1, 4.2, 4.5), E7 (7.1, 7.2), E8 (8.1, 8.2).
→ On peut discuter avec l'IA, gérer l'historique, voir une table de résultats. Thème clair/sombre. Traçable.

**Release 2 — Cœur métier CSV + scoring**
E4 (4.6), E5 (5.1, 5.2, 5.3), E7 (7.3, 7.4), E6 (6.1, 6.3).
→ Upload CSV, scoring par lot en temps réel, graphes et filtres.

**Release 3 — Finitions pro**
E3 (3.4), E4 (4.3, 4.4), E5 (5.4), E6 (6.2), E7 (7.5), E2 (2.3), E9 (9.1, 9.3).
→ Reprise de session, sélecteur modèle, explications SHAP, export, a11y, polish.

---

## 8. Priorisation synthétique (MoSCoW)

- **Must** : E1.1-1.3, E2.1-2.2, E3.1-3.4, E4.1-4.2, E4.5, E5.1-5.3, E7.1-7.3, E8.1-8.3, E9.1-9.3
- **Should** : E2.3, E4.3-4.4, E4.6, E5.4, E6.1-6.3, E7.4
- **Could** : E7.5
- **Won't (cette itération)** : multi-tenant actif, collaboration multi-utilisateurs sur une session, mobile natif

---

## 9. Definition of Done (transverse)

Une story est « done » si :
1. Labels UI en **français**, code/commits en **anglais** (CLAUDE.md §7).
2. Fonctionne en **clair et sombre**, responsive, sans scroll horizontale du body.
3. **Accessible** au clavier, focus visible, contraste AA.
4. Schémas **Pydantic** en entrée/sortie ; toute action métier écrit un **AuditLog**.
5. Toute modif DB via **migration Prisma** (schema.prisma = source unique).
6. Prétraitement ML **inchangé** (ou validé explicitement).
7. Tests présents (services backend avec externes mockés) et verts.
8. **Aucun nouveau package** non validé.
9. Branche `feature/...`, commits atomiques `feat:/fix:/refactor:`.

---

## 10. Métriques de succès (proposées)

- Temps « upload CSV → premiers scores visibles » < 5 s pour 100 lignes.
- 0 action métier sans entrée `AuditLog` (audit automatisé en test).
- Streaming perçu < 500 ms au premier token.
- 100 % des écrans validés AA clair/sombre.

---

## 11. Questions ouvertes / dépendances (à trancher avant dev)

1. **Format exact des features XGBoost / mapping CSV** — pour E5.2. Le modèle et son pipeline (`scoring_service_v21`, `ml/ordinal_pipeline.py`, `metrics_v2_1.json`) sont **déjà opérationnels** ; il reste à exposer/figer le contrat de colonnes attendu côté upload CSV.
2. **Seuils de décision** — ✅ **RÉSOLU** : gérés par le modèle existant, on consomme sa sortie (`scoring_service_v21`). Pas de story de configuration.
3. **Positionnement des panneaux** — ✅ **RÉSOLU** : référence = app Claude Code. Historique à gauche, chat au centre, panneaux Graphiques + Table à droite (équivalents Terminaux / Tâches en arrière-plan).
4. **Rétention historique** : règle « 3 dernières conservées, reste archivé » confirmée — définir si « archivé » = masqué ou déplacé en DB.
5. **Persistance des messages de chat** : ajouter les modèles `ChatSession`/`ChatMessage` au schema.prisma (migration à prévoir) — non présents aujourd'hui.
6. **Modèle LLM du chat** : Cerebras (`chat_service.py`) vs Ollama (mentionné dans les fondations) — clarifier la cible pour les explications vs le chat généraliste.
7. **Charte** : valider le « vert innovant » comme primaire (écart avec la marque Claude terracotta).
```
