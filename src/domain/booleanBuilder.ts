import type { VerticalId } from '../db/types';

export interface BooleanQueryInput {
  vertical: VerticalId;
  roleTitles: string[];
  mustHaveSkills: string[];
  niceToHaveSkills?: string[];
  location?: string;
  excludeJuniorNoise?: boolean;
  excludeFreelance?: boolean;
  extraExclusions?: string[];
}

export interface GeneratedBooleanQueries {
  linkedin: string;
  googleXray: string;
  githubOrSpecialized: string;
  specializedLabel: string;
}

function cleanUnique(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function quoteTerm(term: string): string {
  const cleaned = term.replace(/"/g, '').trim();
  return /\s|[+/.-]/.test(cleaned) ? `"${cleaned}"` : cleaned;
}

function orGroup(terms: string[]): string {
  if (terms.length === 0) return '';
  if (terms.length === 1) return quoteTerm(terms[0]);
  return `(${terms.map(quoteTerm).join(' OR ')})`;
}

/**
 * Parse une saisie libre (virgules, retours à la ligne, points-virgules) en liste propre.
 */
export function parseTermsInput(raw: string): string[] {
  return cleanUnique(raw.split(/[,;\n]+/));
}

/**
 * Générateur 100 % déterministe (0 token) de 3 requêtes booléennes prêtes à copier :
 * 1) LinkedIn (Recruiter / Search)
 * 2) Google X-Ray LinkedIn
 * 3) GitHub (IT/Digital) ou Google X-Ray CV/Ingénierie (Ingénierie Industrielle)
 */
export function buildBooleanQueries(input: BooleanQueryInput): GeneratedBooleanQueries {
  const titles = cleanUnique(input.roleTitles);
  const mustSkills = cleanUnique(input.mustHaveSkills);
  const niceSkills = cleanUnique(input.niceToHaveSkills ?? []);
  const locations = parseTermsInput(input.location ?? '');

  const exclusions: string[] = [];
  if (input.excludeJuniorNoise !== false) {
    exclusions.push('stagiaire', 'alternant', 'stage', 'recruteur', 'talent acquisition');
  }
  if (input.excludeFreelance) {
    exclusions.push('freelance', 'indépendant');
  }
  for (const ex of cleanUnique(input.extraExclusions ?? [])) {
    exclusions.push(ex);
  }
  const uniqueExclusions = cleanUnique(exclusions);

  // 1. LinkedIn Boolean
  const liParts: string[] = [];
  if (titles.length > 0) liParts.push(orGroup(titles));
  if (mustSkills.length > 0) {
    liParts.push(mustSkills.map(quoteTerm).join(' AND '));
  }
  if (niceSkills.length > 0) {
    liParts.push(orGroup(niceSkills));
  }
  if (locations.length > 0) {
    liParts.push(orGroup(locations));
  }
  let linkedin = liParts.join(' AND ');
  if (uniqueExclusions.length > 0 && linkedin) {
    linkedin += ` NOT ${orGroup(uniqueExclusions)}`;
  }

  // 2. Google X-Ray LinkedIn
  const xrayParts: string[] = ['site:fr.linkedin.com/in/'];
  if (titles.length > 0) xrayParts.push(orGroup(titles));
  if (mustSkills.length > 0) xrayParts.push(mustSkills.map(quoteTerm).join(' '));
  if (niceSkills.length > 0) xrayParts.push(orGroup(niceSkills));
  if (locations.length > 0) xrayParts.push(orGroup(locations));
  xrayParts.push('-intitle:profiles', '-inurl:dir');
  for (const ex of uniqueExclusions.slice(0, 5)) {
    xrayParts.push(`-${quoteTerm(ex)}`);
  }
  const googleXray = xrayParts.join(' ');

  // 3. GitHub (IT) ou X-Ray Ingénierie (CV/PDF/Apec/Viadeo)
  if (input.vertical === 'it-digital') {
    const ghParts: string[] = ['type:user'];
    if (locations.length > 0) {
      ghParts.push(`location:${quoteTerm(locations[0])}`);
    }
    const primaryLang = mustSkills.find((s) =>
      /^(python|typescript|javascript|java|go|rust|c\+\+|c#|php|ruby|scala|kotlin)$/i.test(s),
    );
    if (primaryLang) {
      ghParts.push(`language:${primaryLang.toLowerCase()}`);
    }
    const keywords = cleanUnique([...mustSkills, ...niceSkills]).slice(0, 5);
    if (keywords.length > 0) {
      ghParts.push(orGroup(keywords));
    }
    return {
      linkedin: linkedin || 'Renseignez au moins un titre ou une compétence.',
      googleXray,
      githubOrSpecialized: ghParts.join(' '),
      specializedLabel: 'GitHub People Search',
    };
  }

  // Ingénierie Industrielle : Google X-Ray CV/PDF techniques & réseaux ingénieurs
  const indusParts: string[] = [
    '(filetype:pdf OR site:viadeo.journaldunet.com/p/ OR site:fr.linkedin.com/in/)',
    '(CV OR "Curriculum Vitae" OR "Ingénieur")',
  ];
  if (titles.length > 0) indusParts.push(orGroup(titles));
  if (mustSkills.length > 0) indusParts.push(mustSkills.map(quoteTerm).join(' '));
  if (locations.length > 0) indusParts.push(orGroup(locations));
  for (const ex of uniqueExclusions.slice(0, 4)) {
    indusParts.push(`-${quoteTerm(ex)}`);
  }

  return {
    linkedin: linkedin || 'Renseignez au moins un titre ou une compétence.',
    googleXray,
    githubOrSpecialized: indusParts.join(' '),
    specializedLabel: 'Google X-Ray CV / Ingénierie',
  };
}
