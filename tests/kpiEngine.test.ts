import { describe, expect, it } from 'vitest';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import { computeDashboardKpis } from '../src/domain/kpiEngine';

describe('KPI Engine 360° — Top 6 ROI, Entonnoir & Alertes Opérationnelles', () => {
  it('produit le Top 6 ROI (3 clients + 3 candidats), l’entonnoir pondéré et les alertes stagnation/RGPD', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const snapshot = computeDashboardKpis({
      accounts: db.listAccounts(),
      signals: db.listSignals(),
      opportunities: db.listOpportunities(),
      talents: db.listTalents(),
      talentFinancials: db.listTalentFinancials(),
      activities: db.listActivities(),
      verticalFilter: 'all',
    });

    // Top 6 ROI : 3 actions clients + 3 actions candidats classées par ROI décroissant
    expect(snapshot.topClientActions).toHaveLength(3);
    expect(snapshot.topTalentActions).toHaveLength(3);
    expect(snapshot.topClientActions[0].roiScore).toBeGreaterThanOrEqual(
      snapshot.topClientActions[1].roiScore,
    );
    expect(snapshot.topTalentActions[0].roiScore).toBeGreaterThanOrEqual(
      snapshot.topTalentActions[1].roiScore,
    );

    // Entonnoir 360° cohérent
    expect(snapshot.funnel.besoinsOuverts).toBe(5); // 6 opps dont 1 gagnée
    expect(snapshot.funnel.signatures).toBe(1);
    expect(snapshot.funnel.weightedRevenueEur).toBeGreaterThan(0);
    expect(snapshot.funnel.weightedGrossMarginEur).toBeLessThan(snapshot.funnel.weightedRevenueEur);

    // Alertes opérationnelles : relances dues, stagnation > 7j, RGPD >= 22 mois
    expect(snapshot.alerts.dueFollowUps.length).toBeGreaterThanOrEqual(3);
    expect(snapshot.alerts.stagnantDeals.length).toBeGreaterThanOrEqual(2);
    expect(snapshot.alerts.rgpdAlerts.length).toBe(2);
    expect(snapshot.alerts.rgpdAlerts.some((a) => a.severity === 'expired')).toBe(true);
    expect(snapshot.alerts.rgpdAlerts.some((a) => a.severity === 'warning')).toBe(true);

    // Filtrage par verticale
    const itOnly = computeDashboardKpis({
      accounts: db.listAccounts(),
      signals: db.listSignals(),
      opportunities: db.listOpportunities(),
      talents: db.listTalents(),
      talentFinancials: db.listTalentFinancials(),
      activities: db.listActivities(),
      verticalFilter: 'it-digital',
    });
    expect(itOnly.funnel.besoinsOuverts).toBe(3);
    expect(itOnly.funnel.signatures).toBe(0);

    db.close();
  });
});
