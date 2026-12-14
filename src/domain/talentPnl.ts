import {
  DEFAULT_FINANCIAL_SETTINGS,
  type FinancialSettings,
  type OpportunityRow,
  type SignalRow,
  type TalentPnlVerdict,
} from '../db/types';

export type MarginHealthColor = 'green' | 'orange' | 'red';

export interface TalentPnlInput {
  /** Salaire brut fixe actuel (ou de référence avant prime de mobilité) */
  brutFixe: number;
  /** Part variable annuelle brute */
  estVariable?: number;
  /** Prime de mobilité débauchage en % (0 à 20 %, défaut 10 %, appliquée au Brut Fixe uniquement) */
  mobilityPremiumPct?: number;
  /** Coefficient charges patronales (défaut 1,45 Syntec) */
  employerCoeff?: number;
  /** Frais fixes annuels par consultant en € (défaut 3 000 €) */
  annualFixedCosts?: number;
  /** Nombre de jours productifs facturables par an (défaut 218 j) */
  billableDaysYear?: number;
  /** TJM scénario conservateur / Grand Compte (€) */
  tjmConservative?: number;
  /** TJM scénario cible / Marché (€) */
  tjmTarget: number;
  /** TJM scénario optimiste / Niche (€) */
  tjmOptimistic?: number;
  /** Marge brute plancher m_min en % (défaut 28 %) */
  minMarginPct?: number;
  /** Seuil d'alerte orange / marge confortable en % (défaut 32 %) */
  warningMarginPct?: number;
  /** Jours d'intercontrat simulés sur l'année (défaut 0) */
  simulatedBenchDays?: number;
  /** Coût d'achat TJM d'un freelance équivalent (€) */
  freelanceAltTjmCost?: number | null;
  /** Marge cible sous-traitance freelance en % (défaut 15 %) */
  freelanceTargetMarginPct?: number;
  /** Marge plancher sous-traitance freelance en % (défaut 12 %) */
  freelanceMinMarginPct?: number;
  /** Indice de liquidité marché (0 à 100) issu des offres/signaux locaux */
  marketLiquidityScore?: number;
}

export interface ScenarioPnlMetrics {
  label: 'Conservateur' | 'Cible' | 'Optimiste';
  tjm: number;
  marginPct: number;
  dailyMarginEur: number;
  annualGrossMarginEur: number;
  maxBenchDays: number;
  healthColor: MarginHealthColor;
}

export interface TalentPnlResult {
  brutFixeBase: number;
  brutRecrutement: number;
  estVariable: number;
  mobilityPremiumPct: number;
  employerCoeff: number;
  annualFixedCosts: number;
  billableDaysYear: number;
  annualEmployerCost: number;
  calculatedCjm: number;
  scenarios: {
    conservative: ScenarioPnlMetrics;
    target: ScenarioPnlMetrics;
    optimistic: ScenarioPnlMetrics;
  };
  marginPctTarget: number;
  annualGrossMarginTarget: number;
  maxBenchDays: number;
  healthColor: MarginHealthColor;
  simulatedBench: {
    benchDays: number;
    effectiveBilledDays: number;
    effectiveAnnualRevenueEur: number;
    effectiveAnnualMarginEur: number;
    effectiveMarginPct: number;
    isAboveMinMargin: boolean;
  };
  freelanceComparison: {
    freelanceCostTjm: number | null;
    freelanceMarginPct: number | null;
    freelanceAnnualMarginEur: number | null;
    maxBuyTjmForTargetMargin: number;
    maxBuyTjmForMinMargin: number;
    isViable: boolean;
  };
  marketLiquidityScore: number;
  verdict: TalentPnlVerdict;
  verdictRationale: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function safeFinite(value: number | undefined | null, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getMarginHealthColor(
  marginPct: number,
  minMarginPct: number,
  warningMarginPct: number,
): MarginHealthColor {
  // Vérifie le plancher rouge EN PREMIER pour éviter tout badge vert sur un NO-GO
  if (marginPct < minMarginPct) return 'red';
  if (marginPct >= Math.max(warningMarginPct, minMarginPct)) return 'green';
  return 'orange';
}

function computeScenario(
  label: ScenarioPnlMetrics['label'],
  tjm: number,
  annualEmployerCost: number,
  cjm: number,
  billableDaysYear: number,
  minMarginPct: number,
  warningMarginPct: number,
): ScenarioPnlMetrics {
  const safeTjm = Math.max(0, safeFinite(tjm, 0));
  const dailyMarginEur = safeTjm - cjm;
  const rawMarginPct = safeTjm > 0 ? (dailyMarginEur / safeTjm) * 100 : -100;
  const roundedMarginPct = round2(rawMarginPct);
  const annualGrossMarginEur = dailyMarginEur * billableDaysYear;

  const minMarginRatio = minMarginPct / 100;
  let maxBenchDays = 0;
  if (safeTjm > 0 && minMarginRatio < 1) {
    const minBillableDaysNeeded = annualEmployerCost / (safeTjm * (1 - minMarginRatio));
    maxBenchDays = Math.max(0, Math.floor(billableDaysYear - minBillableDaysNeeded));
  }

  return {
    label,
    tjm: round2(safeTjm),
    marginPct: roundedMarginPct,
    dailyMarginEur: round2(dailyMarginEur),
    annualGrossMarginEur: round2(annualGrossMarginEur),
    maxBenchDays,
    healthColor: getMarginHealthColor(roundedMarginPct, minMarginPct, warningMarginPct),
  };
}

/**
 * Moteur déterministe « Talent P&L Engine » (0 token).
 *
 * Formules exactes (Section 3.1 + Décision 4) :
 * - Brut Recrutement = Brut Fixe × (1 + prime_mobilité / 100)
 * - Coût Employeur Annuel = (Brut Recrutement + Variable) × C_charges + F_annuels
 * - CJM = Coût Employeur Annuel / J_prod
 * - Marge Brute (%) = ((TJM - CJM) / TJM) × 100
 * - Contribution Annuelle (€) = (TJM - CJM) × J_prod
 * - J_ic,max = max(0, floor(J_prod - Coût Employeur Annuel / (TJM × (1 - m_min))))
 */
export function calculateTalentPnl(
  input: TalentPnlInput,
  defaults: FinancialSettings = DEFAULT_FINANCIAL_SETTINGS,
): TalentPnlResult {
  const brutFixeBase = Math.max(0, safeFinite(input.brutFixe, 0));
  const estVariable = Math.max(0, safeFinite(input.estVariable, 0));
  const mobilityPremiumPct = clamp(
    safeFinite(input.mobilityPremiumPct, defaults.defaultMobilityPremiumPct),
    0,
    100,
  );
  const employerCoeff = clamp(safeFinite(input.employerCoeff, defaults.employerCoeff), 1, 5);
  const annualFixedCosts = Math.max(0, safeFinite(input.annualFixedCosts, defaults.annualFixedCosts));
  const billableDaysYear = Math.max(
    1,
    Math.round(safeFinite(input.billableDaysYear, defaults.billableDaysYear)),
  );
  const minMarginPct = clamp(safeFinite(input.minMarginPct, defaults.minMarginPct), 0, 95);
  const warningMarginPct = Math.max(
    minMarginPct,
    clamp(safeFinite(input.warningMarginPct, defaults.warningMarginPct), 0, 99),
  );
  const freelanceMinMarginPct = clamp(
    safeFinite(input.freelanceMinMarginPct, defaults.freelanceMinMarginPct),
    0,
    95,
  );
  const freelanceTargetMarginPct = Math.max(
    freelanceMinMarginPct,
    clamp(safeFinite(input.freelanceTargetMarginPct, defaults.freelanceTargetMarginPct), 0, 95),
  );
  const marketLiquidityScore = clamp(Math.round(safeFinite(input.marketLiquidityScore, 50)), 0, 100);

  const tjmTarget = Math.max(0, safeFinite(input.tjmTarget, 0));
  const tjmConservative = Math.max(
    0,
    safeFinite(input.tjmConservative, Math.round(tjmTarget * 0.9)),
  );
  const tjmOptimistic = Math.max(
    0,
    safeFinite(input.tjmOptimistic, Math.round(tjmTarget * 1.1)),
  );

  // Prime de mobilité appliquée sur le Brut Fixe uniquement (Décision 4)
  const brutRecrutement = brutFixeBase * (1 + mobilityPremiumPct / 100);
  const annualEmployerCost = (brutRecrutement + estVariable) * employerCoeff + annualFixedCosts;
  const rawCjm = annualEmployerCost / billableDaysYear;

  const conservative = computeScenario(
    'Conservateur',
    tjmConservative,
    annualEmployerCost,
    rawCjm,
    billableDaysYear,
    minMarginPct,
    warningMarginPct,
  );
  const target = computeScenario(
    'Cible',
    tjmTarget,
    annualEmployerCost,
    rawCjm,
    billableDaysYear,
    minMarginPct,
    warningMarginPct,
  );
  const optimistic = computeScenario(
    'Optimiste',
    tjmOptimistic,
    annualEmployerCost,
    rawCjm,
    billableDaysYear,
    minMarginPct,
    warningMarginPct,
  );

  // Simulation d'intercontrat effectif
  const benchDays = clamp(
    Math.round(safeFinite(input.simulatedBenchDays, 0)),
    0,
    billableDaysYear,
  );
  const effectiveBilledDays = Math.max(0, billableDaysYear - benchDays);
  const effectiveAnnualRevenueEur = tjmTarget * effectiveBilledDays;
  const effectiveAnnualMarginEur = effectiveAnnualRevenueEur - annualEmployerCost;
  const effectiveMarginPct = round2(
    effectiveAnnualRevenueEur > 0
      ? (effectiveAnnualMarginEur / effectiveAnnualRevenueEur) * 100
      : -100,
  );

  // Comparatif sous-traitance freelance
  const maxBuyTjmForTargetMargin = round2(tjmTarget * (1 - freelanceTargetMarginPct / 100));
  const maxBuyTjmForMinMargin = round2(tjmTarget * (1 - freelanceMinMarginPct / 100));
  const freelanceCostTjm =
    input.freelanceAltTjmCost !== undefined &&
    input.freelanceAltTjmCost !== null &&
    Number.isFinite(input.freelanceAltTjmCost)
      ? Math.max(0, input.freelanceAltTjmCost)
      : null;

  let freelanceMarginPct: number | null = null;
  let freelanceAnnualMarginEur: number | null = null;
  if (freelanceCostTjm !== null && tjmTarget > 0) {
    freelanceMarginPct = round2(((tjmTarget - freelanceCostTjm) / tjmTarget) * 100);
    freelanceAnnualMarginEur = round2((tjmTarget - freelanceCostTjm) * billableDaysYear);
  }
  const freelanceViable =
    freelanceMarginPct !== null && freelanceMarginPct >= freelanceMinMarginPct;

  // Logique de Verdict automatique (Section 3.1)
  let verdict: TalentPnlVerdict;
  let verdictRationale: string;

  if (
    target.marginPct >= warningMarginPct &&
    target.maxBenchDays >= 25 &&
    marketLiquidityScore >= 60
  ) {
    verdict = 'GO_RECRUTEMENT_PROFIL';
    verdictRationale = `Marge cible solide (${target.marginPct.toFixed(1)} % ≥ ${warningMarginPct} %), coussin d'intercontrat confortable (${target.maxBenchDays} j ≥ 25 j) et forte liquidité marché (${marketLiquidityScore}/100). Recrutement sur profil recommandé.`;
  } else if (target.marginPct >= minMarginPct) {
    verdict = 'GO_SUR_MISSION_SIGNEE';
    const reasons: string[] = [];
    if (target.marginPct < warningMarginPct) {
      reasons.push(`marge entre ${minMarginPct} % et ${warningMarginPct} % (${target.marginPct.toFixed(1)} %)`);
    }
    if (target.maxBenchDays < 25) {
      reasons.push(`tolérance intercontrat limitée (${target.maxBenchDays} j < 25 j)`);
    }
    if (marketLiquidityScore < 60) {
      reasons.push(`liquidité marché modérée (${marketLiquidityScore}/100 < 60)`);
    }
    verdictRationale = `Rentable dès placement (${target.marginPct.toFixed(1)} % ≥ ${minMarginPct} %), mais ${reasons.join(', ')}. À recruter uniquement sur mission signée ou pré-positionnée.`;
  } else if (freelanceViable && freelanceMarginPct !== null) {
    verdict = 'PRIVILEGIER_FREELANCE';
    verdictRationale = `Marge CDI insuffisante (${target.marginPct.toFixed(1)} % < ${minMarginPct} %) au regard du coût employeur (${Math.round(annualEmployerCost).toLocaleString('fr-FR')} €), mais viable en sous-traitance freelance (${freelanceMarginPct.toFixed(1)} % ≥ ${freelanceMinMarginPct} %, zéro risque d'intercontrat).`;
  } else {
    const minRequiredTjm = Math.ceil(rawCjm / (1 - minMarginPct / 100));
    verdict = 'NO_GO_RENTABILITE';
    verdictRationale = `Rentabilité insuffisante en CDI (${target.marginPct.toFixed(1)} % < ${minMarginPct} %)${
      freelanceMarginPct !== null
        ? ` et en sous-traitance freelance (${freelanceMarginPct.toFixed(1)} % < ${freelanceMinMarginPct} %)`
        : ''
    }. Renégocier le TJM (min. ${minRequiredTjm} €) ou la prétention salariale.`;
  }

  return {
    brutFixeBase: round2(brutFixeBase),
    brutRecrutement: round2(brutRecrutement),
    estVariable: round2(estVariable),
    mobilityPremiumPct: round2(mobilityPremiumPct),
    employerCoeff: round2(employerCoeff),
    annualFixedCosts: round2(annualFixedCosts),
    billableDaysYear,
    annualEmployerCost: round2(annualEmployerCost),
    calculatedCjm: round2(rawCjm),
    scenarios: {
      conservative,
      target,
      optimistic,
    },
    marginPctTarget: target.marginPct,
    annualGrossMarginTarget: target.annualGrossMarginEur,
    maxBenchDays: target.maxBenchDays,
    healthColor: target.healthColor,
    simulatedBench: {
      benchDays,
      effectiveBilledDays,
      effectiveAnnualRevenueEur: round2(effectiveAnnualRevenueEur),
      effectiveAnnualMarginEur: round2(effectiveAnnualMarginEur),
      effectiveMarginPct,
      isAboveMinMargin: effectiveMarginPct >= minMarginPct,
    },
    freelanceComparison: {
      freelanceCostTjm: freelanceCostTjm !== null ? round2(freelanceCostTjm) : null,
      freelanceMarginPct,
      freelanceAnnualMarginEur,
      maxBuyTjmForTargetMargin,
      maxBuyTjmForMinMargin,
      isViable: freelanceViable,
    },
    marketLiquidityScore,
    verdict,
    verdictRationale,
  };
}

function normalizeSkill(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export interface MarketLiquidityAssessment {
  liquidityScore: number;
  matchedSignalsCount: number;
  matchedOpportunitiesCount: number;
}

/**
 * Calcule l'Indice de Liquidité Marché (0-100) localement à partir des signaux et opportunités
 * ouverts en SQLite qui matchent les compétences du talent.
 */
export function computeMarketLiquidity(
  talentSkills: string[],
  signals: SignalRow[],
  opportunities: OpportunityRow[],
): MarketLiquidityAssessment {
  const normalizedSkills = talentSkills.map(normalizeSkill).filter((s) => s.length >= 2);
  if (normalizedSkills.length === 0) {
    return { liquidityScore: 25, matchedSignalsCount: 0, matchedOpportunitiesCount: 0 };
  }

  let matchedSignalsCount = 0;
  let signalWeight = 0;

  for (const sig of signals) {
    const haystack = normalizeSkill(
      `${sig.title} ${sig.description ?? ''} ${sig.inferred_future_needs ?? ''}`,
    );
    const hits = normalizedSkills.filter((sk) => haystack.includes(sk)).length;
    if (hits > 0) {
      matchedSignalsCount += 1;
      const tensionBonus = sig.days_open >= 30 ? 1.35 : 1.0;
      signalWeight += Math.min(20, (8 + hits * 4) * tensionBonus);
    }
  }

  let matchedOpportunitiesCount = 0;
  let oppWeight = 0;

  for (const opp of opportunities) {
    if (opp.stage === 'Gagne' || opp.stage === 'Perdu') continue;
    const oppSkills = parseJsonStringArray(opp.required_skills)
      .map(normalizeSkill)
      .filter((s) => s.length >= 2);
    const titleNorm = normalizeSkill(opp.title);
    const hits = normalizedSkills.filter(
      (sk) => oppSkills.some((os) => os.includes(sk) || sk.includes(os)) || titleNorm.includes(sk),
    ).length;
    if (hits > 0) {
      matchedOpportunitiesCount += 1;
      oppWeight += Math.min(25, 12 + hits * 5);
    }
  }

  const rawScore = 20 + signalWeight + oppWeight;
  return {
    liquidityScore: Math.min(100, Math.max(0, Math.round(rawScore))),
    matchedSignalsCount,
    matchedOpportunitiesCount,
  };
}
