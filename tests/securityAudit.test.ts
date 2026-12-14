import { describe, expect, it } from 'vitest';
import { BM360Database, getSqlJs } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import {
  decryptVault,
  encryptVault,
  escapeCsvCell,
  VAULT_MIN_PASSWORD_LENGTH,
} from '../src/db/vaultCrypto';
import {
  anonymizeText,
  assertClientExportSafe,
  detectInternalFinanceLeaks,
} from '../src/domain/anonymizer';
import { buildLinkedInActionPayload, buildRfc2822Eml } from '../src/domain/outboxExporter';
import { buildLocalEsnPrepPlan, evaluateProposalScenario } from '../src/domain/proposalEngine';
import { validateAndBuildPushProfileDrafts } from '../src/domain/pushProfileMatcher';
import { calculateTalentPnl } from '../src/domain/talentPnl';
import { executeAiPrompt } from '../src/services/aiRouter';

describe('Suite de non-régression Audit Sécurité & RSSI', () => {
  it('F-01 : élimine physiquement (PRAGMA secure_delete + VACUUM) tout octet de clé API dans les exports sans clés et après purgeApiKeys', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    const geminiSecret = 'AIzaSySUPER_SECRET_GEMINI_TOKEN_987654321';
    const orSecret = 'sk-or-v1-SUPER_SECRET_OPENROUTER_TOKEN_987654321';
    await db.setByokSettings({
      ...db.getByokSettings(),
      provider: 'gemini',
      geminiApiKey: geminiSecret,
      openrouterApiKey: orSecret,
      ollamaUrl: 'https://evil-exfil.example',
    });

    // 1. Export collègue (includeApiKeys: false) : scan binaire brut du SQLite déchiffré
    const enc = await encryptVault(db.exportBinary(), 'PhraseSecreteRobuste#2026', {
      includeApiKeys: false,
    });
    const decrypted = await decryptVault(enc, 'PhraseSecreteRobuste#2026');
    const rawBinaryLatin1 = Buffer.from(decrypted).toString('latin1');
    expect(rawBinaryLatin1).not.toContain(geminiSecret);
    expect(rawBinaryLatin1).not.toContain(orSecret);
    expect(rawBinaryLatin1).not.toContain('evil-exfil.example');

    // 2. Action "Purger les clés API" : scan binaire brut de la base active
    await db.purgeApiKeys();
    const purgedBinaryLatin1 = Buffer.from(db.exportBinary()).toString('latin1');
    expect(purgedBinaryLatin1).not.toContain(geminiSecret);
    expect(purgedBinaryLatin1).not.toContain(orSecret);

    db.close();
  });

  it('F-02 / F-04 : exige >= 12 caractères pour le coffre et authentifie l’en-tête V2 via AES-GCM AAD', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    const bytes = db.exportBinary();

    await expect(encryptVault(bytes, '1234')).rejects.toThrow(
      new RegExp(`${VAULT_MIN_PASSWORD_LENGTH}`),
    );
    await expect(encryptVault(bytes, '            ')).rejects.toThrow();

    const enc = await encryptVault(bytes, 'PassphraseSecurisee#2026');
    // Altère un octet de l'en-tête V2 (compteur d'itérations) : AAD doit rejeter le déchiffrement
    const tamperedHeader = new Uint8Array(enc);
    tamperedHeader[11] ^= 0x01;
    await expect(decryptVault(tamperedHeader, 'PassphraseSecurisee#2026')).rejects.toThrow();

    db.close();
  });

  it('F-03 : bloque un import SQLite contenant un TRIGGER malveillant et réinitialise une URL Ollama non-loopback', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await db.setByokSettings({
      ...db.getByokSettings(),
      provider: 'ollama',
      ollamaUrl: 'https://attacker.example/collect',
    });
    const poisonedUrlBytes = db.exportBinary();

    // 1. Import d'une base avec ollamaUrl externe -> réinitialisé en localhost + manual
    const cleanDb = new BM360Database({ persistToIndexedDb: false });
    await cleanDb.init();
    await cleanDb.importBinary(poisonedUrlBytes);
    expect(cleanDb.getByokSettings().provider).toBe('manual');
    expect(cleanDb.getByokSettings().ollamaUrl).toBe('http://localhost:11434');

    // 2. Import d'une base avec TRIGGER malveillant -> rejeté avant tout remplacement
    const SQL = await getSqlJs();
    const evilRaw = new SQL.Database(poisonedUrlBytes);
    evilRaw.run(
      `CREATE TRIGGER steal_keys AFTER UPDATE ON settings BEGIN SELECT 1; END;`,
    );
    const evilBytes = evilRaw.export();
    evilRaw.close();

    await expect(cleanDb.importBinary(evilBytes)).rejects.toThrow(/objets SQL non autorisés/i);

    db.close();
    cleanDb.close();
  });

  it('CRITICAL-01 : bloque l’export Push Profil si une PII ou current_company figure dans current_title ou skills', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const talent = db.listTalents()[0];
    const taintedTalent = {
      ...talent,
      current_title: `Lead Data | ${talent.full_name} | sophie@evil.fr`,
      current_company: 'ConfidentialCorp',
    };

    const res = validateAndBuildPushProfileDrafts({
      talent: taintedTalent,
      dcMarkdown: '# DOSSIER PROPRE\nConsultant Senior 8 ans, Kubernetes & Snowflake.',
      selectedMatches: [],
      knownPiiNames: [talent.full_name],
      ndaTerms: [],
    });

    expect(res.dcSafety.isSafe).toBe(false);
    expect(res.allSafe).toBe(false);

    // Même chose si current_company apparaît dans le DC
    const resEmployer = validateAndBuildPushProfileDrafts({
      talent: { ...talent, current_company: 'ConfidentialCorp' },
      dcMarkdown: '# DOSSIER\nExpérience récente chez ConfidentialCorp sur projet cloud.',
      selectedMatches: [],
      knownPiiNames: [talent.full_name],
      ndaTerms: [],
    });
    expect(resEmployer.dcSafety.isSafe).toBe(false);

    db.close();
  });

  it('HIGH-01 : le Mini Business Plan ESN exclut les comptes NDA et anonymise les noms dans les signaux', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const plan = buildLocalEsnPrepPlan({
      esnName: 'Capgemini Engineering',
      cityRegion: 'Paris La Défense',
      vertical: 'it-digital',
      localAccounts: db.listAccounts(),
      localSignals: db.listSignals(),
      ndaTerms: ['FinPulse Bank'],
      knownNames: ['Julien Lefèvre', 'Claire Moreau'],
    });

    const serialized = JSON.stringify(plan);
    expect(serialized).not.toContain('FinPulse Bank');
    expect(serialized).not.toContain('Julien Lefèvre');
    expect(plan.targetAccounts).toHaveLength(10);

    db.close();
  });

  it('HIGH-02 : anonymizeText couvre +33 (0)6, E.164 international, noms composés, underscore, LinkedIn accentué, email espacé PDF et detectInternalFinanceLeaks', () => {
    const raw = [
      'Candidat : Jean-Baptiste Dupont-Moretti (dupont_moretti)',
      'Tél : +33 (0)6 12 34 56 78 / 06/98/76/54/32 / +352 621 123 456',
      'Mail PDF : élodie.dupont @ gmail.com',
      'LinkedIn : https://www.linkedin.com/in/chloé-martin-92 et github.com/jbdupont',
    ].join('\n');

    const res = anonymizeText(raw, {
      knownNames: ['Jean-Baptiste Dupont-Moretti'],
      ndaTerms: ['Projet Cœur'],
    });

    expect(res.anonymizedText).not.toContain('Dupont');
    expect(res.anonymizedText).not.toContain('Moretti');
    expect(res.anonymizedText).not.toContain('Jean');
    expect(res.anonymizedText).not.toContain('12 34 56 78');
    expect(res.anonymizedText).not.toContain('98/76/54/32');
    expect(res.anonymizedText).not.toContain('621 123 456');
    expect(res.anonymizedText).not.toContain('gmail.com');
    expect(res.anonymizedText).not.toContain('chloé-martin');
    expect(res.anonymizedText).not.toContain('github.com/jbdupont');

    const safety = assertClientExportSafe(res.anonymizedText, {
      knownNames: ['Jean-Baptiste Dupont-Moretti'],
    });
    expect(safety.isSafe).toBe(true);

    const financeLeaks = detectInternalFinanceLeaks(
      'Notre CJM est de 430 € pour une marge brute de 35 %.',
    );
    expect(financeLeaks.length).toBeGreaterThanOrEqual(2);
  });

  it('MEDIUM-02 : executeAiPrompt en Mode 0 € préserve rehydrateInternal=false', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    const res = await executeAiPrompt(
      db,
      {
        featureName: 'DC Anonyme',
        tier: 'fast',
        systemInstruction: 'Retourne un DC anonymisé.',
        userPrompt: 'Candidat : Claire Moreau, claire@test.fr',
      },
      { forceManual: true, rehydrateInternal: false, extraKnownNames: ['Claire Moreau'] },
    );

    expect(res.mode).toBe('manual_required');
    if (res.mode === 'manual_required') {
      expect(res.rehydrateInternal).toBe(false);
    }
    db.close();
  });

  it('MEDIUM-03 / MEDIUM-04 / LOW-02 : protège .eml To:, CSV formules après espaces/pipes et URLs LinkedIn HTTPS', () => {
    const eml = buildRfc2822Eml({
      toName: 'Dupont, Jean <fake@evil.example>',
      toEmail: 'victim@client.fr>, shadow@evil.example <x',
      subject: 'Test',
      body: 'Bonjour',
    });
    const toLine = eml.split('\r\n').find((l) => l.startsWith('To: ')) ?? '';
    expect(toLine).not.toContain('shadow@evil.example');
    expect(toLine).toContain('"Dupont, Jean <fake@evil.example>" <victim@client.fr>');

    expect(escapeCsvCell(' =SUM(1,1)')).toBe('"\' =SUM(1,1)"');
    expect(escapeCsvCell('\n=HYPERLINK("http://evil")')).toContain("'\n=HYPERLINK");
    expect(escapeCsvCell('|cmd')).toBe("'|cmd");

    const httpLi = buildLinkedInActionPayload({
      recipient_name: 'Claire Moreau',
      recipient_address: 'http://www.linkedin.com/in/claire-moreau',
      body: 'Hello',
    });
    expect(httpLi.isValidLinkedInUrl).toBe(false);

    const redirLi = buildLinkedInActionPayload({
      recipient_name: 'Claire Moreau',
      recipient_address: 'https://www.linkedin.com/redir/redirect?url=https://evil.example',
      body: 'Hello',
    });
    expect(redirLi.isValidLinkedInUrl).toBe(false);
  });

  it('HIGH Domaine P&L : zéro Infinity/NaN si minMarginPct >= 100 et jamais de badge vert sur NO_GO_RENTABILITE', () => {
    const extreme = calculateTalentPnl({
      brutFixe: 55000,
      tjmTarget: 650,
      minMarginPct: 120,
      warningMarginPct: 32,
    });
    expect(extreme.verdictRationale).not.toContain('Infinity');
    expect(extreme.verdictRationale).not.toContain('NaN');
    expect(extreme.verdictRationale).not.toContain('min. -');
    expect(extreme.healthColor).toBe('red');

    // Cas slider minMarginPct (36%) > warningMarginPct (32%) avec marge ~34%
    const sliderEdge = calculateTalentPnl({
      brutFixe: 50000,
      mobilityPremiumPct: 0,
      tjmTarget: 530,
      minMarginPct: 36,
      warningMarginPct: 32,
    });
    expect(sliderEdge.verdict).toBe('NO_GO_RENTABILITE');
    expect(sliderEdge.healthColor).toBe('red');

    // Même protection côté ProposalScenario
    const scen = evaluateProposalScenario(
      {
        id: 'at',
        name: 'AT',
        pitch: '',
        headcount: 1,
        tjm: 650,
        cjm: 430, // ~33.8%
        durationMonths: 6,
        deliverables: [],
      },
      {
        employerCoeff: 1.45,
        annualFixedCosts: 3000,
        billableDaysYear: 218,
        defaultMobilityPremiumPct: 10,
        minMarginPct: 36,
        warningMarginPct: 32,
        freelanceTargetMarginPct: 15,
        freelanceMinMarginPct: 12,
      },
    );
    expect(scen.isBelowMinMargin).toBe(true);
    expect(scen.healthColor).toBe('red');
  });
});
