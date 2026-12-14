# Spécification Technique Définitive — « BM-360 OS » (Architecture Layer 2 Portable)
**Web App Autonome Local-First (PWA) de Pilotage Ingénieur d'Affaires 360° — Fabriquée avec Google Antigravity, Exécutable Partout Sans Antigravity**

> **Instructions à destination de Google Antigravity :**
> Ce document (`SPEC-BM360-OS-L2.md`) est le cahier des charges définitif du projet. **Ton rôle est celui d'usine de fabrication logicielle** : tu dois concevoir, coder, tester et auditer une **application web statique 100 % autonome côté navigateur (PWA)**. Une fois compilée (`dist/`), l'application doit fonctionner sur n'importe quel PC professionnel verrouillé (Chrome / Edge, zéro droit admin, zéro serveur backend, zéro dépendance à Antigravity) et être partageable à un collègue via une simple URL. Exécute la construction **en 4 lots incrémentaux** (Section 10) avec validation complète avant chaque lot suivant.

---

## 1. Principes Directeurs & Contraintes Non Négociables

1. **Architecture « Layer 2 » Zéro Installation :** L'application se superpose aux outils existants de n'importe quelle ESN (Outlook/Teams, Gmail, LinkedIn, BoondManager, Salesforce, HubSpot) sans jamais nécessiter d'intégration IT ni de droits administrateur. Elle tourne intégralement dans le navigateur.
2. **Portabilité Absolue & Partage Collègues (BYOK) :**
   * **Stockage 100 % local navigateur :** Base SQLite compilée en WebAssembly (`sql.js`) persistée dans `IndexedDB`. Aucune base de données cloud, aucun compte utilisateur.
   * **Coffre Chiffré Portable :** Export/Import en 1 clic d'un fichier unique `bm360-vault.enc` chiffré en **AES-256-GCM** (Web Crypto API, dérivation PBKDF2) par mot de passe utilisateur, pour passer du PC perso au PC pro en 5 secondes.
   * **Partage instantané :** Envoyer l'URL à un collègue initialise dans son navigateur sa propre instance vierge (avec jeu de démo optionnel). Il renseigne sa propre clé API (*Bring Your Own Key*) sans voir tes données ni consommer ton budget.
3. **FinOps IA — Performance Maximale au Moindre Coût (1 à 5 €/mois + Mode 0 €) :**
   * **70 % de l'application = 0 token (100 % déterministe en TypeScript local) :** Pipeline Kanban, Vivier, Simulateur *Talent P&L*, KPIs 360°, Top 6 ROI, Sas d'Approbation 1-Clic, exports `.eml`/PDF/CSV, anonymiseur PII.
   * **Routage IA à deux vitesses :** Modèle *Rapide/Économique* pour l'extraction et le tri ; modèle *Expert* uniquement sur les tâches stratégiques à fort ROI (propales CCTP, stratégie d'acquisition rare, emails VIP).
   * **Fallback « 0 € / Pare-feu strict » :** Chaque bouton IA propose une option *« Copier le prompt anonymisé »* + *« Importer la réponse »* pour fonctionner sans aucune clé API si nécessaire.
4. **Bouclier RSSI & Sas d'Approbation Humaine 1-Clic :**
   * **Anonymiseur local pré-API :** Avant tout appel vers une API IA, un filtre local masque automatiquement les données personnelles (PII) et les noms de clients/projets sous NDA, puis les réinjecte localement au retour.
   * **Zéro envoi autonome :** L'application ne possède aucune capacité d'envoi automatique vers un humain. Toute communication sortante passe par la **Boîte d'Approbation 1-Clic** (édition en direct, export `.eml` pour email, copie presse-papiers + lien direct pour LinkedIn, ou refus motivé).
5. **Multi-Verticales par Cartouches Métiers :** Bascule en 1 clic dans la barre supérieure entre **`IT / Digital / Data / Cloud`** et **`Ingénierie Industrielle`** (Aéro, Auto, Énergie, Pharma, BTP), adaptant barèmes salaires/TJM, décideurs types et règles d'inférence de besoins futurs.

---

## 2. Stack Technique & Arborescence du Projet

### Stack 100 % Front-End Statique (Zéro Backend)
* **Core UI :** React 19 + TypeScript + Vite + Tailwind CSS + Lucide Icons.
* **PWA & Hors-ligne :** `vite-plugin-pwa` (installable comme icône bureau depuis Edge/Chrome sans droit admin, utilisable hors-ligne pour tout le CRM/P&L).
* **Base de données embarquée :** `sql.js` (SQLite WASM) + persistance automatique dans `IndexedDB` via `idb-keyval`.
* **Chiffrement Coffre Portable :** Web Crypto API native (`AES-256-GCM` + `PBKDF2`, 250 000 itérations, salt & IV aléatoires).
* **Traitement de fichiers 100 % local :** `pdfjs-dist` (extraction texte CV et CCTP dans le navigateur, zéro upload serveur), génération PDF propre via vues dédiées `@media print` (zéro débordement, rendu vectoriel natif).
* **Voix :** Web Speech API native du navigateur (dictée vocale française pour les débriefs post-RDV).
* **Tests & Qualité :** Vitest (tests unitaires P&L, anonymiseur, crypto, SQLite) + Playwright / Browser Subagent Antigravity (tests E2E visuels).

### Arborescence Cible (`bm-360-os/`)

```text
bm-360-os/
├── SPEC-BM360-OS-L2.md                    # Présente spécification (référence de build)
├── GEMINI.md                              # Règles de développement Antigravity (usine de build)
├── package.json
├── vite.config.ts                         # Build statique + config PWA (compatible GitHub/Cloudflare Pages)
├── index.html
├── src/
│   ├── main.tsx
│   ├── App.tsx                            # Layout 6 onglets + Top Bar (Verticale, Coffre, Coût IA, Badge Sas)
│   ├── db/
│   │   ├── schema.sql                     # Schéma SQLite complet (11 tables)
│   │   ├── seedDemo.ts                    # Données de démo réalistes (IT + Ingénierie)
│   │   ├── database.ts                    # Singleton sql.js + persistance IndexedDB + requêtes typées
│   │   └── vaultCrypto.ts                 # Export/Import chiffré AES-256-GCM (.enc) + export CSV ERP
│   ├── domain/                            # 100 % DÉTERMINISTE — 0 TOKEN
│   │   ├── verticals.ts                   # Cartouches IT/Digital & Ingénierie Industrielle + barèmes salaires
│   │   ├── talentPnl.ts                   # Moteur Talent P&L (CJM, TJM, Marge, Intercontrat max, CDI vs Freelance)
│   │   ├── kpiEngine.ts                   # Top 6 ROI, entonnoir 360°, pipe pondéré, dossiers stagnants, alertes RGPD
│   │   ├── booleanBuilder.ts              # Générateur déterministe de requêtes booléennes (LinkedIn/X-Ray/GitHub)
│   │   ├── anonymizer.ts                  # Sas PII & NDA pré-API (masquage + réinjection + verrou anti-fuite DC)
│   │   └── outboxExporter.ts              # Générateur .eml RFC-2822 + copie LinkedIn + deep-link
│   ├── services/                          # COUCHE IA BYOK & PARSING LOCAL
│   │   ├── pdfParser.ts                   # Lecture locale CV & CCTP PDF via pdfjs-dist
│   │   ├── aiRouter.ts                    # Routeur BYOK (Gemini API / OpenRouter / Ollama / Mode 0€ Copier-Coller)
│   │   ├── promptLibrary.ts               # Prompts métiers structurés JSON (Radar, Compte, Sourcing, Propale, Débrief, ESN)
│   │   └── voiceInput.ts                  # Wrapper Web Speech API (dictée vocale post-RDV)
│   ├── components/
│   │   ├── TopBar.tsx                     # Switch verticale, bouton Coffre .enc, compteur coût €, badge Sas 1-Clic
│   │   ├── ApprovalGateTab.tsx            # Onglet 1 : Sas d'Approbation 1-Clic (édition, export .eml, LinkedIn, refus)
│   │   ├── DashboardKpisTab.tsx           # Onglet 2 : Morning Brief Top 6 ROI, Entonnoir 360°, Alertes RGPD
│   │   ├── RadarPipelineTab.tsx           # Onglet 3 : Radar Search Grounding + Kanban Drag&Drop + Fiches Comptes
│   │   ├── TalentsAcquisitionTab.tsx      # Onglet 4 : Vivier, Import CV, Stratégie d'Acquisition, Push Profil
│   │   ├── TalentPnlSimulatorTab.tsx      # Onglet 5 : Simulateur Interactif Temps Réel (0 token)
│   │   ├── ProposalsAndPrepTab.tsx        # Onglet 6 : Usine à Propales 3 Scénarios + Mode Prépa Entretien ESN
│   │   ├── SettingsModal.tsx              # Config BYOK, Seuils financiers, Dictionnaire NDA, Barèmes, Vault/CSV
│   │   ├── ManualPromptModal.tsx          # Modale Fallback 0 € (Copier prompt anonymisé / Coller réponse IA)
│   │   └── PrintTemplates/                # Gabarits HTML/@media print (DC anonymisé, Propale PDF, Plan ESN)
│   └── styles/
│       └── print.css                      # Mise en page PDF professionnelle (en-têtes, pagination, zéro coupure)
└── tests/
    ├── talentPnl.test.ts                  # Tests mathématiques stricts CJM/Marge/Intercontrat/Verdict
    ├── anonymizer.test.ts                 # Tests anti-fuite PII & NDA (avant API et avant export DC)
    ├── vaultCrypto.test.ts                # Tests aller-retour chiffrement/déchiffrement AES-256-GCM
    └── outboxExporter.test.ts             # Validation format .eml et absence d'envoi autonome
```

---

## 3. Règles Métier, Cartouches Verticales & Formules Financières

### 3.1. Moteur Financier « Talent P&L Engine » (`src/domain/talentPnl.ts`)
Paramètres par défaut configurables dans *Paramètres* (stockés dans SQLite `settings`) :
* Coefficient charges patronales $C_{\text{charges}} = 1{,}45$ *(Syntec par défaut)*
* Frais fixes annuels par consultant $F_{\text{annuels}} = 3\,000\,\text{€}$
* Jours productifs facturables/an $J_{\text{prod}} = 218\,\text{j}$
* Marge brute plancher $m_{\min} = 28\,\%$ *(alerte orange $< 32\,\%$, rouge $< 28\,\%$)*
* Prime de mobilité débauchage par défaut : $+10\,\%$ *(plage $8\,\%$ à $15\,\%$)*
* Marge cible sous-traitance freelance : $15\,\%$ *(plancher $12\,\%$)*

**Formules exactes (calculées en TypeScript déterministe — jamais par le LLM) :**

$$\text{Coût Employeur Annuel} = (\text{Brut Fixe} + \text{Variable}) \times C_{\text{charges}} + F_{\text{annuels}}$$

$$\text{CJM} = \frac{\text{Coût Employeur Annuel}}{J_{\text{prod}}}, \qquad \text{Marge Brute (\%)} = \frac{\text{TJM} - \text{CJM}}{\text{TJM}} \times 100$$

$$\text{Contribution Annuelle (€)} = (\text{TJM} - \text{CJM}) \times J_{\text{prod}}$$

$$J_{\text{ic, max}} = \max\left(0,\; \left\lfloor J_{\text{prod}} - \frac{\text{Coût Employeur Annuel}}{\text{TJM} \times (1 - m_{\min})} \right\rfloor\right)$$

**Logique de Verdict automatique (croisé avec l'Indice de Liquidité Marché 0–100 issu des offres/signaux en base) :**
* **`GO_RECRUTEMENT_PROFIL`** : Marge cible $\ge 32\,\%$, $J_{\text{ic, max}} \ge 25\,\text{j}$ et Indice de Liquidité $\ge 60$.
* **`GO_SUR_MISSION_SIGNEE`** : Marge cible $\ge 28\,\%$, mais Liquidité $< 60$ ou $J_{\text{ic, max}} < 25\,\text{j}$ (profil rentable uniquement si pré-placé).
* **`PRIVILEGIER_FREELANCE`** : Marge CDI $< 28\,\%$ ou coût de débauchage trop élevé, mais faisable en sous-traitance avec marge $\ge 12\,\%$ et risque d'intercontrat nul.
* **`NO_GO_RENTABILITE`** : Marge CDI $< 28\,\%$ et marge freelance $< 12\,\%$.

### 3.2. Cartouches Verticales (`src/domain/verticals.ts`)

| Dimension | Cartouche `it-digital` | Cartouche `ingenierie-industrie` |
| :--- | :--- | :--- |
| **Décideurs cibles** | DSI, CTO, VP Engineering, Head of Data/Cloud/Cyber, Responsable Études, Achats IT | Directeur BE, Directeur R&D, Directeur Industriel, Responsable Qualité/Supply, Achats Techniques |
| **Familles métiers & barèmes intégrés** | Dev Fullstack/Backend, Data Engineer/Scientist, Cloud/DevOps/SRE, Architecte, Cyber, SAP/ERP, PM/PO *(Grilles Junior/Confirmé/Senior/Lead, IDF vs Régions -12 %)* | Ingénieur Mécanique/CAO, Calcul/Simulation, Systèmes Embarqués, Électronique, Automatisme, Qualité/Process, Supply Chain, Chef de Projet Industriel *(IDF vs Régions -10 %)* |
| **Règles d'inférence besoins futurs (2–6 mois)** | Recrutement *Lead Architect Cloud / Data* $\rightarrow$ besoins aval *Data Engineers / DevOps / FinOps* ; Refonte SI / Levée de fonds $\rightarrow$ renfort *Squad Dev + QA* | Gain de programme / Recrutement *Chef de Projet R&D* $\rightarrow$ besoins aval *Ingénieurs Études, Calcul, Essais, Qualité* ; Ouverture ligne/usine $\rightarrow$ *Automatisme, Méthodes, Supply* |
| **Sources prioritaires Radar** | Pages carrières, WTTJ, APEC, HelloWork, Free-Work, BOAMP, presse tech | Pages carrières, APEC, HelloWork, Indeed, Cadremploi, BOAMP, Usine Nouvelle |

---

## 4. Architecture IA FinOps (BYOK + Routage + Anonymiseur Pré-API)

### 4.1. Routeur IA Multi-Fournisseurs (`src/services/aiRouter.ts`)
L'utilisateur configure dans *Paramètres* son fournisseur unique (clé stockée uniquement dans son navigateur/coffre chiffré) :
1. **Google AI Studio (Recommandé — active le Radar Web sans serveur) :**
   * Tier **Rapide** : `gemini-2.5-flash` (ou `gemini-2.5-flash-lite`) $\rightarrow$ extraction CV, scoring, débrief vocal, relances.
   * Tier **Expert** : `gemini-2.5-pro` $\rightarrow$ idéation propale 3 scénarios sur CCTP, stratégie d'acquisition complexe, email compte clé.
   * **Outil Radar natif :** Active `google_search` (*Search Grounding*) dans l'appel API Gemini pour scanner en temps réel les offres ouvertes, actualités, BOAMP et concurrents en place sans blocage CORS et sans backend.
2. **OpenRouter (Compatible OpenAI — choix libre des modèles) :**
   * Permet de combiner les meilleurs modèles du marché sur une seule clé (ex. Flash/DeepSeek en Rapide, Claude Sonnet / Gemini Pro en Expert, variantes `:online` pour la veille web).
3. **Ollama Local (`http://localhost:11434`) :**
   * Option 100 % hors-ligne et 0 € sur PC personnel puissant.
4. **Mode « Zéro API / Manuel » (0 € garanti — Pare-feu pro) :**
   * Si aucune clé n'est saisie (ou si l'utilisateur clique sur l'icône « Copier le prompt »), `ManualPromptModal` affiche le prompt métier déjà complété et anonymisé. L'utilisateur le colle dans son chat IA autorisé (ex. Copilot entreprise ou Gemini web) puis colle la réponse structurée dans l'app pour mettre à jour SQLite automatiquement.

### 4.2. Bouclier RSSI : Anonymiseur Local Pré-API (`src/domain/anonymizer.ts`)
Exécuté **systématiquement avant tout appel réseau IA** et avant toute copie en Mode Manuel :
* **Détection & Remplacement PII :** Expressions régulières + correspondance sur le nom du candidat/contact en base $\rightarrow$ remplace nom/prénom (`[CANDIDAT_01]`), emails (`[EMAIL_1]`), téléphones français/internationaux (`[TEL_1]`), URLs LinkedIn (`[LINKEDIN_1]`), adresses postales (`[ADRESSE_1]`).
* **Dictionnaire NDA Personnalisable :** Liste de mots-clés sensibles configurés par l'utilisateur dans *Paramètres* (ex. nom de code programme client, nom d'un client sous NDA strict $\rightarrow$ `[CLIENT_CONFIDENTIEL_1]`).
* **Réinjection Contrôlée :** À la réception de la réponse IA, le navigateur restaure les vraies valeurs **uniquement pour l'affichage interne**. Pour tout livrable client (*DC anonymisé*, *Push Profil*), la réinjection est **verrouillée** et un contrôle final bloque l'export si un motif PII subsiste.

### 4.3. Compteur FinOps Temps Réel
Chaque appel API enregistre dans `ai_usage_logs` : date, module, modèle utilisé, tokens entrée/sortie et coût estimé en €. La Top Bar affiche en permanence la dépense du mois en cours (ex. `IA ce mois : 1,42 €`).

---

## 5. Sécurité Sortante : Zone Verte vs Sas d'Approbation 1-Clic

| Zone | Actions | Fonctionnement | Garantie technique |
| :--- | :--- | :--- | :--- |
| **Zone Verte — Lecture & Analyse** | Radar d'offres via Search Grounding, analyse compte, scoring CV, calcul P&L, idéation propale, débrief vocal. | Autonome sur clic utilisateur (aucune interaction humaine externe). | Zéro automatisation de compte LinkedIn (aucun script de connexion/like/envoi $\rightarrow$ 0 % risque de ban). |
| **Zone Rouge — Communication Humaine** | Email de prospection, Push Profil, CR de RDV, envoi de propale, message ou demande de connexion LinkedIn. | **Strictement déposé dans `outbox_queue` (`PENDING_APPROVAL`).** | L'application ne possède **aucune fonction d'envoi automatique** (pas de SMTP, pas de bot). Seul ton clic dans l'onglet 1 déclenche l'action assistée. |

**Comportement exact du clic dans l'Onglet 1 (Boîte d'Approbation) :**
* **Canal Email :** Tu relis et modifies librement l'objet et le corps en direct. Clic sur **« Approuver & Ouvrir Email »** $\rightarrow$ télécharge un fichier `.eml` conforme RFC-2822 (avec destinataire, objet encodé UTF-8, corps prêt, rappel des pièces jointes PDF à glisser) qui s'ouvre en un clic dans Outlook / Apple Mail / Thunderbird, et passe la carte en `APPROVED_EXPORTED` + crée une entrée dans `activities`.
* **Canal LinkedIn :** Clic sur **« Approuver & Copier pour LinkedIn »** $\rightarrow$ copie le texte exact dans le presse-papiers + ouvre dans un nouvel onglet l'URL LinkedIn du destinataire $\rightarrow$ tu colles (`Ctrl+V`) et envoies toi-même. Passe en `APPROVED_COPIED`.
* **Bouton Refuser :** Demande un motif court en 1 clic (*Ton trop commercial*, *Mauvais contact*, *Timing inadapté*, *Autre*), passe en `REJECTED`, et injecte les 5 derniers motifs de refus dans les futurs prompts de prospection pour auto-améliorer le style.

---

## 6. Schéma de Base de Données (`src/db/schema.sql`)

```sql
PRAGMA foreign_keys = ON;

-- 0. PARAMÈTRES GLOBAUX & CONFIG UTILISATEUR
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 1. COMPTES CIBLES & PROSPECTS
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    vertical TEXT NOT NULL CHECK (vertical IN ('it-digital', 'ingenierie-industrie')),
    sector TEXT,
    location TEXT,
    size_tier TEXT CHECK (size_tier IN ('Startup', 'PME', 'ETI', 'Grand Compte', 'Public')),
    website TEXT,
    career_page_url TEXT,
    linkedin_url TEXT,
    referencement_status TEXT DEFAULT 'Inconnu' CHECK (referencement_status IN ('Inconnu', 'Hors-Grille', 'Rang 1', 'Rang 2', 'Verrouille')),
    incumbent_competitors TEXT DEFAULT '[]', -- JSON array des ESN/cabinets en place
    opportunity_score INTEGER DEFAULT 0 CHECK (opportunity_score BETWEEN 0 AND 100),
    pipeline_stage TEXT DEFAULT 'Cible' CHECK (pipeline_stage IN (
        'Cible', 'Signal detecte', 'Approche', 'RDV qualif', 'Besoin ouvert', 'Envoi CV / Propale', 'Gagne', 'Perdu'
    )),
    dossier_md TEXT, -- Fiche stratégique compte (enjeux, angles d'attaque, prépa RDV)
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 2. CONTACTS / DÉCIDEURS
CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    role_title TEXT NOT NULL,
    department TEXT,
    email TEXT,
    phone TEXT,
    linkedin_url TEXT,
    is_new_in_role INTEGER DEFAULT 0, -- 1 si nommé depuis < 90 jours
    relationship_status TEXT DEFAULT 'Froid' CHECK (relationship_status IN ('Froid', 'Approche', 'Echange', 'RDV fait', 'Client actif')),
    last_contact_at TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 3. SIGNAUX D'AFFAIRES (ACTUELS & BESOINS FUTURS INFÉRÉS)
CREATE TABLE IF NOT EXISTS signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    signal_type TEXT NOT NULL CHECK (signal_type IN (
        'Offre emploi', 'Tension capacitaire >30j', 'Nomination decideur', 'Levee / Investissement', 'Appel offres BOAMP', 'Besoin futur infere'
    )),
    title TEXT NOT NULL,
    description TEXT,
    source_name TEXT,
    source_url TEXT,
    published_at TEXT,
    days_open INTEGER DEFAULT 0,
    repost_count INTEGER DEFAULT 0,
    inferred_future_needs TEXT,
    urgency_score INTEGER DEFAULT 50 CHECK (urgency_score BETWEEN 0 AND 100),
    is_processed INTEGER DEFAULT 0,
    detected_at TEXT DEFAULT (datetime('now'))
);

-- 4. OPPORTUNITÉS / BESOINS CLIENTS
CREATE TABLE IF NOT EXISTS opportunities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    contract_model TEXT DEFAULT 'AT' CHECK (contract_model IN ('AT', 'Binome', 'Workpackage', 'Forfait', 'CDS')),
    required_skills TEXT DEFAULT '[]', -- JSON array
    location TEXT,
    remote_policy TEXT,
    estimated_tjm REAL DEFAULT 550,
    duration_months INTEGER DEFAULT 6,
    probability INTEGER DEFAULT 20 CHECK (probability BETWEEN 0 AND 100),
    stage TEXT DEFAULT 'Qualification' CHECK (stage IN (
        'Qualification', 'Sourcing', 'CV envoyes', 'Entretien client', 'Propale envoyee', 'Negociation', 'Gagne', 'Perdu'
    )),
    next_action TEXT,
    next_action_date TEXT,
    loss_reason TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 5. VIVIER TALENTS / CANDIDATS
CREATE TABLE IF NOT EXISTS talents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    anonymized_code TEXT NOT NULL UNIQUE, -- ex: TAL-2026-042
    full_name TEXT NOT NULL,
    current_title TEXT NOT NULL,
    current_company TEXT,
    tenure_months INTEGER DEFAULT 0,
    years_experience REAL DEFAULT 0,
    location TEXT,
    mobility TEXT,
    skills TEXT DEFAULT '[]', -- JSON array
    email TEXT,
    phone TEXT,
    linkedin_url TEXT,
    raw_cv_text TEXT, -- Texte extrait localement par pdf.js (reste 100 % local)
    dc_anonymized_md TEXT, -- Fiche synthétique 1 page strictement anonymisée
    availability TEXT,
    acquisition_strategy_md TEXT, -- Diagnostic attractivité, angle d'accroche, grille entretien, closing
    status TEXT DEFAULT 'Identifie' CHECK (status IN (
        'Identifie', 'Approche', 'Qualifie', 'Presente client', 'Offre emise', 'Recrute', 'Vivier froid', 'Refuse'
    )),
    next_mobility_window TEXT,
    rgpd_consent_date TEXT DEFAULT (date('now')),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 6. MODULE TALENT P&L ENGINE (CALCULÉ LOCALEMENT — 0 TOKEN)
CREATE TABLE IF NOT EXISTS talent_financials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    talent_id INTEGER NOT NULL REFERENCES talents(id) ON DELETE CASCADE,
    est_salary_low REAL NOT NULL,
    est_salary_mid REAL NOT NULL,
    est_salary_high REAL NOT NULL,
    est_variable REAL DEFAULT 0,
    mobility_premium_pct REAL DEFAULT 10.0,
    employer_coeff REAL DEFAULT 1.45,
    annual_fixed_costs REAL DEFAULT 3000.0,
    billable_days_year INTEGER DEFAULT 218,
    calculated_cjm REAL NOT NULL,
    tjm_conservative REAL NOT NULL,
    tjm_target REAL NOT NULL,
    tjm_optimistic REAL NOT NULL,
    margin_pct_target REAL NOT NULL,
    annual_gross_margin_target REAL NOT NULL,
    max_bench_days INTEGER NOT NULL,
    freelance_alt_tjm_cost REAL,
    freelance_alt_margin_pct REAL,
    market_liquidity_score INTEGER CHECK (market_liquidity_score BETWEEN 0 AND 100),
    matched_signals_count INTEGER DEFAULT 0,
    verdict TEXT NOT NULL CHECK (verdict IN (
        'GO_RECRUTEMENT_PROFIL', 'GO_SUR_MISSION_SIGNEE', 'PRIVILEGIER_FREELANCE', 'NO_GO_RENTABILITE'
    )),
    verdict_rationale TEXT,
    computed_at TEXT DEFAULT (datetime('now'))
);

-- 7. PROPOSITIONS COMMERCIALES (3 SCÉNARIOS)
CREATE TABLE IF NOT EXISTS proposals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    opportunity_id INTEGER NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    version TEXT DEFAULT 'V1',
    cctp_summary_md TEXT,
    scenario_at_json TEXT,
    scenario_binome_json TEXT,
    scenario_value_json TEXT,
    recommended_scenario TEXT,
    estimated_margin_pct REAL,
    status TEXT DEFAULT 'Brouillon' CHECK (status IN ('Brouillon', 'Pret', 'Envoye', 'Accepte', 'Refuse')),
    created_at TEXT DEFAULT (datetime('now'))
);

-- 8. JOURNAL D'ACTIVITÉS & RELANCES
CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('account', 'contact', 'opportunity', 'talent')),
    entity_id INTEGER NOT NULL,
    activity_type TEXT NOT NULL CHECK (activity_type IN ('Appel', 'Email', 'LinkedIn', 'RDV Client', 'Entretien Candidat', 'Note Vocale', 'Relance')),
    summary TEXT NOT NULL,
    outcome TEXT,
    due_date TEXT,
    is_done INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 9. SAS D'APPROBATION HUMAINE 1-CLIC (OUTBOX QUEUE)
CREATE TABLE IF NOT EXISTS outbox_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL CHECK (channel IN ('email', 'linkedin_message', 'linkedin_connect')),
    recipient_name TEXT NOT NULL,
    recipient_address TEXT NOT NULL,
    related_entity_type TEXT CHECK (related_entity_type IN ('account', 'contact', 'opportunity', 'talent')),
    related_entity_id INTEGER,
    trigger_context TEXT NOT NULL,
    subject TEXT,
    body TEXT NOT NULL,
    attachments_note TEXT, -- Rappel des fichiers PDF locaux à joindre (ex: DC anonymisé, Propale)
    status TEXT DEFAULT 'PENDING_APPROVAL' CHECK (status IN (
        'PENDING_APPROVAL', 'APPROVED_EXPORTED', 'APPROVED_COPIED', 'REJECTED'
    )),
    rejection_reason TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    reviewed_at TEXT
);

-- 10. JOURNAL FINOPS IA (SUIVI TOKENS & COÛT EN €)
CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feature_name TEXT NOT NULL,
    provider TEXT NOT NULL,
    model_name TEXT NOT NULL,
    tier TEXT CHECK (tier IN ('fast', 'expert', 'search', 'manual')),
    input_tokens INTEGER DEFAULT 0,
    output_tokens INTEGER DEFAULT 0,
    estimated_cost_eur REAL DEFAULT 0.0,
    pii_items_masked INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_signals_account ON signals(account_id, days_open DESC);
CREATE INDEX IF NOT EXISTS idx_opps_stage ON opportunities(stage, next_action_date);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON outbox_queue(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_talents_rgpd ON talents(rgpd_consent_date);
CREATE INDEX IF NOT EXISTS idx_ai_usage_date ON ai_usage_logs(created_at DESC);
```

---

## 7. Spécification des 6 Onglets & Fonctionnalités V1

### Barre Supérieure Permanente (`TopBar`)
* **Sélecteur de Verticale :** Toggle instantané `IT / Digital` $\leftrightarrow$ `Ingénierie Industrielle`.
* **Badge Sas 1-Clic :** Compteur rouge vif du nombre d'actions en attente dans `outbox_queue`.
* **Bouton « Débrief Vocal Express » :** Ouvre une modale micro (Web Speech API) ou saisie rapide $\rightarrow$ structure la note via modèle *Rapide*, met à jour SQLite et dépose le compte-rendu dans la Boîte d'Approbation.
* **Compteur FinOps :** Affiche la dépense IA cumulée du mois (ex. `0,85 €`) + indicateur du mode actif (`BYOK Actif` / `Mode 0 €`).
* **Coffre Portable (`.enc`) :** Boutons *Exporter Coffre* et *Importer Coffre* + accès *Paramètres*.

### Onglet 1 : Boîte d'Approbation (Sas 1-Clic)
* Liste des actions `PENDING_APPROVAL` présentées en cartes claires : canal, destinataire, contexte déclencheur (ex. *Offre Data Engineer ouverte depuis 42 jours*), aperçu de la pièce jointe éventuelle.
* **Éditeur en direct** de l'objet et du message.
* Boutons : **[Approuver & Ouvrir .eml / Copier LinkedIn]**, **[Sauvegarder Modifs]**, **[Refuser + Motif rapide]**.
* Sous-vue historique des envois approuvés et refusés.

### Onglet 2 : Dashboard KPIs 360° & Morning Brief (100 % Local — 0 Token)
* **Bloc « Top 6 ROI du Jour » :** Algorithme local classant les **3 actions clients + 3 actions candidats** à plus forte valeur attendue ($\text{Probabilité} \times \text{Marge estimée}$).
* **Entonnoir 360° :** Appels $\rightarrow$ RDV Clients $\rightarrow$ Besoins ouverts $\rightarrow$ CV envoyés $\rightarrow$ Entretiens $\rightarrow$ Signatures + Pipe pondéré en CA et Marge Brute (€).
* **Alertes Opérationnelles :** Relances dues aujourd'hui, dossiers stagnants (> 7 jours sans action), candidats approchant 24 mois sans consentement RGPD.

### Onglet 3 : Radar de Besoins & Pipeline Client (Kanban)
* **Bouton « Lancer Radar » :** Saisie d'un compte ou d'un couple *(Secteur + Ville)* $\rightarrow$ appel API *Search Grounding* (ou Mode Manuel 0 €) pour détecter offres ouvertes > 30 jours, appels d'offres BOAMP, nominations récentes, concurrents ESN en place et besoins futurs inférés à 2–6 mois. Possibilité aussi de coller directement le texte d'une page carrière ou d'un post LinkedIn.
* **Kanban Glisser-Déposer :** *Cible $\rightarrow$ Signal détecté $\rightarrow$ Approché $\rightarrow$ RDV qualif $\rightarrow$ Besoin ouvert $\rightarrow$ Envoi CV/Propale $\rightarrow$ Gagné / Perdu*, avec badge rouge si inactif > 7 jours.
* **Panneau Fiche Compte :** Enjeux, décideurs, ESN concurrentes détectées, signaux ouverts, bouton **[Générer Séquence J0/J+4/J+10]** (dépose J0 dans le Sas 1-Clic) et bouton **[Générer Dossier Flash Pré-RDV (1 page)]**.

### Onglet 4 : Vivier Talents, Acquisition & Moteur « Push Profil »
* **Zone Drag & Drop CV PDF :** Parsing 100 % local (`pdf.js`), anonymisation automatique pré-API, extraction structurée (compétences, séniorité, ancienneté poste, localisation) + calcul immédiat du **Talent P&L** et du verdict (`GO_RECRUTEMENT_PROFIL`, `GO_SUR_MISSION_SIGNEE`, `PRIVILEGIER_FREELANCE`, `NO_GO_RENTABILITE`).
* **Générateur de Requêtes Booléennes (0 token) :** À partir d'un besoin client ou d'une stack, génère 3 chaînes prêtes à copier (LinkedIn, Google X-Ray, GitHub).
* **Stratégie d'Acquisition sur-mesure :** Pour un profil sélectionné, l'IA (anonymisée) produit diagnostic d'attractivité (cycle 2–3 ans, frustrants probables), angle d'accroche, grille d'entretien, arguments de closing, et dépose le 1er message dans le Sas 1-Clic.
* **Bouton « Push Profil » :** Croise les compétences du talent avec tous les `accounts` et `signals` locaux, classe les 5–10 meilleurs prospects, génère un **DC 1 page strictement anonymisé** (verrou anti-PII + export PDF propre) et dépose les emails personnalisés dans le Sas 1-Clic.

### Onglet 5 : Simulateur Talent P&L Interactif (100 % Local — 0 Token)
* Curseurs temps réel : Brut Fixe, Variable, Prime de mobilité, Coeff. Chargé, Frais Fixes, Jours Facturés/an, TJM vendu, Jours d'intercontrat simulés, Seuil marge plancher.
* Affichage instantané : Coût employeur, **CJM**, **Marge Brute (€ et %)** sur 3 scénarios TJM (*Grand Compte*, *Marché*, *Niche*), jauge visuelle de tolérance intercontrat $J_{\text{ic, max}}$ (vert/orange/rouge) et tableau comparatif **CDI vs Sous-traitance Freelance**.
* Bouton **[Enregistrer sur une fiche Talent]**.

### Onglet 6 : Usine à Propales & Mode « Prépa Entretien ESN »
* **Usine à Propositions Commerciales :** Glisser-déposer d'un CCTP/fiche de besoin PDF $\rightarrow$ parsing local + anonymisation NDA $\rightarrow$ décodage des exigences/risques/questions client + idéation de **3 scénarios chiffrés** (*Tactique AT* / *Optimisé Binôme* / *Valeur Workpackage-CDS avec SLA*), contrôle automatique de marge, et bouton **[Exporter Propale PDF]** (mise en page professionnelle vectorielle) + dépôt de l'email d'envoi dans le Sas 1-Clic.
* **Mode « Prépa Entretien ESN » (Démonstrateur Recherche de Poste) :** Tu saisis *(Nom de l'ESN ciblée + Ville/Région + Verticale)* $\rightarrow$ génère un **Mini Business Plan Territorial exportable en PDF** : 10 comptes locaux avec leurs besoins techniques ouverts, 3 angles d'attaque commerciaux, 2 profils types évalués au *Talent P&L* et simulation de ramp-up CA/marge sur 6 mois.

---

## 8. Sécurité, Déploiement & Partage Collègues

* **Déploiement gratuit (0 €/mois) :** Build statique via `npm run build` (`dist/`), déployable en 2 minutes sur **GitHub Pages**, **Cloudflare Pages** ou **Netlify** (avec option de protection par page d'accès simple si souhaité). Fonctionne aussi en local pur sur clé/dossier personnel.
* **Export universel vers ERP d'ESN :** Bouton *Exporter CSV* dans les paramètres générant des fichiers propres (`comptes.csv`, `opportunites.csv`, `talents.csv`) importables dans Excel, BoondManager, Salesforce ou HubSpot.
* **Confidentialité stricte :** Les clés API, les CV, les CCTP et la base SQLite ne transitent jamais par un serveur tiers appartenant au projet. Tout reste dans le navigateur local de chaque utilisateur.

---

## 9. Feuille de Route V2 (Pré-câblée pour la Prise de Poste)

Modules réservés à la V2 (le schéma et l'architecture sont prêts à les accueillir sans refonte) :
1. **Suivi de Mission & Radar de Foisonnement :** Table `missions`, rappels jalons J+15/J+45/J+90 et renouvellement J-60, trame de détection upsell/cross-sell.
2. **Kit de Coaching Candidat Pré-Entretien Client** (fiche 1 page exportable en PDF).
3. **Nurturing Vivier Long Terme** (alertes automatiques sur `next_mobility_window`).
4. **Win / Loss Intelligence** (graphiques d'analyse des causes de perte/refus).
5. **Simulateur de Rémunération Variable Perso** (indexé sur les paliers de primes de la future ESN).
6. **Adaptateur OAuth optionnel** (Microsoft Graph Outlook/Calendar ou Gmail) si la future ESN autorise la connexion.

---

## 10. Plan de Construction en 4 Lots (Usine Antigravity)

| Lot | Périmètre à développer | Critères d'acceptation obligatoires |
| :--- | :--- | :--- |
| **Lot 1 : Socle PWA, SQLite-WASM, Coffre Chiffré & Moteur P&L** | Init Vite/React/TS/Tailwind/PWA, `schema.sql`, `database.ts` (IndexedDB), `seedDemo.ts`, `vaultCrypto.ts` (AES-256-GCM), `verticals.ts`, `talentPnl.ts`, `anonymizer.ts`, `kpiEngine.ts`. | `vitest` 100 % vert sur : intégrité SQLite + persistance, formules exactes P&L (Junior/Senior/Expert), aller-retour chiffrement `.enc`, et tests anti-fuite PII/NDA de l'anonymiseur. |
| **Lot 2 : Routeur IA BYOK, Parsing PDF Local & Sas 1-Clic** | `aiRouter.ts` (Gemini + Search Grounding / OpenRouter / Ollama / Mode 0 €), `promptLibrary.ts`, `pdfParser.ts` (`pdf.js`), `voiceInput.ts`, `outboxExporter.ts` (`.eml` + LinkedIn), `TopBar`, `SettingsModal`, `ManualPromptModal` et **Onglet 1 (Sas 1-Clic)** + **Onglet 5 (Simulateur P&L)**. | Tests unitaires `.eml` + vérification via `/browser` : le simulateur P&L réagit en temps réel (0 appel réseau), le Mode 0 € génère un prompt strictement anonymisé, et le Sas 1-Clic édite/exporte un `.eml` ou refuse avec motif. |
| **Lot 3 : Radar, Pipeline Kanban, Vivier Talents & Push Profil** | **Onglet 2 (Dashboard KPIs & Top 6 ROI)**, **Onglet 3 (Radar & Kanban)**, **Onglet 4 (Vivier, Import CV PDF, Booléens, Stratégie d'Acquisition, Push Profil)** + gabarit d'impression DC anonymisé. | Test bout-en-bout via `/browser` : glisser-déposer d'un CV PDF fictif $\rightarrow$ calcul P&L automatique $\rightarrow$ Push Profil bloquant toute fuite PII $\rightarrow$ carte déposée dans le Sas 1-Clic ; déplacement Kanban persistant après rechargement page (`F5`). |
| **Lot 4 : Usine à Propales, Prépa Entretien ESN, Export PDF & Audit Sécurité** | **Onglet 6 (Usine à Propales 3 scénarios + Prépa Entretien ESN)**, `print.css` & gabarits PDF, export CSV ERP, optimisation PWA hors-ligne et audit sécurité final. | Inspection visuelle via `/browser` des 6 onglets + aperçu impression PDF (propale & plan ESN, zéro coupure), test d'export/import du coffre `.enc` entre deux sessions vierges, et audit `/swarm` sécurité/RSSI (zéro fuite PII pré-API, zéro envoi autonome). |

---

## 11. Playbook d'Exécution Antigravity (Message par Message)

Enregistre ce document sous `SPEC-BM360-OS-L2.md` à la racine d'un dossier vide, ouvre ce dossier dans Antigravity, puis envoie **un seul message à la fois** dans cet ordre :

### Phase 0 — Cadrage initial
**Message 1 :**
```text
/grill-me Lis intégralement @SPEC-BM360-OS-L2.md. C'est le cahier des charges d'une Web App statique Layer 2 100 % côté navigateur (React/TS/Vite/PWA/SQLite-WASM) que tu vas fabriquer, et qui fonctionnera ensuite partout sans Antigravity. Pose-moi tes dernières questions techniques (versions Node locales, cible d'hébergement statique GitHub Pages ou Cloudflare Pages, seuils financiers par défaut) une par une avec ta recommandation.
```

### Lot 1 — Socle, SQLite-WASM, Coffre Chiffré & Moteur P&L
**Message 2 :**
```text
/plan Propose le plan d'exécution détaillé du Lot 1 uniquement selon @SPEC-BM360-OS-L2.md (init Vite/React/TS/Tailwind/PWA, SQLite-WASM + IndexedDB, coffre AES-256-GCM, cartouches verticales, moteur Talent P&L, anonymiseur PII/NDA pré-API, KPI engine et tests Vitest).
```
**Message 3 (après validation du plan) :**
```text
/goal Exécute le plan validé du Lot 1 de bout en bout. Ne t'arrête pas tant que le build Vite passe sans erreur TypeScript et que toute la suite Vitest (SQLite, talentPnl, anonymizer, vaultCrypto) est 100 % verte.
```
*(Clôture de lot : `/diff` $\rightarrow$ `/learn` si ajustement $\rightarrow$ `/compact`.)*

### Lot 2 — Routeur IA BYOK, Parsing PDF, Sas 1-Clic & Simulateur P&L
**Message 4 :**
```text
/plan Prépare le Lot 2 de @SPEC-BM360-OS-L2.md (routeur IA BYOK + Search Grounding + Mode 0 €, pdf.js local, dictée vocale, exporteur .eml/LinkedIn, TopBar, SettingsModal, Onglet 1 Sas 1-Clic et Onglet 5 Simulateur P&L). Identifie les modules indépendants à paralléliser.
```
**Message 5 :**
```text
/run-workflow Exécute le Lot 2 en parallélisant les services et les composants UI indépendants, puis lance les tests Vitest (notamment outboxExporter et anonymisation pré-API).
```
**Message 6 :**
```text
/browser Lance le serveur de dev Vite, ouvre l'application et teste visuellement l'Onglet 1 (édition d'un email -> export .eml + refus avec motif), l'Onglet 5 (curseurs Simulateur P&L en temps réel sans appel réseau) et la modale Mode 0 € vérifiant que le prompt copié est bien anonymisé.
```
*(Clôture de lot : `/diff` $\rightarrow$ `/learn` si ajustement $\rightarrow$ `/compact`.)*

### Lot 3 — Dashboard KPIs, Radar/Kanban & Vivier Talents/Push Profil
**Message 7 :**
```text
/plan Prépare le Lot 3 de @SPEC-BM360-OS-L2.md (Onglet 2 Dashboard KPIs Top 6 ROI, Onglet 3 Radar + Kanban Drag&Drop + Fiches Comptes, Onglet 4 Vivier + Import CV PDF + Booléens + Stratégie d'Acquisition + Push Profil + gabarit DC anonymisé).
```
**Message 8 :**
```text
/run-workflow Développe le Lot 3 en parallèle, puis vérifie la compilation TypeScript et l'ensemble des tests.
```
**Message 9 :**
```text
/browser Ouvre l'application et exécute un test E2E complet : recharge la page après un déplacement Kanban pour confirmer la persistance IndexedDB, teste le basculement de verticale IT <-> Ingénierie, et vérifie le parcours Import CV -> calcul Talent P&L -> Push Profil avec dépôt dans le Sas 1-Clic.
```
*(Clôture de lot : `/diff` $\rightarrow$ `/learn` si ajustement $\rightarrow$ `/compact`.)*

### Lot 4 — Usine à Propales, Prépa Entretien ESN, Export PDF & Audit Sécurité
**Message 10 :**
```text
/plan Prépare le Lot 4 de @SPEC-BM360-OS-L2.md (Onglet 6 Usine à Propales 3 scénarios + Mode Prépa Entretien ESN, CSS d'impression PDF vectoriel, export CSV ERP, manifeste PWA hors-ligne et guide de déploiement statique README).
```
**Message 11 :**
```text
/goal Construis le Lot 4 de bout en bout, vérifie le build de production (`npm run build`) et valide l'export/import d'un coffre chiffré `.enc` sur une session navigateur vierge.
```
**Message 12 :**
```text
/browser Inspecte visuellement les 6 onglets en taille desktop et laptop, vérifie zéro erreur console et contrôle le rendu d'impression PDF (DC anonymisé, Proposition 3 scénarios, Mini Business Plan ESN). Corrige tout défaut visuel.
```
**Message 13 — Audit contradictoire sécurité & RSSI :**
```text
/swarm Menez un audit contradictoire complet de `bm-360-os` : 1) vérifiez qu'aucune donnée PII ou NDA ne peut fuiter vers une API externe ni dans un DC anonymisé, 2) vérifiez l'impossibilité absolue d'envoi externe autonome sans clic humain dans le Sas 1-Clic, 3) vérifiez la robustesse du chiffrement AES-256-GCM du coffre `.enc` et la propreté du build statique autonome. Corrigez toute faille détectée et produisez le rapport final.
```