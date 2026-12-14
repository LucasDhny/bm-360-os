PRAGMA foreign_keys = ON;
PRAGMA secure_delete = ON;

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
    incumbent_competitors TEXT DEFAULT '[]',
    opportunity_score INTEGER DEFAULT 0 CHECK (opportunity_score BETWEEN 0 AND 100),
    pipeline_stage TEXT DEFAULT 'Cible' CHECK (pipeline_stage IN (
        'Cible', 'Signal detecte', 'Approche', 'RDV qualif', 'Besoin ouvert', 'Envoi CV / Propale', 'Gagne', 'Perdu'
    )),
    dossier_md TEXT,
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
    is_new_in_role INTEGER DEFAULT 0,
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
    required_skills TEXT DEFAULT '[]',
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
    anonymized_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    current_title TEXT NOT NULL,
    current_company TEXT,
    tenure_months INTEGER DEFAULT 0,
    years_experience REAL DEFAULT 0,
    location TEXT,
    mobility TEXT,
    skills TEXT DEFAULT '[]',
    email TEXT,
    phone TEXT,
    linkedin_url TEXT,
    raw_cv_text TEXT,
    dc_anonymized_md TEXT,
    availability TEXT,
    acquisition_strategy_md TEXT,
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
    attachments_note TEXT,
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
