import { useEffect, useState, type ChangeEvent } from 'react';
import { X, Lock, Download, Upload, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { dbService } from '../db/database';
import {
  decryptVault,
  encryptVault,
  MAX_VAULT_BYTES,
  VAULT_MIN_PASSWORD_LENGTH,
  VAULT_PBKDF2_ITERATIONS,
} from '../db/vaultCrypto';
import { triggerLocalDownload } from '../domain/outboxExporter';

export interface VaultModalProps {
  open: boolean;
  initialTab?: 'export' | 'import';
  onClose: () => void;
  onVaultImported: () => void;
}

export function VaultModal({
  open,
  initialTab = 'export',
  onClose,
  onVaultImported,
}: VaultModalProps) {
  const [tab, setTab] = useState<'export' | 'import'>(initialTab);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [includeApiKeys, setIncludeApiKeys] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setSuccess(null);
    } else {
      setPassword('');
      setConfirmPassword('');
      setSelectedFile(null);
      setError(null);
      setSuccess(null);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const handleExport = async () => {
    setError(null);
    setSuccess(null);
    if (password.trim().length === 0 || password.length < VAULT_MIN_PASSWORD_LENGTH) {
      setError(
        `Saisissez un mot de passe robuste d’au moins ${VAULT_MIN_PASSWORD_LENGTH} caractères.`,
      );
      return;
    }
    if (password !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setBusy(true);
    try {
      const bytes = dbService.exportBinary();
      const encrypted = await encryptVault(bytes, password, { includeApiKeys });
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = `bm360-vault-${dateStamp}.enc`;
      triggerLocalDownload(encrypted, filename, 'application/octet-stream');
      setSuccess(
        `Coffre chiffré AES-256-GCM téléchargé (${filename}) — ${
          includeApiKeys
            ? 'clés API incluses'
            : 'clés API purgées physiquement (VACUUM) pour partage sécurisé'
        }.`,
      );
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSuccess(null);
    const file = e.target.files?.[0] ?? null;
    if (file && file.size > MAX_VAULT_BYTES) {
      setError('Fichier coffre trop volumineux (limite de sécurité : 50 Mo).');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleImport = async () => {
    setError(null);
    setSuccess(null);
    if (!selectedFile) {
      setError('Sélectionnez d’abord un fichier coffre .enc.');
      return;
    }
    if (selectedFile.size > MAX_VAULT_BYTES) {
      setError('Fichier coffre trop volumineux (limite de sécurité : 50 Mo).');
      return;
    }
    if (!password) {
      setError('Saisissez le mot de passe de déchiffrement du coffre.');
      return;
    }

    setBusy(true);
    try {
      const buffer = await selectedFile.arrayBuffer();
      const decryptedSqlite = await decryptVault(new Uint8Array(buffer), password);
      await dbService.importBinary(decryptedSqlite);
      const ui = dbService.getUiSettings();
      await dbService.setUiSettings({ ...ui, onboardingCompleted: true });
      setSuccess('Coffre déchiffré et importé avec succès dans IndexedDB.');
      setPassword('');
      setSelectedFile(null);
      onVaultImported();
    } catch (err) {
      setPassword('');
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 id="vault-modal-title" className="text-base font-bold">
              Coffre Chiffré Portable (.enc)
            </h2>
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

        <div className="p-5">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('export');
                setPassword('');
                setConfirmPassword('');
                setSelectedFile(null);
                setError(null);
                setSuccess(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
                tab === 'export'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              Exporter .enc
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('import');
                setPassword('');
                setConfirmPassword('');
                setSelectedFile(null);
                setError(null);
                setSuccess(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
                tab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Importer .enc
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {tab === 'export' ? (
            <div className="mt-4 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Chiffrement local <strong>AES-256-GCM (AAD)</strong> (dérivation PBKDF2 SHA-256,{' '}
                {VAULT_PBKDF2_ITERATIONS.toLocaleString('fr-FR')} itérations OWASP, salt &amp; IV
                aléatoires). Emportez votre base complète d’un poste à l’autre en 5 secondes.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mot de passe du coffre
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  placeholder={`Minimum ${VAULT_MIN_PASSWORD_LENGTH} caractères (phrase secrète recommandée)`}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Confirmer le mot de passe
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  placeholder="Répétez le mot de passe"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                <input
                  type="checkbox"
                  checked={includeApiKeys}
                  onChange={(e) => setIncludeApiKeys(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600"
                />
                <span>
                  <strong className="block text-slate-800 dark:text-slate-100">
                    Inclure mes clés API BYOK dans le coffre chiffré
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Coché par défaut pour votre synchro PC perso ↔ PC pro. Décochez si vous
                    partagez un coffre modèle à un collègue (purge binaire VACUUM).
                  </span>
                </span>
              </label>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExport()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                <Download className="h-4 w-4" />
                {busy ? 'Chiffrement PBKDF2 en cours...' : 'Chiffrer & Télécharger le coffre .enc'}
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Attention : l’import remplace la base SQLite actuellement stockée dans ce
                navigateur après validation complète de son intégrité (et rejet de tout trigger SQL).
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Fichier coffre (.enc)
                </label>
                <input
                  type="file"
                  accept=".enc,application/octet-stream"
                  onChange={handleFileChange}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-indigo-700 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mot de passe du coffre
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  placeholder="Mot de passe utilisé lors de l’export"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleImport()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                {busy ? 'Déchiffrement & vérification...' : 'Déchiffrer & Restaurer la base'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
