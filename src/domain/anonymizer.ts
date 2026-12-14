export type AnonymizationCategory =
  | 'name'
  | 'email'
  | 'phone'
  | 'linkedin'
  | 'address'
  | 'nda';

export interface AnonymizerOptions {
  /** Noms/prénoms connus (candidats ou contacts en base) à masquer prioritairement */
  knownNames?: string[];
  /** Termes sensibles sous NDA configurés dans Paramètres */
  ndaTerms?: string[];
}

export interface AnonymizationResult {
  anonymizedText: string;
  tokenMap: Record<string, string>;
  stats: {
    totalMasked: number;
    byCategory: Record<AnonymizationCategory, number>;
  };
}

export interface ExportSafetyViolation {
  category: AnonymizationCategory;
  match: string;
  reason: string;
}

export interface ExportSafetyReport {
  isSafe: boolean;
  violations: ExportSafetyViolation[];
}

// LinkedIn (y compris sous-domaines, slugs accentués Unicode, lnkd.in) + profils techniques nominatifs
const LINKEDIN_REGEX =
  /(?:(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/(?:in|pub|company)\/[\p{L}\p{N}\-_%/?=&#]+|(?:https?:\/\/)?lnkd\.in\/[A-Za-z0-9_-]+|(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com)\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?(?:\/[A-Za-z0-9._-]+)?|(?:https?:\/\/)?(?:www\.)?malt\.fr\/profile\/[\p{L}\p{N}\-_]+)/giu;

// Emails (supporte les accents locaux et les espaces accidentels autour de @ issus de l'extraction PDF)
const EMAIL_REGEX = /[\p{L}\p{N}._%+-]+\s?@\s?[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gu;

// Téléphones français (+33 (0)6..., 0033..., (06)..., 06/12/34/56/78, 06 123 456 78)
// et formats internationaux E.164 (+CC ...). Exclut les montants (55 000 €) et les années (2024-2026).
const PHONE_REGEX =
  /(?:(?:\+|00)[ \t]?[1-9]\d{0,2}(?:[ \t.\-]*\(0\))?(?:[ \t.\-()]*\d){7,13}|\(?0[1-9]\)?(?:(?:[ \t.\-]|\/(?!\s))+\d{2,3}){3,4}|\b0[1-9]\d{8}\b)/g;

// Adresses postales françaises : numéro + type de voie + libellé (+ code postal optionnel)
const ADDRESS_REGEX =
  /\b\d{1,4}(?:\s?(?:bis|ter|quater))?[,\s]+(?:rue|r\.|avenue|av\.?|boulevard|bd\.?|bvd\.?|impasse|all[eé]e|place|pl\.|chemin|route|cours|quai|passage|square|voie|faubourg|r[eé]sidence|lotissement|cit[eé]|villa|esplanade|promenade|sentier|lieu-dit)\s+[A-Za-zÀ-ÖØ-öø-ÿ0-9'’\-\s]{2,45}(?:[,\s]+\d{5}(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ'’\-]{2,30})?)?/gi;

const INTERNAL_FINANCE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'CJM / Coût journalier interne', regex: /\b(?:cjm|co[uû]t\s+journalier(?:\s+moyen)?)\b/gi },
  { label: 'Marge interne / plancher', regex: /\bmarge\s*(?:brute|nette|plancher|cible|esn|interne)\b/gi },
  { label: 'Salaire brut / Brut fixe', regex: /\b(?:brut\s+fixe|salaire\s+brut|r[eé]mun[eé]ration\s+brute)\b/gi },
  { label: 'Intercontrat interne', regex: /\bintercontrat\b/gi },
];

/**
 * Détecte toute mention de donnée financière interne confidentielle (CJM, marge brute,
 * salaire brut, intercontrat) dans un livrable destiné au client (Proposition PDF, email).
 */
export function detectInternalFinanceLeaks(clientText: string): string[] {
  const leaks: string[] = [];
  for (const { label, regex } of INTERNAL_FINANCE_PATTERNS) {
    const clone = new RegExp(regex.source, regex.flags);
    let m: RegExpExecArray | null;
    while ((m = clone.exec(clientText)) !== null) {
      leaks.push(`${label} (« ${m[0]} »)`);
    }
  }
  return Array.from(new Set(leaks));
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeForLookup(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Construit une regex insensible aux accents, ligatures et séparateurs composés (espace/tiret)
 * pour un terme donné. Retire `_` des bordures pour détecter `prenom_nom`.
 */
function buildAccentInsensitivePattern(term: string): string {
  const accentGroups: Record<string, string> = {
    a: '[aàâäáãå]',
    c: '[cç]',
    e: '[eéèêë]',
    i: '[iîïíì]',
    n: '[nñ]',
    o: '[oôöóòõ]',
    u: '[uùûüú]',
    y: '[yÿý]',
  };
  const base = normalizeForLookup(term);

  let pattern = '';
  let i = 0;
  while (i < base.length) {
    const pair = base.slice(i, i + 2);
    if (pair === 'oe') {
      pattern += '(?:[oôöóòõ][eéèêë]|œ)';
      i += 2;
      continue;
    }
    if (pair === 'ae') {
      pattern += '(?:[aàâäáãå][eéèêë]|æ)';
      i += 2;
      continue;
    }
    const ch = base[i];
    if (accentGroups[ch]) {
      pattern += accentGroups[ch];
    } else if (/[\s-]/.test(ch)) {
      pattern += '[\\s\\-]+';
      while (i + 1 < base.length && /[\s-]/.test(base[i + 1])) {
        i += 1;
      }
    } else {
      pattern += escapeRegex(ch);
    }
    i += 1;
  }
  return `(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9])${pattern}(?![A-Za-zÀ-ÖØ-öø-ÿ0-9])`;
}

function expandKnownNames(knownNames: string[]): Array<{ text: string; groupIndex: number; partSuffix: string }> {
  const entries: Array<{ text: string; groupIndex: number; partSuffix: string }> = [];
  const seen = new Set<string>();

  knownNames.forEach((rawName, index) => {
    const cleaned = rawName.trim();
    if (cleaned.length < 2) return;
    const groupIndex = index + 1;

    const addVariant = (variant: string, partSuffix: string) => {
      const key = normalizeForLookup(variant);
      if (variant.length < 3 || seen.has(key)) return;
      seen.add(key);
      entries.push({ text: variant, groupIndex, partSuffix });
    };

    // Nom complet tel quel
    addVariant(cleaned, '');

    // Parties séparées par espaces (prénom / nom) et forme inversée
    const spaceParts = cleaned.split(/\s+/).filter((p) => p.length >= 2);
    if (spaceParts.length >= 2) {
      addVariant([...spaceParts].reverse().join(' '), '_INV');
      if (spaceParts.length >= 3) {
        // Ex: "Jean De La Croix" -> "De La Croix Jean"
        addVariant(`${spaceParts.slice(1).join(' ')} ${spaceParts[0]}`, '_INV2');
      }
    }

    // Parties composées (tirets, apostrophes, espaces) : "Jean-Baptiste Dupont-Moretti" -> "Jean", "Baptiste", "Dupont", "Moretti"
    const atomicParts = cleaned.split(/[\s\-''’]+/).filter((p) => p.length >= 3);
    atomicParts.forEach((part, partIdx) => {
      addVariant(part, `_P${partIdx + 1}`);
    });
    spaceParts.forEach((part, partIdx) => {
      if (part.includes('-')) {
        addVariant(part, `_C${partIdx + 1}`);
      }
    });
  });

  // Plus longues variantes en premier pour éviter les remplacements partiels
  entries.sort((a, b) => b.text.length - a.text.length);
  return entries;
}

/**
 * Sas PII & NDA pré-API : masque localement toute donnée personnelle ou confidentielle
 * avant un appel API IA ou une copie en Mode 0 €.
 */
export function anonymizeText(
  input: string,
  options: AnonymizerOptions = {},
): AnonymizationResult {
  const tokenMap: Record<string, string> = {};
  const valueToToken = new Map<string, string>();
  const counters: Record<AnonymizationCategory, number> = {
    name: 0,
    email: 0,
    phone: 0,
    linkedin: 0,
    address: 0,
    nda: 0,
  };
  const byCategory: Record<AnonymizationCategory, number> = {
    name: 0,
    email: 0,
    phone: 0,
    linkedin: 0,
    address: 0,
    nda: 0,
  };

  let output = input;

  const registerToken = (
    category: AnonymizationCategory,
    matchedValue: string,
    customToken?: string,
  ): string => {
    const normalizedKey = `${category}::${matchedValue.toLowerCase()}`;
    const existing = valueToToken.get(normalizedKey);
    if (existing) {
      byCategory[category] += 1;
      return existing;
    }

    counters[category] += 1;
    let token: string;
    if (customToken) {
      token = customToken;
      if (tokenMap[token] && tokenMap[token].toLowerCase() !== matchedValue.toLowerCase()) {
        token = `${customToken.slice(0, -1)}_${counters[category]}]`;
      }
    } else {
      const prefixMap: Record<AnonymizationCategory, string> = {
        name: 'CANDIDAT',
        email: 'EMAIL',
        phone: 'TEL',
        linkedin: 'LINKEDIN',
        address: 'ADRESSE',
        nda: 'CLIENT_CONFIDENTIEL',
      };
      const num =
        category === 'name'
          ? String(counters[category]).padStart(2, '0')
          : String(counters[category]);
      token = `[${prefixMap[category]}_${num}]`;
    }

    tokenMap[token] = matchedValue;
    valueToToken.set(normalizedKey, token);
    byCategory[category] += 1;
    return token;
  };

  // 1. URLs LinkedIn (avant emails/noms car l'URL contient souvent le nom)
  output = output.replace(LINKEDIN_REGEX, (match) => registerToken('linkedin', match));

  // 2. Emails (avant noms car l'email contient souvent prenom.nom)
  output = output.replace(EMAIL_REGEX, (match) => registerToken('email', match));

  // 3. Téléphones FR / internationaux
  output = output.replace(PHONE_REGEX, (match) => registerToken('phone', match));

  // 4. Adresses postales françaises
  output = output.replace(ADDRESS_REGEX, (match) => registerToken('address', match.trim()));

  // 5. Dictionnaire NDA personnalisable (termes les plus longs d'abord)
  const ndaTerms = Array.from(
    new Set((options.ndaTerms ?? []).map((t) => t.trim()).filter((t) => t.length >= 2)),
  ).sort((a, b) => b.length - a.length);

  ndaTerms.forEach((term, idx) => {
    const regex = new RegExp(buildAccentInsensitivePattern(term), 'gi');
    output = output.replace(regex, (match) =>
      registerToken('nda', match, `[CLIENT_CONFIDENTIEL_${idx + 1}]`),
    );
  });

  // 6. Noms / Prénoms connus (candidats / contacts en base)
  const nameVariants = expandKnownNames(options.knownNames ?? []);
  for (const variant of nameVariants) {
    const regex = new RegExp(buildAccentInsensitivePattern(variant.text), 'gi');
    const padId = String(variant.groupIndex).padStart(2, '0');
    const customToken = `[CANDIDAT_${padId}${variant.partSuffix}]`;
    output = output.replace(regex, (match) => registerToken('name', match, customToken));
  }

  const totalMasked = Object.values(byCategory).reduce((acc, n) => acc + n, 0);
  return {
    anonymizedText: output,
    tokenMap,
    stats: {
      totalMasked,
      byCategory,
    },
  };
}

/**
 * Réinjecte localement les valeurs d'origine dans une réponse IA
 * UNIQUEMENT pour l'affichage interne à l'utilisateur.
 * Ne jamais appeler sur un DC anonymisé ou un livrable client Push Profil.
 */
export function rehydrateForInternalView(
  anonymizedResponse: string,
  tokenMap: Record<string, string>,
): string {
  let result = anonymizedResponse;
  // Remplacer les jetons les plus longs d'abord pour éviter toute collision de préfixe
  const tokens = Object.keys(tokenMap).sort((a, b) => b.length - a.length);
  for (const token of tokens) {
    result = result.split(token).join(tokenMap[token]);
  }
  return result;
}

/**
 * Verrou bloquant anti-fuite pour tout livrable client (DC anonymisé, Push Profil).
 * Retourne isSafe = false dès qu'un motif PII ou NDA subsiste dans le texte.
 */
export function assertClientExportSafe(
  clientDeliverableText: string,
  options: AnonymizerOptions = {},
): ExportSafetyReport {
  const violations: ExportSafetyViolation[] = [];

  const collectRegex = (
    regex: RegExp,
    category: AnonymizationCategory,
    reason: string,
  ) => {
    const clone = new RegExp(regex.source, regex.flags);
    let m: RegExpExecArray | null;
    while ((m = clone.exec(clientDeliverableText)) !== null) {
      violations.push({ category, match: m[0], reason });
    }
  };

  collectRegex(LINKEDIN_REGEX, 'linkedin', 'URL LinkedIn détectée dans le livrable client');
  collectRegex(EMAIL_REGEX, 'email', 'Adresse email détectée dans le livrable client');
  collectRegex(PHONE_REGEX, 'phone', 'Numéro de téléphone détecté dans le livrable client');
  collectRegex(ADDRESS_REGEX, 'address', 'Adresse postale détectée dans le livrable client');

  for (const term of options.ndaTerms ?? []) {
    const cleaned = term.trim();
    if (cleaned.length < 2) continue;
    const regex = new RegExp(buildAccentInsensitivePattern(cleaned), 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(clientDeliverableText)) !== null) {
      violations.push({
        category: 'nda',
        match: m[0],
        reason: `Terme confidentiel NDA (« ${cleaned} ») détecté dans le livrable client`,
      });
    }
  }

  const nameVariants = expandKnownNames(options.knownNames ?? []);
  const reportedMatches = new Set<string>();
  for (const variant of nameVariants) {
    const regex = new RegExp(buildAccentInsensitivePattern(variant.text), 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(clientDeliverableText)) !== null) {
      const key = m[0].toLowerCase();
      if (!reportedMatches.has(key)) {
        reportedMatches.add(key);
        violations.push({
          category: 'name',
          match: m[0],
          reason: 'Identité nominative du candidat/contact détectée dans le livrable anonymisé',
        });
      }
    }
  }

  return {
    isSafe: violations.length === 0,
    violations,
  };
}
