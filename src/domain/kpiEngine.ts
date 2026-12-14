import {
  formatOpportunityStage,
  formatTalentStatus,
} from './displayLabels';
import type {
  AccountRow,
  ActivityRow,
  OpportunityRow,
  SignalRow,
  TalentFinancialRow,
  TalentRow,
  VerticalId,
} from '../db/types';

export interface RoiActionItem {
  kind: 'client' | 'talent';
  entityType: 'opportunity' | 'signal' | 'talent';
  entityId: number;
  title: string;
  subtitle: string;
  expectedValueEur: number;
  roiScore: number;
  recommendedStep: string;
}

export interface Funnel360Metrics {
  appels: number;
  rdvClients: number;
  besoinsOuverts: number;
  cvEnvoyes: number;
  entretiensClient: number;
  signatures: number;
  totalPipelineRevenueEur: number;
  weightedRevenueEur: number;
  weightedGrossMarginEur: number;
}

export interface DueFollowUpAlert {
  source: 'activity' | 'opportunity';
  id: number;
  title: string;
  dueDate: string;
  daysOverdue: number;
}

export interface StagnantDealAlert {
  entityType: 'account' | 'opportunity';
  id: number;
  name: string;
  stage: string;
  daysStagnant: number;
}

export interface RgpdTalentAlert {
  talentId: number;
  anonymizedCode: string;
  fullName: string;
  consentDate: string;
  monthsElapsed: number;
  severity: 'warning' | 'expired';
}

export interface DashboardKpiSnapshot {
  topClientActions: RoiActionItem[];
  topTalentActions: RoiActionItem[];
  funnel: Funnel360Metrics;
  alerts: {
    dueFollowUps: DueFollowUpAlert[];
    stagnantDeals: StagnantDealAlert[];
    rgpdAlerts: RgpdTalentAlert[];
  };
}

export interface KpiEngineInput {
  accounts: AccountRow[];
  signals: SignalRow[];
  opportunities: OpportunityRow[];
  talents: TalentRow[];
  talentFinancials: TalentFinancialRow[];
  activities: ActivityRow[];
  verticalFilter?: VerticalId | 'all';
  assumedMarginRate?: number;
  stagnantThresholdDays?: number;
  rgpdWarningMonths?: number;
  rgpdMaxMonths?: number;
  now?: Date;
}

const BILLED_DAYS_PER_MONTH = 18; // ~218 j / 12 mois

function parseDateSafe(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const isoCandidate = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T');
  const parsed = new Date(isoCandidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function diffDays(from: Date, to: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((to.getTime() - from.getTime()) / msPerDay);
}

function diffMonths(from: Date, to: Date): number {
  const years = to.getFullYear() - from.getFullYear();
  const months = to.getMonth() - from.getMonth();
  const dayAdjustment = to.getDate() < from.getDate() ? -1 : 0;
  return Math.max(0, years * 12 + months + dayAdjustment);
}

/**
 * Moteur déterministe de KPIs 360°, Top 6 ROI du Jour et Alertes Opérationnelles (0 token).
 */
export function computeDashboardKpis(input: KpiEngineInput): DashboardKpiSnapshot {
  const now = input.now ?? new Date();
  const verticalFilter = input.verticalFilter ?? 'all';
  const assumedMarginRate = input.assumedMarginRate ?? 0.3;
  const stagnantThresholdDays = input.stagnantThresholdDays ?? 7;
  const rgpdWarningMonths = input.rgpdWarningMonths ?? 22;
  const rgpdMaxMonths = input.rgpdMaxMonths ?? 24;

  const filteredAccounts =
    verticalFilter === 'all'
      ? input.accounts
      : input.accounts.filter((a) => a.vertical === verticalFilter);
  const accountById = new Map<number, AccountRow>(filteredAccounts.map((a) => [a.id, a]));

  const filteredSignals = input.signals.filter((s) => accountById.has(s.account_id));
  const filteredOpportunities = input.opportunities.filter((o) => accountById.has(o.account_id));

  // Dernier calcul P&L par talent
  const latestFinByTalent = new Map<number, TalentFinancialRow>();
  for (const fin of input.talentFinancials) {
    if (!latestFinByTalent.has(fin.talent_id)) {
      latestFinByTalent.set(fin.talent_id, fin);
    }
  }

  // ---- 1. Top 3 Actions Clients (Probabilité × Marge estimée + signaux urgents) ----
  const clientCandidates: RoiActionItem[] = [];

  for (const opp of filteredOpportunities) {
    if (opp.stage === 'Gagne' || opp.stage === 'Perdu') continue;
    const acc = accountById.get(opp.account_id);
    const totalRevenue = opp.estimated_tjm * opp.duration_months * BILLED_DAYS_PER_MONTH;
    const expectedMargin = totalRevenue * assumedMarginRate * (opp.probability / 100);
    const dueDate = parseDateSafe(opp.next_action_date);
    const urgencyBoost = dueDate && diffDays(dueDate, now) >= 0 ? 1.25 : 1.0;

    clientCandidates.push({
      kind: 'client',
      entityType: 'opportunity',
      entityId: opp.id,
      title: `${acc?.name ?? 'Compte'} — ${opp.title}`,
      subtitle: `${formatOpportunityStage(opp.stage)} · TJM ${opp.estimated_tjm} € · Proba ${opp.probability} %`,
      expectedValueEur: Math.round(expectedMargin),
      roiScore: Math.round(expectedMargin * urgencyBoost),
      recommendedStep: opp.next_action ?? 'Relancer le décideur et sécuriser le prochain jalon',
    });
  }

  for (const sig of filteredSignals) {
    if (sig.is_processed === 1) continue;
    const acc = accountById.get(sig.account_id);
    // Valeur estimée d'un signal chaud non encore converti en opportunité
    const proxyMargin = 580 * 6 * BILLED_DAYS_PER_MONTH * assumedMarginRate * (sig.urgency_score / 400);
    const tensionMultiplier = sig.days_open >= 30 ? 1.3 : 1.0;
    clientCandidates.push({
      kind: 'client',
      entityType: 'signal',
      entityId: sig.id,
      title: `${acc?.name ?? 'Prospect'} — ${sig.title}`,
      subtitle: `${sig.signal_type} · Ouvert ${sig.days_open} j · Urgence ${sig.urgency_score}/100`,
      expectedValueEur: Math.round(proxyMargin),
      roiScore: Math.round(proxyMargin * tensionMultiplier),
      recommendedStep: 'Générer séquence approche J0 dans le Sas 1-Clic',
    });
  }

  const topClientActions = clientCandidates
    .sort((a, b) => b.roiScore - a.roiScore)
    .slice(0, 3);

  // ---- 2. Top 3 Actions Candidats (Marge annuelle × Liquidité × Verdict) ----
  const talentCandidates: RoiActionItem[] = [];

  for (const tal of input.talents) {
    if (tal.status === 'Recrute' || tal.status === 'Refuse') continue;
    const fin = latestFinByTalent.get(tal.id);
    const annualMargin = fin ? Math.max(0, fin.annual_gross_margin_target) : 25000;
    const liquidity = fin?.market_liquidity_score ?? 50;
    const verdictBonus =
      fin?.verdict === 'GO_RECRUTEMENT_PROFIL'
        ? 1.3
        : fin?.verdict === 'GO_SUR_MISSION_SIGNEE'
          ? 1.1
          : fin?.verdict === 'PRIVILEGIER_FREELANCE'
            ? 0.85
            : 0.4;
    const stageBonus =
      tal.status === 'Presente client' || tal.status === 'Offre emise'
        ? 1.25
        : tal.status === 'Qualifie'
          ? 1.1
          : 1.0;

    const expectedValue = annualMargin * (liquidity / 100);
    const roiScore = expectedValue * verdictBonus * stageBonus;

    talentCandidates.push({
      kind: 'talent',
      entityType: 'talent',
      entityId: tal.id,
      title: `${tal.anonymized_code} — ${tal.current_title}`,
      subtitle: `${formatTalentStatus(tal.status)} · Marge ${fin ? `${fin.margin_pct_target.toFixed(1)} %` : 'N/C'} · Liquidité ${liquidity}/100`,
      expectedValueEur: Math.round(expectedValue),
      roiScore: Math.round(roiScore),
      recommendedStep:
        tal.status === 'Qualifie'
          ? 'Lancer un Push Profil anonymisé sur les comptes chauds'
          : tal.status === 'Identifie'
            ? "Préparer la stratégie d'acquisition et déposer l'accroche dans le Sas"
            : 'Faire un point closing / suivi entretien client',
    });
  }

  const topTalentActions = talentCandidates
    .sort((a, b) => b.roiScore - a.roiScore)
    .slice(0, 3);

  // ---- 3. Entonnoir 360° & Pipe Pondéré ----
  const appels = input.activities.filter((a) => a.activity_type === 'Appel').length;
  const rdvClients = input.activities.filter((a) => a.activity_type === 'RDV Client').length;
  const besoinsOuverts = filteredOpportunities.filter(
    (o) => o.stage !== 'Gagne' && o.stage !== 'Perdu',
  ).length;
  const cvEnvoyes = filteredOpportunities.filter((o) =>
    ['CV envoyes', 'Entretien client', 'Propale envoyee', 'Negociation', 'Gagne'].includes(o.stage),
  ).length;
  const entretiensClient = filteredOpportunities.filter((o) =>
    ['Entretien client', 'Propale envoyee', 'Negociation', 'Gagne'].includes(o.stage),
  ).length;
  const signatures = filteredOpportunities.filter((o) => o.stage === 'Gagne').length;

  let totalPipelineRevenueEur = 0;
  let weightedRevenueEur = 0;
  for (const opp of filteredOpportunities) {
    if (opp.stage === 'Gagne' || opp.stage === 'Perdu') continue;
    const rev = opp.estimated_tjm * opp.duration_months * BILLED_DAYS_PER_MONTH;
    totalPipelineRevenueEur += rev;
    weightedRevenueEur += rev * (opp.probability / 100);
  }

  const funnel: Funnel360Metrics = {
    appels,
    rdvClients,
    besoinsOuverts,
    cvEnvoyes,
    entretiensClient,
    signatures,
    totalPipelineRevenueEur: Math.round(totalPipelineRevenueEur),
    weightedRevenueEur: Math.round(weightedRevenueEur),
    weightedGrossMarginEur: Math.round(weightedRevenueEur * assumedMarginRate),
  };

  // ---- 4. Alertes Opérationnelles ----
  const dueFollowUps: DueFollowUpAlert[] = [];
  for (const act of input.activities) {
    if (act.is_done === 1 || !act.due_date) continue;
    const due = parseDateSafe(act.due_date);
    if (!due) continue;
    const overdue = diffDays(due, now);
    if (overdue >= 0) {
      dueFollowUps.push({
        source: 'activity',
        id: act.id,
        title: act.summary,
        dueDate: act.due_date,
        daysOverdue: overdue,
      });
    }
  }
  for (const opp of filteredOpportunities) {
    if (opp.stage === 'Gagne' || opp.stage === 'Perdu' || !opp.next_action_date) continue;
    const due = parseDateSafe(opp.next_action_date);
    if (!due) continue;
    const overdue = diffDays(due, now);
    if (overdue >= 0) {
      const acc = accountById.get(opp.account_id);
      dueFollowUps.push({
        source: 'opportunity',
        id: opp.id,
        title: `${acc?.name ?? 'Compte'} — ${opp.next_action ?? opp.title}`,
        dueDate: opp.next_action_date,
        daysOverdue: overdue,
      });
    }
  }
  dueFollowUps.sort((a, b) => b.daysOverdue - a.daysOverdue);

  const stagnantDeals: StagnantDealAlert[] = [];
  for (const acc of filteredAccounts) {
    if (
      acc.pipeline_stage === 'Gagne' ||
      acc.pipeline_stage === 'Perdu' ||
      acc.pipeline_stage === 'Cible'
    ) {
      continue;
    }
    const updated = parseDateSafe(acc.updated_at);
    if (!updated) continue;
    const days = diffDays(updated, now);
    if (days > stagnantThresholdDays) {
      stagnantDeals.push({
        entityType: 'account',
        id: acc.id,
        name: acc.name,
        stage: acc.pipeline_stage,
        daysStagnant: days,
      });
    }
  }
  for (const opp of filteredOpportunities) {
    if (opp.stage === 'Gagne' || opp.stage === 'Perdu') continue;
    const updated = parseDateSafe(opp.updated_at);
    if (!updated) continue;
    const days = diffDays(updated, now);
    if (days > stagnantThresholdDays) {
      stagnantDeals.push({
        entityType: 'opportunity',
        id: opp.id,
        name: opp.title,
        stage: opp.stage,
        daysStagnant: days,
      });
    }
  }
  stagnantDeals.sort((a, b) => b.daysStagnant - a.daysStagnant);

  const rgpdAlerts: RgpdTalentAlert[] = [];
  for (const tal of input.talents) {
    const consent = parseDateSafe(tal.rgpd_consent_date);
    if (!consent) continue;
    const monthsElapsed = diffMonths(consent, now);
    if (monthsElapsed >= rgpdWarningMonths) {
      rgpdAlerts.push({
        talentId: tal.id,
        anonymizedCode: tal.anonymized_code,
        fullName: tal.full_name,
        consentDate: tal.rgpd_consent_date,
        monthsElapsed,
        severity: monthsElapsed >= rgpdMaxMonths ? 'expired' : 'warning',
      });
    }
  }
  rgpdAlerts.sort((a, b) => b.monthsElapsed - a.monthsElapsed);

  return {
    topClientActions,
    topTalentActions,
    funnel,
    alerts: {
      dueFollowUps,
      stagnantDeals,
      rgpdAlerts,
    },
  };
}
