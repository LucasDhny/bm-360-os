import { useEffect, useState } from 'react';
import {
  Mail,
  Linkedin,
  CheckCircle2,
  XCircle,
  Save,
  Paperclip,
  Clock,
  ShieldCheck,
  ExternalLink,
  History,
  Inbox,
  Plus,
} from 'lucide-react';
import { dbService } from '../db/database';
import type { OutboxChannel, OutboxQueueRow } from '../db/types';
import { assertClientExportSafe, detectInternalFinanceLeaks } from '../domain/anonymizer';
import {
  copyAndOpenLinkedIn,
  downloadApprovedEml,
  QUICK_REJECTION_REASONS,
} from '../domain/outboxExporter';

export interface ApprovalGateTabProps {
  items: OutboxQueueRow[];
  onChanged: (toastMessage: string) => void;
}

interface DraftEdits {
  subject: string;
  body: string;
}

export function ApprovalGateTab({ items, onChanged }: ApprovalGateTabProps) {
  const [subView, setSubView] = useState<'pending' | 'history'>('pending');
  const [editsById, setEditsById] = useState<Record<number, DraftEdits>>({});
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [customRejectReason, setCustomRejectReason] = useState('');
  const [safetyBlockById, setSafetyBlockById] = useState<Record<number, string>>({});
  const [showNewDraft, setShowNewDraft] = useState(false);
  const [newChannel, setNewChannel] = useState<OutboxChannel>('email');
  const [newName, setNewName] = useState('');
  const [newAddr, setNewAddr] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');

  useEffect(() => {
    setEditsById((prev) => {
      const next = { ...prev };
      for (const item of items) {
        if (!next[item.id]) {
          next[item.id] = {
            subject: item.subject ?? '',
            body: item.body,
          };
        }
      }
      return next;
    });
  }, [items]);

  const pendingItems = items.filter((i) => i.status === 'PENDING_APPROVAL');
  const historyItems = items.filter((i) => i.status !== 'PENDING_APPROVAL');
  const recentRejections = dbService.getRecentRejectionReasons(5);

  const getDraft = (item: OutboxQueueRow): DraftEdits =>
    editsById[item.id] ?? { subject: item.subject ?? '', body: item.body };

  const isDirty = (item: OutboxQueueRow): boolean => {
    const d = getDraft(item);
    return d.subject !== (item.subject ?? '') || d.body !== item.body;
  };

  const handleSaveEdits = async (item: OutboxQueueRow) => {
    const d = getDraft(item);
    setSafetyBlockById((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    await dbService.updateOutboxContent(
      item.id,
      item.channel === 'email' ? d.subject : null,
      d.body,
    );
    onChanged(`Modifications sauvegardées pour ${item.recipient_name}.`);
  };

  const handleApproveEmail = async (item: OutboxQueueRow) => {
    const d = getDraft(item);
    const trigger = item.trigger_context ?? '';
    const isPushProfile = /^Push Profil/i.test(trigger);
    const isProposal = /Proposition|Propale/i.test(trigger);

    if (isPushProfile || isProposal) {
      const ndaTerms = dbService.getNdaDictionary();
      const firstName = item.recipient_name.split(/\s+/)[0] ?? '';
      const bodyForAudit = firstName
        ? d.body.replace(
            new RegExp(`^Bonjour\\s+${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\s*`),
            '',
          )
        : d.body;
      const recipientNorm = item.recipient_name.trim().toLowerCase();
      const knownNames = isPushProfile
        ? dbService
            .getAllKnownPiiNames()
            .filter((n) => n.trim().toLowerCase() !== recipientNorm)
        : [];
      const safety = assertClientExportSafe(`${d.subject}\n${bodyForAudit}`, {
        knownNames,
        ndaTerms,
      });
      const financeLeaks = detectInternalFinanceLeaks(`${d.subject}\n${d.body}`);
      if (!safety.isSafe || financeLeaks.length > 0) {
        const reasons = [
          ...safety.violations.map((v) => `${v.reason} (${v.match})`),
          ...financeLeaks.map((f) => `Donnée financière interne détectée : ${f}`),
        ];
        setSafetyBlockById((prev) => ({
          ...prev,
          [item.id]: `Export .eml bloqué par le bouclier RSSI : ${reasons.slice(0, 3).join(' · ')}`,
        }));
        return;
      }
    }

    setSafetyBlockById((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    await dbService.updateOutboxContent(item.id, d.subject, d.body);
    const updatedItem: OutboxQueueRow = {
      ...item,
      subject: d.subject,
      body: d.body,
    };
    const filename = downloadApprovedEml(updatedItem);
    await dbService.approveOutboxItem(item.id, 'APPROVED_EXPORTED');
    onChanged(`Brouillon .eml téléchargé (${filename}) et activité journalisée.`);
  };

  const handleApproveLinkedIn = async (item: OutboxQueueRow) => {
    const d = getDraft(item);
    await dbService.updateOutboxContent(item.id, null, d.body);
    const updatedItem: OutboxQueueRow = {
      ...item,
      body: d.body,
    };
    await copyAndOpenLinkedIn(updatedItem);
    await dbService.approveOutboxItem(item.id, 'APPROVED_COPIED');
    onChanged(`Message copié dans le presse-papiers et profil LinkedIn ouvert pour ${item.recipient_name}.`);
  };

  const handleConfirmReject = async (item: OutboxQueueRow, reason: string) => {
    await dbService.rejectOutboxItem(item.id, reason);
    setRejectingId(null);
    setCustomRejectReason('');
    onChanged(`Action refusée (« ${reason} ») — motif enregistré pour affiner les futurs prompts.`);
  };

  const handleCreateManualDraft = async () => {
    if (!newName.trim() || !newAddr.trim() || !newBody.trim()) return;
    await dbService.createOutboxItem({
      channel: newChannel,
      recipientName: newName.trim(),
      recipientAddress: newAddr.trim(),
      triggerContext: 'Brouillon manuel créé depuis le Sas 1-Clic',
      subject: newChannel === 'email' ? newSubject.trim() || 'Suivi échange' : null,
      body: newBody.trim(),
    });
    setNewName('');
    setNewAddr('');
    setNewSubject('');
    setNewBody('');
    setShowNewDraft(false);
    onChanged('Nouveau brouillon déposé dans le Sas d’Approbation.');
  };

  return (
    <div className="space-y-5">
      {/* Bannière Garantie RSSI */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 dark:border-emerald-900/70 dark:bg-emerald-950/40">
        <div className="flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <strong className="font-semibold">Zone Rouge — Zéro Envoi Autonome :</strong> aucune
            communication email ou LinkedIn ne peut partir sans votre clic explicite ci-dessous
            (export <code>.eml</code> local ou copie presse-papiers).
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowNewDraft((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
        >
          <Plus className="h-3.5 w-3.5" />
          Nouveau brouillon
        </button>
      </div>

      {/* Formulaire création rapide */}
      {showNewDraft && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold">Déposer un brouillon dans le Sas 1-Clic</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <select
              value={newChannel}
              onChange={(e) => setNewChannel(e.target.value as OutboxChannel)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="email">Email (.eml)</option>
              <option value="linkedin_message">Message LinkedIn</option>
              <option value="linkedin_connect">Demande de connexion LinkedIn</option>
            </select>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nom du destinataire"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={newAddr}
              onChange={(e) => setNewAddr(e.target.value)}
              placeholder={newChannel === 'email' ? 'email@client.fr' : 'https://linkedin.com/in/...'}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          {newChannel === 'email' && (
            <input
              type="text"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="Objet de l'email"
              className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          )}
          <textarea
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            rows={3}
            placeholder="Corps du message..."
            className="mt-3 w-full rounded-lg border border-slate-300 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewDraft(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => void handleCreateManualDraft()}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Déposer en attente
            </button>
          </div>
        </div>
      )}

      {/* Sous-navigation À approuver / Historique */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSubView('pending')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subView === 'pending'
                ? 'bg-slate-900 text-white dark:bg-indigo-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            En attente ({pendingItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subView === 'history'
                ? 'bg-slate-900 text-white dark:bg-indigo-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Historique ({historyItems.length})
          </button>
        </div>

        {recentRejections.length > 0 && (
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Style IA calibré sur les {recentRejections.length} derniers refus :{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {recentRejections.slice(0, 3).join(' · ')}
            </span>
          </div>
        )}
      </div>

      {/* VUE EN ATTENTE */}
      {subView === 'pending' && (
        <div className="space-y-4">
          {pendingItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
              <p className="mt-3 text-sm font-semibold">Boîte d’approbation vide</p>
              <p className="mt-1 text-xs text-slate-500">
                Toutes vos communications sortantes ont été traitées. Utilisez « Débrief Vocal » ou
                « Nouveau brouillon » pour préparer une nouvelle action.
              </p>
            </div>
          ) : (
            pendingItems.map((item) => {
              const draft = getDraft(item);
              const dirty = isDirty(item);
              const isEmail = item.channel === 'email';

              return (
                <article
                  key={item.id}
                  data-testid={`outbox-card-${item.id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  {/* En-tête carte */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isEmail
                              ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800'
                              : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800'
                          }`}
                        >
                          {isEmail ? (
                            <Mail className="h-3 w-3" />
                          ) : (
                            <Linkedin className="h-3 w-3" />
                          )}
                          {isEmail
                            ? 'Email (.eml)'
                            : item.channel === 'linkedin_connect'
                              ? 'Connexion LinkedIn'
                              : 'Message LinkedIn'}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.recipient_name}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {item.recipient_address}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        <strong className="font-medium text-slate-700 dark:text-slate-300">
                          Contexte :
                        </strong>{' '}
                        {item.trigger_context}
                      </p>
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      #{item.id}
                    </span>
                  </div>

                  {/* Rappel pièce jointe */}
                  {item.attachments_note && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
                      <Paperclip className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.attachments_note}</span>
                    </div>
                  )}

                  {/* Éditeur en direct */}
                  <div className="mt-4 space-y-3">
                    {isEmail && (
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Objet (modifiable en direct)
                        </label>
                        <input
                          type="text"
                          data-testid={`outbox-subject-${item.id}`}
                          value={draft.subject}
                          onChange={(e) =>
                            setEditsById((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, subject: e.target.value },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Message (modifiable en direct)
                      </label>
                      <textarea
                        data-testid={`outbox-body-${item.id}`}
                        value={draft.body}
                        onChange={(e) =>
                          setEditsById((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, body: e.target.value },
                          }))
                        }
                        rows={isEmail ? 8 : 4}
                        className="w-full rounded-lg border border-slate-300 bg-slate-50/70 p-3 text-sm leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {safetyBlockById[item.id] && (
                    <div
                      data-testid={`outbox-rssi-block-${item.id}`}
                      className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                    >
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{safetyBlockById[item.id]}</span>
                    </div>
                  )}

                  {/* Barre d'actions 1-Clic */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {isEmail ? (
                        <button
                          type="button"
                          data-testid={`outbox-approve-${item.id}`}
                          onClick={() => void handleApproveEmail(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Approuver &amp; Ouvrir .eml
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`outbox-approve-${item.id}`}
                          onClick={() => void handleApproveLinkedIn(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-700"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Approuver &amp; Copier pour LinkedIn
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!dirty}
                        onClick={() => void handleSaveEdits(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Sauvegarder Modifs
                      </button>
                    </div>

                    <button
                      type="button"
                      data-testid={`outbox-reject-toggle-${item.id}`}
                      onClick={() =>
                        setRejectingId((prev) => (prev === item.id ? null : item.id))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Refuser
                    </button>
                  </div>

                  {/* Sélecteur motif de refus en 1 clic */}
                  {rejectingId === item.id && (
                    <div className="mt-3 rounded-xl border border-red-200 bg-red-50/70 p-3 dark:border-red-900 dark:bg-red-950/40">
                      <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                        Motif de refus rapide (injecté dans les 5 derniers feedbacks IA) :
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {QUICK_REJECTION_REASONS.filter((r) => r !== 'Autre').map((reason) => (
                          <button
                            key={reason}
                            type="button"
                            onClick={() => void handleConfirmReject(item, reason)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-800 transition hover:bg-red-600 hover:text-white dark:border-red-800 dark:bg-slate-900 dark:text-red-200"
                          >
                            {reason}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          value={customRejectReason}
                          onChange={(e) => setCustomRejectReason(e.target.value)}
                          placeholder="Autre motif personnalisé..."
                          className="flex-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs dark:border-red-800 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleConfirmReject(
                              item,
                              customRejectReason.trim() || 'Autre',
                            )
                          }
                          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          Confirmer le refus
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* VUE HISTORIQUE */}
      {subView === 'history' && (
        <div className="space-y-3">
          {historyItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              Aucune action approuvée ou refusée pour le moment.
            </div>
          ) : (
            historyItems.map((item) => {
              const rejected = item.status === 'REJECTED';
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          rejected
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="text-sm font-semibold">{item.recipient_name}</span>
                      <span className="text-xs text-slate-500">{item.subject ?? 'LinkedIn'}</span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {item.reviewed_at ?? item.created_at}
                    </span>
                  </div>
                  {rejected && item.rejection_reason && (
                    <p className="mt-2 text-xs text-red-700 dark:text-red-300">
                      Motif : <strong>{item.rejection_reason}</strong>
                    </p>
                  )}
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {item.body}
                  </p>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
