import type { ReactNode } from 'react';
import { X, Printer, FileText } from 'lucide-react';

export interface PrintPreviewModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onPrint: () => void;
  children: ReactNode;
}

/**
 * Aperçu A4 fidèle avant impression PDF (@media print) :
 * permet de contrôler visuellement la mise en page vectorielle avant Ctrl+P / Enregistrer PDF.
 */
export function PrintPreviewModal({
  open,
  title,
  subtitle,
  onClose,
  onPrint,
  children,
}: PrintPreviewModalProps) {
  if (!open) return null;

  return (
    <div
      className="no-print-screen fixed inset-0 z-50 flex flex-col bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-preview-title"
      data-testid="print-preview-modal"
    >
      {/* Barre supérieure aperçu */}
      <div className="mx-auto mb-3 flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-white shadow-lg">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileText className="h-4 w-4 shrink-0 text-indigo-400" />
          <div className="min-w-0">
            <h2 id="print-preview-title" className="truncate text-xs font-bold">
              Aperçu Impression PDF (A4) — {title}
            </h2>
            {subtitle && <p className="truncate text-[11px] text-slate-400">{subtitle}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer / Enregistrer en PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'aperçu PDF"
            className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Feuille A4 blanche vectorielle */}
      <div className="mx-auto flex-1 w-full max-w-4xl overflow-y-auto pb-6">
        <div className="mx-auto w-full max-w-[210mm] rounded-lg bg-white p-8 text-slate-900 shadow-2xl ring-1 ring-slate-300">
          {children}
        </div>
      </div>
    </div>
  );
}
