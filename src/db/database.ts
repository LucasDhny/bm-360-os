import initSqlJs, { type Database, type SqlJsStatic, type BindParams } from 'sql.js';
import { del, get, set } from 'idb-keyval';
import schemaSql from './schema.sql?raw';
import {
  DEFAULT_BYOK_SETTINGS,
  DEFAULT_FINANCIAL_SETTINGS,
  DEFAULT_UI_SETTINGS,
  REQUIRED_TABLES,
  SETTINGS_KEYS,
  type AccountPipelineStage,
  type AccountRow,
  type AccountSizeTier,
  type ActivityRow,
  type ActivityType,
  type AiTier,
  type AiUsageLogRow,
  type ByokSettings,
  type ContactRow,
  type ContractModel,
  type EntityType,
  type FinancialSettings,
  type OpportunityRow,
  type OpportunityStage,
  type OutboxChannel,
  type OutboxQueueRow,
  type ProposalRow,
  type ProposalStatus,
  type ReferencementStatus,
  type SignalRow,
  type SignalType,
  type TalentFinancialRow,
  type TalentRow,
  type TalentStatus,
  type UiSettings,
  type VerticalId,
} from './types';
import type { TalentPnlResult } from '../domain/talentPnl';

export const DEFAULT_IDB_KEY = 'bm360_os_sqlite_v1';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function isNodeRuntime(): boolean {
  return (
    typeof process !== 'undefined' &&
    typeof process.versions === 'object' &&
    typeof process.versions.node === 'string' &&
    typeof window === 'undefined'
  );
}

const SQLITE_MAGIC_HEADER = new TextEncoder().encode('SQLite format 3\0');

export function isLoopbackOllamaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

function resolveBrowserWasmUrl(relativePath: string): string {
  if (typeof document !== 'undefined' && document.baseURI) {
    try {
      return new URL(relativePath, document.baseURI).href;
    } catch {
      // fallback ci-dessous
    }
  }
  return `./${relativePath}`;
}

/**
 * Initialise sql.js en chargeant le binaire WASM localement (zéro CDN externe).
 */
export async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    if (isNodeRuntime()) {
      // Sous Node/Vitest, sql.js résout nativement son propre sql-wasm.wasm local
      sqlJsPromise = initSqlJs();
    } else {
      sqlJsPromise = initSqlJs({
        locateFile: () => resolveBrowserWasmUrl('wasm/sql-wasm-browser.wasm'),
      });
    }
  }
  return sqlJsPromise;
}

export interface DatabaseInitOptions {
  storageKey?: string;
  persistToIndexedDb?: boolean;
}

/**
 * Couche d'accès SQLite-WASM persistée automatiquement dans IndexedDB.
 */
export class BM360Database {
  private db: Database | null = null;
  private readonly storageKey: string;
  private readonly persistToIndexedDb: boolean;
  private initialized = false;
  private persistChain: Promise<void> = Promise.resolve();

  constructor(options: DatabaseInitOptions = {}) {
    this.storageKey = options.storageKey ?? DEFAULT_IDB_KEY;
    this.persistToIndexedDb = options.persistToIndexedDb ?? true;
  }

  async init(): Promise<void> {
    if (this.initialized && this.db) return;

    const SQL = await getSqlJs();
    let persistedBytes: Uint8Array | undefined;

    if (this.persistToIndexedDb) {
      try {
        const stored = await get<Uint8Array | ArrayBuffer>(this.storageKey);
        if (stored instanceof Uint8Array) {
          persistedBytes = stored;
        } else if (stored instanceof ArrayBuffer) {
          persistedBytes = new Uint8Array(stored);
        }
      } catch (err) {
        throw new Error(
          `Impossible de lire la base locale IndexedDB (${err instanceof Error ? err.message : String(err)}). Rechargez la page ou importez votre coffre .enc.`,
        );
      }
    }

    if (persistedBytes && persistedBytes.byteLength > 0) {
      this.db = new SQL.Database(persistedBytes);
      this.db.run('PRAGMA foreign_keys = ON;');
      this.db.run('PRAGMA secure_delete = ON;');
      // S'assure que toutes les tables/index existent (migration non destructive)
      this.db.run(schemaSql);
    } else {
      this.db = new SQL.Database();
      this.db.run(schemaSql);
      this.ensureDefaultSettingsOn(this.db);
      await this.persist();
    }

    this.ensureDefaultSettingsOn(this.db);
    this.initialized = true;
  }

  private ensureDb(): Database {
    if (!this.db) {
      throw new Error('BM360Database non initialisée. Appelez init() au préalable.');
    }
    return this.db;
  }

  private ensureDefaultSettingsOn(targetDb: Database): void {
    const defaults: Record<string, unknown> = {
      [SETTINGS_KEYS.FINANCIAL]: DEFAULT_FINANCIAL_SETTINGS,
      [SETTINGS_KEYS.BYOK]: DEFAULT_BYOK_SETTINGS,
      [SETTINGS_KEYS.UI]: DEFAULT_UI_SETTINGS,
      [SETTINGS_KEYS.NDA_DICTIONARY]: [] as string[],
    };

    for (const [key, value] of Object.entries(defaults)) {
      const stmt = targetDb.prepare('SELECT key FROM settings WHERE key = ?');
      let exists = false;
      try {
        stmt.bind([key]);
        exists = stmt.step();
      } finally {
        stmt.free();
      }
      if (!exists) {
        targetDb.run('INSERT INTO settings (key, value_json) VALUES (?, ?)', [
          key,
          JSON.stringify(value),
        ]);
      }
    }
  }

  async persist(): Promise<void> {
    if (!this.persistToIndexedDb || !this.db) return;
    // Sérialise les écritures IndexedDB pour éviter toute inversion de snapshots concurrents
    const next = this.persistChain.then(async () => {
      if (!this.persistToIndexedDb || !this.db) return;
      const data = this.db.export();
      await set(this.storageKey, data);
    });
    this.persistChain = next.catch(() => undefined);
    await next;
  }

  query<T = Record<string, unknown>>(sql: string, params: BindParams = []): T[] {
    const db = this.ensureDb();
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  queryOne<T = Record<string, unknown>>(sql: string, params: BindParams = []): T | null {
    const rows = this.query<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async run(sql: string, params: BindParams = []): Promise<{ lastInsertRowId: number; changes: number }> {
    const db = this.ensureDb();
    db.run(sql, params);
    const idRow = this.queryOne<{ id: number }>('SELECT last_insert_rowid() AS id');
    const changes = db.getRowsModified();
    await this.persist();
    return {
      lastInsertRowId: idRow?.id ?? 0,
      changes,
    };
  }

  async transaction<T>(fn: (db: Database) => T): Promise<T> {
    const db = this.ensureDb();
    db.run('BEGIN TRANSACTION;');
    try {
      const result = fn(db);
      db.run('COMMIT;');
      await this.persist();
      return result;
    } catch (error) {
      try {
        db.run('ROLLBACK;');
      } catch {
        // Ignore rollback failure if already rolled back
      }
      throw error;
    }
  }

  exportBinary(): Uint8Array {
    return this.ensureDb().export();
  }

  async importBinary(bytes: Uint8Array): Promise<void> {
    if (!bytes || bytes.byteLength < 100) {
      throw new Error('Fichier SQLite invalide ou trop court.');
    }
    for (let i = 0; i < SQLITE_MAGIC_HEADER.byteLength; i++) {
      if (bytes[i] !== SQLITE_MAGIC_HEADER[i]) {
        throw new Error('Fichier non reconnu comme base SQLite 3 valide.');
      }
    }

    const SQL = await getSqlJs();
    const candidate = new SQL.Database(bytes);
    try {
      candidate.run('PRAGMA foreign_keys = ON;');
      candidate.run('PRAGMA secure_delete = ON;');

      // 1. Contrôle intégrité B-tree
      const integrityStmt = candidate.prepare('PRAGMA integrity_check;');
      let integrityOk = false;
      try {
        if (integrityStmt.step()) {
          const row = integrityStmt.getAsObject() as { integrity_check?: string };
          integrityOk = row.integrity_check === 'ok';
        }
      } finally {
        integrityStmt.free();
      }
      if (!integrityOk) {
        throw new Error('Fichier SQLite corrompu (échec PRAGMA integrity_check).');
      }

      // 2. Rejet de tout TRIGGER ou VIEW potentiellement malveillant dans un coffre tiers
      const unsafeObjectsStmt = candidate.prepare(
        "SELECT type, name FROM sqlite_master WHERE type IN ('trigger', 'view')",
      );
      const unsafeObjects: string[] = [];
      try {
        while (unsafeObjectsStmt.step()) {
          const row = unsafeObjectsStmt.getAsObject() as { type?: string; name?: string };
          if (row.name) unsafeObjects.push(`${row.type}:${row.name}`);
        }
      } finally {
        unsafeObjectsStmt.free();
      }
      if (unsafeObjects.length > 0) {
        throw new Error(
          `Import bloqué par sécurité : objets SQL non autorisés détectés (${unsafeObjects.join(', ')}).`,
        );
      }

      // 3. Présence des 11 tables canoniques
      const tableStmt = candidate.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      );
      const presentTables = new Set<string>();
      try {
        while (tableStmt.step()) {
          const row = tableStmt.getAsObject() as { name?: string };
          if (row.name) presentTables.add(row.name);
        }
      } finally {
        tableStmt.free();
      }

      const missing = REQUIRED_TABLES.filter((t) => !presentTables.has(t));
      if (missing.length > 0) {
        throw new Error(
          `Base SQLite incompatible : tables manquantes (${missing.join(', ')}).`,
        );
      }

      // 4. Contrôle d'intégrité référentielle (clés étrangères)
      const fkStmt = candidate.prepare('PRAGMA foreign_key_check;');
      let fkViolation = false;
      try {
        fkViolation = fkStmt.step();
      } finally {
        fkStmt.free();
      }
      if (fkViolation) {
        throw new Error('Base SQLite incohérente (violation de clé étrangère détectée).');
      }

      // 5. Validation & assainissement de byok_settings (réinitialise toute URL Ollama non-loopback)
      this.ensureDefaultSettingsOn(candidate);
      const byokStmt = candidate.prepare('SELECT value_json FROM settings WHERE key = ?');
      try {
        byokStmt.bind([SETTINGS_KEYS.BYOK]);
        if (byokStmt.step()) {
          const row = byokStmt.getAsObject() as { value_json?: string };
          if (row.value_json) {
            try {
              const parsed = JSON.parse(row.value_json) as Partial<ByokSettings>;
              if (parsed.ollamaUrl && !isLoopbackOllamaUrl(parsed.ollamaUrl)) {
                const sanitized: ByokSettings = {
                  ...DEFAULT_BYOK_SETTINGS,
                  ...parsed,
                  ollamaUrl: DEFAULT_BYOK_SETTINGS.ollamaUrl,
                  provider: parsed.provider === 'ollama' ? 'manual' : (parsed.provider ?? 'manual'),
                };
                candidate.run(
                  "UPDATE settings SET value_json = ?, updated_at = datetime('now') WHERE key = ?",
                  [JSON.stringify(sanitized), SETTINGS_KEYS.BYOK],
                );
              }
            } catch {
              // Remet les paramètres BYOK par défaut si JSON corrompu
              candidate.run(
                "UPDATE settings SET value_json = ?, updated_at = datetime('now') WHERE key = ?",
                [JSON.stringify(DEFAULT_BYOK_SETTINGS), SETTINGS_KEYS.BYOK],
              );
            }
          }
        }
      } finally {
        byokStmt.free();
      }
    } catch (error) {
      candidate.close();
      throw error;
    }

    if (this.db) {
      this.db.close();
    }
    this.db = candidate;
    this.initialized = true;
    await this.persist();
  }

  async reset(): Promise<void> {
    const SQL = await getSqlJs();
    if (this.db) {
      this.db.close();
    }
    if (this.persistToIndexedDb) {
      await del(this.storageKey);
    }
    this.db = new SQL.Database();
    this.db.run(schemaSql);
    this.ensureDefaultSettingsOn(this.db);
    this.initialized = true;
    await this.persist();
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.initialized = false;
    }
  }

  isDatabaseEmpty(): boolean {
    const acc = this.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM accounts');
    const tal = this.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM talents');
    const opp = this.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM opportunities');
    return (acc?.count ?? 0) === 0 && (tal?.count ?? 0) === 0 && (opp?.count ?? 0) === 0;
  }

  getTableCounts(): Record<(typeof REQUIRED_TABLES)[number], number> {
    const counts = {} as Record<(typeof REQUIRED_TABLES)[number], number>;
    for (const table of REQUIRED_TABLES) {
      const row = this.queryOne<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`);
      counts[table] = row?.count ?? 0;
    }
    return counts;
  }

  // ---- Paramètres ----

  getSetting<T>(key: string, fallback: T): T {
    const row = this.queryOne<{ value_json: string }>(
      'SELECT value_json FROM settings WHERE key = ?',
      [key],
    );
    if (!row) return fallback;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return fallback;
    }
  }

  async setSetting<T>(key: string, value: T): Promise<void> {
    await this.run(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`,
      [key, JSON.stringify(value)],
    );
  }

  getFinancialSettings(): FinancialSettings {
    return {
      ...DEFAULT_FINANCIAL_SETTINGS,
      ...this.getSetting<Partial<FinancialSettings>>(
        SETTINGS_KEYS.FINANCIAL,
        DEFAULT_FINANCIAL_SETTINGS,
      ),
    };
  }

  async setFinancialSettings(settings: FinancialSettings): Promise<void> {
    await this.setSetting(SETTINGS_KEYS.FINANCIAL, settings);
  }

  getByokSettings(): ByokSettings {
    return {
      ...DEFAULT_BYOK_SETTINGS,
      ...this.getSetting<Partial<ByokSettings>>(SETTINGS_KEYS.BYOK, DEFAULT_BYOK_SETTINGS),
    };
  }

  async setByokSettings(settings: ByokSettings): Promise<void> {
    await this.setSetting(SETTINGS_KEYS.BYOK, settings);
  }

  async purgeApiKeys(): Promise<void> {
    const db = this.ensureDb();
    const current = this.getByokSettings();
    const purged: ByokSettings = {
      ...current,
      geminiApiKey: '',
      openrouterApiKey: '',
      provider: current.provider === 'ollama' ? 'ollama' : 'manual',
    };
    db.run('PRAGMA secure_delete = ON;');
    db.run(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`,
      [SETTINGS_KEYS.BYOK, JSON.stringify(purged)],
    );
    // Compacte la base pour éliminer tout octet résiduel des clés dans les pages SQLite
    db.run('VACUUM;');
    await this.persist();
  }

  getUiSettings(): UiSettings {
    return {
      ...DEFAULT_UI_SETTINGS,
      ...this.getSetting<Partial<UiSettings>>(SETTINGS_KEYS.UI, DEFAULT_UI_SETTINGS),
    };
  }

  async setUiSettings(settings: UiSettings): Promise<void> {
    await this.setSetting(SETTINGS_KEYS.UI, settings);
  }

  getNdaDictionary(): string[] {
    return this.getSetting<string[]>(SETTINGS_KEYS.NDA_DICTIONARY, []);
  }

  async setNdaDictionary(terms: string[]): Promise<void> {
    const cleaned = Array.from(
      new Set(terms.map((t) => t.trim()).filter((t) => t.length > 0)),
    );
    await this.setSetting(SETTINGS_KEYS.NDA_DICTIONARY, cleaned);
  }

  // ---- Accesseurs typés principaux ----

  listAccounts(vertical?: string): AccountRow[] {
    if (vertical) {
      return this.query<AccountRow>(
        'SELECT * FROM accounts WHERE vertical = ? ORDER BY opportunity_score DESC, updated_at DESC',
        [vertical],
      );
    }
    return this.query<AccountRow>(
      'SELECT * FROM accounts ORDER BY opportunity_score DESC, updated_at DESC',
    );
  }

  async updateAccountStage(accountId: number, stage: AccountPipelineStage): Promise<void> {
    await this.run(
      "UPDATE accounts SET pipeline_stage = ?, updated_at = datetime('now') WHERE id = ?",
      [stage, accountId],
    );
  }

  listContacts(accountId?: number): ContactRow[] {
    if (accountId !== undefined) {
      return this.query<ContactRow>('SELECT * FROM contacts WHERE account_id = ? ORDER BY id ASC', [
        accountId,
      ]);
    }
    return this.query<ContactRow>('SELECT * FROM contacts ORDER BY id ASC');
  }

  listSignals(accountId?: number): SignalRow[] {
    if (accountId !== undefined) {
      return this.query<SignalRow>(
        'SELECT * FROM signals WHERE account_id = ? ORDER BY days_open DESC, urgency_score DESC',
        [accountId],
      );
    }
    return this.query<SignalRow>(
      'SELECT * FROM signals ORDER BY urgency_score DESC, days_open DESC',
    );
  }

  listOpportunities(): OpportunityRow[] {
    return this.query<OpportunityRow>(
      'SELECT * FROM opportunities ORDER BY probability DESC, updated_at DESC',
    );
  }

  listTalents(): TalentRow[] {
    return this.query<TalentRow>('SELECT * FROM talents ORDER BY updated_at DESC, id DESC');
  }

  listTalentFinancials(): TalentFinancialRow[] {
    return this.query<TalentFinancialRow>(
      'SELECT * FROM talent_financials ORDER BY computed_at DESC, id DESC',
    );
  }

  listProposals(): ProposalRow[] {
    return this.query<ProposalRow>('SELECT * FROM proposals ORDER BY created_at DESC');
  }

  listActivities(): ActivityRow[] {
    return this.query<ActivityRow>('SELECT * FROM activities ORDER BY created_at DESC');
  }

  listOutboxQueue(status?: OutboxQueueRow['status']): OutboxQueueRow[] {
    if (status) {
      return this.query<OutboxQueueRow>(
        'SELECT * FROM outbox_queue WHERE status = ? ORDER BY created_at DESC',
        [status],
      );
    }
    return this.query<OutboxQueueRow>('SELECT * FROM outbox_queue ORDER BY created_at DESC');
  }

  listAiUsageLogs(): AiUsageLogRow[] {
    return this.query<AiUsageLogRow>('SELECT * FROM ai_usage_logs ORDER BY created_at DESC');
  }

  /**
   * Collecte tous les noms connus (talents + contacts) pour le bouclier anonymiseur pré-API.
   */
  getAllKnownPiiNames(): string[] {
    const contactNames = this.query<{ full_name: string }>('SELECT full_name FROM contacts').map(
      (r) => r.full_name,
    );
    const talentNames = this.query<{ full_name: string }>('SELECT full_name FROM talents').map(
      (r) => r.full_name,
    );
    return Array.from(new Set([...contactNames, ...talentNames].filter(Boolean)));
  }

  // ---- Sas d'Approbation 1-Clic (outbox_queue) ----

  async createOutboxItem(input: {
    channel: OutboxChannel;
    recipientName: string;
    recipientAddress: string;
    relatedEntityType?: EntityType | null;
    relatedEntityId?: number | null;
    triggerContext: string;
    subject?: string | null;
    body: string;
    attachmentsNote?: string | null;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO outbox_queue (
        channel, recipient_name, recipient_address, related_entity_type, related_entity_id,
        trigger_context, subject, body, attachments_note, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL')`,
      [
        input.channel,
        input.recipientName,
        input.recipientAddress,
        input.relatedEntityType ?? null,
        input.relatedEntityId ?? null,
        input.triggerContext,
        input.subject ?? null,
        input.body,
        input.attachmentsNote ?? null,
      ],
    );
    return res.lastInsertRowId;
  }

  async updateOutboxContent(id: number, subject: string | null, body: string): Promise<void> {
    await this.run('UPDATE outbox_queue SET subject = ?, body = ? WHERE id = ?', [
      subject,
      body,
      id,
    ]);
  }

  /**
   * Valide une carte du Sas 1-Clic (APPROVED_EXPORTED ou APPROVED_COPIED) et journalise
   * automatiquement l'action dans activities (Section 5).
   */
  async approveOutboxItem(
    id: number,
    status: 'APPROVED_EXPORTED' | 'APPROVED_COPIED',
  ): Promise<void> {
    const item = this.queryOne<OutboxQueueRow>('SELECT * FROM outbox_queue WHERE id = ?', [id]);
    if (!item) return;

    await this.transaction((raw) => {
      raw.run(
        "UPDATE outbox_queue SET status = ?, reviewed_at = datetime('now') WHERE id = ?",
        [status, id],
      );

      const entityType: EntityType = item.related_entity_type ?? 'account';
      const entityId = item.related_entity_id ?? 0;
      const activityType: ActivityType = item.channel === 'email' ? 'Email' : 'LinkedIn';
      const summary =
        item.channel === 'email'
          ? `Email approuvé (.eml exporté) pour ${item.recipient_name}${item.subject ? ` — ${item.subject}` : ''}`
          : `Message LinkedIn approuvé (copié) pour ${item.recipient_name}`;

      raw.run(
        `INSERT INTO activities (entity_type, entity_id, activity_type, summary, outcome, is_done)
         VALUES (?, ?, ?, ?, ?, 1)`,
        [entityType, entityId, activityType, summary, status],
      );
    });
  }

  async rejectOutboxItem(id: number, reason: string): Promise<void> {
    await this.run(
      "UPDATE outbox_queue SET status = 'REJECTED', rejection_reason = ?, reviewed_at = datetime('now') WHERE id = ?",
      [reason.trim() || 'Refusé', id],
    );
  }

  getRecentRejectionReasons(limit = 5): string[] {
    return this.query<{ rejection_reason: string }>(
      `SELECT rejection_reason FROM outbox_queue
       WHERE status = 'REJECTED' AND rejection_reason IS NOT NULL AND TRIM(rejection_reason) != ''
       ORDER BY reviewed_at DESC, id DESC
       LIMIT ?`,
      [limit],
    ).map((r) => r.rejection_reason);
  }

  // ---- Activités & Relances ----

  async createActivity(input: {
    entityType: EntityType;
    entityId: number;
    activityType: ActivityType;
    summary: string;
    outcome?: string | null;
    dueDate?: string | null;
    isDone?: boolean;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO activities (entity_type, entity_id, activity_type, summary, outcome, due_date, is_done)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.entityType,
        input.entityId,
        input.activityType,
        input.summary,
        input.outcome ?? null,
        input.dueDate ?? null,
        input.isDone ? 1 : 0,
      ],
    );
    return res.lastInsertRowId;
  }

  // ---- FinOps IA ----

  async logAiUsage(input: {
    featureName: string;
    provider: string;
    modelName: string;
    tier: AiTier;
    inputTokens: number;
    outputTokens: number;
    estimatedCostEur: number;
    piiItemsMasked: number;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO ai_usage_logs (
        feature_name, provider, model_name, tier, input_tokens, output_tokens,
        estimated_cost_eur, pii_items_masked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.featureName,
        input.provider,
        input.modelName,
        input.tier,
        input.inputTokens,
        input.outputTokens,
        input.estimatedCostEur,
        input.piiItemsMasked,
      ],
    );
    return res.lastInsertRowId;
  }

  getMonthlyAiSpendEur(referenceDate: Date = new Date()): number {
    const ym = `${referenceDate.getUTCFullYear()}-${String(referenceDate.getUTCMonth() + 1).padStart(2, '0')}`;
    const row = this.queryOne<{ total: number | null }>(
      "SELECT SUM(estimated_cost_eur) AS total FROM ai_usage_logs WHERE strftime('%Y-%m', created_at) = ?",
      [ym],
    );
    return Math.round((row?.total ?? 0) * 10000) / 10000;
  }

  // ---- Sauvegarde d'une simulation P&L sur une fiche Talent ----

  async saveTalentFinancials(
    talentId: number,
    pnl: TalentPnlResult,
    salaryRange?: { low?: number; high?: number; matchedSignalsCount?: number },
  ): Promise<number> {
    const low = salaryRange?.low ?? Math.round(pnl.brutFixeBase * 0.94);
    const high = salaryRange?.high ?? Math.round(pnl.brutFixeBase * 1.08);
    const res = await this.run(
      `INSERT INTO talent_financials (
        talent_id, est_salary_low, est_salary_mid, est_salary_high, est_variable,
        mobility_premium_pct, employer_coeff, annual_fixed_costs, billable_days_year,
        calculated_cjm, tjm_conservative, tjm_target, tjm_optimistic,
        margin_pct_target, annual_gross_margin_target, max_bench_days,
        freelance_alt_tjm_cost, freelance_alt_margin_pct, market_liquidity_score,
        matched_signals_count, verdict, verdict_rationale
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        talentId,
        low,
        pnl.brutFixeBase,
        high,
        pnl.estVariable,
        pnl.mobilityPremiumPct,
        pnl.employerCoeff,
        pnl.annualFixedCosts,
        pnl.billableDaysYear,
        pnl.calculatedCjm,
        pnl.scenarios.conservative.tjm,
        pnl.scenarios.target.tjm,
        pnl.scenarios.optimistic.tjm,
        pnl.marginPctTarget,
        pnl.annualGrossMarginTarget,
        pnl.maxBenchDays,
        pnl.freelanceComparison.freelanceCostTjm,
        pnl.freelanceComparison.freelanceMarginPct,
        pnl.marketLiquidityScore,
        salaryRange?.matchedSignalsCount ?? 0,
        pnl.verdict,
        pnl.verdictRationale,
      ],
    );
    return res.lastInsertRowId;
  }

  // ---- CRUD Lot 3 : Comptes, Contacts, Signaux, Opportunités, Talents, RGPD ----

  async createAccount(input: {
    name: string;
    vertical: VerticalId;
    sector?: string | null;
    location?: string | null;
    sizeTier?: AccountSizeTier | null;
    referencementStatus?: ReferencementStatus;
    incumbentCompetitors?: string[];
    opportunityScore?: number;
    pipelineStage?: AccountPipelineStage;
    dossierMd?: string | null;
    website?: string | null;
    careerPageUrl?: string | null;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO accounts (
        name, vertical, sector, location, size_tier, website, career_page_url,
        referencement_status, incumbent_competitors, opportunity_score, pipeline_stage, dossier_md
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.name.trim(),
        input.vertical,
        input.sector ?? null,
        input.location ?? null,
        input.sizeTier ?? 'ETI',
        input.website ?? null,
        input.careerPageUrl ?? null,
        input.referencementStatus ?? 'Inconnu',
        JSON.stringify(input.incumbentCompetitors ?? []),
        Math.min(100, Math.max(0, Math.round(input.opportunityScore ?? 55))),
        input.pipelineStage ?? 'Cible',
        input.dossierMd ?? null,
      ],
    );
    return res.lastInsertRowId;
  }

  async updateAccountDossier(accountId: number, dossierMd: string): Promise<void> {
    await this.run(
      "UPDATE accounts SET dossier_md = ?, updated_at = datetime('now') WHERE id = ?",
      [dossierMd, accountId],
    );
  }

  async createContact(input: {
    accountId: number;
    fullName: string;
    roleTitle: string;
    department?: string | null;
    email?: string | null;
    phone?: string | null;
    linkedinUrl?: string | null;
    isNewInRole?: boolean;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO contacts (
        account_id, full_name, role_title, department, email, phone, linkedin_url, is_new_in_role
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.accountId,
        input.fullName.trim(),
        input.roleTitle.trim(),
        input.department ?? null,
        input.email?.trim() || null,
        input.phone?.trim() || null,
        input.linkedinUrl?.trim() || null,
        input.isNewInRole ? 1 : 0,
      ],
    );
    return res.lastInsertRowId;
  }

  async createSignal(input: {
    accountId: number;
    signalType: SignalType;
    title: string;
    description?: string | null;
    sourceName?: string | null;
    sourceUrl?: string | null;
    daysOpen?: number;
    inferredFutureNeeds?: string | null;
    urgencyScore?: number;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO signals (
        account_id, signal_type, title, description, source_name, source_url,
        published_at, days_open, inferred_future_needs, urgency_score
      ) VALUES (?, ?, ?, ?, ?, ?, date('now'), ?, ?, ?)`,
      [
        input.accountId,
        input.signalType,
        input.title.trim(),
        input.description ?? null,
        input.sourceName ?? 'Radar BM-360',
        input.sourceUrl ?? null,
        Math.max(0, Math.round(input.daysOpen ?? 0)),
        input.inferredFutureNeeds ?? null,
        Math.min(100, Math.max(0, Math.round(input.urgencyScore ?? 65))),
      ],
    );
    return res.lastInsertRowId;
  }

  async markSignalProcessed(signalId: number): Promise<void> {
    await this.run('UPDATE signals SET is_processed = 1 WHERE id = ?', [signalId]);
  }

  async createOpportunity(input: {
    accountId: number;
    contactId?: number | null;
    title: string;
    contractModel?: ContractModel;
    requiredSkills?: string[];
    location?: string | null;
    estimatedTjm?: number;
    durationMonths?: number;
    probability?: number;
    stage?: OpportunityStage;
    nextAction?: string | null;
    nextActionDate?: string | null;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO opportunities (
        account_id, contact_id, title, contract_model, required_skills, location,
        estimated_tjm, duration_months, probability, stage, next_action, next_action_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.accountId,
        input.contactId ?? null,
        input.title.trim(),
        input.contractModel ?? 'AT',
        JSON.stringify(input.requiredSkills ?? []),
        input.location ?? null,
        input.estimatedTjm ?? 600,
        input.durationMonths ?? 6,
        Math.min(100, Math.max(0, Math.round(input.probability ?? 30))),
        input.stage ?? 'Qualification',
        input.nextAction ?? null,
        input.nextActionDate ?? null,
      ],
    );
    return res.lastInsertRowId;
  }

  async updateOpportunityStage(opportunityId: number, stage: OpportunityStage): Promise<void> {
    await this.run(
      "UPDATE opportunities SET stage = ?, updated_at = datetime('now') WHERE id = ?",
      [stage, opportunityId],
    );
  }

  async upsertRadarResults(input: {
    vertical: VerticalId;
    account: {
      name: string;
      sector?: string;
      location?: string;
      size_tier?: string;
      incumbent_competitors?: string[];
      opportunity_score?: number;
      dossier_md?: string;
    };
    signals: Array<{
      signal_type?: string;
      title: string;
      description?: string;
      source_name?: string;
      source_url?: string;
      days_open?: number;
      inferred_future_needs?: string;
      urgency_score?: number;
    }>;
  }): Promise<{ accountId: number; signalsInserted: number }> {
    const validTiers = new Set<AccountSizeTier>(['Startup', 'PME', 'ETI', 'Grand Compte', 'Public']);
    const validSignalTypes = new Set<SignalType>([
      'Offre emploi',
      'Tension capacitaire >30j',
      'Nomination decideur',
      'Levee / Investissement',
      'Appel offres BOAMP',
      'Besoin futur infere',
    ]);

    return this.transaction((db) => {
      const cleanName = input.account.name.trim();
      const existing = this.queryOne<AccountRow>(
        'SELECT * FROM accounts WHERE LOWER(name) = LOWER(?)',
        [cleanName],
      );

      const sizeTier: AccountSizeTier =
        input.account.size_tier && validTiers.has(input.account.size_tier as AccountSizeTier)
          ? (input.account.size_tier as AccountSizeTier)
          : 'ETI';

      let accountId: number;
      if (existing) {
        accountId = existing.id;
        let existingCompetitors: string[] = [];
        try {
          const parsed = JSON.parse(existing.incumbent_competitors || '[]') as unknown;
          if (Array.isArray(parsed)) {
            existingCompetitors = parsed.filter((x): x is string => typeof x === 'string');
          }
        } catch {
          existingCompetitors = [];
        }
        const mergedDossier = [existing.dossier_md, input.account.dossier_md]
          .filter(Boolean)
          .join('\n\n---\n\n');
        db.run(
          `UPDATE accounts
           SET sector = COALESCE(?, sector),
               location = COALESCE(?, location),
               opportunity_score = MAX(opportunity_score, ?),
               incumbent_competitors = ?,
               dossier_md = ?,
               pipeline_stage = CASE WHEN pipeline_stage = 'Cible' THEN 'Signal detecte' ELSE pipeline_stage END,
               updated_at = datetime('now')
           WHERE id = ?`,
          [
            input.account.sector || null,
            input.account.location || null,
            Math.min(100, Math.max(0, Math.round(input.account.opportunity_score ?? 70))),
            JSON.stringify(
              Array.from(
                new Set([
                  ...existingCompetitors,
                  ...(input.account.incumbent_competitors ?? []),
                ]),
              ),
            ),
            mergedDossier || null,
            accountId,
          ],
        );
      } else {
        db.run(
          `INSERT INTO accounts (
            name, vertical, sector, location, size_tier, website, career_page_url, linkedin_url,
            incumbent_competitors, referencement_status, opportunity_score, pipeline_stage, dossier_md
          ) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, 'A ouvrir', ?, ?, ?)`,
          [
            cleanName,
            input.vertical,
            input.account.sector ?? null,
            input.account.location ?? null,
            sizeTier,
            JSON.stringify(input.account.incumbent_competitors ?? []),
            Math.min(100, Math.max(0, Math.round(input.account.opportunity_score ?? 75))),
            input.signals.length > 0 ? 'Signal detecte' : 'Cible',
            input.account.dossier_md ?? null,
          ],
        );
        const idRow = this.queryOne<{ id: number }>('SELECT last_insert_rowid() AS id');
        accountId = idRow?.id ?? 0;
      }

      let signalsInserted = 0;
      for (const sig of input.signals) {
        if (!sig.title?.trim()) continue;
        const sigType: SignalType =
          sig.signal_type && validSignalTypes.has(sig.signal_type as SignalType)
            ? (sig.signal_type as SignalType)
            : (sig.days_open ?? 0) >= 30
              ? 'Tension capacitaire >30j'
              : 'Offre emploi';

        db.run(
          `INSERT INTO signals (
            account_id, signal_type, title, description, source_name, source_url,
            days_open, inferred_future_needs, urgency_score
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            accountId,
            sigType,
            sig.title.trim(),
            sig.description ?? null,
            sig.source_name ?? 'Radar BM-360',
            sig.source_url ?? null,
            Math.max(0, Math.round(sig.days_open ?? 0)),
            sig.inferred_future_needs ?? null,
            Math.min(100, Math.max(0, Math.round(sig.urgency_score ?? 70))),
          ],
        );
        signalsInserted += 1;
      }

      return { accountId, signalsInserted };
    });
  }

  getNextTalentAnonymizedCode(): string {
    const year = new Date().getFullYear();
    const row = this.queryOne<{ max_id: number | null }>('SELECT MAX(id) AS max_id FROM talents');
    const nextNum = (row?.max_id ?? 0) + 1;
    return `TAL-${year}-${String(nextNum).padStart(3, '0')}`;
  }

  async createTalent(input: {
    fullName: string;
    currentTitle: string;
    currentCompany?: string | null;
    tenureMonths?: number;
    yearsExperience?: number;
    location?: string | null;
    mobility?: string | null;
    skills?: string[];
    email?: string | null;
    phone?: string | null;
    linkedinUrl?: string | null;
    rawCvText?: string | null;
    dcAnonymizedMd?: string | null;
    availability?: string | null;
    status?: TalentStatus;
  }): Promise<{ id: number; anonymizedCode: string }> {
    const anonymizedCode = this.getNextTalentAnonymizedCode();
    const res = await this.run(
      `INSERT INTO talents (
        anonymized_code, full_name, current_title, current_company, tenure_months,
        years_experience, location, mobility, skills, email, phone, linkedin_url,
        raw_cv_text, dc_anonymized_md, availability, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        anonymizedCode,
        input.fullName.trim(),
        input.currentTitle.trim(),
        input.currentCompany ?? null,
        Math.max(0, Math.round(input.tenureMonths ?? 18)),
        Math.max(0, Number(input.yearsExperience ?? 4)),
        input.location ?? null,
        input.mobility ?? null,
        JSON.stringify(input.skills ?? []),
        input.email ?? null,
        input.phone ?? null,
        input.linkedinUrl ?? null,
        input.rawCvText ?? null,
        input.dcAnonymizedMd ?? null,
        input.availability ?? 'À confirmer',
        input.status ?? 'Identifie',
      ],
    );
    return { id: res.lastInsertRowId, anonymizedCode };
  }

  async updateTalent(
    talentId: number,
    patch: Partial<{
      currentTitle: string;
      status: TalentStatus;
      dcAnonymizedMd: string;
      acquisitionStrategyMd: string;
      availability: string;
      skills: string[];
    }>,
  ): Promise<void> {
    const sets: string[] = [];
    const params: Array<string | number | null> = [];

    if (patch.currentTitle !== undefined) {
      sets.push('current_title = ?');
      params.push(patch.currentTitle);
    }
    if (patch.status !== undefined) {
      sets.push('status = ?');
      params.push(patch.status);
    }
    if (patch.dcAnonymizedMd !== undefined) {
      sets.push('dc_anonymized_md = ?');
      params.push(patch.dcAnonymizedMd);
    }
    if (patch.acquisitionStrategyMd !== undefined) {
      sets.push('acquisition_strategy_md = ?');
      params.push(patch.acquisitionStrategyMd);
    }
    if (patch.availability !== undefined) {
      sets.push('availability = ?');
      params.push(patch.availability);
    }
    if (patch.skills !== undefined) {
      sets.push('skills = ?');
      params.push(JSON.stringify(patch.skills));
    }

    if (sets.length === 0) return;
    sets.push("updated_at = datetime('now')");
    params.push(talentId);
    await this.run(`UPDATE talents SET ${sets.join(', ')} WHERE id = ?`, params);
  }

  async refreshTalentRgpdConsent(talentId: number): Promise<void> {
    await this.run(
      "UPDATE talents SET rgpd_consent_date = date('now'), updated_at = datetime('now') WHERE id = ?",
      [talentId],
    );
  }

  async markActivityDone(activityId: number): Promise<void> {
    await this.run('UPDATE activities SET is_done = 1 WHERE id = ?', [activityId]);
  }

  // ---- CRUD Lot 4 : Propositions Commerciales (proposals) ----

  async createProposal(input: {
    opportunityId: number;
    version?: string;
    cctpSummaryMd?: string | null;
    scenarioAtJson?: string | null;
    scenarioBinomeJson?: string | null;
    scenarioValueJson?: string | null;
    recommendedScenario?: string | null;
    estimatedMarginPct?: number | null;
    status?: ProposalStatus;
  }): Promise<number> {
    const res = await this.run(
      `INSERT INTO proposals (
        opportunity_id, version, cctp_summary_md, scenario_at_json, scenario_binome_json,
        scenario_value_json, recommended_scenario, estimated_margin_pct, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.opportunityId,
        input.version ?? 'V1',
        input.cctpSummaryMd ?? null,
        input.scenarioAtJson ?? null,
        input.scenarioBinomeJson ?? null,
        input.scenarioValueJson ?? null,
        input.recommendedScenario ?? null,
        input.estimatedMarginPct ?? null,
        input.status ?? 'Brouillon',
      ],
    );
    return res.lastInsertRowId;
  }

  async updateProposal(
    proposalId: number,
    patch: Partial<{
      version: string;
      cctpSummaryMd: string;
      scenarioAtJson: string;
      scenarioBinomeJson: string;
      scenarioValueJson: string;
      recommendedScenario: string;
      estimatedMarginPct: number;
      status: ProposalStatus;
    }>,
  ): Promise<void> {
    const sets: string[] = [];
    const params: Array<string | number | null> = [];

    if (patch.version !== undefined) {
      sets.push('version = ?');
      params.push(patch.version);
    }
    if (patch.cctpSummaryMd !== undefined) {
      sets.push('cctp_summary_md = ?');
      params.push(patch.cctpSummaryMd);
    }
    if (patch.scenarioAtJson !== undefined) {
      sets.push('scenario_at_json = ?');
      params.push(patch.scenarioAtJson);
    }
    if (patch.scenarioBinomeJson !== undefined) {
      sets.push('scenario_binome_json = ?');
      params.push(patch.scenarioBinomeJson);
    }
    if (patch.scenarioValueJson !== undefined) {
      sets.push('scenario_value_json = ?');
      params.push(patch.scenarioValueJson);
    }
    if (patch.recommendedScenario !== undefined) {
      sets.push('recommended_scenario = ?');
      params.push(patch.recommendedScenario);
    }
    if (patch.estimatedMarginPct !== undefined) {
      sets.push('estimated_margin_pct = ?');
      params.push(patch.estimatedMarginPct);
    }
    if (patch.status !== undefined) {
      sets.push('status = ?');
      params.push(patch.status);
    }

    if (sets.length === 0) return;
    params.push(proposalId);
    await this.run(`UPDATE proposals SET ${sets.join(', ')} WHERE id = ?`, params);
  }

  async deleteProposal(proposalId: number): Promise<void> {
    await this.run('DELETE FROM proposals WHERE id = ?', [proposalId]);
  }
}

export const dbService = new BM360Database();
