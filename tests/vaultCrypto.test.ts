import { describe, expect, it } from 'vitest';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import {
  decryptVault,
  encryptVault,
  escapeCsvCell,
  exportAccountsToCsv,
  exportOpportunitiesToCsv,
  exportTalentsToCsv,
} from '../src/db/vaultCrypto';

describe('Coffre Chiffré AES-256-GCM (.enc) & Export CSV ERP', () => {
  it('chiffre puis déchiffre une base SQLite complète avec salt/IV aléatoires', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);
    await db.setByokSettings({
      ...db.getByokSettings(),
      provider: 'gemini',
      geminiApiKey: 'AIzaSyTEST_SECRET_KEY_12345',
    });

    const originalBytes = db.exportBinary();
    const enc1 = await encryptVault(originalBytes, 'MonSuperMotDePasse#2026');
    const enc2 = await encryptVault(originalBytes, 'MonSuperMotDePasse#2026');

    // Salt et IV aléatoires -> deux exports identiques produisent des ciphertexts distincts
    expect(Buffer.from(enc1).equals(Buffer.from(enc2))).toBe(false);

    // Aller-retour exact
    const decrypted = await decryptVault(enc1, 'MonSuperMotDePasse#2026');
    expect(Buffer.from(decrypted).equals(Buffer.from(originalBytes))).toBe(true);

    // Import dans une session vierge
    const restoredDb = new BM360Database({ persistToIndexedDb: false });
    await restoredDb.init();
    await restoredDb.importBinary(decrypted);
    expect(restoredDb.listAccounts().length).toBe(6);
    expect(restoredDb.getByokSettings().geminiApiKey).toBe('AIzaSyTEST_SECRET_KEY_12345');

    db.close();
    restoredDb.close();
  });

  it('exclut les clés API du coffre exporté quand includeApiKeys=false sans altérer la base active', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await db.setByokSettings({
      ...db.getByokSettings(),
      provider: 'gemini',
      geminiApiKey: 'SECRET_GEMINI_KEY',
      openrouterApiKey: 'SECRET_OR_KEY',
    });

    const encrypted = await encryptVault(db.exportBinary(), 'PartageCollegue2026', {
      includeApiKeys: false,
    });
    const decrypted = await decryptVault(encrypted, 'PartageCollegue2026');

    const colleagueDb = new BM360Database({ persistToIndexedDb: false });
    await colleagueDb.init();
    await colleagueDb.importBinary(decrypted);

    // Le collègue reçoit une config sans clé API et repassée en mode manuel
    expect(colleagueDb.getByokSettings().geminiApiKey).toBe('');
    expect(colleagueDb.getByokSettings().openrouterApiKey).toBe('');
    expect(colleagueDb.getByokSettings().provider).toBe('manual');

    // La base active de l'utilisateur conserve bien ses clés
    expect(db.getByokSettings().geminiApiKey).toBe('SECRET_GEMINI_KEY');
    expect(db.getByokSettings().openrouterApiKey).toBe('SECRET_OR_KEY');

    db.close();
    colleagueDb.close();
  });

  it('rejette un mauvais mot de passe, un coffre altéré ou un format invalide', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    const enc = await encryptVault(db.exportBinary(), 'BonMotDePasse');

    await expect(decryptVault(enc, 'MauvaisMotDePasse')).rejects.toThrow(/mot de passe incorrect/i);

    // Altération d'un octet dans le ciphertext (authentification GCM doit échouer)
    const tampered = new Uint8Array(enc);
    tampered[tampered.length - 1] ^= 0xff;
    await expect(decryptVault(tampered, 'BonMotDePasse')).rejects.toThrow();

    // Mauvais en-tête
    const badMagic = new Uint8Array(enc);
    badMagic[0] = 0x00;
    await expect(decryptVault(badMagic, 'BonMotDePasse')).rejects.toThrow(/non reconnu/i);

    db.close();
  });

  it('génère des exports CSV ERP avec BOM UTF-8 et protection contre l’injection de formules Excel', async () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe("'=CMD(\"\"calc\"\")".replace(/^/, '"').concat('"'));
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");

    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const accountsCsv = exportAccountsToCsv(db.listAccounts());
    expect(accountsCsv.startsWith('\uFEFF')).toBe(true);
    expect(accountsCsv).toContain('FinPulse Bank');
    expect(accountsCsv).toContain('AeroTurbine Systems');

    const oppCsv = exportOpportunitiesToCsv(db.listOpportunities(), { 1: 'FinPulse Bank' });
    expect(oppCsv).toContain('FinPulse Bank');

    const talCsv = exportTalentsToCsv(db.listTalents());
    expect(talCsv).toContain('TAL-2026-001');

    db.close();
  });
});
