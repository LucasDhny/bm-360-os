import { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  Sliders,
  ShieldAlert,
  Database,
  Trash2,
  Plus,
  Download,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import { dbService, isLoopbackOllamaUrl } from '../db/database';
import { seedDemoData } from '../db/seedDemo';
import {
  DEFAULT_BYOK_SETTINGS,
  DEFAULT_FINANCIAL_SETTINGS,
  type AiProvider,
  type AiUsageLogRow,
  type ByokSettings,
  type FinancialSettings,
} from '../db/types';
import {
  exportAccountsToCsv,
  exportOpportunitiesToCsv,
  exportTalentsToCsv,
} from '../db/vaultCrypto';
import { triggerLocalDownload } from '../domain/outboxExporter';

type SettingsTab = 'byok' | 'financial' | 'nda' | 'data';

function clampFinite(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenVault: () => void;
  onDataChanged: (toastMessage?: string) => void;
}

export function SettingsModal({
  open,
  onClose,
  onOpenVault,
  onDataChanged,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('byok');
  const [byok, setByok] = useState<ByokSettings>(DEFAULT_BYOK_SETTINGS);
  const [financial, setFinancial] = useState<FinancialSettings>(DEFAULT_FINANCIAL_SETTINGS);
  const [ndaTerms, setNdaTerms] = useState<string[]>([]);
  const [newNdaTerm, setNewNdaTerm] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setShowKey(false);
      setByok(DEFAULT_BYOK_SETTINGS);
      setErrorNotice(null);
      return;
    }
    setShowKey(false);
    setErrorNotice(null);
    setByok(dbService.getByokSettings());
    setFinancial(dbService.getFinancialSettings());
    setNdaTerms(dbService.getNdaDictionary());
  }, [open]);

  if (!open) return null;

  const usageLogs: AiUsageLogRow[] = dbService.listAiUsageLogs().slice(0, 10);
  const monthlySpend = dbService.getMonthlyAiSpendEur();

  const flashNotice = (msg: string) => {
    setErrorNotice(null);
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleSaveByok = async () => {
    setErrorNotice(null);
    if (byok.provider === 'ollama' && !isLoopbackOllamaUrl(byok.ollamaUrl)) {
      setErrorNotice(
        'Par sécurité RSSI, Ollama doit pointer vers une adresse locale loopback (http://localhost:11434 ou http://127.0.0.1:11434).',
      );
      return;
    }
    await dbService.setByokSettings(byok);
    onDataChanged('Configuration IA BYOK enregistrée localement.');
    flashNotice('Configuration IA enregistrée dans IndexedDB.');
  };

  const handlePurgeKeys = async () => {
    await dbService.purgeApiKeys();
    setShowKey(false);
    setByok(dbService.getByokSettings());
    onDataChanged('Toutes les clés API ont été purgées physiquement (VACUUM).');
    flashNotice('Clés API purgées physiquement du navigateur. Retour en Mode 0 €.');
  };

  const handleSaveFinancial = async () => {
    const minMarginPct = clampFinite(
      financial.minMarginPct,
      DEFAULT_FINANCIAL_SETTINGS.minMarginPct,
      5,
      90,
    );
    const warningMarginPct = clampFinite(
      Math.max(minMarginPct, financial.warningMarginPct),
      DEFAULT_FINANCIAL_SETTINGS.warningMarginPct,
      minMarginPct,
      95,
    );
    const freelanceMinMarginPct = clampFinite(
      financial.freelanceMinMarginPct,
      DEFAULT_FINANCIAL_SETTINGS.freelanceMinMarginPct,
      0,
      90,
    );
    const freelanceTargetMarginPct = clampFinite(
      Math.max(freelanceMinMarginPct, financial.freelanceTargetMarginPct),
      DEFAULT_FINANCIAL_SETTINGS.freelanceTargetMarginPct,
      freelanceMinMarginPct,
      95,
    );
    const sanitized: FinancialSettings = {
      employerCoeff: clampFinite(
        financial.employerCoeff,
        DEFAULT_FINANCIAL_SETTINGS.employerCoeff,
        1,
        3,
      ),
      annualFixedCosts: clampFinite(
        financial.annualFixedCosts,
        DEFAULT_FINANCIAL_SETTINGS.annualFixedCosts,
        0,
        50000,
      ),
      billableDaysYear: Math.round(
        clampFinite(
          financial.billableDaysYear,
          DEFAULT_FINANCIAL_SETTINGS.billableDaysYear,
          100,
          260,
        ),
      ),
      defaultMobilityPremiumPct: clampFinite(
        financial.defaultMobilityPremiumPct,
        DEFAULT_FINANCIAL_SETTINGS.defaultMobilityPremiumPct,
        0,
        50,
      ),
      minMarginPct,
      warningMarginPct,
      freelanceTargetMarginPct,
      freelanceMinMarginPct,
    };
    setFinancial(sanitized);
    await dbService.setFinancialSettings(sanitized);
    onDataChanged('Seuils financiers Talent P&L mis à jour.');
    flashNotice('Paramètres financiers enregistrés.');
  };

  const handleResetFinancial = async () => {
    setFinancial({ ...DEFAULT_FINANCIAL_SETTINGS });
    await dbService.setFinancialSettings({ ...DEFAULT_FINANCIAL_SETTINGS });
    onDataChanged('Seuils financiers réinitialisés aux valeurs Syntec par défaut.');
    flashNotice('Seuils par défaut restaurés.');
  };

  const handleAddNdaTerm = async () => {
    const cleaned = newNdaTerm.trim();
    if (!cleaned) return;
    const next = Array.from(new Set([...ndaTerms, cleaned]));
    setNdaTerms(next);
    setNewNdaTerm('');
    await dbService.setNdaDictionary(next);
    onDataChanged();
    flashNotice(`Terme NDA « ${cleaned} » ajouté au bouclier RSSI.`);
  };

  const handleRemoveNdaTerm = async (term: string) => {
    const next = ndaTerms.filter((t) => t !== term);
    setNdaTerms(next);
    await dbService.setNdaDictionary(next);
    onDataChanged();
  };

  const handleExportCsv = (kind: 'accounts' | 'opportunities' | 'talents') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'accounts') {
      const csv = exportAccountsToCsv(dbService.listAccounts());
      triggerLocalDownload(csv, `bm360-comptes-${stamp}.csv`, 'text/csv;charset=utf-8');
      flashNotice('Export comptes.csv téléchargé (UTF-8 BOM, compatible Excel/ERP).');
    } else if (kind === 'opportunities') {
      const accountNames = Object.fromEntries(dbService.listAccounts().map((a) => [a.id, a.name]));
      const csv = exportOpportunitiesToCsv(dbService.listOpportunities(), accountNames);
      triggerLocalDownload(csv, `bm360-opportunites-${stamp}.csv`, 'text/csv;charset=utf-8');
      flashNotice('Export opportunites.csv téléchargé.');
    } else {
      const csv = exportTalentsToCsv(dbService.listTalents());
      triggerLocalDownload(csv, `bm360-talents-${stamp}.csv`, 'text/csv;charset=utf-8');
      flashNotice('Export talents.csv téléchargé.');
    }
  };

  const handleReloadDemo = async () => {
    await dbService.reset();
    await seedDemoData(dbService);
    const ui = dbService.getUiSettings();
    await dbService.setUiSettings({ ...ui, onboardingCompleted: true });
    onDataChanged('Jeu de démo IT + Ingénierie rechargé.');
    flashNotice('Données de démo rechargées.');
  };

  const handlePurgeAll = async () => {
    await dbService.reset();
    const ui = dbService.getUiSettings();
    await dbService.setUiSettings({ ...ui, onboardingCompleted: true });
    onDataChanged('Base SQLite réinitialisée à vide.');
    flashNotice('Base réinitialisée à vide.');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 id="settings-modal-title" className="text-base font-bold">
            Paramètres BM-360 OS
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation onglets paramètres */}
        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-slate-800 dark:bg-slate-950/50">
          {[
            { id: 'byok', label: 'IA & BYOK (FinOps)', icon: KeyRound },
            { id: 'financial', label: 'Seuils Talent P&L', icon: Sliders },
            { id: 'nda', label: 'Dictionnaire NDA', icon: ShieldAlert },
            { id: 'data', label: 'Coffre, CSV & Démo', icon: Database },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as SettingsTab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-white text-indigo-700 shadow-2xs ring-1 ring-slate-200 dark:bg-slate-800 dark:text-indigo-300 dark:ring-slate-700'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {savedNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {errorNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{errorNotice}</span>
            </div>
          )}

          {/* ONGLET BYOK */}
          {activeTab === 'byok' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Fournisseur IA actif
                  </label>
                  <select
                    value={byok.provider}
                    onChange={(e) => {
                      const nextProvider = e.target.value as AiProvider;
                      setShowKey(false);
                      setErrorNotice(null);
                      setByok((prev) => ({
                        ...prev,
                        provider: nextProvider,
                        fastModel:
                          nextProvider === 'gemini'
                            ? 'gemini-2.5-flash'
                            : nextProvider === 'openrouter'
                              ? 'google/gemini-2.5-flash'
                              : nextProvider === 'ollama'
                                ? 'llama3.1'
                                : prev.fastModel,
                        expertModel:
                          nextProvider === 'gemini'
                            ? 'gemini-2.5-pro'
                            : nextProvider === 'openrouter'
                              ? 'anthropic/claude-3.7-sonnet'
                              : nextProvider === 'ollama'
                                ? 'qwen2.5:14b'
                                : prev.expertModel,
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="manual">Mode 0 € / Manuel (Copier-Coller anonymisé)</option>
                    <option value="gemini">Google AI Studio — Gemini (Recommandé + Radar Web)</option>
                    <option value="openrouter">OpenRouter (Multi-modèles compatible OpenAI)</option>
                    <option value="ollama">Ollama Local (http://localhost:11434 — 0 €)</option>
                  </select>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="text-[11px] font-medium text-slate-500">
                    Dépense FinOps du mois en cours
                  </div>
                  <div className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {monthlySpend.toLocaleString('fr-FR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4,
                    })}{' '}
                    €
                  </div>
                </div>
              </div>

              {byok.provider === 'gemini' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Clé API Google AI Studio (stockée uniquement dans ce navigateur)
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={byok.geminiApiKey}
                      onChange={(e) => setByok({ ...byok, geminiApiKey: e.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      placeholder="AIzaSy..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="rounded-lg border border-slate-300 px-2.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {byok.provider === 'openrouter' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Clé API OpenRouter
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={byok.openrouterApiKey}
                      onChange={(e) => setByok({ ...byok, openrouterApiKey: e.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      placeholder="sk-or-v1-..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="rounded-lg border border-slate-300 px-2.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {byok.provider === 'ollama' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    URL serveur Ollama local
                  </label>
                  <input
                    type="text"
                    value={byok.ollamaUrl}
                    onChange={(e) => setByok({ ...byok, ollamaUrl: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              )}

              {byok.provider !== 'manual' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Modèle Tier Rapide (CV, Débrief, Tri)
                    </label>
                    <input
                      type="text"
                      value={byok.fastModel}
                      onChange={(e) => setByok({ ...byok, fastModel: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Modèle Tier Expert (Propales, Stratégie, VIP)
                    </label>
                    <input
                      type="text"
                      value={byok.expertModel}
                      onChange={(e) => setByok({ ...byok, expertModel: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              )}

              {(byok.provider === 'gemini' || byok.provider === 'openrouter') && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={byok.enableSearchGrounding}
                    onChange={(e) => setByok({ ...byok, enableSearchGrounding: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Activer Search Grounding / Veille Web temps réel pour le Radar</span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void handlePurgeKeys()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Purger les clés API
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveByok()}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Enregistrer la configuration IA
                </button>
              </div>

              {/* Journal récent FinOps */}
              {usageLogs.length > 0 && (
                <div className="pt-2">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Journal FinOps récent (10 derniers appels)
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] text-slate-500 dark:bg-slate-800/70">
                        <tr>
                          <th className="px-2.5 py-1.5">Module</th>
                          <th className="px-2.5 py-1.5">Modèle</th>
                          <th className="px-2.5 py-1.5">PII masqués</th>
                          <th className="px-2.5 py-1.5 text-right">Coût €</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {usageLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-2.5 py-1.5 font-medium">{log.feature_name}</td>
                            <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-500">
                              {log.model_name}
                            </td>
                            <td className="px-2.5 py-1.5">{log.pii_items_masked}</td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">
                              {log.estimated_cost_eur.toFixed(4)} €
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ONGLET SEUILS P&L */}
          {activeTab === 'financial' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Ces constantes alimentent par défaut le moteur déterministe <code>talentPnl.ts</code>{' '}
                (0 token). La prime de mobilité s’applique sur le Brut Fixe uniquement.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { key: 'employerCoeff', label: 'Coeff. charges patronales (Syntec)', step: '0.01', min: 1, max: 3 },
                  { key: 'annualFixedCosts', label: 'Frais fixes annuels / consultant (€)', step: '100', min: 0, max: 50000 },
                  { key: 'billableDaysYear', label: 'Jours productifs facturables / an', step: '1', min: 100, max: 260 },
                  { key: 'defaultMobilityPremiumPct', label: 'Prime mobilité débauchage (%)', step: '1', min: 0, max: 50 },
                  { key: 'minMarginPct', label: 'Marge brute plancher rouge (%)', step: '1', min: 5, max: 90 },
                  { key: 'warningMarginPct', label: 'Seuil confort vert (%)', step: '1', min: 5, max: 95 },
                  { key: 'freelanceTargetMarginPct', label: 'Marge cible sous-traitance (%)', step: '1', min: 0, max: 95 },
                  { key: 'freelanceMinMarginPct', label: 'Marge plancher sous-traitance (%)', step: '1', min: 0, max: 90 },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      step={field.step}
                      min={field.min}
                      max={field.max}
                      value={financial[field.key as keyof FinancialSettings]}
                      onChange={(e) =>
                        setFinancial({
                          ...financial,
                          [field.key]: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => void handleResetFinancial()}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Restaurer défauts Section 3.1
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveFinancial()}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Enregistrer les seuils
                </button>
              </div>
            </div>
          )}

          {/* ONGLET DICTIONNAIRE NDA */}
          {activeTab === 'nda' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Tous les noms de clients, projets ou codes programme saisis ici seront remplacés par{' '}
                <code>[CLIENT_CONFIDENTIEL_n]</code> avant tout appel IA ou export Mode 0 €, et
                bloqués lors de l’export d’un DC anonymisé.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newNdaTerm}
                  onChange={(e) => setNewNdaTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddNdaTerm();
                  }}
                  placeholder="Ex. : Projet Hélios, NomClientConfidentiel..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => void handleAddNdaTerm()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter
                </button>
              </div>

              {ndaTerms.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                  Aucun terme NDA personnalisé configuré pour le moment.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {ndaTerms.map((term) => (
                    <span
                      key={term}
                      className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800"
                    >
                      {term}
                      <button
                        type="button"
                        onClick={() => void handleRemoveNdaTerm(term)}
                        className="rounded-full p-0.5 hover:bg-amber-200/70 dark:hover:bg-amber-900"
                        aria-label={`Retirer ${term}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ONGLET DONNÉES, COFFRE & CSV */}
          {activeTab === 'data' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Coffre Chiffré Portable (.enc)</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Sauvegardez ou transférez toute votre base SQLite chiffrée en AES-256-GCM.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVault();
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Ouvrir le gestionnaire de Coffre .enc
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold">
                  Export Universel CSV ERP (Excel, BoondManager, Salesforce, HubSpot)
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportCsv('accounts')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    comptes.csv
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCsv('opportunities')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    opportunites.csv
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCsv('talents')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    talents.csv
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Jeu de démonstration &amp; Réinitialisation</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReloadDemo()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Recharger le jeu de démo (IT + Ingénierie)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePurgeAll()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Purger et repartir à vide
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
