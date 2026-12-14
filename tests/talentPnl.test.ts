import { describe, expect, it } from 'vitest';
import { calculateTalentPnl, computeMarketLiquidity } from '../src/domain/talentPnl';
import { estimateMarketCompensation, inferFutureNeedsFromSignal } from '../src/domain/verticals';
import type { OpportunityRow, SignalRow } from '../src/db/types';

describe('Talent P&L Engine — Formules Mathématiques Exactes & Verdicts', () => {
  it('applique exactement la prime de mobilité sur le Brut Fixe uniquement (hors variable)', () => {
    // Brut Fixe = 60 000 €, Variable = 5 000 €, Prime mobilité = 10 % -> Brut recrutement = 66 000 €
    // Coût employeur = (66 000 + 5 000) * 1.45 + 3 000 = 71 000 * 1.45 + 3 000 = 105 950 €
    // CJM = 105 950 / 218 = 486.00917... -> 486.01 €
    // TJM cible = 750 € -> Marge = (750 - 486.0091743) / 750 * 100 = 35.19877% -> 35.20 %
    // Contribution annuelle = (750 - 486.0091743) * 218 = 57 550 €
    // J_ic,max = floor(218 - 105 950 / (750 * 0.72)) = floor(218 - 196.2037) = 21 jours
    const res = calculateTalentPnl({
      brutFixe: 60000,
      estVariable: 5000,
      mobilityPremiumPct: 10,
      tjmTarget: 750,
      marketLiquidityScore: 80,
    });

    expect(res.brutRecrutement).toBe(66000);
    expect(res.annualEmployerCost).toBe(105950);
    expect(res.calculatedCjm).toBeCloseTo(486.01, 2);
    expect(res.marginPctTarget).toBeCloseTo(35.2, 2);
    expect(res.annualGrossMarginTarget).toBeCloseTo(57550, 0);
    expect(res.maxBenchDays).toBe(21);
    expect(res.healthColor).toBe('green');
    // J_ic,max = 21 < 25 -> doit basculer sur GO_SUR_MISSION_SIGNEE malgré marge >= 32 % et liquidité 80
    expect(res.verdict).toBe('GO_SUR_MISSION_SIGNEE');
  });

  it('retourne GO_RECRUTEMENT_PROFIL pour un profil Senior rentable avec coussin >= 25j et liquidité >= 60', () => {
    // Brut 58k + 10% = 63 800 € -> Coût = 63 800 * 1.45 + 3 000 = 95 510 €
    // CJM = 95 510 / 218 = 438.12 €
    // TJM 740 € -> Marge = 40.79 % >= 32 %
    // J_ic,max = floor(218 - 95 510 / (740 * 0.72)) = floor(218 - 179.26) = 38 jours >= 25
    const res = calculateTalentPnl({
      brutFixe: 58000,
      mobilityPremiumPct: 10,
      tjmTarget: 740,
      marketLiquidityScore: 75,
    });

    expect(res.annualEmployerCost).toBe(95510);
    expect(res.calculatedCjm).toBeCloseTo(438.12, 2);
    expect(res.marginPctTarget).toBeCloseTo(40.79, 2);
    expect(res.maxBenchDays).toBe(38);
    expect(res.healthColor).toBe('green');
    expect(res.verdict).toBe('GO_RECRUTEMENT_PROFIL');
  });

  it('retourne GO_SUR_MISSION_SIGNEE avec alerte orange pour un profil Junior entre 28 % et 32 % de marge', () => {
    // Brut 42k, prime 0% (junior disponible) -> Coût = 42 000 * 1.45 + 3 000 = 63 900 €
    // CJM = 63 900 / 218 = 293.12 €
    // TJM 420 € -> Marge = (420 - 293.119) / 420 = 30.21 % (entre 28 et 32 -> orange)
    const res = calculateTalentPnl({
      brutFixe: 42000,
      mobilityPremiumPct: 0,
      tjmTarget: 420,
      marketLiquidityScore: 85,
    });

    expect(res.marginPctTarget).toBeCloseTo(30.21, 2);
    expect(res.healthColor).toBe('orange');
    expect(res.verdict).toBe('GO_SUR_MISSION_SIGNEE');
  });

  it('retourne PRIVILEGIER_FREELANCE pour un profil Expert trop cher en CDI mais viable en sous-traitance >= 12 %', () => {
    // Brut 95k + 10% = 104 500 € -> Coût = 154 525 € -> CJM = 708.83 €
    // TJM 880 € -> Marge CDI = 19.45 % < 28 % (rouge)
    // Freelance achat 740 € -> Marge freelance = (880 - 740) / 880 = 15.91 % >= 12 %
    const res = calculateTalentPnl({
      brutFixe: 95000,
      mobilityPremiumPct: 10,
      tjmTarget: 880,
      freelanceAltTjmCost: 740,
      marketLiquidityScore: 70,
    });

    expect(res.marginPctTarget).toBeLessThan(28);
    expect(res.healthColor).toBe('red');
    expect(res.freelanceComparison.freelanceMarginPct).toBeCloseTo(15.91, 2);
    expect(res.freelanceComparison.isViable).toBe(true);
    expect(res.verdict).toBe('PRIVILEGIER_FREELANCE');
  });

  it('retourne NO_GO_RENTABILITE lorsque CDI < 28 % et freelance < 12 %', () => {
    const res = calculateTalentPnl({
      brutFixe: 55000,
      mobilityPremiumPct: 10,
      tjmTarget: 500,
      freelanceAltTjmCost: 460, // 8 % < 12 %
      marketLiquidityScore: 50,
    });

    expect(res.marginPctTarget).toBeLessThan(28);
    expect(res.freelanceComparison.freelanceMarginPct).toBeCloseTo(8, 1);
    expect(res.verdict).toBe('NO_GO_RENTABILITE');
  });

  it('simule fidèlement la dégradation de marge en cas de jours d’intercontrat', () => {
    const base = calculateTalentPnl({
      brutFixe: 55000,
      mobilityPremiumPct: 10,
      tjmTarget: 700,
      simulatedBenchDays: 0,
    });
    const withBench = calculateTalentPnl({
      brutFixe: 55000,
      mobilityPremiumPct: 10,
      tjmTarget: 700,
      simulatedBenchDays: 40,
    });

    expect(withBench.simulatedBench.effectiveBilledDays).toBe(178);
    expect(withBench.simulatedBench.effectiveMarginPct).toBeLessThan(base.marginPctTarget);
    expect(withBench.simulatedBench.isAboveMinMargin).toBe(false);
  });

  it('calcule les décotes régionales (-12 % IT / -10 % Ingénierie) et l’inférence de besoins futurs', () => {
    const itIdf = estimateMarketCompensation('it-digital', 'data-ai', 'Senior', 'IDF');
    const itReg = estimateMarketCompensation('it-digital', 'data-ai', 'Senior', 'Regions');
    expect(itReg.salaryMid).toBeLessThan(itIdf.salaryMid);
    expect(itReg.salaryMid / itIdf.salaryMid).toBeCloseTo(0.88, 1);

    const ingIdf = estimateMarketCompensation('ingenierie-industrie', 'systemes-embarques', 'Senior', 'IDF');
    const ingReg = estimateMarketCompensation('ingenierie-industrie', 'systemes-embarques', 'Senior', 'Regions');
    expect(ingReg.salaryMid / ingIdf.salaryMid).toBeCloseTo(0.9, 1);

    const rules = inferFutureNeedsFromSignal(
      'ingenierie-industrie',
      'Ouverture nouvelle ligne usine et investissement industriel Grenoble',
    );
    expect(rules.length).toBeGreaterThan(0);
    expect(rules[0].inferredNeeds.join(' ')).toContain('Automaticiens');
  });

  it('évalue la liquidité marché depuis les signaux et opportunités locaux', () => {
    const signals = [
      {
        id: 1,
        account_id: 1,
        signal_type: 'Tension capacitaire >30j',
        title: 'Senior Data Engineer Snowflake dbt',
        description: 'Python Airflow',
        source_name: 'APEC',
        source_url: null,
        published_at: null,
        days_open: 45,
        repost_count: 2,
        inferred_future_needs: null,
        urgency_score: 90,
        is_processed: 0,
        detected_at: '',
      },
    ] satisfies SignalRow[];

    const opps = [
      {
        id: 1,
        account_id: 1,
        contact_id: null,
        title: 'Renfort Snowflake Python',
        contract_model: 'AT',
        required_skills: JSON.stringify(['Snowflake', 'Python', 'dbt']),
        location: 'Paris',
        remote_policy: null,
        estimated_tjm: 740,
        duration_months: 6,
        probability: 60,
        stage: 'Sourcing',
        next_action: null,
        next_action_date: null,
        loss_reason: null,
        created_at: '',
        updated_at: '',
      },
    ] satisfies OpportunityRow[];

    const liq = computeMarketLiquidity(['Python', 'Snowflake', 'dbt'], signals, opps);
    expect(liq.matchedSignalsCount).toBe(1);
    expect(liq.matchedOpportunitiesCount).toBe(1);
    expect(liq.liquidityScore).toBeGreaterThanOrEqual(60);
  });
});
