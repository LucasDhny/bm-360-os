import { Sparkles, FolderPlus, Lock, ShieldCheck } from 'lucide-react';

export interface OnboardingModalProps {
  open: boolean;
  onStartDemo: () => Promise<void>;
  onStartEmpty: () => Promise<void>;
  onImportVault: () => void;
  busy?: boolean;
}

export function OnboardingModal({
  open,
  onStartDemo,
  onStartEmpty,
  onImportVault,
  busy = false,
}: OnboardingModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-base font-bold text-white">
            360
          </div>
          <div>
            <h2
              id="onboarding-title"
              className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
            >
              Bienvenue dans BM-360 OS
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Votre poste de pilotage Ingénieur d’Affaires 100 % autonome côté navigateur
              (SQLite-WASM + IndexedDB, zéro serveur cloud, zéro envoi automatique).
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onStartDemo()}
            className="group flex flex-col items-start rounded-xl border-2 border-indigo-600 bg-indigo-50/70 p-4 text-left transition hover:bg-indigo-100/70 disabled:opacity-60 dark:border-indigo-500 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/70"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Explorer le jeu de démo
            </span>
            <span className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Charge 6 comptes, 6 talents (4 verdicts P&amp;L) et 3 cartes dans le Sas 1-Clic
              (IT + Ingénierie).
            </span>
            <span className="mt-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              Recommandé pour découvrir →
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void onStartEmpty()}
            className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
              <FolderPlus className="h-4 w-4" />
            </div>
            <span className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Démarrer à vide
            </span>
            <span className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Initialise une base SQLite vierge prête pour vos propres comptes, talents et
              opportunités.
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onImportVault}
            className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Lock className="h-4 w-4" />
            </div>
            <span className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Importer un coffre .enc
            </span>
            <span className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Restaurez votre environnement chiffré AES-256-GCM depuis votre autre poste en 5
              secondes.
            </span>
          </button>
        </div>

        <div className="mt-5 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/80 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Toutes vos données restent strictement dans ce navigateur. Vous pourrez recharger ou
            purger la démo à tout moment depuis Paramètres.
          </span>
        </div>
      </div>
    </div>
  );
}
