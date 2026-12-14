import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  FileText,
  Briefcase,
  Upload,
  Sparkles,
  Copy,
  Printer,
  Eye,
  Send,
  Save,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react';
import { dbService } from '../db/database';
import type {
  AccountRow,
  ContactRow,
  FinancialSettings,
  OpportunityRow,
  ProposalRow,
  SignalRow,
  VerticalId,
} from '../db/types';
import {
  anonymizeText,
  assertClientExportSafe,
  detectInternalFinanceLeaks,
} from '../domain/anonymizer';
import { formatVerdictLabel } from '../domain/displayLabels';
import {
  buildDefaultThreeScenarios,
  buildLocalEsnPrepPlan,
  computeEsnRampUp6Months,
  evaluateProposalScenario,
  type EsnPrepBusinessPlan,
  type ProposalBundle,
  type ProposalScenarioSpec,
} from '../domain/proposalEngine';
import { calculateTalentPnl } from '../domain/talentPnl';
import { VERTICAL_CARTRIDGES } from '../domain/verticals';
import {
  executeAiPrompt,
  extractJsonFromAiResponse,
  type ManualPromptPayload,
} from '../services/aiRouter';
import { extractTextFromUploadedFile } from '../services/pdfParser';
import {
  buildEsnPrepPlanPrompt,
  buildProposalCctpPrompt,
} from '../services/promptLibrary';
import { ProposalPrintView } from './PrintTemplates/ProposalPrintView';
import { EsnPrepPlanPrintView } from './PrintTemplates/EsnPrepPlanPrintView';
import { PrintPreviewModal } from './PrintPreviewModal';

export interface ProposalsAndPrepTabProps {
  activeVertical: VerticalId;
  financialDefaults: FinancialSettings;
  accounts: AccountRow[];
  contacts: ContactRow[];
  signals: SignalRow[];
  opportunities: OpportunityRow[];
  proposals: ProposalRow[];
  onRequestManualPrompt: (
    payload: ManualPromptPayload,
    onCompleted: (internalResponseText: string) => Promise<void>,
  ) => void;
  onDataChanged: (toastMessage: string) => void;
}

type SubMode = 'proposals' | 'esn-prep';

function safeFiniteNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseScenarioJson(
  raw: string | null,
  fallback: ProposalScenarioSpec,
): ProposalScenarioSpec {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<ProposalScenarioSpec> & { duration_months?: number };
    return {
      ...fallback,
      name: parsed.name ?? fallback.name,
      pitch: parsed.pitch ?? fallback.pitch,
      headcount: safeFiniteNumber(parsed.headcount, fallback.headcount),
      tjm: safeFiniteNumber(parsed.tjm, fallback.tjm),
      cjm: safeFiniteNumber(parsed.cjm, fallback.cjm),
      durationMonths: safeFiniteNumber(
        parsed.durationMonths ?? parsed.duration_months,
        fallback.durationMonths,
      ),
      deliverables:
        Array.isArray(parsed.deliverables) && parsed.deliverables.length > 0
          ? parsed.deliverables
          : fallback.deliverables,
      sla: parsed.sla ?? fallback.sla,
    };
  } catch {
    return fallback;
  }
}

export function ProposalsAndPrepTab({
  activeVertical,
  financialDefaults,
  accounts,
  contacts,
  signals,
  opportunities,
  proposals,
  onRequestManualPrompt,
  onDataChanged,
}: ProposalsAndPrepTabProps) {
  const [subMode, setSubMode] = useState<SubMode>('proposals');
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const isIt = activeVertical === 'it-digital';

  // ---- État Usine à Propales ----
  const [selectedOppId, setSelectedOppId] = useState<number>(
    opportunities[0]?.id ?? 0,
  );
  const [cctpRawText, setCctpRawText] = useState('');
  const [cctpDragActive, setCctpDragActive] = useState(false);
  const [activeProposalId, setActiveProposalId] = useState<number | null>(null);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);

  const selectedOpp = opportunities.find((o) => o.id === selectedOppId) ?? opportunities[0] ?? null;
  const selectedAccount = selectedOpp
    ? accounts.find((a) => a.id === selectedOpp.account_id) ?? null
    : accounts[0] ?? null;

  const [bundle, setBundle] = useState<ProposalBundle>(() =>
    buildDefaultThreeScenarios({
      opportunity: selectedOpp,
      accountName: selectedAccount?.name ?? 'Client Cible',
      vertical: activeVertical,
      defaults: financialDefaults,
    }),
  );

  // Sync si l'opportunité change et possède déjà une propale en SQLite
  useEffect(() => {
    if (!selectedOpp) return;
    const acc = accounts.find((a) => a.id === selectedOpp.account_id);
    const defaultBundle = buildDefaultThreeScenarios({
      opportunity: selectedOpp,
      accountName: acc?.name ?? 'Client Cible',
      vertical: acc?.vertical ?? activeVertical,
      defaults: financialDefaults,
    });
    const existing = proposals.find((p) => p.opportunity_id === selectedOpp.id);
    if (existing) {
      setActiveProposalId(existing.id);
      setBundle({
        ...defaultBundle,
        version: existing.version,
        cctpSummaryMd: existing.cctp_summary_md || defaultBundle.cctpSummaryMd,
        scenarios: {
          at: parseScenarioJson(existing.scenario_at_json, defaultBundle.scenarios.at),
          binome: parseScenarioJson(existing.scenario_binome_json, defaultBundle.scenarios.binome),
          value: parseScenarioJson(existing.scenario_value_json, defaultBundle.scenarios.value),
        },
        recommendedScenario: existing.recommended_scenario || defaultBundle.recommendedScenario,
      });
    } else {
      setActiveProposalId(null);
      setBundle(defaultBundle);
    }
  }, [selectedOpp?.id]);

  const evaluatedScenarios = useMemo(
    () => [
      evaluateProposalScenario(bundle.scenarios.at, financialDefaults),
      evaluateProposalScenario(bundle.scenarios.binome, financialDefaults),
      evaluateProposalScenario(bundle.scenarios.value, financialDefaults),
    ],
    [bundle.scenarios, financialDefaults],
  );

  const ndaTerms = dbService.getNdaDictionary();
  const knownPiiNames = useMemo(() => dbService.getAllKnownPiiNames(), [accounts, contacts]);
  const cctpNdaPreview = useMemo(() => {
    if (!cctpRawText.trim()) return { totalMasked: 0 };
    return anonymizeText(cctpRawText, {
      knownNames: knownPiiNames,
      ndaTerms,
    }).stats;
  }, [cctpRawText, knownPiiNames, ndaTerms]);

  const proposalClientSafety = useMemo(() => {
    const clientDeliverableText = [
      bundle.cctpSummaryMd,
      bundle.scenarios.at.pitch,
      ...bundle.scenarios.at.deliverables,
      bundle.scenarios.binome.pitch,
      ...bundle.scenarios.binome.deliverables,
      bundle.scenarios.value.pitch,
      ...bundle.scenarios.value.deliverables,
      bundle.scenarios.value.sla ?? '',
      bundle.coverEmailSubject,
      bundle.coverEmailBody,
    ].join('\n');

    const rssiReport = assertClientExportSafe(clientDeliverableText, { ndaTerms });
    const financeLeaks = detectInternalFinanceLeaks(clientDeliverableText);
    return {
      isSafe: rssiReport.isSafe && financeLeaks.length === 0,
      violations: [
        ...rssiReport.violations.map((v) => `${v.reason} (${v.match})`),
        ...financeLeaks.map((f) => `Fuite financière interne (client) : ${f}`),
      ],
    };
  }, [bundle, ndaTerms]);

  // ---- État Mode Prépa Entretien ESN ----
  const [esnName, setEsnName] = useState(isIt ? 'Capgemini Engineering' : 'Alten');
  const [cityRegion, setCityRegion] = useState(isIt ? 'Paris La Défense' : 'Toulouse');
  const [esnVertical, setEsnVertical] = useState<VerticalId>(activeVertical);
  const [esnBusy, setEsnBusy] = useState(false);
  const [esnError, setEsnError] = useState<string | null>(null);
  const [esnPlan, setEsnPlan] = useState<EsnPrepBusinessPlan>(() =>
    buildLocalEsnPrepPlan({
      esnName: isIt ? 'Capgemini Engineering' : 'Alten',
      cityRegion: isIt ? 'Paris La Défense' : 'Toulouse',
      vertical: activeVertical,
      localAccounts: accounts,
      localSignals: signals,
      defaults: financialDefaults,
      ndaTerms: dbService.getNdaDictionary(),
      knownNames: dbService.getAllKnownPiiNames(),
    }),
  );

  useEffect(() => {
    setEsnVertical(activeVertical);
  }, [activeVertical]);

  // ---- Handlers CCTP & Propales ----

  const handleCctpFile = async (file: File) => {
    setProposalError(null);
    setProposalBusy(true);
    try {
      const parsed = await extractTextFromUploadedFile(file);
      setCctpRawText(parsed.text);
      onDataChanged(
        `CCTP « ${parsed.fileName} » extrait localement (${parsed.pageCount} page(s), ${parsed.charCount} car.).`,
      );
    } catch (err) {
      setProposalError(
        err instanceof Error ? `Erreur lecture CCTP : ${err.message}` : 'Impossible de lire ce fichier.',
      );
    } finally {
      setProposalBusy(false);
    }
  };

  const handleDropCctp = (e: DragEvent) => {
    e.preventDefault();
    setCctpDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleCctpFile(file);
  };

  const handleCctpFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleCctpFile(file);
    e.target.value = '';
  };

  const handleGenerateLocalProposal = () => {
    const generated = buildDefaultThreeScenarios({
      opportunity: selectedOpp,
      accountName: selectedAccount?.name ?? 'Client Cible',
      vertical: selectedAccount?.vertical ?? activeVertical,
      cctpText: cctpRawText,
      defaults: financialDefaults,
    });
    setBundle(generated);
    onDataChanged('3 scénarios chiffrés générés localement (0 token) avec contrôle de marge.');
  };

  const handleGenerateAiProposal = async (forceManual: boolean) => {
    setProposalError(null);
    const sourceText =
      cctpRawText.trim() ||
      `Opportunité : ${selectedOpp?.title ?? 'Mission ESN'}\nCompte : ${
        selectedAccount?.name ?? 'Client'
      }\nTJM cible : ${selectedOpp?.estimated_tjm ?? 680} €\nDurée : ${
        selectedOpp?.duration_months ?? 6
      } mois`;

    const anon = anonymizeText(sourceText, {
      knownNames: dbService.getAllKnownPiiNames(),
      ndaTerms,
    });

    const spec = buildProposalCctpPrompt({
      vertical: selectedAccount?.vertical ?? activeVertical,
      opportunityTitle: selectedOpp?.title ?? bundle.opportunityTitle,
      anonymizedCctpText: anon.anonymizedText,
      minMarginPct: financialDefaults.minMarginPct,
    });

    const applyAiProposal = async (internalText: string) => {
      const parsed = extractJsonFromAiResponse<{
        cctp_summary_md?: string;
        scenario_at?: Partial<ProposalScenarioSpec> & { duration_months?: number };
        scenario_binome?: Partial<ProposalScenarioSpec> & { duration_months?: number };
        scenario_value?: Partial<ProposalScenarioSpec> & { duration_months?: number };
        recommended_scenario?: string;
        cover_email?: { subject?: string; body?: string };
      }>(internalText);

      setBundle((prev) => ({
        ...prev,
        cctpSummaryMd: parsed.cctp_summary_md || prev.cctpSummaryMd,
        scenarios: {
          at: parseScenarioJson(
            parsed.scenario_at ? JSON.stringify(parsed.scenario_at) : null,
            prev.scenarios.at,
          ),
          binome: parseScenarioJson(
            parsed.scenario_binome ? JSON.stringify(parsed.scenario_binome) : null,
            prev.scenarios.binome,
          ),
          value: parseScenarioJson(
            parsed.scenario_value ? JSON.stringify(parsed.scenario_value) : null,
            prev.scenarios.value,
          ),
        },
        recommendedScenario: parsed.recommended_scenario || prev.recommendedScenario,
        coverEmailSubject: parsed.cover_email?.subject || prev.coverEmailSubject,
        coverEmailBody: parsed.cover_email?.body || prev.coverEmailBody,
      }));
      onDataChanged('Proposition 3 scénarios générée et prête pour revue de marge.');
    };

    setProposalBusy(true);
    try {
      const res = await executeAiPrompt(dbService, spec, { forceManual });
      if (res.mode === 'manual_required') {
        onRequestManualPrompt(res, applyAiProposal);
      } else {
        await applyAiProposal(res.internalText);
      }
    } catch (err) {
      setProposalError(err instanceof Error ? err.message : String(err));
    } finally {
      setProposalBusy(false);
    }
  };

  const updateScenarioField = (
    id: 'at' | 'binome' | 'value',
    field: keyof ProposalScenarioSpec,
    value: string | number,
  ) => {
    setBundle((prev) => ({
      ...prev,
      scenarios: {
        ...prev.scenarios,
        [id]: {
          ...prev.scenarios[id],
          [field]: value,
        },
      },
    }));
  };

  const handleSaveProposal = async (): Promise<number | null> => {
    if (!selectedOpp) return null;
    const recoEval =
      evaluatedScenarios.find((s) => s.name === bundle.recommendedScenario) ??
      evaluatedScenarios[1];

    if (activeProposalId) {
      await dbService.updateProposal(activeProposalId, {
        version: bundle.version,
        cctpSummaryMd: bundle.cctpSummaryMd,
        scenarioAtJson: JSON.stringify(bundle.scenarios.at),
        scenarioBinomeJson: JSON.stringify(bundle.scenarios.binome),
        scenarioValueJson: JSON.stringify(bundle.scenarios.value),
        recommendedScenario: bundle.recommendedScenario,
        estimatedMarginPct: recoEval.marginPct,
        status: 'Pret',
      });
      onDataChanged(`Proposition ${bundle.version} mise à jour dans SQLite.`);
      return activeProposalId;
    }

    const id = await dbService.createProposal({
      opportunityId: selectedOpp.id,
      version: bundle.version,
      cctpSummaryMd: bundle.cctpSummaryMd,
      scenarioAtJson: JSON.stringify(bundle.scenarios.at),
      scenarioBinomeJson: JSON.stringify(bundle.scenarios.binome),
      scenarioValueJson: JSON.stringify(bundle.scenarios.value),
      recommendedScenario: bundle.recommendedScenario,
      estimatedMarginPct: recoEval.marginPct,
      status: 'Pret',
    });
    setActiveProposalId(id);
    onDataChanged(`Proposition ${bundle.version} enregistrée dans SQLite (#${id}).`);
    return id;
  };

  const handleDepositProposalEmailToSas = async () => {
    if (!proposalClientSafety.isSafe) {
      setProposalError(
        `Dépôt bloqué par le bouclier RSSI : ${proposalClientSafety.violations.slice(0, 3).join(' · ')}`,
      );
      return;
    }
    setProposalError(null);
    await handleSaveProposal();
    const contact =
      (selectedOpp?.contact_id
        ? contacts.find((c) => c.id === selectedOpp.contact_id)
        : null) ??
      (selectedAccount ? contacts.find((c) => c.account_id === selectedAccount.id) : null);

    const safeSlug = (selectedAccount?.name ?? 'Client').replace(/[^A-Za-z0-9_-]+/g, '_');
    await dbService.createOutboxItem({
      channel: 'email',
      recipientName: contact?.full_name ?? `Direction ${selectedAccount?.name ?? 'Client'}`,
      recipientAddress:
        contact?.email ?? `contact@${safeSlug.toLowerCase()}.example`,
      relatedEntityType: selectedOpp ? 'opportunity' : 'account',
      relatedEntityId: selectedOpp?.id ?? selectedAccount?.id ?? null,
      triggerContext: `Envoi Propale 3 Scénarios (${bundle.version}) — ${bundle.opportunityTitle}`,
      subject: bundle.coverEmailSubject,
      body: bundle.coverEmailBody,
      attachmentsNote: `Joindre le PDF : Propale_${safeSlug}_${bundle.version}.pdf`,
    });

    onDataChanged(
      `Email d'envoi de la Propale ${bundle.version} déposé dans le Sas 1-Clic.`,
    );
  };

  // ---- Handlers Prépa Entretien ESN ----

  const handleGenerateLocalEsnPlan = () => {
    const plan = buildLocalEsnPrepPlan({
      esnName,
      cityRegion,
      vertical: esnVertical,
      localAccounts: accounts,
      localSignals: signals,
      defaults: financialDefaults,
      ndaTerms,
      knownNames: knownPiiNames,
    });
    setEsnPlan(plan);
    onDataChanged(`Mini Business Plan Territorial généré pour ${plan.esnName} (${plan.cityRegion}).`);
  };

  const handleGenerateAiEsnPlan = async (forceManual: boolean) => {
    setEsnError(null);
    const spec = buildEsnPrepPlanPrompt({
      esnName: esnName.trim() || 'ESN Cible',
      cityRegion: cityRegion.trim() || 'France',
      vertical: esnVertical,
    });

    const applyAiPlan = async (internalText: string) => {
      const parsed = extractJsonFromAiResponse<{
        executive_summary_md?: string;
        target_accounts?: Array<{
          name: string;
          sector: string;
          open_needs: string;
          attack_angle: string;
        }>;
        attack_angles?: string[];
        sample_profiles?: Array<{
          title: string;
          brut_fixe: number;
          tjm_target: number;
          rationale: string;
        }>;
      }>(internalText);

      const base = buildLocalEsnPrepPlan({
        esnName,
        cityRegion,
        vertical: esnVertical,
        localAccounts: accounts,
        localSignals: signals,
        defaults: financialDefaults,
        ndaTerms,
        knownNames: knownPiiNames,
      });

      const mappedAccounts =
        Array.isArray(parsed.target_accounts) && parsed.target_accounts.length > 0
          ? parsed.target_accounts.slice(0, 10).map((a) => ({
              name: a.name,
              sector: a.sector,
              openNeeds: a.open_needs,
              attackAngle: a.attack_angle,
              source: 'benchmark-territorial' as const,
            }))
          : base.targetAccounts;

      // Recalcule STRICTEMENT les 2 profils via Talent P&L déterministe (jamais via LLM !)
      const mappedProfiles =
        Array.isArray(parsed.sample_profiles) && parsed.sample_profiles.length > 0
          ? parsed.sample_profiles.slice(0, 2).map((p) => {
              const safeBrut = safeFiniteNumber(p.brut_fixe, 55000);
              const safeTjm = safeFiniteNumber(p.tjm_target, 680);
              return {
                title: p.title,
                brutFixe: safeBrut,
                tjmTarget: safeTjm,
                rationale: p.rationale,
                pnl: calculateTalentPnl(
                  {
                    brutFixe: safeBrut,
                    tjmTarget: safeTjm,
                    freelanceAltTjmCost: Math.round((safeTjm * 0.85) / 10) * 10,
                    marketLiquidityScore: 75,
                  },
                  financialDefaults,
                ),
              };
            })
          : base.sampleProfiles;

      const recomputedRampUp = computeEsnRampUp6Months(mappedProfiles);

      setEsnPlan({
        ...base,
        executiveSummaryMd: parsed.executive_summary_md || base.executiveSummaryMd,
        targetAccounts: mappedAccounts,
        attackAngles:
          Array.isArray(parsed.attack_angles) && parsed.attack_angles.length > 0
            ? parsed.attack_angles.slice(0, 3)
            : base.attackAngles,
        sampleProfiles: mappedProfiles,
        rampUp6Months: recomputedRampUp.rampUp6Months,
        total6mRevenueEur: recomputedRampUp.total6mRevenueEur,
        total6mMarginEur: recomputedRampUp.total6mMarginEur,
      });
      onDataChanged(`Mini Business Plan enrichi pour ${esnName} (Talent P&L & Ramp-Up recalculés localement).`);
    };

    setEsnBusy(true);
    try {
      const res = await executeAiPrompt(dbService, spec, { forceManual });
      if (res.mode === 'manual_required') {
        onRequestManualPrompt(res, applyAiPlan);
      } else {
        await applyAiPlan(res.internalText);
      }
    } catch (err) {
      setEsnError(err instanceof Error ? err.message : String(err));
    } finally {
      setEsnBusy(false);
    }
  };

  const triggerSheetPrint = () => {
    document.body.classList.add('bm360-printing-sheet');
    const cleanup = () => {
      document.body.classList.remove('bm360-printing-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  const maxRampRev = Math.max(1, ...esnPlan.rampUp6Months.map((r) => r.cumulativeRevenueEur));

  return (
    <div>
      <div className="no-print-screen space-y-5">
        {/* Sélecteur Sous-vues Onglet 6 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              data-testid="tab6-mode-proposals"
              onClick={() => setSubMode('proposals')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                subMode === 'proposals'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Usine à Propales (3 Scénarios)
            </button>
            <button
              type="button"
              data-testid="tab6-mode-esn-prep"
              onClick={() => setSubMode('esn-prep')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                subMode === 'esn-prep'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" />
              Mode « Prépa Entretien ESN »
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            Parsing CCTP local · Contrôle marge auto (plancher {financialDefaults.minMarginPct} %) · PDF
            vectoriel
          </span>
        </div>

        {/* ============================================================ */}
        {/* SOUS-VUE A : USINE À PROPALES 3 SCÉNARIOS                     */}
        {/* ============================================================ */}
        {subMode === 'proposals' && (
          <div className="space-y-5">
            {/* Sélection Opportunité & Import CCTP */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Opportunité client cible
                    </label>
                    <select
                      data-testid="proposal-opp-select"
                      value={selectedOpp?.id ?? ''}
                      onChange={(e) => setSelectedOppId(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {opportunities.map((o) => {
                        const acc = accounts.find((a) => a.id === o.account_id);
                        return (
                          <option key={o.id} value={o.id}>
                            {acc?.name ?? 'Compte'} — {o.title} ({o.estimated_tjm} €/j)
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setCctpDragActive(true);
                    }}
                    onDragLeave={() => setCctpDragActive(false)}
                    onDrop={handleDropCctp}
                    className={`rounded-xl border-2 border-dashed p-3.5 text-center transition ${
                      cctpDragActive
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                        : 'border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-950'
                    }`}
                  >
                    <Upload className="mx-auto h-5 w-5 text-slate-400" />
                    <p className="mt-1 text-xs font-semibold">
                      Glisser un CCTP / Fiche de besoin PDF ici
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Extraction 100 % locale (pdf.js) + masquage NDA pré-API
                    </p>
                    <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600">
                      Parcourir (.pdf / .txt / .md)
                      <input
                        type="file"
                        accept=".pdf,.txt,.md"
                        onChange={handleCctpFileInput}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-2.5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Texte CCTP / Expression de besoin (ou coller directement)
                    </label>
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      {cctpNdaPreview.totalMasked} PII/NDA masqués pré-API
                    </span>
                  </div>
                  <textarea
                    data-testid="cctp-textarea"
                    value={cctpRawText}
                    onChange={(e) => setCctpRawText(e.target.value)}
                    rows={5}
                    placeholder="Collez ici un CCTP ou un cahier des charges (ex. : Migration Data Snowflake/dbt, 2 profils sur 9 mois, SLA de livraison mensuel, transfert de compétences)..."
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="generate-local-proposal-btn"
                      onClick={handleGenerateLocalProposal}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
                    >
                      <TrendingUp className="h-3.5 w-3.5" />
                      Chiffrer 3 scénarios (Local 0 token)
                    </button>
                    <button
                      type="button"
                      disabled={proposalBusy}
                      onClick={() => void handleGenerateAiProposal(false)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                        isIt ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Idéation IA Expert (CCTP)
                    </button>
                    <button
                      type="button"
                      disabled={proposalBusy}
                      onClick={() => void handleGenerateAiProposal(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Mode 0 €
                    </button>
                  </div>
                  {proposalError && (
                    <p className="text-xs font-medium text-red-600">{proposalError}</p>
                  )}
                </div>
              </div>
            </section>

            {/* 3 Scénarios Chiffrés Éditables + Contrôle Marge Live */}
            <section className="grid gap-4 lg:grid-cols-3" data-testid="proposal-scenarios-grid">
              {evaluatedScenarios.map((sc) => {
                const isReco = bundle.recommendedScenario === sc.name;
                const badgeClass =
                  sc.healthColor === 'green'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : sc.healthColor === 'orange'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300';

                return (
                  <article
                    key={sc.id}
                    data-testid={`proposal-scenario-${sc.id}`}
                    className={`flex flex-col rounded-2xl border bg-white p-4 shadow-xs dark:bg-slate-900 ${
                      sc.isBelowMinMargin
                        ? 'border-red-400 ring-1 ring-red-400/40'
                        : isReco
                          ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold">{sc.name}</span>
                        <p className="mt-0.5 text-[11px] text-slate-500">{sc.pitch}</p>
                      </div>
                      <span
                        data-testid={`proposal-margin-${sc.id}`}
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${badgeClass}`}
                      >
                        {sc.marginPct.toFixed(1)} %
                      </span>
                    </div>

                    {sc.isBelowMinMargin && (
                      <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Sous le plancher {financialDefaults.minMarginPct} % — relevez le TJM !
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <label className="block">
                        <span className="text-[10px] uppercase text-slate-500">TJM Vendu (€)</span>
                        <input
                          type="number"
                          data-testid={`scenario-tjm-${sc.id}`}
                          value={sc.tjm}
                          onChange={(e) =>
                            updateScenarioField(sc.id, 'tjm', Number(e.target.value))
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] uppercase text-slate-500">CJM Interne (€)</span>
                        <input
                          type="number"
                          value={sc.cjm}
                          onChange={(e) =>
                            updateScenarioField(sc.id, 'cjm', Number(e.target.value))
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] uppercase text-slate-500">Consultants</span>
                        <input
                          type="number"
                          min={1}
                          value={sc.headcount}
                          onChange={(e) =>
                            updateScenarioField(sc.id, 'headcount', Number(e.target.value))
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] uppercase text-slate-500">Durée (mois)</span>
                        <input
                          type="number"
                          min={1}
                          value={sc.durationMonths}
                          onChange={(e) =>
                            updateScenarioField(sc.id, 'durationMonths', Number(e.target.value))
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    </div>

                    <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950">
                      <div className="flex justify-between">
                        <span className="text-slate-500">CA Total HT ({sc.billedDaysTotal} j.h)</span>
                        <strong className="tabular-nums">
                          {sc.totalRevenueEur.toLocaleString('fr-FR')} €
                        </strong>
                      </div>
                      <div className="mt-1 flex justify-between">
                        <span className="text-slate-500">Marge Brute Estimée</span>
                        <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">
                          {sc.totalMarginEur.toLocaleString('fr-FR')} €
                        </strong>
                      </div>
                    </div>

                    <ul className="mt-3 flex-1 list-disc space-y-1 pl-4 text-[11px] text-slate-600 dark:text-slate-300">
                      {sc.deliverables.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      onClick={() =>
                        setBundle((prev) => ({ ...prev, recommendedScenario: sc.name }))
                      }
                      className={`mt-3 w-full rounded-lg py-1.5 text-xs font-semibold transition ${
                        isReco
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {isReco ? '✓ Scénario Recommandé' : 'Définir comme recommandé'}
                    </button>
                  </article>
                );
              })}
            </section>

            {/* Synthèse CCTP + Actions Sauvegarde / Export PDF / Dépôt Sas 1-Clic */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Synthèse Exigences, Risques &amp; Questions Client (inclus dans le PDF)
                </h3>
                <span className="font-mono text-xs text-slate-500">
                  Version : {bundle.version}
                </span>
              </div>
              <textarea
                value={bundle.cctpSummaryMd}
                onChange={(e) =>
                  setBundle((prev) => ({ ...prev, cctpSummaryMd: e.target.value }))
                }
                rows={5}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />

              {!proposalClientSafety.isSafe && (
                <div
                  data-testid="proposal-rssi-block"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Export client bloqué (Bouclier RSSI) :</strong>{' '}
                    {proposalClientSafety.violations.slice(0, 3).join(' · ')}
                  </span>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleSaveProposal()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Save className="h-3.5 w-3.5" />
                  Sauvegarder en SQLite
                </button>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="preview-proposal-pdf-btn"
                    disabled={!proposalClientSafety.isSafe}
                    onClick={() => setShowPdfPreview(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Aperçu PDF
                  </button>
                  <button
                    type="button"
                    data-testid="export-proposal-pdf-btn"
                    disabled={!proposalClientSafety.isSafe}
                    onClick={triggerSheetPrint}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-700"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Exporter Propale PDF
                  </button>
                  <button
                    type="button"
                    data-testid="deposit-proposal-sas-btn"
                    disabled={!proposalClientSafety.isSafe}
                    onClick={() => void handleDepositProposalEmailToSas()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Déposer l’email dans le Sas 1-Clic
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ============================================================ */}
        {/* SOUS-VUE B : MODE PRÉPA ENTRETIEN ESN (MINI BUSINESS PLAN)    */}
        {/* ============================================================ */}
        {subMode === 'esn-prep' && (
          <div className="space-y-5">
            {/* Formulaire ESN + Ville + Verticale */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold">
                    Mode « Prépa Entretien ESN » — Démonstrateur Recherche de Poste
                  </h2>
                  <p className="text-xs text-slate-500">
                    Générez en 1 clic un Mini Business Plan Territorial 180 jours (10 comptes, 3
                    angles, 2 profils Talent P&amp;L, ramp-up 6 mois) exportable en PDF.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="preview-esn-plan-pdf-btn"
                    onClick={() => setShowPdfPreview(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Aperçu PDF
                  </button>
                  <button
                    type="button"
                    data-testid="export-esn-plan-pdf-btn"
                    onClick={triggerSheetPrint}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Exporter Business Plan PDF
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    ESN ciblée
                  </label>
                  <input
                    type="text"
                    data-testid="esn-prep-name"
                    value={esnName}
                    onChange={(e) => setEsnName(e.target.value)}
                    placeholder="Ex. : Sopra Steria, Alten, Davidson..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ville / Région
                  </label>
                  <input
                    type="text"
                    data-testid="esn-prep-city"
                    value={cityRegion}
                    onChange={(e) => setCityRegion(e.target.value)}
                    placeholder="Ex. : Lyon, Toulouse, Paris La Défense"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Verticale métier
                  </label>
                  <select
                    value={esnVertical}
                    onChange={(e) => setEsnVertical(e.target.value as VerticalId)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="it-digital">{VERTICAL_CARTRIDGES['it-digital'].name}</option>
                    <option value="ingenierie-industrie">
                      {VERTICAL_CARTRIDGES['ingenierie-industrie'].name}
                    </option>
                  </select>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="generate-esn-plan-local-btn"
                  onClick={handleGenerateLocalEsnPlan}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Générer Mini Business Plan (Local 0 token)
                </button>
                <button
                  type="button"
                  disabled={esnBusy}
                  onClick={() => void handleGenerateAiEsnPlan(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Enrichir via IA + Search Grounding
                </button>
                <button
                  type="button"
                  disabled={esnBusy}
                  onClick={() => void handleGenerateAiEsnPlan(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Mode 0 €
                </button>
              </div>
              {esnError && <p className="mt-2 text-xs text-red-600">{esnError}</p>}
            </section>

            {/* Restitution Interactive Mini Business Plan */}
            <section className="space-y-5" data-testid="esn-plan-preview">
              {/* Synthèse & 3 Angles */}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                  <div className="text-xs font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                    Thèse Territoriale — {esnPlan.esnName} ({esnPlan.cityRegion})
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {esnPlan.executiveSummaryMd.replace(/\*\*/g, '')}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                      <div className="text-[10px] uppercase text-slate-500">CA Cumulé M1–M6</div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {esnPlan.total6mRevenueEur.toLocaleString('fr-FR')} €
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                      <div className="text-[10px] uppercase text-slate-500">Marge Cumulée M1–M6</div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {esnPlan.total6mMarginEur.toLocaleString('fr-FR')} €
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    3 Angles d’Attaque Commerciaux Différenciants
                  </h3>
                  <ol className="mt-3 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                    {esnPlan.attackAngles.map((angle, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                          {i + 1}
                        </span>
                        <span>{angle}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* 10 Comptes Locaux */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Top {esnPlan.targetAccounts.length} Comptes Locaux Cibles &amp; Besoins Ouverts
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Compte</th>
                        <th className="py-2 pr-3">Secteur</th>
                        <th className="py-2 pr-3">Besoins Techniques Ouverts</th>
                        <th className="py-2">Angle d’Attaque</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {esnPlan.targetAccounts.map((acc, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-3 font-bold text-slate-400">{idx + 1}</td>
                          <td className="py-2 pr-3 font-semibold">{acc.name}</td>
                          <td className="py-2 pr-3 text-slate-500">{acc.sector}</td>
                          <td className="py-2 pr-3">{acc.openNeeds}</td>
                          <td className="py-2 text-slate-600 dark:text-slate-300">
                            {acc.attackAngle}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2 Profils Talent P&L + Ramp-Up 6 Mois */}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    2 Profils Types Évalués au Talent P&amp;L (0 token)
                  </h3>
                  {esnPlan.sampleProfiles.map((prof, idx) => {
                    const verdictBadgeClass =
                      prof.pnl.verdict === 'GO_RECRUTEMENT_PROFIL'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : prof.pnl.verdict === 'GO_SUR_MISSION_SIGNEE'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : prof.pnl.verdict === 'PRIVILEGIER_FREELANCE'
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300';
                    return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">{prof.title}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${verdictBadgeClass}`}>
                          {formatVerdictLabel(prof.pnl.verdict)}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">{prof.rationale}</p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
                        <span>
                          Brut fixe : <strong>{prof.brutFixe.toLocaleString('fr-FR')} €</strong>
                        </span>
                        <span>
                          CJM : <strong>{prof.pnl.calculatedCjm.toFixed(0)} €</strong>
                        </span>
                        <span>
                          TJM cible : <strong>{prof.tjmTarget} €</strong>
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Marge : <strong>{prof.pnl.marginPctTarget.toFixed(1)} %</strong> (
                          {prof.pnl.maxBenchDays} j IC)
                        </span>
                      </div>
                    </div>
                    );
                  })}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Simulation Ramp-Up CA &amp; Marge sur 6 Mois (M1 → M6)
                  </h3>
                  <div className="space-y-2.5">
                    {esnPlan.rampUp6Months.map((r) => {
                      const pct = Math.max(4, Math.round((r.cumulativeRevenueEur / maxRampRev) * 100));
                      return (
                        <div key={r.month} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between tabular-nums">
                            <span className="font-bold">
                              {r.month}{' '}
                              <span className="font-normal text-slate-500">
                                ({r.meetings} RDV · {r.activePlacements} consultant(s))
                              </span>
                            </span>
                            <span>
                              CA cumulé{' '}
                              <strong>{r.cumulativeRevenueEur.toLocaleString('fr-FR')} €</strong> ·
                              Marge{' '}
                              <strong className="text-emerald-700 dark:text-emerald-400">
                                {r.cumulativeMarginEur.toLocaleString('fr-FR')} €
                              </strong>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-indigo-600"
                              style={{ width: `${r.cumulativeRevenueEur === 0 ? 0 : pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Gabarits PDF vectoriels (@media print) + Aperçu A4 interactif */}
      {subMode === 'proposals' ? (
        <>
          <ProposalPrintView
            accountName={selectedAccount?.name ?? bundle.accountName}
            opportunityTitle={selectedOpp?.title ?? bundle.opportunityTitle}
            version={bundle.version}
            vertical={selectedAccount?.vertical ?? activeVertical}
            cctpSummaryMd={bundle.cctpSummaryMd}
            scenarios={evaluatedScenarios}
            recommendedScenario={bundle.recommendedScenario}
          />
          <PrintPreviewModal
            open={showPdfPreview}
            title={`Proposition Commerciale ${bundle.version} — ${selectedAccount?.name ?? bundle.accountName}`}
            subtitle="Vue Client vectorielle A4 — CJM et marges internes strictement masqués"
            onClose={() => setShowPdfPreview(false)}
            onPrint={() => {
              setShowPdfPreview(false);
              triggerSheetPrint();
            }}
          >
            <ProposalPrintView
              accountName={selectedAccount?.name ?? bundle.accountName}
              opportunityTitle={selectedOpp?.title ?? bundle.opportunityTitle}
              version={bundle.version}
              vertical={selectedAccount?.vertical ?? activeVertical}
              cctpSummaryMd={bundle.cctpSummaryMd}
              scenarios={evaluatedScenarios}
              recommendedScenario={bundle.recommendedScenario}
              previewMode
            />
          </PrintPreviewModal>
        </>
      ) : (
        <>
          <EsnPrepPlanPrintView plan={esnPlan} />
          <PrintPreviewModal
            open={showPdfPreview}
            title={`Mini Business Plan Territorial — ${esnPlan.esnName} (${esnPlan.cityRegion})`}
            subtitle="Format A4 vectoriel prêt pour entretien Ingénieur d'Affaires"
            onClose={() => setShowPdfPreview(false)}
            onPrint={() => {
              setShowPdfPreview(false);
              triggerSheetPrint();
            }}
          >
            <EsnPrepPlanPrintView plan={esnPlan} previewMode />
          </PrintPreviewModal>
        </>
      )}
    </div>
  );
}
