import { useState } from 'react';
import { X, Copy, Check, ShieldCheck, ArrowRight, AlertCircle } from 'lucide-react';
import type { ManualPromptPayload } from '../services/aiRouter';

export interface ManualPromptModalProps {
  payload: ManualPromptPayload | null;
  onClose: () => void;
  onSubmitPastedResponse: (rawResponse: string) => Promise<void>;
}

export function ManualPromptModal({
  payload,
  onClose,
  onSubmitPastedResponse,
}: ManualPromptModalProps) {
  const [copied, setCopied] = useState(false);
  const [pastedResponse, setPastedResponse] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!payload) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(payload.fullAnonymizedPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Impossible d’accéder au presse-papiers. Sélectionnez et copiez le texte ci-dessous.');
    }
  };

  const handleImportResponse = async () => {
    setError(null);
    if (!pastedResponse.trim()) {
      setError('Collez la réponse JSON produite par votre assistant IA autorisé.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitPastedResponse(pastedResponse);
      setPastedResponse('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const { byCategory, totalMasked } = payload.anonymization.stats;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-prompt-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 id="manual-prompt-title" className="text-base font-bold">
              Mode 0 € / Pare-feu Strict — {payload.featureName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Copiez le prompt déjà anonymisé dans votre chat IA autorisé (Copilot, Gemini web…)
              puis collez la réponse JSON ci-dessous.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {/* Bannière Bouclier RSSI */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                Bouclier RSSI appliqué :{' '}
                <strong data-testid="manual-pii-count">{totalMasked}</strong> élément(s) PII / NDA
                masqué(s)
              </span>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span>Noms: {byCategory.name}</span>
              <span>· Emails: {byCategory.email}</span>
              <span>· Tél: {byCategory.phone}</span>
              <span>· LinkedIn: {byCategory.linkedin}</span>
              <span>· Adresses: {byCategory.address}</span>
              <span>· NDA: {byCategory.nda}</span>
            </div>
          </div>

          {/* Étape 1 : Prompt anonymisé */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                1. Prompt anonymisé prêt à copier
              </label>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copié dans le presse-papiers !' : 'Copier le prompt anonymisé'}
              </button>
            </div>
            <textarea
              readOnly
              data-testid="manual-anonymized-prompt"
              value={payload.fullAnonymizedPrompt}
              rows={9}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />
          </div>

          {/* Étape 2 : Coller la réponse JSON */}
          <div>
            <label
              htmlFor="manual-response-input"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
            >
              2. Coller la réponse JSON reçue
            </label>
            <textarea
              id="manual-response-input"
              data-testid="manual-response-input"
              value={pastedResponse}
              onChange={(e) => setPastedResponse(e.target.value)}
              rows={6}
              placeholder='Collez ici le bloc JSON retourné par votre chat IA (ex. {"activity_summary": "...", ...})'
              className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleImportResponse()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <span>{submitting ? 'Importation...' : 'Importer la réponse dans SQLite'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
