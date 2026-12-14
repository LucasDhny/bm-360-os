import {
  Inbox,
  Mic,
  Lock,
  Settings,
  Moon,
  Sun,
  Coins,
  ShieldCheck,
} from 'lucide-react';
import type { ByokSettings, VerticalId } from '../db/types';
import { VERTICAL_CARTRIDGES } from '../domain/verticals';

export interface TopBarProps {
  activeVertical: VerticalId;
  onChangeVertical: (vertical: VerticalId) => void;
  pendingOutboxCount: number;
  onGoToApprovalGate: () => void;
  onOpenVoiceDebrief: () => void;
  monthlyAiSpendEur: number;
  byokSettings: ByokSettings;
  onOpenVault: () => void;
  onOpenSettings: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function TopBar({
  activeVertical,
  onChangeVertical,
  pendingOutboxCount,
  onGoToApprovalGate,
  onOpenVoiceDebrief,
  monthlyAiSpendEur,
  byokSettings,
  onOpenVault,
  onOpenSettings,
  darkMode,
  onToggleDarkMode,
}: TopBarProps) {
  const isIt = activeVertical === 'it-digital';
  const cartridge = VERTICAL_CARTRIDGES[activeVertical];
  const isByokActive =
    (byokSettings.provider === 'gemini' && byokSettings.geminiApiKey.trim().length > 0) ||
    (byokSettings.provider === 'openrouter' && byokSettings.openrouterApiKey.trim().length > 0) ||
    byokSettings.provider === 'ollama';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* Identité & Marqueur de Verticale */}
        <div className="flex items-center gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white shadow-xs transition-colors ${
              isIt ? 'bg-indigo-600' : 'bg-amber-600'
            }`}
          >
            360
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                BM-360 OS
              </span>
              <span
                className={`hidden rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${
                  isIt
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800'
                    : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800'
                }`}
              >
                {cartridge.shortName}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Layer 2 Portable · 100 % Local
            </p>
          </div>
        </div>

        {/* Toggle Verticale IT <-> Ingénierie */}
        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          role="group"
          aria-label="Sélecteur de verticale métier"
        >
          <button
            type="button"
            onClick={() => onChangeVertical('it-digital')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              isIt
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            IT / Digital
          </button>
          <button
            type="button"
            onClick={() => onChangeVertical('ingenierie-industrie')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              !isIt
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Ingénierie Ind.
          </button>
        </div>

        {/* Actions Permanentes : Débrief Vocal, Sas 1-Clic, FinOps, Coffre, Thème, Paramètres */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenVoiceDebrief}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Débrief Vocal Express post-RDV"
          >
            <Mic className="h-3.5 w-3.5 text-rose-500" />
            <span className="hidden md:inline">Débrief Vocal</span>
          </button>

          <button
            type="button"
            onClick={onGoToApprovalGate}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Accéder au Sas d'Approbation 1-Clic"
          >
            <Inbox className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
            <span className="hidden sm:inline">Sas 1-Clic</span>
            <span
              data-testid="topbar-outbox-badge"
              className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                pendingOutboxCount > 0
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
              }`}
            >
              {pendingOutboxCount}
            </span>
          </button>

          {/* Compteur FinOps */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
            title="Suivi FinOps IA & Configuration BYOK"
          >
            <Coins className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="tabular-nums">
              {monthlyAiSpendEur.toLocaleString('fr-FR', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              €
            </span>
            <span
              className={`hidden rounded px-1.5 py-0.5 text-[10px] font-semibold lg:inline-flex ${
                isByokActive
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
              }`}
            >
              {isByokActive ? `BYOK ${byokSettings.provider}` : 'Mode 0 €'}
            </span>
          </button>

          {/* Coffre .enc */}
          <button
            type="button"
            onClick={onOpenVault}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Exporter / Importer votre coffre chiffré AES-256-GCM (.enc)"
          >
            <Lock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden xl:inline">Coffre .enc</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Basculer le thème clair/sombre"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Ouvrir les paramètres"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Settings className="h-4 w-4" />
          </button>

          <span
            className="hidden items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 2xl:inline-flex"
            title="Bouclier RSSI actif : anonymisation PII/NDA pré-API et zéro envoi autonome"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            RSSI
          </span>
        </div>
      </div>
    </header>
  );
}
