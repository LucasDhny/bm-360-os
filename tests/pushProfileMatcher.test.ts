import { describe, expect, it } from 'vitest';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import {
  buildDefaultAnonymizedDc,
  matchTalentToProspects,
  sanitizeClientDeliverable,
  validateAndBuildPushProfileDrafts,
} from '../src/domain/pushProfileMatcher';

describe('Push Profil Matcher & Verrou Bloquant Anti-Fuite PII/NDA', () => {
  it('classe les meilleurs prospects locaux par score de matching compétences/signaux', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const talents = db.listTalents();
    const dataTalent = talents.find((t) => t.anonymized_code === 'TAL-2026-001')!;

    const matches = matchTalentToProspects({
      talent: dataTalent,
      accounts: db.listAccounts(),
      contacts: db.listContacts(),
      signals: db.listSignals(),
      opportunities: db.listOpportunities(),
      limit: 6,
    });

    expect(matches.length).toBeGreaterThanOrEqual(3);
    // FinPulse Bank (Snowflake / dbt / Python + offre 48j) doit arriver #1
    expect(matches[0].account.name).toBe('FinPulse Bank');
    expect(matches[0].matchScore).toBeGreaterThan(matches[matches.length - 1].matchScore);
    expect(matches[0].matchedSkills.length).toBeGreaterThanOrEqual(2);

    db.close();
  });

  it('bloque strictement tout Push Profil contenant une PII ou un terme NDA puis autorise après nettoyage', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);
    await db.setNdaDictionary(['Projet Confidentiel Orion']);

    const talent = db.listTalents().find((t) => t.anonymized_code === 'TAL-2026-001')!;
    const matches = matchTalentToProspects({
      talent,
      accounts: db.listAccounts(),
      contacts: db.listContacts(),
      signals: db.listSignals(),
      opportunities: db.listOpportunities(),
      limit: 2,
    });

    // 1. DC par défaut strictement anonymisé -> VERT
    const cleanDc = buildDefaultAnonymizedDc(talent, db.getNdaDictionary());
    const cleanCheck = validateAndBuildPushProfileDrafts({
      talent,
      dcMarkdown: cleanDc,
      selectedMatches: matches,
      knownPiiNames: db.getAllKnownPiiNames(),
      ndaTerms: db.getNdaDictionary(),
    });
    expect(cleanCheck.allSafe).toBe(true);
    expect(cleanCheck.drafts).toHaveLength(2);
    expect(cleanCheck.drafts[0].body).not.toContain(talent.full_name);

    // 2. Injection volontaire d'une fuite PII + NDA dans le DC -> BLOQUÉ
    const leakyDc = `${cleanDc}\nContact direct : ${talent.full_name} — ${talent.email} — ${talent.phone} — Projet Confidentiel Orion`;
    const blockedCheck = validateAndBuildPushProfileDrafts({
      talent,
      dcMarkdown: leakyDc,
      selectedMatches: matches,
      knownPiiNames: db.getAllKnownPiiNames(),
      ndaTerms: db.getNdaDictionary(),
    });
    expect(blockedCheck.allSafe).toBe(false);
    expect(blockedCheck.dcSafety.isSafe).toBe(false);
    expect(blockedCheck.dcSafety.violations.length).toBeGreaterThanOrEqual(4);

    // 3. Auto-nettoyage -> redevient VERT et prêt pour dépôt Sas 1-Clic
    const sanitized = sanitizeClientDeliverable(
      leakyDc,
      db.getAllKnownPiiNames(),
      db.getNdaDictionary(),
    );
    const reCheck = validateAndBuildPushProfileDrafts({
      talent,
      dcMarkdown: sanitized,
      selectedMatches: matches,
      knownPiiNames: db.getAllKnownPiiNames(),
      ndaTerms: db.getNdaDictionary(),
    });
    expect(reCheck.allSafe).toBe(true);

    db.close();
  });

  it('ne déclenche pas de faux positif sur "Bonjour Sophie," si candidat et destinataire partagent le même prénom', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const { id } = await db.createTalent({
      fullName: 'Sophie Lambert',
      currentTitle: 'Senior Data Engineer',
      skills: ['Python', 'Snowflake', 'dbt', 'Kubernetes'],
      location: 'Paris',
    });
    const sophieTalent = db.listTalents().find((t) => t.id === id)!;
    const matches = matchTalentToProspects({
      talent: sophieTalent,
      accounts: db.listAccounts(),
      contacts: db.listContacts(),
      signals: db.listSignals(),
      opportunities: db.listOpportunities(),
      limit: 5,
    });
    // Inclut CloudShield Cyber dont la contact est Sophie Garnier
    const cloudShieldMatch = matches.find((m) => m.account.name === 'CloudShield Cyber')!;
    expect(cloudShieldMatch.primaryContact?.full_name).toBe('Sophie Garnier');

    const cleanDc = buildDefaultAnonymizedDc(sophieTalent, []);
    const res = validateAndBuildPushProfileDrafts({
      talent: sophieTalent,
      dcMarkdown: cleanDc,
      selectedMatches: [cloudShieldMatch],
      knownPiiNames: db.getAllKnownPiiNames(),
      ndaTerms: [],
    });

    expect(res.allSafe).toBe(true);
    expect(res.drafts[0].body).toContain('Bonjour Sophie,');
    expect(res.drafts[0].body).not.toContain('Lambert');

    db.close();
  });
});
