export type VerticalId = 'it-digital' | 'ingenierie-industrie';

export type AccountSizeTier = 'Startup' | 'PME' | 'ETI' | 'Grand Compte' | 'Public';

export type ReferencementStatus =
  | 'Inconnu'
  | 'Hors-Grille'
  | 'Rang 1'
  | 'Rang 2'
  | 'Verrouille';

export type AccountPipelineStage =
  | 'Cible'
  | 'Signal detecte'
  | 'Approche'
  | 'RDV qualif'
  | 'Besoin ouvert'
  | 'Envoi CV / Propale'
  | 'Gagne'
  | 'Perdu';

export type ContactRelationshipStatus =
  | 'Froid'
  | 'Approche'
  | 'Echange'
  | 'RDV fait'
  | 'Client actif';

export type SignalType =
  | 'Offre emploi'
  | 'Tension capacitaire >30j'
  | 'Nomination decideur'
  | 'Levee / Investissement'
  | 'Appel offres BOAMP'
  | 'Besoin futur infere';

export type ContractModel = 'AT' | 'Binome' | 'Workpackage' | 'Forfait' | 'CDS';

export type OpportunityStage =
  | 'Qualification'
  | 'Sourcing'
  | 'CV envoyes'
  | 'Entretien client'
  | 'Propale envoyee'
  | 'Negociation'
  | 'Gagne'
  | 'Perdu';

export type TalentStatus =
  | 'Identifie'
  | 'Approche'
  | 'Qualifie'
  | 'Presente client'
  | 'Offre emise'
  | 'Recrute'
  | 'Vivier froid'
  | 'Refuse';

export type TalentPnlVerdict =
  | 'GO_RECRUTEMENT_PROFIL'
  | 'GO_SUR_MISSION_SIGNEE'
  | 'PRIVILEGIER_FREELANCE'
  | 'NO_GO_RENTABILITE';

export type ProposalStatus = 'Brouillon' | 'Pret' | 'Envoye' | 'Accepte' | 'Refuse';

export type EntityType = 'account' | 'contact' | 'opportunity' | 'talent';

export type ActivityType =
  | 'Appel'
  | 'Email'
  | 'LinkedIn'
  | 'RDV Client'
  | 'Entretien Candidat'
  | 'Note Vocale'
  | 'Relance';

export type OutboxChannel = 'email' | 'linkedin_message' | 'linkedin_connect';

export type OutboxStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED_EXPORTED'
  | 'APPROVED_COPIED'
  | 'REJECTED';

export type AiTier = 'fast' | 'expert' | 'search' | 'manual';

export type AiProvider = 'gemini' | 'openrouter' | 'ollama' | 'manual';

export interface SettingRow {
  key: string;
  value_json: string;
  updated_at: string;
}

export interface AccountRow {
  id: number;
  name: string;
  vertical: VerticalId;
  sector: string | null;
  location: string | null;
  size_tier: AccountSizeTier | null;
  website: string | null;
  career_page_url: string | null;
  linkedin_url: string | null;
  referencement_status: ReferencementStatus;
  incumbent_competitors: string; // JSON string array
  opportunity_score: number;
  pipeline_stage: AccountPipelineStage;
  dossier_md: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactRow {
  id: number;
  account_id: number;
  full_name: string;
  role_title: string;
  department: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  is_new_in_role: number;
  relationship_status: ContactRelationshipStatus;
  last_contact_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface SignalRow {
  id: number;
  account_id: number;
  signal_type: SignalType;
  title: string;
  description: string | null;
  source_name: string | null;
  source_url: string | null;
  published_at: string | null;
  days_open: number;
  repost_count: number;
  inferred_future_needs: string | null;
  urgency_score: number;
  is_processed: number;
  detected_at: string;
}

export interface OpportunityRow {
  id: number;
  account_id: number;
  contact_id: number | null;
  title: string;
  contract_model: ContractModel;
  required_skills: string; // JSON string array
  location: string | null;
  remote_policy: string | null;
  estimated_tjm: number;
  duration_months: number;
  probability: number;
  stage: OpportunityStage;
  next_action: string | null;
  next_action_date: string | null;
  loss_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface TalentRow {
  id: number;
  anonymized_code: string;
  full_name: string;
  current_title: string;
  current_company: string | null;
  tenure_months: number;
  years_experience: number;
  location: string | null;
  mobility: string | null;
  skills: string; // JSON string array
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  raw_cv_text: string | null;
  dc_anonymized_md: string | null;
  availability: string | null;
  acquisition_strategy_md: string | null;
  status: TalentStatus;
  next_mobility_window: string | null;
  rgpd_consent_date: string;
  created_at: string;
  updated_at: string;
}

export interface TalentFinancialRow {
  id: number;
  talent_id: number;
  est_salary_low: number;
  est_salary_mid: number;
  est_salary_high: number;
  est_variable: number;
  mobility_premium_pct: number;
  employer_coeff: number;
  annual_fixed_costs: number;
  billable_days_year: number;
  calculated_cjm: number;
  tjm_conservative: number;
  tjm_target: number;
  tjm_optimistic: number;
  margin_pct_target: number;
  annual_gross_margin_target: number;
  max_bench_days: number;
  freelance_alt_tjm_cost: number | null;
  freelance_alt_margin_pct: number | null;
  market_liquidity_score: number | null;
  matched_signals_count: number;
  verdict: TalentPnlVerdict;
  verdict_rationale: string | null;
  computed_at: string;
}

export interface ProposalRow {
  id: number;
  opportunity_id: number;
  version: string;
  cctp_summary_md: string | null;
  scenario_at_json: string | null;
  scenario_binome_json: string | null;
  scenario_value_json: string | null;
  recommended_scenario: string | null;
  estimated_margin_pct: number | null;
  status: ProposalStatus;
  created_at: string;
}

export interface ActivityRow {
  id: number;
  entity_type: EntityType;
  entity_id: number;
  activity_type: ActivityType;
  summary: string;
  outcome: string | null;
  due_date: string | null;
  is_done: number;
  created_at: string;
}

export interface OutboxQueueRow {
  id: number;
  channel: OutboxChannel;
  recipient_name: string;
  recipient_address: string;
  related_entity_type: EntityType | null;
  related_entity_id: number | null;
  trigger_context: string;
  subject: string | null;
  body: string;
  attachments_note: string | null;
  status: OutboxStatus;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AiUsageLogRow {
  id: number;
  feature_name: string;
  provider: string;
  model_name: string;
  tier: AiTier | null;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_eur: number;
  pii_items_masked: number;
  created_at: string;
}

export interface FinancialSettings {
  employerCoeff: number;
  annualFixedCosts: number;
  billableDaysYear: number;
  minMarginPct: number;
  warningMarginPct: number;
  defaultMobilityPremiumPct: number;
  freelanceTargetMarginPct: number;
  freelanceMinMarginPct: number;
}

export interface ByokSettings {
  provider: AiProvider;
  geminiApiKey: string;
  openrouterApiKey: string;
  ollamaUrl: string;
  fastModel: string;
  expertModel: string;
  enableSearchGrounding: boolean;
}

export interface UiSettings {
  activeVertical: VerticalId;
  theme: 'light' | 'dark';
  onboardingCompleted: boolean;
}

export const DEFAULT_FINANCIAL_SETTINGS: FinancialSettings = {
  employerCoeff: 1.45,
  annualFixedCosts: 3000,
  billableDaysYear: 218,
  minMarginPct: 28,
  warningMarginPct: 32,
  defaultMobilityPremiumPct: 10,
  freelanceTargetMarginPct: 15,
  freelanceMinMarginPct: 12,
};

export const DEFAULT_BYOK_SETTINGS: ByokSettings = {
  provider: 'manual',
  geminiApiKey: '',
  openrouterApiKey: '',
  ollamaUrl: 'http://localhost:11434',
  fastModel: 'gemini-2.5-flash',
  expertModel: 'gemini-2.5-pro',
  enableSearchGrounding: true,
};

export const DEFAULT_UI_SETTINGS: UiSettings = {
  activeVertical: 'it-digital',
  theme: 'light',
  onboardingCompleted: false,
};

export const REQUIRED_TABLES = [
  'settings',
  'accounts',
  'contacts',
  'signals',
  'opportunities',
  'talents',
  'talent_financials',
  'proposals',
  'activities',
  'outbox_queue',
  'ai_usage_logs',
] as const;

export const SETTINGS_KEYS = {
  FINANCIAL: 'financial_settings',
  BYOK: 'byok_settings',
  UI: 'ui_settings',
  NDA_DICTIONARY: 'nda_dictionary',
} as const;
