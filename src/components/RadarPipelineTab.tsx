import { useEffect, useState, type DragEvent } from 'react';
import {
  Radar,
  Copy,
  Plus,
  Building2,
  Users,
  Zap,
  Send,
  FileText,
  AlertTriangle,
  X,
  Save,
  Sparkles,
} from 'lucide-react';
import { dbService } from '../db/database';
import type {
  AccountPipelineStage,
  AccountRow,
  ContactRow,
  OpportunityRow,
  SignalRow,
  VerticalId,
} from '../db/types';
import { inferFutureNeedsFromSignal, VERTICAL_CARTRIDGES } from '../domain/verticals';
import {
  formatContractModel,
  formatDisplayArrows,
  formatPipelineStage,
} from '../domain/displayLabels';
import {
  executeAiPrompt,
  extractJsonFromAiResponse,
  type ManualPromptPayload,
} from '../services/aiRouter';
import { buildAccountSequencePrompt, buildRadarPrompt } from '../services/promptLibrary';

export const KANBAN_STAGES: AccountPipelineStage[] = [
  'Cible',
  'Signal detecte',
  'Approche',
  'RDV qualif',
  'Besoin ouvert',
  'Envoi CV / Propale',
  'Gagne',
  'Perdu',
];

export interface RadarPipelineTabProps {
  activeVertical: VerticalId;
  accounts: AccountRow[];
  contacts: ContactRow[];
  signals: SignalRow[];
  opportunities: OpportunityRow[];
  focusedAccountId?: number | null;
  onClearFocus?: () => void;
  onRequestManualPrompt: (
    payload: ManualPromptPayload,
    onCompleted: (internalResponseText: string) => Promise<void>,
  ) => void;
  onDataChanged: (toastMessage: string) => void;
}

interface RadarJsonResult {
  account: {
    name: string;
    sector?: string;
    location?: string;
    size_tier?: string;
    incumbent_competitors?: string[];
    opportunity_score?: number;
    dossier_md?: string;
  };
  signals?: Array<{
    signal_type?: string;
    title: string;
    description?: string;
    source_name?: string;
    source_url?: string;
    days_open?: number;
    inferred_future_needs?: string;
    urgency_score?: number;
  }>;
}

interface SequenceJsonResult {
  j0_email?: { subject: string; body: string };
  j4_linkedin?: { body: string };
  j10_followup?: { subject: string; body: string };
  flash_dossier_md?: string;
}

function daysSinceUpdated(updatedAt: string): number {
  const parsed = new Date(updatedAt.includes('T') ? updatedAt : updatedAt.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - parsed.getTime()) / (24 * 60 * 60 * 1000)));
}

function parseCompetitors(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function RadarPipelineTab({
  activeVertical,
  accounts,
  contacts,
  signals,
  opportunities,
  focusedAccountId,
  onClearFocus,
  onRequestManualPrompt,
  onDataChanged,
}: RadarPipelineTabProps) {
  const cartridge = VERTICAL_CARTRIDGES[activeVertical];
  const isIt = activeVertical === 'it-digital';

  const verticalAccounts = accounts.filter((a) => a.vertical === activeVertical);

  const [radarQuery, setRadarQuery] = useState('');
  const [radarLocation, setRadarLocation] = useState('Paris / France');
  const [pastedCareerText, setPastedCareerText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [radarBusy, setRadarBusy] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);

  const [showAddAccount, setShowAddAccount] = useState(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccSector, setNewAccSector] = useState('');
  const [newAccLocation, setNewAccLocation] = useState('');

  const [draggedAccountId, setDraggedAccountId] = useState<number | null>(null);
  const [dragOverStage, setDragOverStage] = useState<AccountPipelineStage | null>(null);

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(
    focusedAccountId ?? null,
  );
  const [dossierDraft, setDossierDraft] = useState('');
  const [seqBusy, setSeqBusy] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactRole, setNewContactRole] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');

  useEffect(() => {
    if (focusedAccountId) {
      setSelectedAccountId(focusedAccountId);
      onClearFocus?.();
    }
  }, [focusedAccountId, onClearFocus]);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? null;

  useEffect(() => {
    if (selectedAccount) {
      setDossierDraft(selectedAccount.dossier_md ?? '');
    }
  }, [selectedAccount?.id, selectedAccount?.dossier_md]);

  const handleDropOnStage = async (e: DragEvent, targetStage: AccountPipelineStage) => {
    e.preventDefault();
    const idStr = e.dataTransfer.getData('text/plain');
    const accountId = draggedAccountId ?? (idStr ? Number(idStr) : null);
    setDraggedAccountId(null);
    setDragOverStage(null);
    if (!accountId) return;
    await dbService.updateAccountStage(accountId, targetStage);
    const acc = accounts.find((a) => a.id === accountId);
    onDataChanged(`${acc?.name ?? 'Compte'} déplacé vers « ${targetStage} » (persisté IndexedDB).`);
  };

  const handleQuickStageChange = async (accountId: number, stage: AccountPipelineStage) => {
    await dbService.updateAccountStage(accountId, stage);
    const acc = accounts.find((a) => a.id === accountId);
    onDataChanged(`${acc?.name ?? 'Compte'} → ${stage} (persisté IndexedDB).`);
  };

  const applyRadarJson = async (internalResponseText: string) => {
    const parsed = extractJsonFromAiResponse<RadarJsonResult>(internalResponseText);
    if (!parsed.account?.name) {
      throw new Error('Réponse Radar invalide : champ account.name manquant.');
    }

    // Enrichit localement les besoins futurs inférés via la cartouche verticale
    const enrichedSignals = (parsed.signals ?? []).map((sig) => {
      if (sig.inferred_future_needs?.trim()) return sig;
      const rules = inferFutureNeedsFromSignal(
        activeVertical,
        `${sig.title} ${sig.description ?? ''}`,
      );
      return {
        ...sig,
        inferred_future_needs:
          rules.length > 0 ? rules.flatMap((r) => r.inferredNeeds).join(', ') : undefined,
      };
    });

    const { accountId, signalsInserted } = await dbService.upsertRadarResults({
      vertical: activeVertical,
      account: parsed.account,
      signals: enrichedSignals,
    });
    setSelectedAccountId(accountId);
    setRadarQuery('');
    setPastedCareerText('');
    onDataChanged(
      `Radar ingéré : compte « ${parsed.account.name} » + ${signalsInserted} signal(aux) enregistrés.`,
    );
  };

  const handleLaunchRadar = async (forceManual: boolean) => {
    setRadarError(null);
    if (!radarQuery.trim() && !pastedCareerText.trim()) {
      setRadarError('Saisissez un compte/secteur ou collez une page carrière à analyser.');
      return;
    }

    const spec = buildRadarPrompt({
      vertical: activeVertical,
      queryOrAccount: radarQuery.trim() || 'Analyse texte page carrière',
      location: radarLocation.trim() || 'France',
      pastedSourceText: pastedCareerText.trim() || undefined,
    });

    setRadarBusy(true);
    try {
      const res = await executeAiPrompt(dbService, spec, { forceManual });
      if (res.mode === 'manual_required') {
        onRequestManualPrompt(res, applyRadarJson);
      } else {
        await applyRadarJson(res.internalText);
      }
    } catch (err) {
      setRadarError(err instanceof Error ? err.message : String(err));
    } finally {
      setRadarBusy(false);
    }
  };

  const handleCreateAccountManual = async () => {
    if (!newAccName.trim()) return;
    const id = await dbService.createAccount({
      name: newAccName.trim(),
      vertical: activeVertical,
      sector: newAccSector.trim() || null,
      location: newAccLocation.trim() || null,
      pipelineStage: 'Cible',
    });
    setNewAccName('');
    setNewAccSector('');
    setNewAccLocation('');
    setShowAddAccount(false);
    setSelectedAccountId(id);
    onDataChanged(`Compte « ${newAccName.trim()} » ajouté au Kanban (${cartridge.shortName}).`);
  };

  const handleSaveDossier = async () => {
    if (!selectedAccount) return;
    await dbService.updateAccountDossier(selectedAccount.id, dossierDraft);
    onDataChanged(`Fiche stratégique enregistrée pour ${selectedAccount.name}.`);
  };

  const handleAddContact = async () => {
    if (!selectedAccount || !newContactName.trim() || !newContactRole.trim()) return;
    await dbService.createContact({
      accountId: selectedAccount.id,
      fullName: newContactName.trim(),
      roleTitle: newContactRole.trim(),
      email: newContactEmail.trim() || null,
    });
    setNewContactName('');
    setNewContactRole('');
    setNewContactEmail('');
    onDataChanged(`Décideur ajouté sur ${selectedAccount.name}.`);
  };

  const handleGenerateSequence = async (forceManual: boolean) => {
    if (!selectedAccount) return;
    const accContacts = contacts.filter((c) => c.account_id === selectedAccount.id);
    const primaryContact = accContacts[0];
    const accSignals = signals.filter((s) => s.account_id === selectedAccount.id);

    const signalsContext =
      accSignals.length > 0
        ? accSignals
            .map(
              (s) =>
                `- [${s.signal_type}] ${s.title} (${s.days_open} j)${
                  s.inferred_future_needs ? ` → Futur: ${s.inferred_future_needs}` : ''
                }`,
            )
            .join('\n')
        : selectedAccount.dossier_md ?? `Compte ${selectedAccount.sector ?? ''}`;

    const spec = buildAccountSequencePrompt({
      vertical: selectedAccount.vertical,
      accountName: selectedAccount.name,
      contactName: primaryContact?.full_name ?? `Direction ${selectedAccount.name}`,
      contactRole: primaryContact?.role_title ?? cartridge.decisionMakers[0],
      signalsContext,
      recentRejectionReasons: dbService.getRecentRejectionReasons(5),
    });

    const applySequence = async (internalText: string) => {
      const parsed = extractJsonFromAiResponse<SequenceJsonResult>(internalText);
      if (parsed.j0_email?.body) {
        await dbService.createOutboxItem({
          channel: 'email',
          recipientName: primaryContact?.full_name ?? `Direction ${selectedAccount.name}`,
          recipientAddress:
            primaryContact?.email ??
            `contact@${selectedAccount.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.example`,
          relatedEntityType: 'account',
          relatedEntityId: selectedAccount.id,
          triggerContext: `Séquence J0 — ${selectedAccount.name}`,
          subject: parsed.j0_email.subject || `Échange ${selectedAccount.name}`,
          body: parsed.j0_email.body,
        });
      }

      const appendedNotes = [
        selectedAccount.dossier_md ?? '',
        parsed.flash_dossier_md ? `\n## Dossier Flash Pré-RDV\n${parsed.flash_dossier_md}` : '',
        parsed.j4_linkedin?.body ? `\n### Relance J+4 LinkedIn\n${parsed.j4_linkedin.body}` : '',
        parsed.j10_followup?.body
          ? `\n### Relance J+10 Email (${parsed.j10_followup.subject})\n${parsed.j10_followup.body}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      if (appendedNotes.trim()) {
        await dbService.updateAccountDossier(selectedAccount.id, appendedNotes.trim());
      }
      onDataChanged(
        `Séquence J0 déposée dans le Sas 1-Clic et Dossier Flash mis à jour pour ${selectedAccount.name}.`,
      );
    };

    setSeqBusy(true);
    try {
      const res = await executeAiPrompt(dbService, spec, {
        forceManual,
        extraKnownNames: primaryContact ? [primaryContact.full_name] : [],
      });
      if (res.mode === 'manual_required') {
        onRequestManualPrompt(res, applySequence);
      } else {
        await applySequence(res.internalText);
      }
    } finally {
      setSeqBusy(false);
    }
  };

  const selectedContacts = selectedAccount
    ? contacts.filter((c) => c.account_id === selectedAccount.id)
    : [];
  const selectedSignals = selectedAccount
    ? signals.filter((s) => s.account_id === selectedAccount.id)
    : [];
  const selectedOpps = selectedAccount
    ? opportunities.filter((o) => o.account_id === selectedAccount.id)
    : [];

  return (
    <div className="space-y-5">
      {/* Barre Radar de Besoins */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radar className={`h-4 w-4 ${isIt ? 'text-indigo-600' : 'text-amber-600'}`} />
            <h2 className="text-sm font-bold">
              Radar Signaux d’Affaires — {cartridge.name}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {showPasteBox ? 'Masquer zone texte' : '+ Coller une page carrière / offre'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddAccount((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Compte manuel
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={radarQuery}
            onChange={(e) => setRadarQuery(e.target.value)}
            placeholder={`Compte ou secteur cible (ex. ${
              isIt ? 'FinTech Data Cloud' : 'Aéronautique Embarqué DO-178'
            })`}
            className="min-w-60 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={radarLocation}
            onChange={(e) => setRadarLocation(e.target.value)}
            placeholder="Ville / Région"
            className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            disabled={radarBusy}
            onClick={() => void handleLaunchRadar(false)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
              isIt ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {radarBusy ? 'Scan...' : 'Lancer Radar'}
          </button>
          <button
            type="button"
            disabled={radarBusy}
            onClick={() => void handleLaunchRadar(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Copier le prompt Radar anonymisé (Mode 0 €)"
          >
            <Copy className="h-3.5 w-3.5" />
            Mode 0 €
          </button>
        </div>

        {showPasteBox && (
          <textarea
            value={pastedCareerText}
            onChange={(e) => setPastedCareerText(e.target.value)}
            rows={3}
            placeholder="Collez ici le texte d'une page carrière, d'un appel d'offres BOAMP ou d'un post LinkedIn (0 scraping, pare-feu compatible)..."
            className="mt-2.5 w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        )}

        {radarError && (
          <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{radarError}</p>
        )}

        {showAddAccount && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <input
              type="text"
              value={newAccName}
              onChange={(e) => setNewAccName(e.target.value)}
              placeholder="Nom du compte *"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="text"
              value={newAccSector}
              onChange={(e) => setNewAccSector(e.target.value)}
              placeholder="Secteur"
              className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="text"
              value={newAccLocation}
              onChange={(e) => setNewAccLocation(e.target.value)}
              placeholder="Ville"
              className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={() => void handleCreateAccountManual()}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-indigo-600"
            >
              Ajouter
            </button>
          </div>
        )}
      </section>

      {/* Pipeline Kanban Glisser-Déposer */}
      <section className="overflow-x-auto px-0.5 py-1 pb-2.5">
        <div className="flex min-w-max gap-3" data-testid="kanban-board">
          {KANBAN_STAGES.map((stage) => {
            const stageAccounts = verticalAccounts.filter((a) => a.pipeline_stage === stage);
            const isDropTarget = dragOverStage === stage;

            return (
              <div
                key={stage}
                data-testid={`kanban-col-${stage}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(stage);
                }}
                onDragLeave={() => {
                  if (dragOverStage === stage) setDragOverStage(null);
                }}
                onDrop={(e) => void handleDropOnStage(e, stage)}
                className={`flex w-60 shrink-0 flex-col rounded-xl border p-2.5 transition ${
                  isDropTarget
                    ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/40'
                    : 'border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/70'
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {formatPipelineStage(stage)}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
                    {stageAccounts.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2">
                  {stageAccounts.map((acc) => {
                    const accSignalsCount = signals.filter((s) => s.account_id === acc.id).length;
                    const daysInactive = daysSinceUpdated(acc.updated_at);
                    const isStagnant =
                      daysInactive > 7 &&
                      acc.pipeline_stage !== 'Cible' &&
                      acc.pipeline_stage !== 'Gagne' &&
                      acc.pipeline_stage !== 'Perdu';
                    const isSelected = selectedAccount?.id === acc.id;

                    return (
                      <div
                        key={acc.id}
                        draggable
                        data-testid={`kanban-card-${acc.id}`}
                        onDragStart={(e) => {
                          setDraggedAccountId(acc.id);
                          e.dataTransfer.setData('text/plain', String(acc.id));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggedAccountId(null);
                          setDragOverStage(null);
                        }}
                        onClick={() => setSelectedAccountId(acc.id)}
                        className={`cursor-grab rounded-xl border bg-white p-3 shadow-2xs transition active:cursor-grabbing dark:bg-slate-900 ${
                          isSelected
                            ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {acc.name}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {acc.opportunity_score}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {acc.sector ?? 'Secteur N/C'} · {acc.location ?? 'France'}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {acc.referencement_status}
                          </span>
                          {accSignalsCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                              <Zap className="h-2.5 w-2.5" />
                              {accSignalsCount} sig.
                            </span>
                          )}
                          {isStagnant && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              {daysInactive} j
                            </span>
                          )}
                        </div>

                        {/* Fallback clavier / tactile pour changer d'étape sans glisser */}
                        <div
                          className="mt-2.5 border-t border-slate-100 pt-2 dark:border-slate-800"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            aria-label={`Étape Kanban pour ${acc.name}`}
                            data-testid={`kanban-stage-select-${acc.id}`}
                            value={acc.pipeline_stage}
                            onChange={(e) =>
                              void handleQuickStageChange(
                                acc.id,
                                e.target.value as AccountPipelineStage,
                              )
                            }
                            className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                          >
                            {KANBAN_STAGES.map((st) => (
                              <option key={st} value={st}>
                                → {formatPipelineStage(st)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}

                  {stageAccounts.length === 0 && (
                    <div className="rounded-lg border border-dashed border-slate-300/80 p-4 text-center text-[11px] text-slate-400 dark:border-slate-700">
                      Déposez une carte ici
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Panneau Fiche Compte Détaillée */}
      {selectedAccount && (
        <section
          data-testid="account-detail-panel"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Building2 className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base font-bold">{selectedAccount.name}</h3>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold dark:bg-slate-800">
                  {formatPipelineStage(selectedAccount.pipeline_stage)}
                </span>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  Score {selectedAccount.opportunity_score}/100
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {selectedAccount.sector ?? 'Secteur N/C'} · {selectedAccount.location ?? 'France'} ·
                Référencement : <strong>{selectedAccount.referencement_status}</strong> · Concurrents
                ESN :{' '}
                <strong>
                  {parseCompetitors(selectedAccount.incumbent_competitors).join(', ') || 'Aucun identifié'}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={seqBusy}
                onClick={() => void handleGenerateSequence(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                Séquence J0/J+4/J+10 &amp; Dossier Flash
              </button>
              <button
                type="button"
                disabled={seqBusy}
                onClick={() => void handleGenerateSequence(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Copy className="h-3.5 w-3.5" />
                Mode 0 €
              </button>
              <button
                type="button"
                onClick={() => setSelectedAccountId(null)}
                aria-label="Fermer la fiche compte"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-5 lg:grid-cols-12">
            {/* Dossier stratégique & pré-RDV */}
            <div className="space-y-3 lg:col-span-6">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <FileText className="h-3.5 w-3.5" />
                  Dossier Stratégique &amp; Pré-RDV (Markdown)
                </span>
                <button
                  type="button"
                  onClick={() => void handleSaveDossier()}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                >
                  <Save className="h-3 w-3" />
                  Sauvegarder
                </button>
              </div>
              <textarea
                value={dossierDraft}
                onChange={(e) => setDossierDraft(e.target.value)}
                rows={8}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {/* Décideurs & Signaux / Opportunités */}
            <div className="space-y-4 lg:col-span-6">
              {/* Décideurs */}
              <div>
                <h4 className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <Users className="h-3.5 w-3.5" />
                  Décideurs ({selectedContacts.length})
                </h4>
                <div className="space-y-1.5">
                  {selectedContacts.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div>
                        <span className="font-semibold">{c.full_name}</span>{' '}
                        <span className="text-slate-500">— {c.role_title}</span>
                        {c.is_new_in_role === 1 && (
                          <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            Nouveau &lt;90j
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        {c.email ?? 'Email N/C'}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <input
                    type="text"
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder="Nom décideur"
                    className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={newContactRole}
                    onChange={(e) => setNewContactRole(e.target.value)}
                    placeholder="Poste (ex. DSI)"
                    className="w-32 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="email"
                    value={newContactEmail}
                    onChange={(e) => setNewContactEmail(e.target.value)}
                    placeholder="email@client.fr"
                    className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddContact()}
                    className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-indigo-600"
                  >
                    + Contact
                  </button>
                </div>
              </div>

              {/* Signaux & Opportunités */}
              <div>
                <h4 className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                  Signaux ({selectedSignals.length}) &amp; Opportunités ({selectedOpps.length})
                </h4>
                <div className="space-y-1.5">
                  {selectedSignals.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{formatDisplayArrows(s.title)}</span>
                        <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          {s.days_open} j · Urg. {s.urgency_score}
                        </span>
                      </div>
                      {s.inferred_future_needs && (
                        <p className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300">
                          Besoins futurs inférés : {s.inferred_future_needs}
                        </p>
                      )}
                    </div>
                  ))}
                  {selectedOpps.map((o) => (
                    <div
                      key={o.id}
                      className="flex items-center justify-between rounded-lg border border-emerald-200/70 bg-emerald-50/50 px-3 py-2 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30"
                    >
                      <span className="font-semibold">
                        [{formatContractModel(o.contract_model)}] {o.title}
                      </span>
                      <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                        {o.estimated_tjm} € · {o.probability} %
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
