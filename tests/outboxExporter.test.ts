import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildEmlFilename,
  buildLinkedInActionPayload,
  buildRfc2822Eml,
  encodeMimeHeaderUtf8,
} from '../src/domain/outboxExporter';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';

describe('Outbox Exporter (.eml RFC-2822 & LinkedIn) — Garantie Zéro Envoi Autonome', () => {
  it('génère un fichier .eml RFC-2822 valide avec objet UTF-8 encodé, CRLF et rappel pièces jointes', () => {
    const eml = buildRfc2822Eml({
      toName: 'Claire Moreau',
      toEmail: 'c.moreau@finpulse-demo.example',
      subject: 'Profil Senior Data Engineer — Réf. TAL-2026-001 (été)',
      body: 'Bonjour Claire,\n\nVoici le dossier anonymisé.\nCordialement,',
      attachmentsNote: 'Joindre le PDF : DC_TAL-2026-001_Anonyme.pdf',
      date: new Date('2026-12-13T10:00:00Z'),
    });

    expect(eml).toContain('To: Claire Moreau <c.moreau@finpulse-demo.example>\r\n');
    expect(eml).toContain('Subject: =?UTF-8?B?');
    expect(eml).toContain('MIME-Version: 1.0\r\n');
    expect(eml).toContain('Content-Type: text/plain; charset="UTF-8"\r\n');
    expect(eml).toContain('X-Unsent: 1\r\n');
    expect(eml).toContain('DC_TAL-2026-001_Anonyme.pdf');
    expect(eml).toContain('Bonjour Claire,\r\n\r\nVoici le dossier anonymisé.');

    // Encodage ASCII direct non sur-encodé
    expect(encodeMimeHeaderUtf8('Simple ASCII Subject')).toBe('Simple ASCII Subject');
    // Encodage UTF-8 pour accents
    expect(encodeMimeHeaderUtf8('Échange Stratégique')).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
  });

  it('génère un nom de fichier .eml sûr et prépare les payloads LinkedIn avec fallback recherche', () => {
    expect(buildEmlFilename({ id: 7, recipient_name: 'Élodie Carpentier' })).toBe(
      'bm360-draft-7-elodie-carpentier.eml',
    );

    const direct = buildLinkedInActionPayload({
      recipient_name: 'Julien Lefèvre',
      recipient_address: 'https://www.linkedin.com/in/julien-lefevre-cto',
      body: '  Bonjour Julien !  ',
    });
    expect(direct.isValidLinkedInUrl).toBe(true);
    expect(direct.targetUrl).toBe('https://www.linkedin.com/in/julien-lefevre-cto');
    expect(direct.clipboardText).toBe('Bonjour Julien !');

    const fallback = buildLinkedInActionPayload({
      recipient_name: 'Claire Moreau',
      recipient_address: 'c.moreau@client.fr',
      body: 'Bonjour Claire',
    });
    expect(fallback.isValidLinkedInUrl).toBe(false);
    expect(fallback.targetUrl).toContain('linkedin.com/search/results/people/');
  });

  it('garantit techniquement l’absence totale de fonction d’envoi réseau/SMTP dans outboxExporter.ts', () => {
    const rawSource = readFileSync(
      resolve(process.cwd(), 'src/domain/outboxExporter.ts'),
      'utf-8',
    );
    const executableCode = rawSource
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(executableCode).not.toMatch(/\bfetch\s*\(/);
    expect(executableCode).not.toMatch(/XMLHttpRequest|WebSocket|sendBeacon/);
    expect(executableCode).not.toMatch(/nodemailer|smtp/i);
    expect(executableCode).not.toMatch(/mailto:/i);
  });

  it('journalise automatiquement dans activities lors de l’approbation et retient les 5 derniers motifs de refus', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);

    const pendingBefore = db.listOutboxQueue('PENDING_APPROVAL');
    expect(pendingBefore.length).toBe(3);

    const activitiesBefore = db.listActivities().length;
    await db.approveOutboxItem(pendingBefore[0].id, 'APPROVED_EXPORTED');
    expect(db.listActivities().length).toBe(activitiesBefore + 1);
    expect(db.listOutboxQueue('PENDING_APPROVAL').length).toBe(2);

    await db.rejectOutboxItem(pendingBefore[1].id, 'Ton trop commercial');
    await db.rejectOutboxItem(pendingBefore[2].id, 'Timing inadapté');

    const reasons = db.getRecentRejectionReasons(5);
    expect(reasons).toContain('Ton trop commercial');
    expect(reasons).toContain('Timing inadapté');

    db.close();
  });
});
