import { isLoopbackOllamaUrl, type BM360Database } from '../db/database';
import type { AiProvider, AiTier, ByokSettings } from '../db/types';
import {
  anonymizeText,
  rehydrateForInternalView,
  type AnonymizationCategory,
  type AnonymizationResult,
} from '../domain/anonymizer';
import type { StructuredPromptSpec } from './promptLibrary';

export interface AiExecutionOptions {
  /** Noms connus additionnels à masquer en plus de ceux présents en base */
  extraKnownNames?: string[];
  /** Force le Mode 0 € Manuel (copier-coller) même si une clé API est configurée */
  forceManual?: boolean;
  /**
   * Réinjecte les valeurs réelles pour affichage interne UNIQUEMENT (défaut true).
   * Passer à false pour les livrables clients anonymisés (DC, Push Profil).
   */
  rehydrateInternal?: boolean;
  /** Injection de fetch personnalisée pour tests unitaires */
  fetchImpl?: typeof fetch;
}

export interface ManualPromptPayload {
  mode: 'manual_required';
  featureName: string;
  tier: AiTier;
  rehydrateInternal: boolean;
  fullAnonymizedPrompt: string;
  systemInstruction: string;
  userPromptAnonymized: string;
  anonymization: AnonymizationResult;
}

export interface AiExecutionSuccess {
  mode: 'completed';
  provider: AiProvider;
  modelName: string;
  tier: AiTier;
  rawText: string;
  internalText: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostEur: number;
  piiItemsMasked: number;
  groundingSources: Array<{ title: string; uri: string }>;
}

export type AiExecutionResult = ManualPromptPayload | AiExecutionSuccess;

function redactSecrets(text: string, byok: ByokSettings): string {
  let out = text;
  const secrets = [byok.geminiApiKey.trim(), byok.openrouterApiKey.trim()].filter(
    (s) => s.length >= 6,
  );
  for (const secret of secrets) {
    out = out.split(secret).join('[REDACTED_API_KEY]');
  }
  return out.slice(0, 220);
}

// Barèmes indicatifs €/1M tokens (FinOps estimatif conservateur)
const MODEL_PRICING_EUR_PER_1M: Record<string, { in: number; out: number }> = {
  'gemini-2.5-flash': { in: 0.14, out: 0.56 },
  'gemini-2.5-flash-lite': { in: 0.07, out: 0.28 },
  'gemini-2.5-pro': { in: 1.15, out: 9.2 },
  'default-fast': { in: 0.2, out: 0.8 },
  'default-expert': { in: 2.5, out: 10.0 },
};

export function estimateCostEur(
  provider: AiProvider,
  modelName: string,
  tier: AiTier,
  inputTokens: number,
  outputTokens: number,
): number {
  if (provider === 'ollama' || provider === 'manual') return 0;
  const key =
    Object.keys(MODEL_PRICING_EUR_PER_1M).find((k) =>
      modelName.toLowerCase().includes(k.toLowerCase()),
    ) ?? (tier === 'expert' ? 'default-expert' : 'default-fast');
  const rates = MODEL_PRICING_EUR_PER_1M[key];
  const cost = (inputTokens / 1_000_000) * rates.in + (outputTokens / 1_000_000) * rates.out;
  return Math.round(cost * 100000) / 100000;
}

function estimateTokensFallback(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/**
 * Parseur JSON tolérant aux blocs Markdown ```json ... ``` ou prose autour du JSON.
 */
export function extractJsonFromAiResponse<T = unknown>(rawText: string): T {
  const trimmed = rawText.trim();

  // 1. Tentative directe
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // continue
  }

  // 2. Bloc ```json ... ``` ou ``` ... ```
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    try {
      return JSON.parse(fencedMatch[1].trim()) as T;
    } catch {
      // continue
    }
  }

  // 3. Premier objet {...} ou tableau [...] équilibré
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
    } catch {
      // continue
    }
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    try {
      return JSON.parse(trimmed.slice(firstBracket, lastBracket + 1)) as T;
    } catch {
      // continue
    }
  }

  throw new Error(
    'Impossible de parser un objet JSON valide dans la réponse IA. Vérifiez le format collé.',
  );
}

function resolveModelForTier(byok: ByokSettings, tier: 'fast' | 'expert' | 'search'): string {
  if (tier === 'expert') {
    return byok.expertModel.trim() || 'gemini-2.5-pro';
  }
  return byok.fastModel.trim() || 'gemini-2.5-flash';
}

function isProviderReady(byok: ByokSettings): boolean {
  if (byok.provider === 'gemini') return byok.geminiApiKey.trim().length > 0;
  if (byok.provider === 'openrouter') return byok.openrouterApiKey.trim().length > 0;
  if (byok.provider === 'ollama') return isLoopbackOllamaUrl(byok.ollamaUrl);
  return false;
}

/**
 * Routeur IA Multi-Fournisseurs BYOK + Bouclier Anonymiseur Pré-API obligatoire.
 *
 * Sécurité RSSI :
 * - EXÉCUTE SYSTÉMATIQUEMENT anonymizeText() sur le prompt utilisateur ET l'instruction système
 *   séparément (sans délimiteur fragile) AVANT tout appel fetch() ou affichage en Mode 0 €.
 * - Si aucune clé n'est configurée (ou forceManual = true), retourne `mode: 'manual_required'`
 *   pour ouvrir ManualPromptModal avec le prompt déjà anonymisé.
 */
export async function executeAiPrompt(
  db: BM360Database,
  spec: StructuredPromptSpec,
  options: AiExecutionOptions = {},
): Promise<AiExecutionResult> {
  const byok = db.getByokSettings();
  const ndaTerms = db.getNdaDictionary();
  const knownNames = Array.from(
    new Set([...db.getAllKnownPiiNames(), ...(options.extraKnownNames ?? [])]),
  );
  const rehydrateInternal = options.rehydrateInternal ?? true;

  // ÉTAPE OBLIGATOIRE : Anonymisation PII + NDA pré-API séparée (système & utilisateur)
  const sysAnon = anonymizeText(spec.systemInstruction, { knownNames, ndaTerms });
  const userAnon = anonymizeText(spec.userPrompt, { knownNames, ndaTerms });

  const mergedByCategory: Record<AnonymizationCategory, number> = {
    name: sysAnon.stats.byCategory.name + userAnon.stats.byCategory.name,
    email: sysAnon.stats.byCategory.email + userAnon.stats.byCategory.email,
    phone: sysAnon.stats.byCategory.phone + userAnon.stats.byCategory.phone,
    linkedin: sysAnon.stats.byCategory.linkedin + userAnon.stats.byCategory.linkedin,
    address: sysAnon.stats.byCategory.address + userAnon.stats.byCategory.address,
    nda: sysAnon.stats.byCategory.nda + userAnon.stats.byCategory.nda,
  };
  const anonymization: AnonymizationResult = {
    anonymizedText: userAnon.anonymizedText,
    tokenMap: { ...sysAnon.tokenMap, ...userAnon.tokenMap },
    stats: {
      totalMasked: sysAnon.stats.totalMasked + userAnon.stats.totalMasked,
      byCategory: mergedByCategory,
    },
  };

  const safeSystem = sysAnon.anonymizedText;
  const safeUser = userAnon.anonymizedText;
  const fullAnonymizedPrompt = `[INSTRUCTIONS SYSTÈME]\n${safeSystem}\n\n[DEMANDE]\n${safeUser}`;

  // Fallback Mode 0 € (aucune clé saisie ou demandé explicitement)
  if (options.forceManual || !isProviderReady(byok)) {
    return {
      mode: 'manual_required',
      featureName: spec.featureName,
      tier: 'manual',
      rehydrateInternal,
      fullAnonymizedPrompt,
      systemInstruction: safeSystem,
      userPromptAnonymized: safeUser,
      anonymization,
    };
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const modelName = resolveModelForTier(byok, spec.tier);

  let rawText = '';
  let inputTokens = estimateTokensFallback(fullAnonymizedPrompt);
  let outputTokens = 0;
  const groundingSources: Array<{ title: string; uri: string }> = [];

  if (byok.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName,
    )}:generateContent`;

    const requestBody: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: safeSystem }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: safeUser }],
        },
      ],
      generationConfig: {
        temperature: 0.25,
      },
    };

    if (spec.useSearchGrounding && byok.enableSearchGrounding) {
      requestBody.tools = [{ google_search: {} }];
    }

    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': byok.geminiApiKey.trim(),
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Erreur API Gemini (${response.status}) : ${redactSecrets(errText, byok)}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { title?: string; uri?: string } }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
      };
    };

    rawText =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';

    const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    for (const chunk of chunks) {
      if (chunk.web?.uri) {
        groundingSources.push({
          title: chunk.web.title ?? chunk.web.uri,
          uri: chunk.web.uri,
        });
      }
    }

    inputTokens = data.usageMetadata?.promptTokenCount ?? inputTokens;
    outputTokens = data.usageMetadata?.candidatesTokenCount ?? estimateTokensFallback(rawText);
  } else if (byok.provider === 'openrouter') {
    const effectiveModel =
      spec.useSearchGrounding && byok.enableSearchGrounding && !modelName.endsWith(':online')
        ? `${modelName}:online`
        : modelName;

    const response = await fetchFn('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${byok.openrouterApiKey.trim()}`,
        'X-Title': 'BM-360 OS Layer 2',
      },
      body: JSON.stringify({
        model: effectiveModel,
        temperature: 0.25,
        messages: [
          { role: 'system', content: safeSystem },
          { role: 'user', content: safeUser },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(
        `Erreur API OpenRouter (${response.status}) : ${redactSecrets(errText, byok)}`,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    rawText = data.choices?.[0]?.message?.content?.trim() ?? '';
    inputTokens = data.usage?.prompt_tokens ?? inputTokens;
    outputTokens = data.usage?.completion_tokens ?? estimateTokensFallback(rawText);
  } else if (byok.provider === 'ollama') {
    if (!isLoopbackOllamaUrl(byok.ollamaUrl)) {
      throw new Error(
        'Sécurité RSSI : Ollama doit pointer uniquement vers un hôte loopback (localhost / 127.0.0.1).',
      );
    }
    const baseUrl = byok.ollamaUrl.trim().replace(/\/+$/, '');
    const response = await fetchFn(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelName,
        stream: false,
        messages: [
          { role: 'system', content: safeSystem },
          { role: 'user', content: safeUser },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Erreur Ollama local (${response.status}) : ${redactSecrets(errText, byok)}`);
    }

    const data = (await response.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };

    rawText = data.message?.content?.trim() ?? '';
    inputTokens = data.prompt_eval_count ?? inputTokens;
    outputTokens = data.eval_count ?? estimateTokensFallback(rawText);
  }

  const costEur = estimateCostEur(byok.provider, modelName, spec.tier, inputTokens, outputTokens);

  await db.logAiUsage({
    featureName: spec.featureName,
    provider: byok.provider,
    modelName,
    tier: spec.tier,
    inputTokens,
    outputTokens,
    estimatedCostEur: costEur,
    piiItemsMasked: anonymization.stats.totalMasked,
  });

  const internalText = rehydrateInternal
    ? rehydrateForInternalView(rawText, anonymization.tokenMap)
    : rawText;

  return {
    mode: 'completed',
    provider: byok.provider,
    modelName,
    tier: spec.tier,
    rawText,
    internalText,
    inputTokens,
    outputTokens,
    estimatedCostEur: costEur,
    piiItemsMasked: anonymization.stats.totalMasked,
    groundingSources,
  };
}

/**
 * Finalise une réponse collée manuellement en Mode 0 € (journalisation FinOps à 0 € + réinjection interne).
 */
export async function completeManualAiResponse(
  db: BM360Database,
  manualPayload: ManualPromptPayload,
  pastedRawResponse: string,
  rehydrateInternal = true,
): Promise<AiExecutionSuccess> {
  const trimmed = pastedRawResponse.trim();
  const inputTokens = estimateTokensFallback(manualPayload.fullAnonymizedPrompt);
  const outputTokens = estimateTokensFallback(trimmed);

  await db.logAiUsage({
    featureName: `${manualPayload.featureName} (Mode 0 €)`,
    provider: 'manual',
    modelName: 'manual-copy-paste',
    tier: 'manual',
    inputTokens,
    outputTokens,
    estimatedCostEur: 0,
    piiItemsMasked: manualPayload.anonymization.stats.totalMasked,
  });

  return {
    mode: 'completed',
    provider: 'manual',
    modelName: 'manual-copy-paste',
    tier: 'manual',
    rawText: trimmed,
    internalText: rehydrateInternal
      ? rehydrateForInternalView(trimmed, manualPayload.anonymization.tokenMap)
      : trimmed,
    inputTokens,
    outputTokens,
    estimatedCostEur: 0,
    piiItemsMasked: manualPayload.anonymization.stats.totalMasked,
    groundingSources: [],
  };
}
