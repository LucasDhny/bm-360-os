import { useMemo, useState } from 'react';
import {
  Calculator,
  Save,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Users,
  Sparkles,
} from 'lucide-react';
import { dbService } from '../db/database';
import type { FinancialSettings, TalentRow, VerticalId } from '../db/types';
import { calculateTalentPnl } from '../domain/talentPnl';
import {
  estimateMarketCompensation,
  getVerticalCartridge,
  type RegionZone,
  type SeniorityLevel,
} from '../domain/verticals';

export interface TalentPnlSimulatorTabProps {
  activeVertical: VerticalId;
  financialDefaults: FinancialSettings;
  talents: TalentRow[];
  onSavedToTalent: (toastMessage: string) => void;
}

const VERDICT_META = {
  GO_RECRUTEMENT_PROFIL: {
    label: 'GO RECRUTEMENT SUR PROFIL',
    classes:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
    icon: CheckCircle2,
  },
  GO_SUR_MISSION_SIGNEE: {
    label: 'GO UNIQUEMENT SUR MISSION SIGNÉE',
    classes:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    icon: AlertTriangle,
  },
  PRIVILEGIER_FREELANCE: {
    label: 'PRIVILÉGIER SOUS-TRAITANCE FREELANCE',
    classes:
      'border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200',
    icon: Users,
  },
  NO_GO_RENTABILITE: {
    label: 'NO-GO RENTABILITÉ',
    classes:
      'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200',
    icon: XCircle,
  },
} as const;

export function TalentPnlSimulatorTab({
  activeVertical,
  financialDefaults,
  talents,
  onSavedToTalent,
}: TalentPnlSimulatorTabProps) {
  const cartridge = getVerticalCartridge(activeVertical);

  const [brutFixe, setBrutFixe] = useState(58000);
  const [estVariable, setEstVariable] = useState(0);
  const [mobilityPremiumPct, setMobilityPremiumPct] = useState(
    financialDefaults.defaultMobilityPremiumPct,
  );
  const [employerCoeff, setEmployerCoeff] = useState(financialDefaults.employerCoeff);
  const [annualFixedCosts, setAnnualFixedCosts] = useState(financialDefaults.annualFixedCosts);
  const [billableDaysYear, setBillableDaysYear] = useState(financialDefaults.billableDaysYear);
  const [tjmTarget, setTjmTarget] = useState(720);
  const [simulatedBenchDays, setSimulatedBenchDays] = useState(0);
  const [minMarginPct, setMinMarginPct] = useState(financialDefaults.minMarginPct);
  const [freelanceAltTjmCost, setFreelanceAltTjmCost] = useState(600);
  const [marketLiquidityScore, setMarketLiquidityScore] = useState(75);

  const [selectedFamilyId, setSelectedFamilyId] = useState(cartridge.jobFamilies[0]?.id ?? '');
  const [selectedSeniority, setSelectedSeniority] = useState<SeniorityLevel>('Senior');
  const [selectedRegion, setSelectedRegion] = useState<RegionZone>('IDF');
  const [targetTalentId, setTargetTalentId] = useState<string>(
    talents[0] ? String(talents[0].id) : '',
  );

  // Calcul 100 % synchrone et déterministe (0 token, 0 appel réseau)
  const pnl = useMemo(
    () =>
      calculateTalentPnl(
        {
          brutFixe,
          estVariable,
          mobilityPremiumPct,
          employerCoeff,
          annualFixedCosts,
          billableDaysYear,
          tjmConservative: Math.round((tjmTarget * 0.9) / 5) * 5,
          tjmTarget,
          tjmOptimistic: Math.round((tjmTarget * 1.1) / 5) * 5,
          minMarginPct,
          warningMarginPct: Math.max(financialDefaults.warningMarginPct, minMarginPct + 4),
          simulatedBenchDays,
          freelanceAltTjmCost,
          freelanceTargetMarginPct: financialDefaults.freelanceTargetMarginPct,
          freelanceMinMarginPct: financialDefaults.freelanceMinMarginPct,
          marketLiquidityScore,
        },
        financialDefaults,
      ),
    [
      brutFixe,
      estVariable,
      mobilityPremiumPct,
      employerCoeff,
      annualFixedCosts,
      billableDaysYear,
      tjmTarget,
      minMarginPct,
      simulatedBenchDays,
      freelanceAltTjmCost,
      marketLiquidityScore,
      financialDefaults,
    ],
  );

  const handleApplyMarketPreset = () => {
    const band = estimateMarketCompensation(
      activeVertical,
      selectedFamilyId || cartridge.jobFamilies[0].id,
      selectedSeniority,
      selectedRegion,
    );
    setBrutFixe(band.salaryMid);
    setEstVariable(0);
    setTjmTarget(band.tjmTarget);
    setFreelanceAltTjmCost(Math.round((band.tjmTarget * 0.85) / 10) * 10);
  };

  const handleSaveToTalent = async () => {
    const id = Number(targetTalentId);
    if (!id) return;
    const talent = talents.find((t) => t.id === id);
    await dbService.saveTalentFinancials(id, pnl);
    onSavedToTalent(
      `Simulation Talent P&L (${pnl.verdict}) enregistrée sur ${talent?.anonymized_code ?? `Talent #${id}`}.`,
    );
  };

  const verdictInfo = VERDICT_META[pnl.verdict];
  const VerdictIcon = verdictInfo.icon;

  // Jauge visuelle d'intercontrat max (plafond visuel 60j)
  const benchGaugePct = Math.min(100, Math.round((pnl.maxBenchDays / 60) * 100));
  const benchGaugeColor =
    pnl.maxBenchDays >= 25
      ? 'bg-emerald-500'
      : pnl.maxBenchDays >= 10
        ? 'bg-amber-500'
        : 'bg-red-500';

  const marginBadgeClass =
    pnl.healthColor === 'green'
      ? 'text-emerald-600 dark:text-emerald-400'
      : pnl.healthColor === 'orange'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';

  return (
    <div className="space-y-5">
      {/* Barre de préréglages barème métier (0 token) */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Barème {cartridge.shortName}
            </label>
            <select
              value={selectedFamilyId}
              onChange={(e) => setSelectedFamilyId(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {cartridge.jobFamilies.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Séniorité
            </label>
            <select
              value={selectedSeniority}
              onChange={(e) => setSelectedSeniority(e.target.value as SeniorityLevel)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Junior">Junior</option>
              <option value="Confirme">Confirmé</option>
              <option value="Senior">Senior</option>
              <option value="Lead">Lead / Expert</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Zone
            </label>
            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value as RegionZone)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="IDF">Île-de-France</option>
              <option value="Regions">Régions (-{cartridge.regionalDiscountPct} %)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleApplyMarketPreset}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Appliquer le barème
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800">
          <Calculator className="h-3.5 w-3.5" />
          100 % Déterministe · 0 Token · Temps réel
        </div>
      </div>

      {/* Grille principale : Curseurs (gauche) + Résultats (droite) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Colonne Curseurs */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h2 className="text-sm font-bold tracking-tight">Paramètres de Simulation</h2>

          <SliderRow
            id="pnl-brut-fixe"
            label="Brut Fixe Actuel"
            value={brutFixe}
            display={`${brutFixe.toLocaleString('fr-FR')} €`}
            min={30000}
            max={130000}
            step={1000}
            onChange={setBrutFixe}
          />

          <SliderRow
            id="pnl-variable"
            label="Variable Annuel Brut"
            value={estVariable}
            display={`${estVariable.toLocaleString('fr-FR')} €`}
            min={0}
            max={25000}
            step={500}
            onChange={setEstVariable}
          />

          <SliderRow
            id="pnl-mobility"
            label="Prime de mobilité (sur Brut Fixe uniquement)"
            value={mobilityPremiumPct}
            display={`+${mobilityPremiumPct} % → ${Math.round(pnl.brutRecrutement).toLocaleString('fr-FR')} €`}
            min={0}
            max={20}
            step={1}
            onChange={setMobilityPremiumPct}
          />

          <SliderRow
            id="pnl-tjm"
            label="TJM Vendu (Scénario Cible)"
            value={tjmTarget}
            display={`${tjmTarget} € / j`}
            min={350}
            max={1300}
            step={10}
            onChange={setTjmTarget}
          />

          <SliderRow
            id="pnl-bench"
            label="Jours d'intercontrat simulés"
            value={simulatedBenchDays}
            display={`${simulatedBenchDays} j`}
            min={0}
            max={90}
            step={1}
            onChange={setSimulatedBenchDays}
          />

          <SliderRow
            id="pnl-freelance"
            label="Coût d'achat Freelance équivalent"
            value={freelanceAltTjmCost}
            display={`${freelanceAltTjmCost} € / j`}
            min={300}
            max={1150}
            step={10}
            onChange={setFreelanceAltTjmCost}
          />

          <SliderRow
            id="pnl-liquidity"
            label="Indice de Liquidité Marché"
            value={marketLiquidityScore}
            display={`${marketLiquidityScore} / 100`}
            min={0}
            max={100}
            step={5}
            onChange={setMarketLiquidityScore}
          />

          <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <summary className="cursor-pointer text-xs font-semibold leading-snug text-slate-700 dark:text-slate-300">
              Hypothèses ESN ({employerCoeff.toFixed(2)} · {annualFixedCosts.toLocaleString('fr-FR')}&nbsp;€ ·{' '}
              {billableDaysYear}&nbsp;j · min&nbsp;{minMarginPct}&nbsp;%)
            </summary>
            <div className="mt-3 space-y-3">
              <SliderRow
                id="pnl-coeff"
                label="Coefficient charges patronales"
                value={employerCoeff}
                display={employerCoeff.toFixed(2)}
                min={1.25}
                max={1.65}
                step={0.01}
                onChange={setEmployerCoeff}
              />
              <SliderRow
                id="pnl-fixed"
                label="Frais fixes annuels"
                value={annualFixedCosts}
                display={`${annualFixedCosts.toLocaleString('fr-FR')} €`}
                min={0}
                max={10000}
                step={250}
                onChange={setAnnualFixedCosts}
              />
              <SliderRow
                id="pnl-days"
                label="Jours facturables / an"
                value={billableDaysYear}
                display={`${billableDaysYear} j`}
                min={180}
                max={230}
                step={1}
                onChange={setBillableDaysYear}
              />
              <SliderRow
                id="pnl-min-margin"
                label="Marge brute plancher"
                value={minMarginPct}
                display={`${minMarginPct} %`}
                min={20}
                max={40}
                step={1}
                onChange={setMinMarginPct}
              />
            </div>
          </details>
        </section>

        {/* Colonne Restitution Temps Réel */}
        <section className="space-y-4 lg:col-span-7">
          {/* Bannière Verdict */}
          <div
            data-testid="pnl-verdict-banner"
            className={`flex items-start gap-3 rounded-2xl border p-4 ${verdictInfo.classes}`}
          >
            <VerdictIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider">{verdictInfo.label}</div>
              <p className="mt-1 text-xs leading-relaxed opacity-90">{pnl.verdictRationale}</p>
            </div>
          </div>

          {/* 4 KPIs Clés */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500">Coût Employeur / an</div>
              <div
                data-testid="pnl-employer-cost"
                className="mt-1 text-lg font-bold tabular-nums"
              >
                {Math.round(pnl.annualEmployerCost).toLocaleString('fr-FR')} €
              </div>
              <div className="text-[11px] text-slate-400">
                Brut recr. {Math.round(pnl.brutRecrutement).toLocaleString('fr-FR')} €
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500">CJM Calculé</div>
              <div data-testid="pnl-cjm" className="mt-1 text-lg font-bold tabular-nums">
                {pnl.calculatedCjm.toFixed(2)} €
              </div>
              <div className="text-[11px] text-slate-400">Base {billableDaysYear} j/an</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500">Marge Brute Cible</div>
              <div
                data-testid="pnl-margin-pct"
                className={`mt-1 text-lg font-bold tabular-nums ${marginBadgeClass}`}
              >
                {pnl.marginPctTarget.toFixed(1)} %
              </div>
              <div className="text-[11px] text-slate-400">
                {Math.round(pnl.annualGrossMarginTarget).toLocaleString('fr-FR')} € / an
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500">Intercontrat Max</div>
              <div data-testid="pnl-max-bench" className="mt-1 text-lg font-bold tabular-nums">
                {pnl.maxBenchDays} j
              </div>
              <div className="text-[11px] text-slate-400">Avant seuil {minMarginPct} %</div>
            </div>
          </div>

          {/* Jauge Visuelle Intercontrat */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">
                Jauge de tolérance intercontrat (J<sub>ic,max</sub> = {pnl.maxBenchDays} j)
              </span>
              <span
                className={
                  pnl.simulatedBench.isAboveMinMargin
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-red-600 dark:text-red-400'
                }
              >
                Avec {simulatedBenchDays} j simulés → Marge réelle{' '}
                {pnl.simulatedBench.effectiveMarginPct.toFixed(1)} % (
                {Math.round(pnl.simulatedBench.effectiveAnnualMarginEur).toLocaleString('fr-FR')} €)
              </span>
            </div>
            <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-150 ${benchGaugeColor}`}
                style={{ width: `${benchGaugePct}%` }}
              />
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] text-slate-400">
              <span>0 j (zone rouge)</span>
              <span>25 j (seuil recrutement profil)</span>
              <span>60 j+</span>
            </div>
          </div>

          {/* 3 Scénarios TJM */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              3 Scénarios TJM (Grand Compte / Marché / Niche)
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { key: 'Grand Compte (-10 %)', s: pnl.scenarios.conservative },
                { key: 'Marché (Cible)', s: pnl.scenarios.target },
                { key: 'Niche (+10 %)', s: pnl.scenarios.optimistic },
              ].map(({ key, s }) => (
                <div
                  key={key}
                  className={`rounded-lg border p-3 ${
                    s.label === 'Cible'
                      ? 'border-indigo-300 bg-indigo-50/40 dark:border-indigo-800 dark:bg-indigo-950/30'
                      : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="text-[11px] font-medium text-slate-500">{key}</div>
                  <div className="mt-1 text-base font-bold tabular-nums">{s.tjm} € / j</div>
                  <div
                    className={`mt-1 text-xs font-semibold tabular-nums ${
                      s.healthColor === 'green'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : s.healthColor === 'orange'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    Marge {s.marginPct.toFixed(1)} % · {s.maxBenchDays} j IC
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {Math.round(s.annualGrossMarginEur).toLocaleString('fr-FR')} € / an
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tableau Comparatif CDI vs Sous-traitance Freelance */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-2.5 text-xs font-semibold">
              Comparatif CDI vs Sous-traitance Freelance (TJM {tjmTarget} €)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5">Modèle</th>
                    <th className="py-1.5">Coût / j</th>
                    <th className="py-1.5">Marge %</th>
                    <th className="py-1.5">Contribution / an</th>
                    <th className="py-1.5">Risque Intercontrat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="py-2 font-semibold">CDI Interne</td>
                    <td className="py-2 tabular-nums">{pnl.calculatedCjm.toFixed(2)} €</td>
                    <td className={`py-2 font-semibold tabular-nums ${marginBadgeClass}`}>
                      {pnl.marginPctTarget.toFixed(1)} %
                    </td>
                    <td className="py-2 tabular-nums">
                      {Math.round(pnl.annualGrossMarginTarget).toLocaleString('fr-FR')} €
                    </td>
                    <td className="py-2">Tolérance {pnl.maxBenchDays} j</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-semibold">Sous-traitance Freelance</td>
                    <td className="py-2 tabular-nums">{freelanceAltTjmCost} €</td>
                    <td
                      className={`py-2 font-semibold tabular-nums ${
                        pnl.freelanceComparison.isViable
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {(pnl.freelanceComparison.freelanceMarginPct ?? 0).toFixed(1)} %{' '}
                      <span className="text-[10px] font-normal text-slate-400">
                        (min {financialDefaults.freelanceMinMarginPct} %)
                      </span>
                    </td>
                    <td className="py-2 tabular-nums">
                      {Math.round(pnl.freelanceComparison.freelanceAnnualMarginEur ?? 0).toLocaleString('fr-FR')}{' '}
                      €
                    </td>
                    <td className="py-2 text-emerald-700 dark:text-emerald-400">
                      Nul (achat plafond 15 % : {pnl.freelanceComparison.maxBuyTjmForTargetMargin} €)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Enregistrer sur une fiche Talent */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
            <label className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Fiche Talent :
            </label>
            <select
              value={targetTalentId}
              onChange={(e) => setTargetTalentId(e.target.value)}
              className="min-w-0 flex-1 truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {talents.length === 0 ? (
                <option value="">Aucun talent en base (chargez la démo ou ajoutez un CV)</option>
              ) : (
                talents.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.anonymized_code} — {t.full_name} ({t.current_title})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={!targetTalentId}
              onClick={() => void handleSaveToTalent()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Enregistrer sur la fiche
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}

function SliderRow({ id, label, value, display, min, max, step, onChange }: SliderRowProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="font-medium text-slate-700 dark:text-slate-300">
          {label}
        </label>
        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {display}
        </span>
      </div>
      <input
        id={id}
        data-testid={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-indigo-600 dark:bg-slate-700"
      />
    </div>
  );
}
