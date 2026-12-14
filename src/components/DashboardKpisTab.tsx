import { useMemo, useState } from 'react';
import {
  TrendingUp,
  Target,
  Users,
  AlertTriangle,
  Clock,
  ShieldAlert,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { dbService } from '../db/database';
import type {
  AccountRow,
  ActivityRow,
  OpportunityRow,
  SignalRow,
  TalentFinancialRow,
  TalentRow,
  VerticalId,
} from '../db/types';
import { computeDashboardKpis } from '../domain/kpiEngine';
import { formatOpportunityStage, formatPipelineStage } from '../domain/displayLabels';
import { VERTICAL_CARTRIDGES } from '../domain/verticals';

export interface DashboardKpisTabProps {
  activeVertical: VerticalId;
  accounts: AccountRow[];
  signals: SignalRow[];
  opportunities: OpportunityRow[];
  talents: TalentRow[];
  talentFinancials: TalentFinancialRow[];
  activities: ActivityRow[];
  onNavigateToAccount: (accountId: number) => void;
  onNavigateToTalent: (talentId: number) => void;
  onDataChanged: (toastMessage: string) => void;
}

export function DashboardKpisTab({
  activeVertical,
  accounts,
  signals,
  opportunities,
  talents,
  talentFinancials,
  activities,
  onNavigateToAccount,
  onNavigateToTalent,
  onDataChanged,
}: DashboardKpisTabProps) {
  const [scope, setScope] = useState<'vertical' | 'all'>('vertical');
  const cartridge = VERTICAL_CARTRIDGES[activeVertical];
  const isIt = activeVertical === 'it-digital';

  const kpis = useMemo(
    () =>
      computeDashboardKpis({
        accounts,
        signals,
        opportunities,
        talents,
        talentFinancials,
        activities,
        verticalFilter: scope === 'vertical' ? activeVertical : 'all',
      }),
    [accounts, signals, opportunities, talents, talentFinancials, activities, scope, activeVertical],
  );

  const handleCompleteFollowUp = async (activityId: number) => {
    await dbService.markActivityDone(activityId);
    onDataChanged('Relance marquée comme effectuée.');
  };

  const handleRefreshRgpd = async (talentId: number, code: string) => {
    await dbService.refreshTalentRgpdConsent(talentId);
    onDataChanged(`Consentement RGPD renouvelé pour ${code} (valide 24 mois).`);
  };

  const funnelStages = [
    { label: 'Appels', value: kpis.funnel.appels, color: 'bg-slate-500' },
    { label: 'RDV Clients', value: kpis.funnel.rdvClients, color: isIt ? 'bg-indigo-400' : 'bg-amber-400' },
    { label: 'Besoins ouverts', value: kpis.funnel.besoinsOuverts, color: isIt ? 'bg-indigo-500' : 'bg-amber-500' },
    { label: 'CV envoyés', value: kpis.funnel.cvEnvoyes, color: isIt ? 'bg-indigo-600' : 'bg-amber-600' },
    { label: 'Entretiens client', value: kpis.funnel.entretiensClient, color: 'bg-sky-600' },
    { label: 'Signatures', value: kpis.funnel.signatures, color: 'bg-emerald-600' },
  ];
  const maxFunnel = Math.max(1, ...funnelStages.map((s) => s.value));

  return (
    <div className="space-y-6">
      {/* En-tête Morning Brief */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-bold tracking-tight">
            Morning Brief &amp; Dashboard KPIs 360°
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            100 % calculé localement en TypeScript (0 token) · Filtre actif :{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {scope === 'vertical' ? cartridge.name : 'Toutes verticales (360°)'}
            </strong>
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setScope('vertical')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              scope === 'vertical'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {cartridge.shortName}
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              scope === 'all'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            360° Global
          </button>
        </div>
      </div>

      {/* KPIs Financiers Pipe Pondéré */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <TrendingUp className="h-4 w-4 text-indigo-600" />
            Pipe Actif Brut (CA)
          </div>
          <div
            data-testid="kpi-total-pipe"
            className="mt-2 text-2xl font-bold tabular-nums"
          >
            {kpis.funnel.totalPipelineRevenueEur.toLocaleString('fr-FR')} €
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {kpis.funnel.besoinsOuverts} besoin(s) ouvert(s) · {kpis.funnel.signatures} signature(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Target className="h-4 w-4 text-sky-600" />
            Pipe Pondéré (CA)
          </div>
          <div
            data-testid="kpi-weighted-revenue"
            className="mt-2 text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400"
          >
            {kpis.funnel.weightedRevenueEur.toLocaleString('fr-FR')} €
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Calculé par Probabilité × TJM × Durée
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Marge Brute Pondérée Estimée
          </div>
          <div
            data-testid="kpi-weighted-margin"
            className="mt-2 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
          >
            {kpis.funnel.weightedGrossMarginEur.toLocaleString('fr-FR')} €
          </div>
          <div className="mt-1 text-xs text-slate-500">Base hypothèse marge 30 %</div>
        </div>
      </section>

      {/* Top 6 ROI du Jour : 3 Actions Clients + 3 Actions Candidats */}
      <section className="grid gap-5 lg:grid-cols-2">
        {/* Top 3 Clients */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className={`h-4 w-4 ${isIt ? 'text-indigo-600' : 'text-amber-600'}`} />
              <h3 className="text-sm font-bold">Top 3 Actions Clients (ROI Attendu)</h3>
            </div>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {kpis.topClientActions.length} / 3
            </span>
          </div>

          {kpis.topClientActions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              Aucune opportunité ou signal ouvert sur ce périmètre. Lancez un Radar dans l’Onglet 3.
            </p>
          ) : (
            <div className="space-y-3" data-testid="top-client-actions">
              {kpis.topClientActions.map((item, idx) => {
                const oppAccountId =
                  item.entityType === 'opportunity'
                    ? opportunities.find((o) => o.id === item.entityId)?.account_id
                    : signals.find((s) => s.id === item.entityId)?.account_id;

                return (
                  <div
                    key={`${item.entityType}-${item.entityId}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                            isIt ? 'bg-indigo-600' : 'bg-amber-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{item.subtitle}</div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold tabular-nums text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        ~{item.expectedValueEur.toLocaleString('fr-FR')} €
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs dark:border-slate-800">
                      <span className="text-slate-600 dark:text-slate-300">
                        {item.recommendedStep}
                      </span>
                      {oppAccountId && (
                        <button
                          type="button"
                          onClick={() => onNavigateToAccount(oppAccountId)}
                          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          Ouvrir <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top 3 Candidats */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-bold">Top 3 Actions Candidats (Marge × Liquidité)</h3>
            </div>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {kpis.topTalentActions.length} / 3
            </span>
          </div>

          {kpis.topTalentActions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              Aucun talent actif en base. Importez un CV PDF dans l’Onglet 4.
            </p>
          ) : (
            <div className="space-y-3" data-testid="top-talent-actions">
              {kpis.topTalentActions.map((item, idx) => (
                <div
                  key={`talent-${item.entityId}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{item.subtitle}</div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold tabular-nums text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      ~{item.expectedValueEur.toLocaleString('fr-FR')} €/an
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-300">
                      {item.recommendedStep}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateToTalent(item.entityId)}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      Push / Voir <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Entonnoir 360° & Alertes Opérationnelles */}
      <section className="grid gap-5 lg:grid-cols-12">
        {/* Entonnoir 360° */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h3 className="mb-4 text-sm font-bold">Entonnoir de Conversion 360°</h3>
          <div className="space-y-3">
            {funnelStages.map((stage) => {
              const widthPct = Math.max(8, Math.round((stage.value / maxFunnel) * 100));
              return (
                <div key={stage.label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {stage.label}
                    </span>
                    <span className="font-bold tabular-nums">{stage.value}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${stage.color}`}
                      style={{ width: `${stage.value === 0 ? 0 : widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Alertes Opérationnelles : Relances, Stagnation >7j, RGPD 24 mois */}
        <div className="grid gap-4 sm:grid-cols-3 lg:col-span-7">
          {/* Relances dues */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Clock className="h-4 w-4 text-sky-600" />
                Relances dues
              </span>
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                {kpis.alerts.dueFollowUps.length}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {kpis.alerts.dueFollowUps.length === 0 ? (
                <p className="text-xs text-slate-400">Aucune relance en retard.</p>
              ) : (
                kpis.alerts.dueFollowUps.slice(0, 4).map((f) => (
                  <div
                    key={`${f.source}-${f.id}`}
                    className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="font-medium text-slate-800 dark:text-slate-200">{f.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{f.daysOverdue > 0 ? `Retard ${f.daysOverdue} j` : "Aujourd'hui"}</span>
                      {f.source === 'activity' && (
                        <button
                          type="button"
                          onClick={() => void handleCompleteFollowUp(f.id)}
                          className="font-semibold text-emerald-600 hover:underline"
                        >
                          Fait ✓
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Dossiers stagnants > 7j */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Stagnants &gt; 7j
              </span>
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                {kpis.alerts.stagnantDeals.length}
              </span>
            </div>
            <div className="mt-3 space-y-2" data-testid="stagnant-alerts-list">
              {kpis.alerts.stagnantDeals.length === 0 ? (
                <p className="text-xs text-slate-400">Aucun dossier stagnant.</p>
              ) : (
                kpis.alerts.stagnantDeals.slice(0, 4).map((d) => {
                  const targetAccId =
                    d.entityType === 'account'
                      ? d.id
                      : opportunities.find((o) => o.id === d.id)?.account_id;
                  const stageLabel =
                    d.entityType === 'account'
                      ? formatPipelineStage(d.stage)
                      : formatOpportunityStage(d.stage);
                  return (
                    <div
                      key={`${d.entityType}-${d.id}`}
                      className="rounded-lg border border-rose-200/70 bg-rose-50/60 p-2.5 text-xs dark:border-rose-900/50 dark:bg-rose-950/30"
                    >
                      <div className="font-semibold text-rose-900 dark:text-rose-200">{d.name}</div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-700 dark:text-rose-300">
                        <span>
                          {stageLabel} · {d.daysStagnant} j
                        </span>
                        {targetAccId && (
                          <button
                            type="button"
                            onClick={() => onNavigateToAccount(targetAccId)}
                            className="shrink-0 font-semibold underline"
                          >
                            Relancer
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Alertes RGPD 24 mois */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Alertes RGPD
              </span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {kpis.alerts.rgpdAlerts.length}
              </span>
            </div>
            <div className="mt-3 space-y-2" data-testid="rgpd-alerts-list">
              {kpis.alerts.rgpdAlerts.length === 0 ? (
                <p className="text-xs text-slate-400">Tous les consentements &lt; 22 mois.</p>
              ) : (
                kpis.alerts.rgpdAlerts.map((r) => (
                  <div
                    key={r.talentId}
                    className={`rounded-lg border p-2.5 text-xs ${
                      r.severity === 'expired'
                        ? 'border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/40'
                        : 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/40'
                    }`}
                  >
                    <div className="font-semibold">
                      {r.anonymizedCode} ({r.monthsElapsed} mois)
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300">
                        {r.severity === 'expired' ? 'Expiré (≥ 24m)' : 'Échéance proche'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRefreshRgpd(r.talentId, r.anonymizedCode)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Renouveler
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
