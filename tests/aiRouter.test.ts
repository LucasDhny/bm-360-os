import { describe, expect, it, vi } from 'vitest';
import { BM360Database } from '../src/db/database';
import { seedDemoData } from '../src/db/seedDemo';
import {
  completeManualAiResponse,
  estimateCostEur,
  executeAiPrompt,
  extractJsonFromAiResponse,
} from '../src/services/aiRouter';
import { buildRadarPrompt, buildVoiceDebriefPrompt } from '../src/services/promptLibrary';

describe('AI Router BYOK — Anonymisation Pré-API Obligatoire, Mode 0 € & FinOps', () => {
  it('bascule automatiquement en Mode 0 € sans clé et produit un prompt strictement anonymisé', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await seedDemoData(db);
    await db.setNdaDictionary(['Projet Hélios', 'FinPulse Bank']);

    const spec = buildVoiceDebriefPrompt({
      vertical: 'it-digital',
      relatedAccountName: 'FinPulse Bank',
      recipientName: 'Claire Moreau',
      transcript:
        'RDV avec Claire Moreau (c.moreau@finpulse-demo.example, 06 11 22 33 44) pour Projet Hélios chez FinPulse Bank.',
      recentRejectionReasons: ['Ton trop commercial'],
    });

    const res = await executeAiPrompt(db, spec);
    expect(res.mode).toBe('manual_required');
    if (res.mode !== 'manual_required') return;

    // Zéro fuite PII / NDA dans le prompt copiable
    expect(res.fullAnonymizedPrompt).not.toContain('Claire Moreau');
    expect(res.fullAnonymizedPrompt).not.toContain('c.moreau@finpulse-demo.example');
    expect(res.fullAnonymizedPrompt).not.toContain('06 11 22 33 44');
    expect(res.fullAnonymizedPrompt).not.toContain('Projet Hélios');
    expect(res.fullAnonymizedPrompt).not.toContain('FinPulse Bank');
    // Injection du motif de refus
    expect(res.fullAnonymizedPrompt).toContain('Ton trop commercial');
    expect(res.anonymization.stats.totalMasked).toBeGreaterThanOrEqual(4);

    // Finalisation manuelle avec réinjection interne et coût 0 €
    const pastedJson = JSON.stringify({
      activity_summary: 'Échange validé avec [CANDIDAT_01] sur [CLIENT_CONFIDENTIEL_1].',
      followup_email: { subject: 'Suite RDV', body: 'Bonjour [CANDIDAT_01],' },
    });
    const completed = await completeManualAiResponse(db, res, pastedJson, true);
    expect(completed.estimatedCostEur).toBe(0);
    expect(completed.internalText).toContain('Projet Hélios');

    db.close();
  });

  it('anonymise systématiquement le payload AVANT fetch Gemini, active google_search et journalise le coût FinOps', async () => {
    const db = new BM360Database({ persistToIndexedDb: false });
    await db.init();
    await db.setNdaDictionary(['ClientSecretX']);
    await db.setByokSettings({
      ...db.getByokSettings(),
      provider: 'gemini',
      geminiApiKey: 'AIzaTestKey',
      fastModel: 'gemini-2.5-flash',
      enableSearchGrounding: true,
    });

    let capturedBody = '';
    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '```json\n{"account":{"name":"[CLIENT_CONFIDENTIEL_1]"},"signals":[]}\n```' }],
              },
              groundingMetadata: {
                groundingChunks: [{ web: { title: 'APEC', uri: 'https://apec.fr/offre' } }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 400 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const spec = buildRadarPrompt({
      vertical: 'it-digital',
      queryOrAccount: 'ClientSecretX — contact jean.secret@mail.fr 06 99 88 77 66',
      location: 'Paris',
    });

    const result = await executeAiPrompt(db, spec, {
      extraKnownNames: ['Jean Secret'],
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    // Vérifie que le corps réseau envoyé à Gemini ne contient AUCUNE donnée sensible
    expect(capturedBody).not.toContain('ClientSecretX');
    expect(capturedBody).not.toContain('jean.secret@mail.fr');
    expect(capturedBody).not.toContain('06 99 88 77 66');
    // Search Grounding bien activé
    expect(capturedBody).toContain('google_search');

    expect(result.mode).toBe('completed');
    if (result.mode !== 'completed') return;
    expect(result.groundingSources).toHaveLength(1);
    expect(result.estimatedCostEur).toBeGreaterThan(0);
    expect(result.internalText).toContain('ClientSecretX');

    const parsed = extractJsonFromAiResponse<{ account: { name: string } }>(result.internalText);
    expect(parsed.account.name).toBe('ClientSecretX');

    // Journalisé dans ai_usage_logs + compteur mensuel mis à jour
    expect(db.listAiUsageLogs().length).toBeGreaterThanOrEqual(1);
    expect(db.getMonthlyAiSpendEur()).toBeGreaterThan(0);
    expect(estimateCostEur('ollama', 'llama3', 'fast', 5000, 1000)).toBe(0);

    db.close();
  });
});
