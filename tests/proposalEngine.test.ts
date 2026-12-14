import { describe, expect, it } from 'vitest';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import {
  buildDefaultThreeScenarios,
  buildLocalEsnPrepPlan,
  evaluateProposalScenario,
} from '../src/domain/proposalEngine';

describe('Proposal Engine & Mode Prépa Entretien ESN (0 Token)', () => {
  it('chiffre exactement 3 scénarios et déclenche l’alerte sous le plancher 28 %', () => {
    const healthy = evaluateProposalScenario({
      id: 'binome',
      name: 'Optimisé Binôme',
      pitch: 'Binôme Senior + Confirmé',
      headcount: 2,
      tjm: 700,
      cjm: 450,
      durationMonths: 6,
      deliverables: ['Livrable 1'],
    });
    // 2 * 6 * 18 = 216 j.h ; CA = 151 200 € ; Coût = 97 200 € ; Marge = 54 000 € (35.71 %)
    expect(healthy.billedDaysTotal).toBe(216);
    expect(healthy.totalRevenueEur).toBe(151200);
    expect(healthy.totalMarginEur).toBe(54000);
    expect(healthy.marginPct).toBeCloseTo(35.71, 2);
    expect(healthy.healthColor).toBe('green');
    expect(healthy.isBelowMinMargin).toBe(false);

    const lowMargin = evaluateProposalScenario({
      id: 'at',
      name: 'Tactique AT',
      pitch: 'Sous-margé',
      headcount: 1,
      tjm: 550,
      cjm: 430, // (550-430)/550 = 21.82 % < 28 %
      durationMonths: 6,
      deliverables: [],
    });
    expect(lowMargin.marginPct).toBeCloseTo(21.82, 2);
    expect(lowMargin.healthColor).toBe('red');
    expect(lowMargin.isBelowMinMargin).toBe(true);
  });

  it('génère et persiste une proposition 3 scénarios dans la table SQLite proposals', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const opp = db.listOpportunities()[0];
    const bundle = buildDefaultThreeScenarios({
      opportunity: opp,
      accountName: 'FinPulse Bank',
      vertical: 'it-digital',
      cctpText: 'Migration Snowflake/dbt 12 mois avec SLA de livraison.',
    });

    const evalReco = evaluateProposalScenario(bundle.scenarios.binome);
    const id = await db.createProposal({
      opportunityId: opp.id,
      version: 'V2',
      cctpSummaryMd: bundle.cctpSummaryMd,
      scenarioAtJson: JSON.stringify(bundle.scenarios.at),
      scenarioBinomeJson: JSON.stringify(bundle.scenarios.binome),
      scenarioValueJson: JSON.stringify(bundle.scenarios.value),
      recommendedScenario: bundle.recommendedScenario,
      estimatedMarginPct: evalReco.marginPct,
      status: 'Pret',
    });

    const saved = db.listProposals().find((p) => p.id === id);
    expect(saved).toBeDefined();
    expect(saved?.version).toBe('V2');
    expect(saved?.estimated_margin_pct).toBeCloseTo(evalReco.marginPct, 2);

    db.close();
  });

  it('construit un Mini Business Plan Territorial ESN complet (10 comptes, 3 angles, 2 profils Talent P&L, ramp-up 6 mois)', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const plan = buildLocalEsnPrepPlan({
      esnName: 'Alten',
      cityRegion: 'Toulouse',
      vertical: 'ingenierie-industrie',
      localAccounts: db.listAccounts(),
      localSignals: db.listSignals(),
    });

    expect(plan.targetAccounts).toHaveLength(10);
    // Intègre d'abord les comptes locaux SQLite de la verticale Ingénierie
    expect(plan.targetAccounts[0].source).toBe('base-locale');
    expect(plan.attackAngles).toHaveLength(3);
    expect(plan.sampleProfiles).toHaveLength(2);
    expect(plan.sampleProfiles[0].pnl.calculatedCjm).toBeGreaterThan(200);
    expect(plan.sampleProfiles[0].pnl.verdict).toBeTruthy();

    expect(plan.rampUp6Months).toHaveLength(6);
    expect(plan.total6mRevenueEur).toBe(plan.rampUp6Months[5].cumulativeRevenueEur);
    expect(plan.total6mMarginEur).toBe(plan.rampUp6Months[5].cumulativeMarginEur);
    expect(plan.total6mRevenueEur).toBeGreaterThan(plan.total6mMarginEur);

    db.close();
  });
});
