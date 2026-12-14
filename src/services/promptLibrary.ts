import type { VerticalId } from '../db/types';
import { getVerticalCartridge } from '../domain/verticals';

export interface StructuredPromptSpec {
  featureName: string;
  tier: 'fast' | 'expert' | 'search';
  systemInstruction: string;
  userPrompt: string;
  useSearchGrounding?: boolean;
}

function formatRejectionFeedback(recentRejectionReasons: string[]): string {
  const cleaned = recentRejectionReasons.map((r) => r.trim()).filter(Boolean).slice(0, 5);
  if (cleaned.length === 0) return '';
  return `\nCONTRAINTES DE STYLE (5 derniers motifs de refus de l'utilisateur à éviter absolument) :\n${cleaned
    .map((r, i) => `${i + 1}. ${r}`)
    .join('\n')}\n`;
}

/**
 * 1. Débrief Vocal Express post-RDV -> structuration JSON + brouillon CR pour le Sas 1-Clic
 */
export function buildVoiceDebriefPrompt(params: {
  vertical: VerticalId;
  transcript: string;
  relatedAccountName?: string;
  recipientName?: string;
  recentRejectionReasons?: string[];
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  return {
    featureName: 'Débrief Vocal Express',
    tier: 'fast',
    systemInstruction:
      'Tu es un assistant senior pour Ingénieur d’Affaires ESN (verticale ' +
      cartridge.name +
      '). Réponds UNIQUEMENT en JSON valide sans texte hors JSON. Conserve scrupuleusement tous les jetons anonymisés tels que [CANDIDAT_01], [EMAIL_1], [CLIENT_CONFIDENTIEL_1].',
    userPrompt: `Transforme cette note brute post-RDV en compte-rendu structuré et propose un brouillon d'email de suivi sobre et factuel.
Contexte compte : ${params.relatedAccountName ?? 'Non précisé'}
Interlocuteur : ${params.recipientName ?? 'Décideur'}
${formatRejectionFeedback(params.recentRejectionReasons ?? [])}
Note brute :
"""
${params.transcript}
"""

Format JSON attendu :
{
  "activity_summary": "Résumé opérationnel en 2 phrases",
  "key_takeaways": ["Point clé 1", "Point clé 2"],
  "next_action": "Prochaine action concrète",
  "next_action_days_from_now": 3,
  "detected_tjm": null,
  "followup_email": {
    "subject": "Objet sobre et précis",
    "body": "Corps de l'email prêt à relire dans le Sas d'approbation"
  }
}`,
  };
}

/**
 * 2. Radar de Besoins & Signaux d'Affaires (Search Grounding ou Mode 0 €)
 */
export function buildRadarPrompt(params: {
  vertical: VerticalId;
  queryOrAccount: string;
  location?: string;
  pastedSourceText?: string;
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  const hasPasted = Boolean(params.pastedSourceText && params.pastedSourceText.trim().length > 0);
  return {
    featureName: 'Radar Signaux & Besoins',
    tier: hasPasted ? 'fast' : 'search',
    useSearchGrounding: !hasPasted,
    systemInstruction:
      `Tu es un analyste Business Development ESN expert en ${cartridge.name}. Sources prioritaires : ${cartridge.priorityRadarSources.join(', ')}. Décideurs cibles : ${cartridge.decisionMakers.join(', ')}. Réponds UNIQUEMENT en JSON valide.`,
    userPrompt: `Analyse la cible suivante et identifie les signaux d'affaires actuels (offres ouvertes > 30j, appels d'offres BOAMP, nominations récentes, levées/investissements), les ESN concurrentes probables en place et les besoins futurs inférés à 2-6 mois.

Cible / Requête : ${params.queryOrAccount}
Zone géographique : ${params.location ?? 'France'}
${
  hasPasted
    ? `\nTexte source collé par l'utilisateur :\n"""\n${params.pastedSourceText}\n"""`
    : '\nEffectue une recherche web temps réel ciblée.'
}

Format JSON attendu :
{
  "account": {
    "name": "Nom du compte",
    "sector": "Secteur",
    "location": "Ville",
    "size_tier": "ETI",
    "incumbent_competitors": ["ESN 1", "ESN 2"],
    "opportunity_score": 78,
    "dossier_md": "Synthèse enjeux & angles d'attaque en Markdown"
  },
  "signals": [
    {
      "signal_type": "Tension capacitaire >30j",
      "title": "Titre du signal",
      "description": "Détail factuel",
      "source_name": "APEC / Page carrière / BOAMP",
      "source_url": "",
      "days_open": 35,
      "inferred_future_needs": "Besoins aval à 2-6 mois",
      "urgency_score": 85
    }
  ]
}`,
  };
}

/**
 * 3. Séquence Prospection J0/J+4/J+10 ou Dossier Flash Pré-RDV Compte
 */
export function buildAccountSequencePrompt(params: {
  vertical: VerticalId;
  accountName: string;
  contactName: string;
  contactRole: string;
  signalsContext: string;
  recentRejectionReasons?: string[];
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  return {
    featureName: 'Séquence Approche Compte J0/J+4/J+10',
    tier: 'expert',
    systemInstruction:
      `Tu rédiges des approches commerciales B2B ultra-ciblées et crédibles pour un Ingénieur d'Affaires ${cartridge.name}. Zéro blabla commercial générique. Conserve exactement les jetons anonymisés. Réponds UNIQUEMENT en JSON valide.`,
    userPrompt: `Prépare une séquence d'approche (J0 email, J+4 LinkedIn, J+10 relance valeur) basée sur les signaux détectés.
Compte : ${params.accountName}
Contact : ${params.contactName} (${params.contactRole})
Signaux : ${params.signalsContext}
${formatRejectionFeedback(params.recentRejectionReasons ?? [])}
Format JSON attendu :
{
  "j0_email": { "subject": "...", "body": "..." },
  "j4_linkedin": { "body": "..." },
  "j10_followup": { "subject": "...", "body": "..." },
  "flash_dossier_md": "Dossier flash pré-RDV 1 page en Markdown"
}`,
  };
}

/**
 * 4. Extraction structurée CV (texte déjà anonymisé en amont !)
 */
export function buildCvExtractionPrompt(params: {
  vertical: VerticalId;
  anonymizedCvText: string;
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  const families = cartridge.jobFamilies.map((f) => `${f.id} (${f.label})`).join(', ');
  return {
    featureName: 'Extraction CV Local',
    tier: 'fast',
    systemInstruction:
      `Tu es un recruteur technique senior ${cartridge.name}. Tu analyses un CV strictement anonymisé. N'invente jamais d'identité. Réponds UNIQUEMENT en JSON valide.`,
    userPrompt: `Extrais les informations structurées de ce CV anonymisé et choisis la famille métier la plus proche parmi : ${families}.

CV anonymisé :
"""
${params.anonymizedCvText.slice(0, 12000)}
"""

Format JSON attendu :
{
  "current_title": "Intitulé poste actuel",
  "years_experience": 6,
  "tenure_months": 24,
  "location": "Ville",
  "mobility": "Zone mobilité",
  "job_family_id": "id-famille",
  "skills": ["Compétence 1", "Compétence 2"],
  "availability": "Préavis ou disponibilité",
  "dc_anonymized_md": "Fiche Dossier de Compétences 1 page strictement anonymisée (AUCUN nom, email, téléphone, adresse ou lien)"
}`,
  };
}

/**
 * 5. Stratégie d'Acquisition Candidat (tier Expert)
 */
export function buildTalentAcquisitionPrompt(params: {
  vertical: VerticalId;
  talentSummary: string;
  pnlContext: string;
  recentRejectionReasons?: string[];
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  return {
    featureName: "Stratégie d'Acquisition Talent",
    tier: 'expert',
    systemInstruction:
      `Tu es un chasseur de têtes et Business Manager senior ${cartridge.name}. Conserve les jetons anonymisés. Réponds UNIQUEMENT en JSON valide.`,
    userPrompt: `Produis une stratégie d'acquisition complète (diagnostic attractivité, cycle 2-3 ans, frustrants probables, angle d'accroche, grille d'entretien, arguments de closing) et un premier message LinkedIn d'approche.
Profil : ${params.talentSummary}
Équation P&L : ${params.pnlContext}
${formatRejectionFeedback(params.recentRejectionReasons ?? [])}
Format JSON attendu :
{
  "strategy_md": "Stratégie complète structurée en Markdown",
  "first_linkedin_message": "Message d'accroche court, personnalisé et non agressif"
}`,
  };
}

/**
 * 6. Usine à Propales 3 Scénarios depuis CCTP anonymisé (tier Expert)
 */
export function buildProposalCctpPrompt(params: {
  vertical: VerticalId;
  opportunityTitle: string;
  anonymizedCctpText: string;
  minMarginPct: number;
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  return {
    featureName: 'Usine à Propales 3 Scénarios',
    tier: 'expert',
    systemInstruction:
      `Tu es Directeur d'Agence / Bid Manager ESN en ${cartridge.name}. Tu construis des propositions commerciales rentables (marge plancher ${params.minMarginPct} %). Conserve les jetons NDA. RÈGLE CRITIQUE : ne mentionne JAMAIS le CJM, les coûts internes, les salaires ou les pourcentages de marge dans les champs destinés au client (cctp_summary_md, pitch, deliverables, sla, cover_email). Réponds UNIQUEMENT en JSON valide.`,
    userPrompt: `Analyse ce CCTP / fiche de besoin anonymisé pour "${params.opportunityTitle}" et construis 3 scénarios chiffrés (Tactique AT, Optimisé Binôme, Valeur Workpackage/CDS avec SLA).

CCTP anonymisé :
"""
${params.anonymizedCctpText.slice(0, 14000)}
"""

Format JSON attendu :
{
  "cctp_summary_md": "Synthèse exigences, risques majeurs et 5 questions client à poser",
  "scenario_at": { "name": "Tactique AT", "pitch": "...", "headcount": 1, "tjm": 650, "cjm": 430, "duration_months": 6, "deliverables": ["..."] },
  "scenario_binome": { "name": "Optimisé Binôme", "pitch": "...", "headcount": 2, "tjm": 690, "cjm": 435, "duration_months": 6, "deliverables": ["..."] },
  "scenario_value": { "name": "Valeur Workpackage SLA", "pitch": "...", "headcount": 2, "tjm": 740, "cjm": 445, "duration_months": 6, "deliverables": ["..."], "sla": "..." },
  "recommended_scenario": "Optimisé Binôme",
  "cover_email": { "subject": "...", "body": "..." }
}`,
  };
}

/**
 * 7. Mode Prépa Entretien ESN (Mini Business Plan Territorial)
 */
export function buildEsnPrepPlanPrompt(params: {
  esnName: string;
  cityRegion: string;
  vertical: VerticalId;
}): StructuredPromptSpec {
  const cartridge = getVerticalCartridge(params.vertical);
  return {
    featureName: 'Prépa Entretien ESN (Business Plan)',
    tier: 'expert',
    useSearchGrounding: true,
    systemInstruction:
      `Tu es un coach Directeur Commercial ESN expert en ${cartridge.name}. Produis un Mini Business Plan Territorial crédible, chiffré et actionnable pour un entretien d'Ingénieur d'Affaires. Réponds UNIQUEMENT en JSON valide.`,
    userPrompt: `Construis un Mini Business Plan Territorial pour un entretien chez l'ESN "${params.esnName}" sur la zone "${params.cityRegion}" (verticale ${cartridge.name}).

Format JSON attendu :
{
  "executive_summary_md": "Positionnement de l'ESN et thèse de développement territorial",
  "target_accounts": [
    { "name": "Compte local", "sector": "Secteur", "open_needs": "Besoins techniques probables", "attack_angle": "Angle d'attaque" }
  ],
  "attack_angles": ["Angle 1", "Angle 2", "Angle 3"],
  "sample_profiles": [
    { "title": "Profil type 1", "brut_fixe": 56000, "tjm_target": 680, "rationale": "Pourquoi ce profil" },
    { "title": "Profil type 2", "brut_fixe": 48000, "tjm_target": 580, "rationale": "Pourquoi ce profil" }
  ],
  "ramp_up_6m": [
    { "month": "M1", "meetings": 8, "open_needs": 3, "placements": 0, "revenue_eur": 0, "margin_eur": 0 }
  ]
}`,
  };
}
