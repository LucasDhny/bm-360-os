import type { TalentRow, VerticalId } from '../../db/types';
import { anonymizeText } from '../../domain/anonymizer';
import { VERTICAL_CARTRIDGES } from '../../domain/verticals';
import { parseJsonSkills } from '../../domain/pushProfileMatcher';

export interface AnonymizedDcPrintViewProps {
  talent: TalentRow;
  dcMarkdown: string;
  vertical: VerticalId;
  ndaTerms?: string[];
  previewMode?: boolean;
}

/**
 * Gabarit vectoriel @media print — Dossier de Compétences 1 page strictement anonymisé.
 * N'affiche JAMAIS full_name, email, phone, linkedin_url ni current_company.
 */
export function AnonymizedDcPrintView({
  talent,
  dcMarkdown,
  vertical,
  ndaTerms = [],
  previewMode = false,
}: AnonymizedDcPrintViewProps) {
  const cartridge = VERTICAL_CARTRIDGES[vertical];
  const accentHex = vertical === 'it-digital' ? '#4f46e5' : '#d97706';

  const guardOptions = {
    knownNames: [talent.full_name].filter(Boolean),
    ndaTerms: [
      ...ndaTerms,
      ...(talent.current_company && talent.current_company.trim().length >= 3
        ? [talent.current_company.trim()]
        : []),
    ],
  };
  const safeField = (val: string): string => anonymizeText(val, guardOptions).anonymizedText;

  const safeTitle = safeField(talent.current_title);
  const safeZone = safeField(talent.mobility || talent.location || 'France');
  const safeAvailability = safeField(talent.availability || 'À confirmer');
  const skills = parseJsonSkills(talent.skills).map(safeField);

  const lines = dcMarkdown.split('\n');

  return (
    <div
      data-testid={previewMode ? 'dc-print-preview-sheet' : 'dc-print-sheet'}
      className={`${previewMode ? 'block' : 'print-only-sheet'} bg-white text-slate-900`}
      style={{ fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}
    >
      {/* En-tête vectoriel sobre */}
      <div
        className="flex items-start justify-between gap-6 border-b-2 pb-4"
        style={{ borderColor: accentHex }}
      >
        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-bold uppercase tracking-widest"
            style={{ color: accentHex }}
          >
            Dossier de Compétences Anonymisé · {cartridge.name}
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            Référence {talent.anonymized_code}
          </h1>
          <p className="mt-0.5 text-sm font-semibold text-slate-700">{safeTitle}</p>
        </div>

        <div className="shrink-0 space-y-0.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-right text-xs">
          <div>
            <strong>Expérience :</strong> {talent.years_experience} ans
          </div>
          <div>
            <strong>Zone :</strong> {safeZone}
          </div>
          <div>
            <strong>Disponibilité :</strong> {safeAvailability}
          </div>
        </div>
      </div>

      {/* Compétences clés */}
      {skills.length > 0 && (
        <div className="print-avoid-break mt-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Compétences Techniques &amp; Métiers
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {skills.map((skill) => (
              <span
                key={skill}
                className="rounded border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-800"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Corps Markdown structuré */}
      <div className="mt-5 space-y-2 text-sm leading-relaxed text-slate-800">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={idx} className="h-1" />;
          if (trimmed.startsWith('# ')) {
            return (
              <h2
                key={idx}
                className="mt-3 text-base font-bold text-slate-900"
              >
                {trimmed.slice(2)}
              </h2>
            );
          }
          if (trimmed.startsWith('## ')) {
            return (
              <h3
                key={idx}
                className="mt-3 border-b border-slate-200 pb-1 text-xs font-bold uppercase tracking-wider"
                style={{ color: accentHex }}
              >
                {trimmed.slice(3)}
              </h3>
            );
          }
          if (trimmed.startsWith('- ')) {
            return (
              <div key={idx} className="flex gap-2 pl-2 text-xs leading-relaxed">
                <span style={{ color: accentHex }}>•</span>
                <span>{trimmed.slice(2)}</span>
              </div>
            );
          }
          return (
            <p key={idx} className="text-xs leading-relaxed">
              {trimmed.replace(/\*\*/g, '')}
            </p>
          );
        })}
      </div>

      {/* Pied de page RSSI */}
      <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-3 text-[10px] text-slate-500">
        <span>Document strictement anonymisé — contrôlé par le bouclier RSSI BM-360 OS</span>
        <span>Réf. {talent.anonymized_code}</span>
      </div>
    </div>
  );
}
