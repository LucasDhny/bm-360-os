import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import { REQUIRED_TABLES } from '../src/db/types';

describe('BM360Database — SQLite-WASM & Persistance IndexedDB', () => {
  let storageKey: string;

  beforeEach(() => {
    storageKey = `bm360_test_db_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  });

  it('crée les 11 tables, les 5 index et les paramètres par défaut sur une base vierge', async () => {
    const db = new BM360Database({ storageKey, persistToIndexedDb: true });
    await db.init();

    expect(db.isDatabaseEmpty()).toBe(true);

    const tables = db
      .query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      )
      .map((r) => r.name);

    for (const table of REQUIRED_TABLES) {
      expect(tables).toContain(table);
    }

    const indexes = db
      .query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'",
      )
      .map((r) => r.name);

    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_signals_account',
        'idx_opps_stage',
        'idx_outbox_status',
        'idx_talents_rgpd',
        'idx_ai_usage_date',
      ]),
    );

    const fin = db.getFinancialSettings();
    expect(fin.employerCoeff).toBe(1.45);
    expect(fin.annualFixedCosts).toBe(3000);
    expect(fin.billableDaysYear).toBe(218);
    expect(fin.minMarginPct).toBe(28);

    db.close();
  });

  it('applique ON DELETE CASCADE et rejette les contraintes CHECK invalides', async () => {
    const db = new BM360Database({ storageKey, persistToIndexedDb: false });
    await db.init();

    const { lastInsertRowId: accountId } = await db.run(
      `INSERT INTO accounts (name, vertical) VALUES (?, ?)`,
      ['TestCorp', 'it-digital'],
    );
    await db.run(
      `INSERT INTO contacts (account_id, full_name, role_title) VALUES (?, ?, ?)`,
      [accountId, 'Alice Martin', 'DSI'],
    );
    expect(db.listContacts(accountId)).toHaveLength(1);

    await db.run('DELETE FROM accounts WHERE id = ?', [accountId]);
    expect(db.listContacts(accountId)).toHaveLength(0);

    await expect(
      db.run(`INSERT INTO accounts (name, vertical) VALUES (?, ?)`, ['BadCorp', 'unknown-vertical']),
    ).rejects.toThrow();

    db.close();
  });

  it('persiste les mutations dans IndexedDB et survit à un rechargement complet', async () => {
    const db1 = new BM360Database({ storageKey, persistToIndexedDb: true });
    await db1.init();
    await seedDemoData(db1);

    expect(db1.isDatabaseEmpty()).toBe(false);
    expect(db1.listAccounts('it-digital').length).toBe(3);
    expect(db1.listAccounts('ingenierie-industrie').length).toBe(3);

    // Vérifie que les 4 verdicts Talent P&L sont représentés dans le jeu de démo
    const verdicts = new Set(db1.listTalentFinancials().map((f) => f.verdict));
    expect(verdicts).toEqual(
      new Set([
        'GO_RECRUTEMENT_PROFIL',
        'GO_SUR_MISSION_SIGNEE',
        'PRIVILEGIER_FREELANCE',
        'NO_GO_RENTABILITE',
      ]),
    );

    // Déplacement Kanban persisté
    const firstAccount = db1.listAccounts()[0];
    await db1.updateAccountStage(firstAccount.id, 'Gagne');
    db1.close();

    // Nouvelle instance simulant un F5 navigateur
    const db2 = new BM360Database({ storageKey, persistToIndexedDb: true });
    await db2.init();
    const reloaded = db2.queryOne<{ pipeline_stage: string }>(
      'SELECT pipeline_stage FROM accounts WHERE id = ?',
      [firstAccount.id],
    );
    expect(reloaded?.pipeline_stage).toBe('Gagne');
    expect(db2.listOutboxQueue('PENDING_APPROVAL').length).toBe(3);

    db2.close();
  });

  it('rejette un binaire corrompu lors de importBinary', async () => {
    const db = new BM360Database({ storageKey, persistToIndexedDb: false });
    await db.init();

    const garbage = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    await expect(db.importBinary(garbage)).rejects.toThrow();

    db.close();
  });
});
