import type { VerticalId } from '../../db/types';
import type { EvaluatedProposalScenario } from '../../domain/proposalEngine';
import { VERTICAL_CARTRIDGES } from '../../domain/verticals';

export interface ProposalPrintViewProps {
  accountName: string;
  opportunityTitle: string;
  version: string;
  vertical: VerticalId;
  cctpSummaryMd: string;
  scenarios: EvaluatedProposalScenario[];
  recommendedScenario: string;
  previewMode?: boolean;
}

/**
 * Gabarit PDF vectoriel (@media print) — Proposition Commerciale 3 Scénarios.
 * Ne contient aucune donnée financière interne confidentielle (CJM / Marge % masqués côté client).
 */
export function ProposalPrintView({
  accountName,
  opportunityTitle,
  version,
  vertical,
  cctpSummaryMd,
  scenarios,
  recommendedScenario,
  previewMode = false,
}: ProposalPrintViewProps) {
  const cartridge = VERTICAL_CARTRIDGES[vertical];
  const accentHex = vertical === 'it-digital' ? '#4f46e5' : '#d97706';
  const today = new Date().toLocaleDateString('fr-FR');

  return (
    <div
      data-testid={previewMode ? 'proposal-print-preview-sheet' : 'proposal-print-sheet'}
      className={`${previewMode ? 'block' : 'print-only-sheet'} bg-white text-slate-900`}
      style={{ fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}
    >
      {/* En-tête exécutif */}
      <div
        className="flex items-start justify-between gap-6 border-b-2 pb-4"
        style={{ borderColor: accentHex }}
      >
        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: accentHex }}
          >
            Proposition Commerciale · {cartridge.name}
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {opportunityTitle}
          </h1>
          <p className="mt-0.5 text-sm font-semibold text-slate-600">
            Client : {accountName} · Version {version}
          </p>
        </div>
        <div className="shrink-0 space-y-0.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-right text-xs">
          <div>
            <strong>Date :</strong> {today}
          </div>
          <div>
            <strong>Scénario recommandé :</strong> {recommendedScenario}
          </div>
          <div>
            <strong>Validité :</strong> 30 jours
          </div>
        </div>
      </div>

      {/* Synthèse CCTP & Compréhension du besoin */}
      <div className="print-avoid-break mt-5">
        <h2
          className="border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
          style={{ color: accentHex }}
        >
          1. Compréhension du Besoin, Risques &amp; Points de Cadrage
        </h2>
        <div className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-800">
          {cctpSummaryMd.split('\n').map((line, i) => {
            const trimmed = line.trim();
            if (!trimmed) return <div key={i} className="h-1" />;
            if (trimmed.startsWith('## ')) {
              return (
                <h3 key={i} className="mt-2 font-bold text-slate-900">
                  {trimmed.slice(3)}
                </h3>
              );
            }
            if (trimmed.startsWith('- ')) {
              return (
                <div key={i} className="flex gap-2 pl-2 text-xs leading-relaxed">
                  <span style={{ color: accentHex }}>•</span>
                  <span>{trimmed.slice(2).replace(/\*\*/g, '')}</span>
                </div>
              );
            }
            return (
              <p key={i} className="text-xs leading-relaxed">
                {trimmed.replace(/\*\*/g, '')}
              </p>
            );
          })}
        </div>
      </div>

      {/* Tableau comparatif 3 scénarios (Vue Client — sans CJM/Marge interne) */}
      <div className="print-avoid-break mt-6">
        <h2
          className="border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
          style={{ color: accentHex }}
        >
          2. Comparatif des 3 Scénarios d’Accompagnement
        </h2>
        <table className="mt-3 w-full border border-slate-200 text-left text-xs">
          <thead className="bg-slate-100 text-[11px] font-bold text-slate-700">
            <tr>
              <th className="border-b border-slate-200 px-3 py-2">Scénario</th>
              <th className="border-b border-slate-200 px-3 py-2">Dispositif</th>
              <th className="border-b border-slate-200 px-3 py-2 text-right">TJM HT</th>
              <th className="border-b border-slate-200 px-3 py-2 text-right">Volume</th>
              <th className="border-b border-slate-200 px-3 py-2 text-right">Budget Total HT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {scenarios.map((s) => {
              const isReco = s.name === recommendedScenario;
              return (
                <tr
                  key={s.id}
                  style={isReco ? { backgroundColor: '#f8fafc' } : undefined}
                >
                  <td className="px-3 py-2.5 font-bold text-slate-900">
                    {s.name}
                    {isReco && (
                      <span
                        className="ml-2 rounded px-1.5 py-0.5 text-[9px] font-bold text-white"
                        style={{ backgroundColor: accentHex }}
                      >
                        RECOMMANDÉ
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {s.headcount} consultant(s) · {s.durationMonths} mois
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                    {s.tjm.toLocaleString('fr-FR')} €
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{s.billedDaysTotal} j.h</td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                    {s.totalRevenueEur.toLocaleString('fr-FR')} €
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Détail des livrables & SLA par scénario */}
      <div className="mt-5 grid grid-cols-3 gap-3">
        {scenarios.map((s) => {
          const isReco = s.name === recommendedScenario;
          return (
            <div
              key={s.id}
              className="print-avoid-break rounded-lg border p-3 text-xs"
              style={{ borderColor: isReco ? accentHex : '#cbd5e1' }}
            >
              <div className="font-bold text-slate-900">{s.name}</div>
              <p className="mt-1 text-[11px] text-slate-600">{s.pitch}</p>
              <div className="mt-2 font-semibold text-slate-700">Livrables &amp; Gouvernance :</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-700">
                {s.deliverables.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
              {s.sla && (
                <div className="mt-2 rounded bg-slate-50 p-1.5 text-[10px] font-medium text-slate-700">
                  {s.sla}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pied de page */}
      <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-3 text-[10px] text-slate-500">
        <span>Document confidentiel client — {accountName}</span>
        <span>Proposition {version} · Généré localement par BM-360 OS</span>
      </div>
    </div>
  );
}
