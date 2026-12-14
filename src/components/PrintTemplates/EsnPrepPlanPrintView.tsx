import type { EsnPrepBusinessPlan } from '../../domain/proposalEngine';
import { formatVerdictLabel } from '../../domain/displayLabels';
import { VERTICAL_CARTRIDGES } from '../../domain/verticals';

export interface EsnPrepPlanPrintViewProps {
  plan: EsnPrepBusinessPlan;
  previewMode?: boolean;
}

/**
 * Gabarit PDF vectoriel (@media print) — Mini Business Plan Territorial (Mode Prépa Entretien ESN).
 */
export function EsnPrepPlanPrintView({ plan, previewMode = false }: EsnPrepPlanPrintViewProps) {
  const cartridge = VERTICAL_CARTRIDGES[plan.vertical];
  const accentHex = plan.vertical === 'it-digital' ? '#4f46e5' : '#d97706';

  return (
    <div
      data-testid={previewMode ? 'esn-plan-print-preview-sheet' : 'esn-plan-print-sheet'}
      className={`${previewMode ? 'block' : 'print-only-sheet'} bg-white text-slate-900`}
      style={{ fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}
    >
      {/* En-tête */}
      <div
        className="flex items-start justify-between gap-6 border-b-2 pb-4"
        style={{ borderColor: accentHex }}
      >
        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: accentHex }}
          >
            Mini Business Plan Territorial 180 Jours · {cartridge.name}
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            Plan de Développement — {plan.esnName}
          </h1>
          <p className="mt-0.5 text-sm font-semibold text-slate-600">
            Territoire : {plan.cityRegion} · Préparé le {plan.generatedAt}
          </p>
        </div>

        <div className="shrink-0 space-y-0.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-right text-xs tabular-nums">
          <div>
            <strong>Objectif CA M1–M6 :</strong> {plan.total6mRevenueEur.toLocaleString('fr-FR')} €
          </div>
          <div>
            <strong>Marge Brute M1–M6 :</strong> {plan.total6mMarginEur.toLocaleString('fr-FR')} €
          </div>
          <div>
            <strong>Cibles qualifiées :</strong> {plan.targetAccounts.length} comptes
          </div>
        </div>
      </div>

      {/* Synthèse & 3 Angles d'Attaque */}
      <div className="print-avoid-break mt-4">
        <p className="text-xs leading-relaxed text-slate-800">
          {plan.executiveSummaryMd.replace(/\*\*/g, '')}
        </p>

        <h2
          className="mt-4 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
          style={{ color: accentHex }}
        >
          1. Les 3 Angles d’Attaque Commerciaux
        </h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-800">
          {plan.attackAngles.map((angle, i) => (
            <li key={i}>{angle}</li>
          ))}
        </ol>
      </div>

      {/* Tableau 10 Comptes Locaux */}
      <div className="mt-5">
        <h2
          className="border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
          style={{ color: accentHex }}
        >
          2. Top 10 Comptes Locaux &amp; Besoins Techniques Ouverts ({plan.cityRegion})
        </h2>
        <table className="mt-2.5 w-full border border-slate-200 text-left text-[11px]">
          <thead className="bg-slate-100 font-bold text-slate-700">
            <tr>
              <th className="border-b border-slate-200 px-2.5 py-1.5">#</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5">Compte Cible</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5">Secteur</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5">Besoins Ouverts</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5">Angle d’Attaque</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {plan.targetAccounts.map((acc, idx) => (
              <tr key={idx}>
                <td className="px-2.5 py-1.5 font-bold text-slate-500">{idx + 1}</td>
                <td className="px-2.5 py-1.5 font-semibold text-slate-900">{acc.name}</td>
                <td className="px-2.5 py-1.5 text-slate-600">{acc.sector}</td>
                <td className="px-2.5 py-1.5 text-slate-700">{acc.openNeeds}</td>
                <td className="px-2.5 py-1.5 text-slate-700">{acc.attackAngle}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 2 Profils Types Talent P&L */}
      <div className="print-avoid-break mt-5">
        <h2
          className="border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
          style={{ color: accentHex }}
        >
          3. Équation Économique : 2 Profils Locomotives (Talent P&amp;L)
        </h2>
        <div className="mt-2.5 grid grid-cols-2 gap-3">
          {plan.sampleProfiles.map((prof, idx) => (
            <div key={idx} className="rounded-lg border border-slate-300 p-3 text-xs">
              <div className="font-bold text-slate-900">{prof.title}</div>
              <p className="mt-0.5 text-[11px] text-slate-600">{prof.rationale}</p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                <div>
                  Brut fixe : <strong>{prof.brutFixe.toLocaleString('fr-FR')} €</strong>
                </div>
                <div>
                  CJM chargé : <strong>{prof.pnl.calculatedCjm.toFixed(0)} €</strong>
                </div>
                <div>
                  TJM cible : <strong>{prof.tjmTarget} €</strong>
                </div>
                <div>
                  Marge brute : <strong>{prof.pnl.marginPctTarget.toFixed(1)} %</strong>
                </div>
                <div>
                  Intercontrat max : <strong>{prof.pnl.maxBenchDays} j</strong>
                </div>
                <div className="col-span-2 border-t border-slate-100 pt-1">
                  Verdict : <strong>{formatVerdictLabel(prof.pnl.verdict)}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Simulation Ramp-Up 6 Mois */}
      <div className="print-avoid-break mt-5">
        <h2
          className="border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
          style={{ color: accentHex }}
        >
          4. Simulation Ramp-Up CA &amp; Marge Brute sur 6 Mois (M1 → M6)
        </h2>
        <table className="mt-2.5 w-full border border-slate-200 text-left text-[11px]">
          <thead className="bg-slate-100 font-bold text-slate-700">
            <tr>
              <th className="border-b border-slate-200 px-2.5 py-1.5">Mois</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">RDV Clients</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">Besoins Ouverts</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">Consultants Actifs</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">CA Mensuel</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">Marge Mensuelle</th>
              <th className="border-b border-slate-200 px-2.5 py-1.5 text-right">CA Cumulé</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 tabular-nums">
            {plan.rampUp6Months.map((r) => (
              <tr key={r.month}>
                <td className="px-2.5 py-1.5 font-bold">{r.month}</td>
                <td className="px-2.5 py-1.5 text-right">{r.meetings}</td>
                <td className="px-2.5 py-1.5 text-right">{r.openNeeds}</td>
                <td className="px-2.5 py-1.5 text-right font-semibold">{r.activePlacements}</td>
                <td className="px-2.5 py-1.5 text-right">
                  {r.monthlyRevenueEur.toLocaleString('fr-FR')} €
                </td>
                <td className="px-2.5 py-1.5 text-right">
                  {r.monthlyMarginEur.toLocaleString('fr-FR')} €
                </td>
                <td className="px-2.5 py-1.5 text-right font-bold">
                  {r.cumulativeRevenueEur.toLocaleString('fr-FR')} €
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-2.5 text-[10px] text-slate-500">
        <span>Mini Business Plan Entretien Ingénieur d’Affaires — {plan.esnName}</span>
        <span>Généré localement par BM-360 OS (0 dépendance serveur)</span>
      </div>
    </div>
  );
}
