import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Upload,
  FileText,
  Search,
  Copy,
  Check,
  Sparkles,
  Send,
  ShieldCheck,
  ShieldAlert,
  Printer,
  Eye,
  Wand2,
  UserPlus,
  CheckCircle2,
  AlertTriangle,
  Users,
  XCircle,
} from 'lucide-react';
import { dbService } from '../db/database';
import type {
  AccountRow,
  ContactRow,
  FinancialSettings,
  OpportunityRow,
  SignalRow,
  TalentFinancialRow,
  TalentRow,
  VerticalId,
} from '../db/types';
import { anonymizeText } from '../domain/anonymizer';
import { buildBooleanQueries, parseTermsInput } from '../domain/booleanBuilder';
import { formatVerdictLabel } from '../domain/displayLabels';
import {
  buildDefaultAnonymizedDc,
  matchTalentToProspects,
  parseJsonSkills,
  sanitizeClientDeliverable,
  validateAndBuildPushProfileDrafts,
} from '../domain/pushProfileMatcher';
import { calculateTalentPnl, computeMarketLiquidity } from '../domain/talentPnl';
import {
  estimateMarketCompensation,
  getVerticalCartridge,
  inferSeniorityFromExperience,
  isIleDeFranceLocation,
} from '../domain/verticals';
import {
  executeAiPrompt,
  extractJsonFromAiResponse,
  type ManualPromptPayload,
} from '../services/aiRouter';
import { extractTextFromUploadedFile } from '../services/pdfParser';
import {
  buildCvExtractionPrompt,
  buildTalentAcquisitionPrompt,
} from '../services/promptLibrary';
import { AnonymizedDcPrintView } from './PrintTemplates/AnonymizedDcPrintView';
import { PrintPreviewModal } from './PrintPreviewModal';

export interface TalentsAcquisitionTabProps {
  activeVertical: VerticalId;
  financialDefaults: FinancialSettings;
  accounts: AccountRow[];
  contacts: ContactRow[];
  signals: SignalRow[];
  opportunities: OpportunityRow[];
  talents: TalentRow[];
  talentFinancials: TalentFinancialRow[];
  focusedTalentId?: number | null;
  onClearFocus?: () => void;
  onRequestManualPrompt: (
    payload: ManualPromptPayload,
    onCompleted: (internalResponseText: string) => Promise<void>,
  ) => void;
  onDataChanged: (toastMessage: string) => void;
}

const VERDICT_BADGE = {
  GO_RECRUTEMENT_PROFIL: {
    label: 'GO Profil',
    className:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    icon: CheckCircle2,
  },
  GO_SUR_MISSION_SIGNEE: {
    label: 'GO Mission',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    icon: AlertTriangle,
  },
  PRIVILEGIER_FREELANCE: {
    label: 'Freelance',
    className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
    icon: Users,
  },
  NO_GO_RENTABILITE: {
    label: 'NO-GO',
    className: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300',
    icon: XCircle,
  },
} as const;

interface DeterministicCvParse {
  fullName: string;
  currentTitle: string;
  yearsExperience: number;
  location: string;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  skills: string[];
  familyId: string;
}

/**
 * Extraction déterministe locale (0 token) d'un CV brut pour créer immédiatement
 * la fiche talent + calcul Talent P&L même sans clé API.
 */
function parseCvDeterministically(
  rawText: string,
  fileName: string,
  vertical: VerticalId,
): DeterministicCvParse {
  const cartridge = getVerticalCartridge(vertical);
  const emailMatch = rawText.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/);
  const phoneMatch = rawText.match(
    /(?:(?:\+|00)\s?(?:33|32|41|44|49)(?:[\s.\-()]?\d){8,12}|\b0[1-9](?:[\s.\-]?\d{2}){4}\b)/,
  );
  const liMatch = rawText.match(
    /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+/i,
  );
  const expMatch = rawText.match(/(\d{1,2})(?:[.,]\d)?\s*(?:ans?|années?)\s*(?:d['’]exp|exp)/i);

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Nom : cherche une ligne "Nom :" ou la 1re ligne courte (2-4 mots sans @, chiffres ni en-tête générique CV)
  const CV_HEADER_BOILERPLATE =
    /^(?:curriculum\s+vitae|c\.?\s*v\.?|r[eé]sum[eé]|profil(?:\s+candidat)?|dossier\s+de\s+comp[eé]tences|synth[eè]se)$/i;
  let fullName = '';
  const labeledName = rawText.match(/(?:candidat|nom)\s*[:\-]\s*([A-ZÀ-ÖØ-Ý][A-Za-zÀ-ÖØ-öø-ÿ'\-]+\s+[A-ZÀ-ÖØ-Ý][A-Za-zÀ-ÖØ-öø-ÿ'\-]+)/i);
  if (labeledName?.[1]) {
    fullName = labeledName[1].trim();
  } else {
    const firstCandidate = lines.find(
      (l) =>
        l.length >= 5 &&
        l.length <= 42 &&
        !/@|\d/.test(l) &&
        l.split(/\s+/).length >= 2 &&
        l.split(/\s+/).length <= 4 &&
        !CV_HEADER_BOILERPLATE.test(l.trim()),
    );
    fullName = firstCandidate ?? fileName.replace(/\.(pdf|txt|md)$/i, '').replace(/[_-]+/g, ' ');
  }

  // Compétences & famille métier via les grilles de la verticale
  const normText = rawText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const detectedSkills = new Set<string>();
  let bestFamily = cartridge.jobFamilies[0];
  let bestFamilyHits = -1;

  for (const family of cartridge.jobFamilies) {
    let hits = 0;
    for (const kw of family.keywords) {
      const normKw = kw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (normText.includes(normKw)) {
        hits += 1;
        detectedSkills.add(kw.length <= 4 ? kw.toUpperCase() : kw[0].toUpperCase() + kw.slice(1));
      }
    }
    if (hits > bestFamilyHits) {
      bestFamilyHits = hits;
      bestFamily = family;
    }
  }

  // Localisation
  const cityMatch = rawText.match(
    /\b(Paris|Lyon|Toulouse|Nantes|Bordeaux|Lille|Grenoble|Marseille|Rennes|Strasbourg|Nice|Montpellier|La Défense|Île-de-France)\b/i,
  );
  const location = cityMatch?.[1] ?? 'Paris';

  // Titre (nettoyé de toute PII si la ligne d'en-tête du CV combine poste + email/tél)
  const titleLine = lines.find(
    (l) =>
      l !== fullName &&
      !CV_HEADER_BOILERPLATE.test(l.trim()) &&
      /(ingénieur|engineer|développeur|developer|architect|devops|sre|data|consultant|chef de projet|lead|manager|automaticien|calcul)/i.test(
        l,
      ),
  );
  const rawTitleSegment = titleLine
    ? titleLine
        .split(/\s*[|•]\s*/)
        .find((seg) => !/@|\d{4,}|linkedin/i.test(seg)) ?? titleLine
    : bestFamily.label;
  const cleanedTitle = anonymizeText(rawTitleSegment, {
    knownNames: fullName ? [fullName] : [],
  })
    .anonymizedText.replace(/\[(?:CANDIDAT|EMAIL|TEL|LINKEDIN|ADRESSE)_[A-Z0-9_]+\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '')
    .trim();
  const currentTitle = (cleanedTitle || bestFamily.label).slice(0, 80);

  return {
    fullName: fullName.trim() || 'Candidat Importé',
    currentTitle,
    yearsExperience: expMatch ? Math.min(35, Number(expMatch[1])) : 5,
    location,
    email: emailMatch?.[0] ?? null,
    phone: phoneMatch?.[0] ?? null,
    linkedinUrl: liMatch?.[0]
      ? liMatch[0].startsWith('http')
        ? liMatch[0]
        : `https://${liMatch[0]}`
      : null,
    skills: Array.from(detectedSkills).slice(0, 10),
    familyId: bestFamily.id,
  };
}

export function TalentsAcquisitionTab({
  activeVertical,
  financialDefaults,
  accounts,
  contacts,
  signals,
  opportunities,
  talents,
  talentFinancials,
  focusedTalentId,
  onClearFocus,
  onRequestManualPrompt,
  onDataChanged,
}: TalentsAcquisitionTabProps) {
  const cartridge = getVerticalCartridge(activeVertical);
  const isIt = activeVertical === 'it-digital';

  const [searchFilter, setSearchFilter] = useState('');
  const [selectedTalentId, setSelectedTalentId] = useState<number | null>(
    focusedTalentId ?? talents[0]?.id ?? null,
  );
  const [rightPanelMode, setRightPanelMode] = useState<'profile' | 'push' | 'booleans'>('profile');

  // Import CV
  const [dragActive, setDragActive] = useState(false);
  const [showPasteCv, setShowPasteCv] = useState(false);
  const [pastedCvText, setPastedCvText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Booléens (0 token)
  const [boolTitles, setBoolTitles] = useState(
    isIt ? 'Data Engineer, Analytics Engineer' : 'Ingénieur Systèmes Embarqués, Ingénieur Firmware',
  );
  const [boolMust, setBoolMust] = useState(
    isIt ? 'Python, Snowflake, dbt' : 'C/C++, RTOS, DO-178C',
  );
  const [boolNice, setBoolNice] = useState(isIt ? 'Airflow, AWS' : 'AUTOSAR, CAN');
  const [boolLocation, setBoolLocation] = useState(isIt ? 'Paris, Île-de-France' : 'Toulouse');
  const [excludeFreelance, setExcludeFreelance] = useState(false);
  const [copiedQueryKey, setCopiedQueryKey] = useState<string | null>(null);

  // Push Profil & DC anonymisé
  const [dcDraft, setDcDraft] = useState('');
  const [selectedProspectIds, setSelectedProspectIds] = useState<number[]>([]);
  const [acqBusy, setAcqBusy] = useState(false);
  const [showDcPreview, setShowDcPreview] = useState(false);

  useEffect(() => {
    if (focusedTalentId) {
      setSelectedTalentId(focusedTalentId);
      setRightPanelMode('push');
      onClearFocus?.();
    }
  }, [focusedTalentId, onClearFocus]);

  const latestFinByTalent = useMemo(() => {
    const map = new Map<number, TalentFinancialRow>();
    for (const f of talentFinancials) {
      if (!map.has(f.talent_id)) map.set(f.talent_id, f);
    }
    return map;
  }, [talentFinancials]);

  const selectedTalent = talents.find((t) => t.id === selectedTalentId) ?? talents[0] ?? null;
  const selectedFin = selectedTalent ? latestFinByTalent.get(selectedTalent.id) ?? null : null;
  const ndaTerms = dbService.getNdaDictionary();
  const allKnownPiiNames = dbService.getAllKnownPiiNames();

  const prospectMatches = useMemo(() => {
    if (!selectedTalent) return [];
    return matchTalentToProspects({
      talent: selectedTalent,
      accounts,
      contacts,
      signals,
      opportunities,
      limit: 10,
    });
  }, [selectedTalent, accounts, contacts, signals, opportunities]);

  useEffect(() => {
    if (!selectedTalent) return;
    const initialDc =
      selectedTalent.dc_anonymized_md?.trim() ||
      buildDefaultAnonymizedDc(selectedTalent, ndaTerms);
    setDcDraft(initialDc);
    setSelectedProspectIds(prospectMatches.slice(0, 3).map((m) => m.account.id));
  }, [selectedTalent?.id]);

  // Validation temps réel du verrou anti-fuite PII/NDA pour le Push Profil
  const pushValidation = useMemo(() => {
    if (!selectedTalent) return null;
    const chosen = prospectMatches.filter((m) => selectedProspectIds.includes(m.account.id));
    return validateAndBuildPushProfileDrafts({
      talent: selectedTalent,
      dcMarkdown: dcDraft,
      selectedMatches: chosen,
      knownPiiNames: [selectedTalent.full_name, ...allKnownPiiNames],
      ndaTerms,
    });
  }, [selectedTalent, dcDraft, prospectMatches, selectedProspectIds, allKnownPiiNames, ndaTerms]);

  const booleanQueries = useMemo(
    () =>
      buildBooleanQueries({
        vertical: activeVertical,
        roleTitles: parseTermsInput(boolTitles),
        mustHaveSkills: parseTermsInput(boolMust),
        niceToHaveSkills: parseTermsInput(boolNice),
        location: boolLocation,
        excludeJuniorNoise: true,
        excludeFreelance,
      }),
    [activeVertical, boolTitles, boolMust, boolNice, boolLocation, excludeFreelance],
  );

  const ingestCvText = async (rawText: string, fileName: string) => {
    setImportError(null);
    if (!rawText.trim()) {
      setImportError('Le document importé ne contient aucun texte exploitable.');
      return;
    }

    setImportBusy(true);
    try {
      const parsed = parseCvDeterministically(rawText, fileName, activeVertical);
      const seniority = inferSeniorityFromExperience(parsed.yearsExperience);
      const region = isIleDeFranceLocation(parsed.location) ? 'IDF' : 'Regions';
      const band = estimateMarketCompensation(
        activeVertical,
        parsed.familyId,
        seniority,
        region,
      );
      const liq = computeMarketLiquidity(parsed.skills, signals, opportunities);

      const pnl = calculateTalentPnl(
        {
          brutFixe: band.salaryMid,
          estVariable: 0,
          mobilityPremiumPct: financialDefaults.defaultMobilityPremiumPct,
          tjmConservative: band.tjmConservative,
          tjmTarget: band.tjmTarget,
          tjmOptimistic: band.tjmOptimistic,
          freelanceAltTjmCost: Math.round((band.tjmTarget * 0.85) / 10) * 10,
          marketLiquidityScore: liq.liquidityScore,
        },
        financialDefaults,
      );

      // Création fiche Talent + DC anonymisé initial (sans PII)
      const { id: talentId, anonymizedCode } = await dbService.createTalent({
        fullName: parsed.fullName,
        currentTitle: parsed.currentTitle,
        yearsExperience: parsed.yearsExperience,
        location: parsed.location,
        mobility: parsed.location,
        skills: parsed.skills,
        email: parsed.email,
        phone: parsed.phone,
        linkedinUrl: parsed.linkedinUrl,
        rawCvText: rawText,
        status: 'Qualifie',
      });

      const createdRow = dbService.listTalents().find((t) => t.id === talentId);
      if (createdRow) {
        const cleanDc = buildDefaultAnonymizedDc(createdRow, ndaTerms);
        await dbService.updateTalent(talentId, { dcAnonymizedMd: cleanDc });
        setDcDraft(cleanDc);
      }

      await dbService.saveTalentFinancials(talentId, pnl, {
        low: band.salaryLow,
        high: band.salaryHigh,
        matchedSignalsCount: liq.matchedSignalsCount,
      });

      setSelectedTalentId(talentId);
      setPastedCvText('');
      setShowPasteCv(false);
      setRightPanelMode('profile');
      onDataChanged(
        `CV importé (${anonymizedCode}) — Talent P&L calculé : CJM ${pnl.calculatedCjm.toFixed(
          0,
        )} €, Marge ${pnl.marginPctTarget.toFixed(1)} % (${pnl.verdict}).`,
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImportBusy(false);
    }
  };

  const handleCvFileUpload = async (file: File) => {
    setImportError(null);
    setImportBusy(true);
    try {
      const parsed = await extractTextFromUploadedFile(file);
      await ingestCvText(parsed.text, parsed.fileName);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? `Erreur lecture PDF/fichier : ${err.message}`
          : 'Impossible de lire ce fichier.',
      );
      setImportBusy(false);
    }
  };

  const handleDropCv = (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleCvFileUpload(file);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleCvFileUpload(file);
    e.target.value = '';
  };

  const handleEnrichCvWithAi = async (forceManual: boolean) => {
    if (!selectedTalent || !selectedTalent.raw_cv_text) return;
    const effectiveNda = Array.from(
      new Set([
        ...ndaTerms,
        ...(selectedTalent.current_company && selectedTalent.current_company.trim().length >= 3
          ? [selectedTalent.current_company.trim()]
          : []),
      ]),
    );
    const guardNames = [selectedTalent.full_name, ...allKnownPiiNames];
    const anon = anonymizeText(selectedTalent.raw_cv_text, {
      knownNames: guardNames,
      ndaTerms: effectiveNda,
    });
    const spec = buildCvExtractionPrompt({
      vertical: activeVertical,
      anonymizedCvText: anon.anonymizedText,
    });

    const applyExtraction = async (internalText: string) => {
      const parsed = extractJsonFromAiResponse<{
        current_title?: string;
        skills?: string[];
        availability?: string;
        dc_anonymized_md?: string;
      }>(internalText);

      // Re-nettoie TOUS les champs retournés par l'IA avant stockage (zéro bypass sur l'en-tête DC)
      const safeTitle = parsed.current_title
        ? sanitizeClientDeliverable(parsed.current_title, guardNames, effectiveNda).slice(0, 80)
        : selectedTalent.current_title;
      const safeSkills =
        Array.isArray(parsed.skills) && parsed.skills.length > 0
          ? parsed.skills
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => sanitizeClientDeliverable(s, guardNames, effectiveNda))
          : undefined;
      const safeAvailability = parsed.availability
        ? sanitizeClientDeliverable(parsed.availability, guardNames, effectiveNda)
        : undefined;
      const safeDc = parsed.dc_anonymized_md
        ? sanitizeClientDeliverable(parsed.dc_anonymized_md, guardNames, effectiveNda)
        : undefined;

      await dbService.updateTalent(selectedTalent.id, {
        currentTitle: safeTitle,
        skills: safeSkills,
        availability: safeAvailability,
        dcAnonymizedMd: safeDc,
      });
      if (safeDc) setDcDraft(safeDc);
      onDataChanged(`Fiche ${selectedTalent.anonymized_code} enrichie via IA (strictement anonymisée).`);
    };

    const res = await executeAiPrompt(dbService, spec, {
      forceManual,
      rehydrateInternal: false, // DC client : verrou réinjection désactivé !
      extraKnownNames: [selectedTalent.full_name],
    });
    if (res.mode === 'manual_required') {
      onRequestManualPrompt(res, applyExtraction);
    } else {
      await applyExtraction(res.internalText);
    }
  };

  const handleGenerateAcquisitionStrategy = async (forceManual: boolean) => {
    if (!selectedTalent) return;
    const skills = parseJsonSkills(selectedTalent.skills).join(', ');
    const talentSummary = `${selectedTalent.anonymized_code} — ${selectedTalent.current_title}, ${selectedTalent.years_experience} ans d'expérience, en poste depuis ${selectedTalent.tenure_months} mois, zone ${selectedTalent.location ?? 'France'}, stack : ${skills}.`;
    // N'envoie que la bande qualitative P&L (jamais le CJM ou la marge exacte en euros à un LLM externe)
    const pnlContext = selectedFin
      ? `Verdict ${formatVerdictLabel(selectedFin.verdict)}, rentabilité ${
          selectedFin.margin_pct_target >= financialDefaults.warningMarginPct
            ? 'confortable (au-dessus de l’objectif)'
            : selectedFin.margin_pct_target >= financialDefaults.minMarginPct
              ? 'sous tension (proche plancher)'
              : 'insuffisante (privilégier sous-traitance / renégociation TJM)'
        }`
      : 'Non simulé';

    const spec = buildTalentAcquisitionPrompt({
      vertical: activeVertical,
      talentSummary,
      pnlContext,
      recentRejectionReasons: dbService.getRecentRejectionReasons(5),
    });

    const applyStrategy = async (internalText: string) => {
      const parsed = extractJsonFromAiResponse<{
        strategy_md?: string;
        first_linkedin_message?: string;
      }>(internalText);

      if (parsed.strategy_md) {
        await dbService.updateTalent(selectedTalent.id, {
          acquisitionStrategyMd: parsed.strategy_md,
        });
      }
      if (parsed.first_linkedin_message) {
        await dbService.createOutboxItem({
          channel: 'linkedin_message',
          recipientName: selectedTalent.full_name,
          recipientAddress: selectedTalent.linkedin_url ?? selectedTalent.full_name,
          relatedEntityType: 'talent',
          relatedEntityId: selectedTalent.id,
          triggerContext: `Stratégie d'Acquisition ${selectedTalent.anonymized_code}`,
          body: parsed.first_linkedin_message,
        });
      }
      onDataChanged(
        `Stratégie d'acquisition enregistrée et 1er message LinkedIn déposé dans le Sas 1-Clic.`,
      );
    };

    setAcqBusy(true);
    try {
      const res = await executeAiPrompt(dbService, spec, {
        forceManual,
        extraKnownNames: [selectedTalent.full_name],
      });
      if (res.mode === 'manual_required') {
        onRequestManualPrompt(res, applyStrategy);
      } else {
        await applyStrategy(res.internalText);
      }
    } finally {
      setAcqBusy(false);
    }
  };

  const handleAutoSanitizeDc = () => {
    if (!selectedTalent) return;
    const cleaned = sanitizeClientDeliverable(
      dcDraft,
      [selectedTalent.full_name, ...allKnownPiiNames],
      ndaTerms,
    );
    setDcDraft(cleaned);
  };

  const handlePrintAnonymizedDc = async () => {
    if (!selectedTalent || !pushValidation?.dcSafety.isSafe) return;
    await dbService.updateTalent(selectedTalent.id, { dcAnonymizedMd: dcDraft });
    document.body.classList.add('bm360-printing-sheet');
    const cleanup = () => {
      document.body.classList.remove('bm360-printing-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  const handleDepositPushEmailsToSas = async () => {
    if (!selectedTalent || !pushValidation || !pushValidation.allSafe) return;
    if (pushValidation.drafts.length === 0) return;

    await dbService.updateTalent(selectedTalent.id, { dcAnonymizedMd: dcDraft });

    for (const draft of pushValidation.drafts) {
      await dbService.createOutboxItem({
        channel: 'email',
        recipientName: draft.recipientName,
        recipientAddress: draft.recipientEmail,
        relatedEntityType: 'talent',
        relatedEntityId: selectedTalent.id,
        triggerContext: draft.triggerContext,
        subject: draft.subject,
        body: draft.body,
        attachmentsNote: draft.attachmentsNote,
      });
    }

    onDataChanged(
      `${pushValidation.drafts.length} email(s) Push Profil (${selectedTalent.anonymized_code}) déposé(s) dans le Sas 1-Clic.`,
    );
  };

  const handleCopyBoolean = async (key: string, query: string) => {
    try {
      await navigator.clipboard.writeText(query);
      setCopiedQueryKey(key);
      setTimeout(() => setCopiedQueryKey(null), 2000);
    } catch {
      // ignore clipboard restriction in headless tests
    }
  };

  const handlePrefillBooleanFromOpp = (oppId: string) => {
    const opp = opportunities.find((o) => o.id === Number(oppId));
    if (!opp) return;
    const skills = parseJsonSkills(opp.required_skills);
    setBoolTitles(opp.title);
    setBoolMust(skills.slice(0, 3).join(', '));
    setBoolNice(skills.slice(3).join(', '));
    if (opp.location) setBoolLocation(opp.location);
  };

  const filteredTalents = talents.filter((t) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      t.full_name.toLowerCase().includes(q) ||
      t.anonymized_code.toLowerCase().includes(q) ||
      t.current_title.toLowerCase().includes(q) ||
      t.skills.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div className="no-print-screen space-y-5">
      {/* Zone Drag & Drop Import CV PDF (100 % local) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDropCv}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition lg:flex-nowrap ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
              : 'border-slate-300 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-950/60'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${
                isIt ? 'bg-indigo-600' : 'bg-amber-600'
              }`}
            >
              <Upload className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold">
                Import CV PDF / Texte 100 % Local (pdf.js + Talent P&amp;L)
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Parsing dans le navigateur, zéro upload serveur, anonymisation pré-API et calcul
                CJM / Marge / Verdict instantané.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700">
              <FileText className="h-3.5 w-3.5" />
              {importBusy ? 'Analyse locale...' : 'Importer CV (.pdf/.txt)'}
              <input
                type="file"
                data-testid="cv-file-input"
                accept=".pdf,.txt,.md"
                onChange={handleFileInput}
                className="hidden"
              />
            </label>
            <button
              type="button"
              data-testid="toggle-paste-cv-btn"
              onClick={() => setShowPasteCv((v) => !v)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Coller CV
            </button>
          </div>
        </div>

        {showPasteCv && (
          <div className="mt-3 space-y-2">
            <textarea
              data-testid="paste-cv-textarea"
              value={pastedCvText}
              onChange={(e) => setPastedCvText(e.target.value)}
              rows={5}
              placeholder="Collez ici le texte d'un CV (ex. : Sophie Lambert, Senior Data Engineer, 7 ans d'expérience, Paris, Python, Snowflake, dbt, Airflow, sophie.lambert@mail.fr, 06 77 88 99 00)..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="submit-paste-cv-btn"
                disabled={importBusy || !pastedCvText.trim()}
                onClick={() => void ingestCvText(pastedCvText, 'cv-colle.txt')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Analyser CV &amp; Calculer Talent P&amp;L (0 token)
              </button>
            </div>
          </div>
        )}

        {importError && (
          <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{importError}</p>
        )}
      </section>

      {/* Grille Principale : Vivier (gauche) + Panneau Fiche / Push Profil / Booléens (droite) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Colonne Gauche : Vivier Talents */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Vivier Talents ({filteredTalents.length})</h3>
            <button
              type="button"
              data-testid="open-booleans-btn"
              onClick={() => setRightPanelMode('booleans')}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
            >
              <Search className="h-3 w-3" />
              Booléens (0 token)
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filtrer par compétence, nom, code..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="max-h-[600px] space-y-2 overflow-y-auto pr-1" data-testid="talents-list">
            {filteredTalents.map((t) => {
              const fin = latestFinByTalent.get(t.id);
              const badge = fin ? VERDICT_BADGE[fin.verdict] : null;
              const BadgeIcon = badge?.icon;
              const active = selectedTalent?.id === t.id && rightPanelMode !== 'booleans';
              const skills = parseJsonSkills(t.skills).slice(0, 4);

              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`talent-row-${t.id}`}
                  onClick={() => {
                    setSelectedTalentId(t.id);
                    if (rightPanelMode === 'booleans') setRightPanelMode('profile');
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-500/15 dark:border-indigo-500 dark:bg-indigo-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-bold text-slate-500">
                        {t.anonymized_code}
                      </span>
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {t.full_name}
                      </div>
                      <div className="text-[11px] text-slate-500">{t.current_title}</div>
                    </div>
                    {badge && BadgeIcon && (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                      >
                        <BadgeIcon className="h-3 w-3" />
                        {badge.label}
                      </span>
                    )}
                  </div>

                  {fin && (
                    <div className="mt-2 flex items-center gap-3 text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                      <span>CJM {fin.calculated_cjm.toFixed(0)} €</span>
                      <span>· Marge {fin.margin_pct_target.toFixed(1)} %</span>
                      <span>· {fin.max_bench_days} j IC</span>
                    </div>
                  )}

                  {skills.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {skills.map((s) => (
                        <span
                          key={s}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Colonne Droite : Sous-vues Fiche & Acquisition / Push Profil / Générateur Booléens */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setRightPanelMode('profile')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  rightPanelMode === 'profile'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Fiche &amp; Acquisition
              </button>
              <button
                type="button"
                data-testid="open-push-profil-tab"
                onClick={() => setRightPanelMode('push')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  rightPanelMode === 'push'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                Push Profil (Anti-PII)
              </button>
              <button
                type="button"
                onClick={() => setRightPanelMode('booleans')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  rightPanelMode === 'booleans'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                Requêtes Booléennes
              </button>
            </div>

            {selectedTalent && rightPanelMode !== 'booleans' && (
              <span className="font-mono text-xs font-bold text-slate-500">
                {selectedTalent.anonymized_code} · {selectedTalent.location ?? 'France'}
              </span>
            )}
          </div>

          {/* VUE 1 : FICHE TALENT & STRATÉGIE D'ACQUISITION */}
          {rightPanelMode === 'profile' && selectedTalent && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 xl:flex-nowrap">
                <div className="min-w-0">
                  <h3 className="text-base font-bold">
                    {selectedTalent.full_name}{' '}
                    <span className="font-mono text-xs font-normal text-slate-500">
                      ({selectedTalent.anonymized_code})
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {selectedTalent.current_title} · {selectedTalent.years_experience} ans exp ·
                    Poste actuel : {selectedTalent.current_company ?? 'N/C'} (
                    {selectedTalent.tenure_months} mois)
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={acqBusy}
                    onClick={() => void handleGenerateAcquisitionStrategy(false)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Stratégie d’Acquisition
                  </button>
                  <button
                    type="button"
                    disabled={acqBusy}
                    onClick={() => void handleGenerateAcquisitionStrategy(true)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Mode 0 €
                  </button>
                  {selectedTalent.raw_cv_text && (
                    <button
                      type="button"
                      onClick={() => void handleEnrichCvWithAi(true)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      Enrichir CV (IA)
                    </button>
                  )}
                </div>
              </div>

              {/* Résumé Talent P&L */}
              {selectedFin && (() => {
                const marginColorClass =
                  selectedFin.margin_pct_target >= financialDefaults.warningMarginPct
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : selectedFin.margin_pct_target >= financialDefaults.minMarginPct
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400';
                return (
                <div
                  data-testid="talent-pnl-summary"
                  className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Verdict P&amp;L</div>
                    <div className="mt-0.5 text-xs font-bold">
                      {formatVerdictLabel(selectedFin.verdict)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">CJM / TJM Cible</div>
                    <div className="mt-0.5 text-xs font-bold tabular-nums">
                      {selectedFin.calculated_cjm.toFixed(0)} € → {selectedFin.tjm_target} €
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Marge &amp; Contrib.</div>
                    <div className={`mt-0.5 text-xs font-bold tabular-nums ${marginColorClass}`}>
                      {selectedFin.margin_pct_target.toFixed(1)} % (
                      {Math.round(selectedFin.annual_gross_margin_target).toLocaleString('fr-FR')} €)
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">Intercontrat / Liq.</div>
                    <div className="mt-0.5 text-xs font-bold tabular-nums">
                      {selectedFin.max_bench_days} j · Liq. {selectedFin.market_liquidity_score ?? 50}/100
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* Coordonnées internes (strictement locales) */}
              <div className="grid gap-3 rounded-xl border border-slate-200 p-3 text-xs sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] sm:gap-4 dark:border-slate-800">
                <div className="min-w-0 truncate" title={selectedTalent.email ?? 'N/C'}>
                  <span className="text-slate-500">Email :</span>{' '}
                  <strong className="font-mono">{selectedTalent.email ?? 'N/C'}</strong>
                </div>
                <div className="min-w-0 truncate" title={selectedTalent.phone ?? 'N/C'}>
                  <span className="text-slate-500">Tél :</span>{' '}
                  <strong className="font-mono">{selectedTalent.phone ?? 'N/C'}</strong>
                </div>
                <div className="whitespace-nowrap">
                  <span className="text-slate-500">RGPD :</span>{' '}
                  <strong>{selectedTalent.rgpd_consent_date}</strong>
                </div>
              </div>

              {/* Stratégie d'acquisition */}
              <div>
                <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Stratégie d’Acquisition &amp; Closing
                </h4>
                {selectedTalent.acquisition_strategy_md ? (
                  <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-sans text-xs leading-relaxed dark:border-slate-800 dark:bg-slate-950">
                    {selectedTalent.acquisition_strategy_md}
                  </pre>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700">
                    Cliquez sur « Stratégie d’Acquisition » pour générer le diagnostic
                    d’attractivité, la grille d’entretien et déposer le 1er message LinkedIn dans le
                    Sas 1-Clic.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* VUE 2 : PUSH PROFIL & VERROU BLOQUANT ANTI-PII */}
          {rightPanelMode === 'push' && selectedTalent && pushValidation && (() => {
            const allViolations = [
              ...pushValidation.dcSafety.violations,
              ...Object.values(pushValidation.emailSafetyByAccountId).flatMap((r) => r.violations),
            ];
            return (
            <div className="space-y-4">
              {/* Verrou RSSI Anti-Fuite PII / NDA */}
              <div
                data-testid="push-profil-safety-banner"
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                  pushValidation.allSafe
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {pushValidation.allSafe ? (
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div>
                    <strong className="block font-bold">
                      {pushValidation.allSafe
                        ? 'Verrou RSSI VERT — Zéro fuite PII / NDA détectée (Export DC & Push Profil autorisés)'
                        : `EXPORT BLOQUÉ — ${allViolations.length} fuite(s) PII / NDA détectée(s)`}
                    </strong>
                    {!pushValidation.allSafe && (
                      <ul className="mt-1 list-disc pl-4 text-[11px]">
                        {allViolations.slice(0, 5).map((v, i) => (
                          <li key={i}>
                            <strong>[{v.category.toUpperCase()}]</strong> « {v.match} » — {v.reason}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {!pushValidation.dcSafety.isSafe && (
                  <button
                    type="button"
                    data-testid="auto-sanitize-dc-btn"
                    onClick={handleAutoSanitizeDc}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Auto-nettoyer PII / NDA
                  </button>
                )}
              </div>

              {/* Éditeur DC Anonymisé 1 page */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Dossier de Compétences 1 page strictement anonymisé (
                    {selectedTalent.anonymized_code})
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="preview-dc-pdf-btn"
                      disabled={!pushValidation.dcSafety.isSafe}
                      onClick={() => setShowDcPreview(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Aperçu PDF
                    </button>
                    <button
                      type="button"
                      data-testid="export-dc-pdf-btn"
                      disabled={!pushValidation.dcSafety.isSafe}
                      onClick={() => void handlePrintAnonymizedDc()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-indigo-600"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Exporter DC PDF
                    </button>
                  </div>
                </div>
                <textarea
                  data-testid="dc-anonymized-editor"
                  value={dcDraft}
                  onChange={(e) => setDcDraft(e.target.value)}
                  rows={8}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              {/* Top 5-10 Prospects matchés localement */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Top Prospects Matchés Localement ({prospectMatches.length})
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {selectedProspectIds.length} compte(s) sélectionné(s)
                  </span>
                </div>

                <div className="max-h-72 space-y-2 overflow-y-auto pr-1 pb-1">
                  {prospectMatches.map((m) => {
                    const checked = selectedProspectIds.includes(m.account.id);
                    return (
                      <label
                        key={m.account.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition ${
                          checked
                            ? 'border-emerald-400 bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/30'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/60'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedProspectIds((prev) => [...prev, m.account.id]);
                            } else {
                              setSelectedProspectIds((prev) =>
                                prev.filter((id) => id !== m.account.id),
                              );
                            }
                          }}
                          className="mt-0.5 rounded border-slate-300 text-emerald-600"
                        />
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              {m.account.name}{' '}
                              <span className="font-normal text-slate-500">
                                ({m.account.location ?? 'France'})
                              </span>
                            </span>
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              Match {m.matchScore}/100
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Destinataire :{' '}
                            <strong>{m.primaryContact?.full_name ?? 'Direction'}</strong> (
                            {m.primaryContact?.email ?? 'email à compléter'})
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {m.reasons.join(' · ')}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  data-testid="deposit-push-profil-btn"
                  disabled={!pushValidation.allSafe || pushValidation.drafts.length === 0}
                  onClick={() => void handleDepositPushEmailsToSas()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  Déposer {pushValidation.drafts.length} email(s) Push Profil dans le Sas 1-Clic
                </button>
              </div>
            </div>
            );
          })()}

          {/* VUE 3 : GÉNÉRATEUR DE REQUÊTES BOOLÉENNES (0 TOKEN) */}
          {rightPanelMode === 'booleans' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">
                    Générateur de Requêtes Booléennes (0 token — {cartridge.shortName})
                  </h3>
                  <p className="text-xs text-slate-500">
                    3 chaînes prêtes à copier pour LinkedIn, Google X-Ray et{' '}
                    {booleanQueries.specializedLabel}.
                  </p>
                </div>
                {opportunities.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => handlePrefillBooleanFromOpp(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">Pré-remplir depuis une opportunité...</option>
                    {opportunities.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Intitulés de poste (séparés par virgules)
                  </label>
                  <input
                    type="text"
                    value={boolTitles}
                    onChange={(e) => setBoolTitles(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Zone géographique
                  </label>
                  <input
                    type="text"
                    value={boolLocation}
                    onChange={(e) => setBoolLocation(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Compétences obligatoires (AND)
                  </label>
                  <input
                    type="text"
                    value={boolMust}
                    onChange={(e) => setBoolMust(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Compétences bonus (OR)
                  </label>
                  <input
                    type="text"
                    value={boolNice}
                    onChange={(e) => setBoolNice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={excludeFreelance}
                  onChange={(e) => setExcludeFreelance(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Exclure les profils freelances / indépendants (cibler CDI uniquement)
              </label>

              <div className="space-y-3">
                {[
                  { key: 'linkedin', label: '1. LinkedIn / Recruiter', value: booleanQueries.linkedin },
                  { key: 'xray', label: '2. Google X-Ray LinkedIn', value: booleanQueries.googleXray },
                  {
                    key: 'specialized',
                    label: `3. ${booleanQueries.specializedLabel}`,
                    value: booleanQueries.githubOrSpecialized,
                  },
                ].map((q) => (
                  <div
                    key={q.key}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-bold">{q.label}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyBoolean(q.key, q.value)}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700"
                      >
                        {copiedQueryKey === q.key ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedQueryKey === q.key ? 'Copié' : 'Copier'}
                      </button>
                    </div>
                    <code
                      data-testid={`boolean-query-${q.key}`}
                      className="block break-all font-mono text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      {q.value}
                    </code>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      </div>

      {/* Gabarit @media print caché à l'écran, rendu en vectoriel propre lors de window.print() */}
      {selectedTalent && pushValidation?.dcSafety.isSafe && (
        <>
          <AnonymizedDcPrintView
            talent={selectedTalent}
            dcMarkdown={dcDraft}
            vertical={activeVertical}
            ndaTerms={ndaTerms}
          />
          <PrintPreviewModal
            open={showDcPreview}
            title={`Dossier de Compétences Anonymisé (${selectedTalent.anonymized_code})`}
            subtitle="Verrou RSSI VERT — aucune PII/NDA exposée · Format A4 vectoriel"
            onClose={() => setShowDcPreview(false)}
            onPrint={() => {
              setShowDcPreview(false);
              void handlePrintAnonymizedDc();
            }}
          >
            <AnonymizedDcPrintView
              talent={selectedTalent}
              dcMarkdown={dcDraft}
              vertical={activeVertical}
              ndaTerms={ndaTerms}
              previewMode
            />
          </PrintPreviewModal>
        </>
      )}
    </div>
  );
}
