import { useEffect, useRef, useState } from 'react';
import { X, Mic, MicOff, Sparkles, Copy, AlertCircle, ShieldCheck } from 'lucide-react';
import { dbService } from '../db/database';
import type { AccountRow, ContactRow, VerticalId } from '../db/types';
import {
  isVoiceInputSupported,
  startFrenchVoiceDictation,
  type VoiceSessionController,
} from '../services/voiceInput';
import { buildVoiceDebriefPrompt } from '../services/promptLibrary';
import {
  executeAiPrompt,
  extractJsonFromAiResponse,
  type ManualPromptPayload,
} from '../services/aiRouter';

export interface VoiceDebriefStructuredOutput {
  activity_summary: string;
  key_takeaways?: string[];
  next_action?: string;
  next_action_days_from_now?: number;
  detected_tjm?: number | null;
  followup_email?: {
    subject: string;
    body: string;
  };
}

export interface VoiceDebriefModalProps {
  open: boolean;
  activeVertical: VerticalId;
  accounts: AccountRow[];
  contacts: ContactRow[];
  onClose: () => void;
  onRequestManualPrompt: (
    payload: ManualPromptPayload,
    onCompleted: (internalResponseText: string) => Promise<void>,
  ) => void;
  onDebriefSaved: (message: string) => void;
}

export function VoiceDebriefModal({
  open,
  activeVertical,
  accounts,
  contacts,
  onClose,
  onRequestManualPrompt,
  onDebriefSaved,
}: VoiceDebriefModalProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const voiceRef = useRef<VoiceSessionController | null>(null);

  const voiceSupported = isVoiceInputSupported();

  useEffect(() => {
    if (!open && voiceRef.current) {
      voiceRef.current.stop();
      voiceRef.current = null;
      setRecording(false);
    }
  }, [open]);

  if (!open) return null;

  const accountContacts = selectedAccountId
    ? contacts.filter((c) => c.account_id === Number(selectedAccountId))
    : contacts;

  const toggleRecording = () => {
    setError(null);
    if (recording) {
      voiceRef.current?.stop();
      voiceRef.current = null;
      setRecording(false);
      setInterimText('');
      return;
    }

    const baseText = transcript.trim();
    setRecording(true);
    voiceRef.current = startFrenchVoiceDictation({
      onTranscript: (finalChunk, interim) => {
        setTranscript([baseText, finalChunk].filter(Boolean).join(' '));
        setInterimText(interim);
      },
      onError: (msg) => {
        setError(msg);
        setRecording(false);
      },
      onEnd: () => {
        setRecording(false);
        setInterimText('');
      },
    });
  };

  const applyStructuredDebrief = async (internalResponseText: string) => {
    const parsed = extractJsonFromAiResponse<VoiceDebriefStructuredOutput>(internalResponseText);
    const accountId = selectedAccountId ? Number(selectedAccountId) : accounts[0]?.id ?? 0;
    const contact = contacts.find((c) => c.id === Number(selectedContactId));
    const account = accounts.find((a) => a.id === accountId);

    const summary =
      parsed.activity_summary?.trim() ||
      transcript.trim().slice(0, 220) ||
      'Débrief post-RDV enregistré';

    const takeaways =
      parsed.key_takeaways && parsed.key_takeaways.length > 0
        ? `Points clés : ${parsed.key_takeaways.join(' | ')}`
        : null;

    await dbService.createActivity({
      entityType: 'account',
      entityId: accountId,
      activityType: 'Note Vocale',
      summary,
      outcome: takeaways,
      isDone: true,
    });

    if (parsed.next_action && parsed.next_action.trim()) {
      const days = Math.max(0, Number(parsed.next_action_days_from_now ?? 3));
      const due = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await dbService.createActivity({
        entityType: 'account',
        entityId: accountId,
        activityType: 'Relance',
        summary: parsed.next_action.trim(),
        dueDate: due,
        isDone: false,
      });
    }

    if (parsed.followup_email?.body) {
      await dbService.createOutboxItem({
        channel: 'email',
        recipientName: contact?.full_name ?? account?.name ?? 'Décideur Client',
        recipientAddress: contact?.email ?? 'contact@client.example',
        relatedEntityType: 'account',
        relatedEntityId: accountId || null,
        triggerContext: `Débrief Vocal Express — ${account?.name ?? 'RDV Client'}`,
        subject: parsed.followup_email.subject || `Suite à notre échange — ${account?.name ?? ''}`,
        body: parsed.followup_email.body,
      });
    }

    setTranscript('');
    setInterimText('');
    onDebriefSaved('Débrief structuré enregistré dans SQLite et CR déposé dans le Sas 1-Clic.');
    onClose();
  };

  const runStructuring = async (forceManual: boolean) => {
    setError(null);
    if (!transcript.trim()) {
      setError('Dictez ou saisissez d’abord votre note post-RDV.');
      return;
    }

    if (recording) {
      voiceRef.current?.stop();
      setRecording(false);
    }

    const account = accounts.find((a) => a.id === Number(selectedAccountId));
    const contact = contacts.find((c) => c.id === Number(selectedContactId));
    const recentRejections = dbService.getRecentRejectionReasons(5);

    const spec = buildVoiceDebriefPrompt({
      vertical: activeVertical,
      transcript: transcript.trim(),
      relatedAccountName: account?.name,
      recipientName: contact?.full_name,
      recentRejectionReasons: recentRejections,
    });

    setBusy(true);
    try {
      const result = await executeAiPrompt(dbService, spec, {
        forceManual,
        extraKnownNames: contact ? [contact.full_name] : [],
      });

      if (result.mode === 'manual_required') {
        onRequestManualPrompt(result, applyStructuredDebrief);
      } else {
        await applyStructuredDebrief(result.internalText);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-debrief-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-rose-500" />
            <div>
              <h2 id="voice-debrief-title" className="text-base font-bold">
                Débrief Vocal Express (Post-RDV)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dictez ou tapez votre note brute → structuration anonymisée → CR déposé dans le Sas
                1-Clic.
              </p>
            </div>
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

        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Compte associé
              </label>
              <select
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setSelectedContactId('');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">-- Sélectionner un compte --</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.vertical})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Décideur / Destinataire du CR
              </label>
              <select
                value={selectedContactId}
                onChange={(e) => setSelectedContactId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">-- Sélectionner un contact --</option>
                {accountContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} — {c.role_title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!voiceSupported}
              onClick={toggleRecording}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                recording
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-rose-500" />}
              {recording
                ? 'Arrêter la dictée (fr-FR)'
                : voiceSupported
                  ? 'Démarrer la dictée vocale (fr-FR)'
                  : 'Dictée vocale indisponible — saisie clavier'}
            </button>

            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Texte anonymisé (PII &amp; NDA) avant envoi API IA
            </span>
          </div>

          {voiceSupported && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <strong>Avertissement RSSI (micro) :</strong> la dictée vocale du navigateur (Web
              Speech API) peut transmettre l’audio aux serveurs vocaux de l’éditeur du navigateur
              avant transcription. Pour un contexte strictement NDA ou contenant des coordonnées
              personnelles, privilégiez la <strong>saisie clavier locale</strong>.
            </div>
          )}

          <div>
            <textarea
              data-testid="voice-debrief-textarea"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={6}
              placeholder="Ex. : Bon échange client ce matin. Besoin confirmé de 2 Data Engineers Snowflake/dbt (6 mois, TJM cible ~740 €), démarrage prévu le mois prochain. Préparer la shortlist anonymisée pour jeudi."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
            {interimText && (
              <p className="mt-1 text-xs italic text-slate-500">En cours : {interimText}</p>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runStructuring(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Copy className="h-3.5 w-3.5" />
            Copier le prompt anonymisé (Mode 0 €)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runStructuring(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busy ? 'Traitement...' : 'Structurer & Déposer dans le Sas 1-Clic'}
          </button>
        </div>
      </div>
    </div>
  );
}
