import { getSqlJs } from './database';
import {
  DEFAULT_BYOK_SETTINGS,
  SETTINGS_KEYS,
  type AccountRow,
  type ByokSettings,
  type OpportunityRow,
  type TalentRow,
} from './types';

const VAULT_MAGIC_V1 = new TextEncoder().encode('BM360V1\0'); // 8 octets (legacy decrypt)
const VAULT_MAGIC_V2 = new TextEncoder().encode('BM360V2\0'); // 8 octets (AAD + iterations)
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const ITERATIONS_LENGTH = 4;
const GCM_TAG_LENGTH = 16;
const MIN_SQLITE_BYTES = 100;
const LEGACY_V1_ITERATIONS = 250_000;
const MIN_ALLOWED_ITERATIONS = 100_000;
const MAX_ALLOWED_ITERATIONS = 2_000_000;

export const VAULT_PBKDF2_ITERATIONS = 600_000;
export const VAULT_MIN_PASSWORD_LENGTH = 12;
export const MAX_VAULT_BYTES = 50 * 1024 * 1024; // 50 Mo

export interface EncryptVaultOptions {
  /**
   * Inclut les clés API BYOK dans le coffre chiffré (true par défaut pour la synchro
   * PC perso <-> PC pro ; passer à false pour partager un coffre modèle sans clé).
   */
  includeApiKeys?: boolean;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API indisponible dans cet environnement.');
  }
  return globalThis.crypto;
}

function matchesMagic(bytes: Uint8Array, magic: Uint8Array): boolean {
  if (bytes.byteLength < magic.byteLength) return false;
  for (let i = 0; i < magic.byteLength; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  const crypto = getWebCrypto();
  const passwordBytes = new TextEncoder().encode(password);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    [usage],
  );
}

/**
 * Ouvre une copie mémoire indépendante du binaire SQLite, purge les clés API BYOK
 * ainsi que l'URL Ollama potentiellement personnalisée, puis exécute
 * PRAGMA secure_delete = ON + VACUUM pour effacer physiquement tout octet résiduel
 * dans les pages SQLite sans jamais toucher à la base active.
 */
async function stripApiKeysFromSqliteBinary(sqliteBytes: Uint8Array): Promise<Uint8Array> {
  const SQL = await getSqlJs();
  const clone = new SQL.Database(sqliteBytes);
  try {
    clone.run('PRAGMA secure_delete = ON;');
    const stmt = clone.prepare('SELECT value_json FROM settings WHERE key = ?');
    let currentByok: ByokSettings = { ...DEFAULT_BYOK_SETTINGS };
    try {
      stmt.bind([SETTINGS_KEYS.BYOK]);
      if (stmt.step()) {
        const row = stmt.getAsObject() as { value_json?: string };
        if (row.value_json) {
          try {
            currentByok = {
              ...DEFAULT_BYOK_SETTINGS,
              ...(JSON.parse(row.value_json) as Partial<ByokSettings>),
            };
          } catch {
            currentByok = { ...DEFAULT_BYOK_SETTINGS };
          }
        }
      }
    } finally {
      stmt.free();
    }

    const sanitized: ByokSettings = {
      ...currentByok,
      geminiApiKey: '',
      openrouterApiKey: '',
      ollamaUrl: DEFAULT_BYOK_SETTINGS.ollamaUrl,
      provider: 'manual',
    };

    clone.run(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`,
      [SETTINGS_KEYS.BYOK, JSON.stringify(sanitized)],
    );

    // Réécrit intégralement le fichier SQLite pour éliminer tout espace libre résiduel
    clone.run('VACUUM;');

    return clone.export();
  } finally {
    clone.close();
  }
}

/**
 * Chiffre une base SQLite binaire en fichier coffre .enc (AES-256-GCM + PBKDF2 600k + AAD).
 * Structure V2 :
 * [8 octets MAGIC "BM360V2\0"][4 octets iterations uint32 BE][16 octets SALT][12 octets IV][ciphertext + 16o GCM tag]
 * L'en-tête complet (40 octets) est authentifié via AES-GCM additionalData (AAD).
 */
export async function encryptVault(
  sqliteBytes: Uint8Array,
  password: string,
  options: EncryptVaultOptions = {},
): Promise<Uint8Array> {
  if (!password || password.trim().length === 0 || password.length < VAULT_MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Le mot de passe du coffre doit contenir au moins ${VAULT_MIN_PASSWORD_LENGTH} caractères (non vides).`,
    );
  }
  if (!sqliteBytes || sqliteBytes.byteLength === 0) {
    throw new Error('Données SQLite vides : export impossible.');
  }
  if (sqliteBytes.byteLength > MAX_VAULT_BYTES) {
    throw new Error('La base SQLite dépasse la taille maximale autorisée pour un coffre (50 Mo).');
  }

  const includeApiKeys = options.includeApiKeys ?? true;
  const payloadBytes = includeApiKeys
    ? sqliteBytes
    : await stripApiKeysFromSqliteBinary(sqliteBytes);

  const crypto = getWebCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const key = await deriveAesKey(password, salt, VAULT_PBKDF2_ITERATIONS, 'encrypt');

  const headerLength = VAULT_MAGIC_V2.byteLength + ITERATIONS_LENGTH + SALT_LENGTH + IV_LENGTH;
  const header = new Uint8Array(headerLength);
  let offset = 0;
  header.set(VAULT_MAGIC_V2, offset);
  offset += VAULT_MAGIC_V2.byteLength;
  new DataView(header.buffer, header.byteOffset + offset, ITERATIONS_LENGTH).setUint32(
    0,
    VAULT_PBKDF2_ITERATIONS,
    false,
  );
  offset += ITERATIONS_LENGTH;
  header.set(salt, offset);
  offset += SALT_LENGTH;
  header.set(iv, offset);

  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: header as BufferSource,
      tagLength: 128,
    },
    key,
    payloadBytes as BufferSource,
  );

  const ciphertext = new Uint8Array(encryptedBuffer);
  const output = new Uint8Array(header.byteLength + ciphertext.byteLength);
  output.set(header, 0);
  output.set(ciphertext, header.byteLength);

  return output;
}

/**
 * Déchiffre un fichier coffre .enc (BM360V2 authentifié AAD ou legacy BM360V1)
 * et retourne le binaire SQLite original.
 */
export async function decryptVault(
  encryptedBytes: Uint8Array,
  password: string,
): Promise<Uint8Array> {
  if (!password) {
    throw new Error('Mot de passe requis pour déchiffrer le coffre.');
  }
  if (!encryptedBytes || encryptedBytes.byteLength > MAX_VAULT_BYTES) {
    throw new Error('Fichier coffre invalide ou trop volumineux (max 50 Mo).');
  }

  const isV2 = matchesMagic(encryptedBytes, VAULT_MAGIC_V2);
  const isV1 = !isV2 && matchesMagic(encryptedBytes, VAULT_MAGIC_V1);

  if (!isV2 && !isV1) {
    throw new Error('Format de coffre non reconnu (en-tête BM360V2/BM360V1 absent).');
  }

  const headerLength = isV2
    ? VAULT_MAGIC_V2.byteLength + ITERATIONS_LENGTH + SALT_LENGTH + IV_LENGTH
    : VAULT_MAGIC_V1.byteLength + SALT_LENGTH + IV_LENGTH;

  if (encryptedBytes.byteLength < headerLength + MIN_SQLITE_BYTES + GCM_TAG_LENGTH) {
    throw new Error('Fichier coffre invalide ou tronqué.');
  }

  let offset = VAULT_MAGIC_V2.byteLength;
  let iterations = LEGACY_V1_ITERATIONS;
  if (isV2) {
    iterations = new DataView(
      encryptedBytes.buffer,
      encryptedBytes.byteOffset + offset,
      ITERATIONS_LENGTH,
    ).getUint32(0, false);
    if (iterations < MIN_ALLOWED_ITERATIONS || iterations > MAX_ALLOWED_ITERATIONS) {
      throw new Error('Paramètres KDF du coffre hors limites autorisées.');
    }
    offset += ITERATIONS_LENGTH;
  }

  const salt = encryptedBytes.subarray(offset, offset + SALT_LENGTH);
  offset += SALT_LENGTH;
  const iv = encryptedBytes.subarray(offset, offset + IV_LENGTH);
  offset += IV_LENGTH;
  const ciphertext = encryptedBytes.subarray(offset);
  const header = encryptedBytes.subarray(0, headerLength);

  const crypto = getWebCrypto();
  const key = await deriveAesKey(password, salt, iterations, 'decrypt');

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(
      isV2
        ? {
            name: 'AES-GCM',
            iv: iv as BufferSource,
            additionalData: header as BufferSource,
            tagLength: 128,
          }
        : {
            name: 'AES-GCM',
            iv: iv as BufferSource,
            tagLength: 128,
          },
      key,
      ciphertext as BufferSource,
    );
    return new Uint8Array(decryptedBuffer);
  } catch {
    throw new Error('Déchiffrement impossible : mot de passe incorrect ou coffre altéré.');
  }
}

// ---- Export CSV ERP (BoondManager, Salesforce, HubSpot, Excel FR) ----

const FORMULA_INJECTION_REGEX = /^[\s\u0000-\u001F]*[=+\-@|]/;

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Protection contre l'injection de formules CSV dans Excel/LibreOffice (y compris après espaces/contrôles)
  if (FORMULA_INJECTION_REGEX.test(str) || /^[\t\r\n]/.test(str)) {
    str = `'${str}`;
  }
  const needsQuotes = /[;"\r\n,]/.test(str);
  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<unknown>>,
  delimiter = ';',
): string {
  const bom = '\uFEFF';
  const lines = [
    headers.map(escapeCsvCell).join(delimiter),
    ...rows.map((row) => row.map(escapeCsvCell).join(delimiter)),
  ];
  return bom + lines.join('\r\n');
}

export function exportAccountsToCsv(accounts: AccountRow[]): string {
  return buildCsvDocument(
    [
      'ID',
      'Compte',
      'Verticale',
      'Secteur',
      'Localisation',
      'Taille',
      'Référencement',
      'Score',
      'Étape Pipeline',
      'Site Web',
      'LinkedIn',
      'Concurrents ESN',
    ],
    accounts.map((a) => [
      a.id,
      a.name,
      a.vertical,
      a.sector ?? '',
      a.location ?? '',
      a.size_tier ?? '',
      a.referencement_status,
      a.opportunity_score,
      a.pipeline_stage,
      a.website ?? '',
      a.linkedin_url ?? '',
      a.incumbent_competitors,
    ]),
  );
}

export function exportOpportunitiesToCsv(
  opportunities: OpportunityRow[],
  accountNamesById: Record<number, string> = {},
): string {
  return buildCsvDocument(
    [
      'ID',
      'Compte',
      'Titre',
      'Modèle Contrat',
      'Compétences',
      'Localisation',
      'TJM Estimé (€)',
      'Durée (mois)',
      'Probabilité (%)',
      'Étape',
      'Prochaine Action',
      'Échéance',
    ],
    opportunities.map((o) => [
      o.id,
      accountNamesById[o.account_id] ?? `#${o.account_id}`,
      o.title,
      o.contract_model,
      o.required_skills,
      o.location ?? '',
      o.estimated_tjm,
      o.duration_months,
      o.probability,
      o.stage,
      o.next_action ?? '',
      o.next_action_date ?? '',
    ]),
  );
}

export function exportTalentsToCsv(talents: TalentRow[]): string {
  return buildCsvDocument(
    [
      'ID',
      'Code Anonyme',
      'Nom Complet',
      'Poste Actuel',
      'Entreprise Actuelle',
      'Expérience (ans)',
      'Localisation',
      'Compétences',
      'Statut',
      'Disponibilité',
      'Date Consentement RGPD',
    ],
    talents.map((t) => [
      t.id,
      t.anonymized_code,
      t.full_name,
      t.current_title,
      t.current_company ?? '',
      t.years_experience,
      t.location ?? '',
      t.skills,
      t.status,
      t.availability ?? '',
      t.rgpd_consent_date,
    ]),
  );
}
