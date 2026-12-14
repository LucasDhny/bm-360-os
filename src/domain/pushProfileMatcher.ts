import type {
  AccountRow,
  ContactRow,
  OpportunityRow,
  SignalRow,
  TalentRow,
} from '../db/types';
import {
  anonymizeText,
  assertClientExportSafe,
  type ExportSafetyReport,
} from './anonymizer';
import { formatPipelineStage } from './displayLabels';

export interface PushProfileProspectMatch {
  account: AccountRow;
  primaryContact: ContactRow | null;
  matchScore: number;
  matchedSkills: string[];
  matchedSignals: SignalRow[];
  matchedOpportunities: OpportunityRow[];
  reasons: string[];
}

export interface PushProfileEmailDraft {
  accountId: number;
  accountName: string;
  recipientName: string;
  recipientEmail: string;
  triggerContext: string;
  subject: string;
  body: string;
  attachmentsNote: string;
}

export interface PushProfileValidationResult {
  dcSafety: ExportSafetyReport;
  emailSafetyByAccountId: Record<number, ExportSafetyReport>;
  allSafe: boolean;
  drafts: PushProfileEmailDraft[];
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseJsonSkills(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Croise les compétences, la localisation et le titre d'un talent avec tous les
 * accounts, signals et opportunities locaux et classe les 5-10 meilleurs prospects (0 token).
 */
export function matchTalentToProspects(params: {
  talent: TalentRow;
  accounts: AccountRow[];
  contacts: ContactRow[];
  signals: SignalRow[];
  opportunities: OpportunityRow[];
  limit?: number;
}): PushProfileProspectMatch[] {
  const limit = params.limit ?? 10;
  const talentSkills = parseJsonSkills(params.talent.skills);
  const normSkills = talentSkills.map(normalize).filter((s) => s.length >= 2);
  const normTitle = normalize(params.talent.current_title);
  const normLocation = normalize(params.talent.location ?? '');
  const normMobility = normalize(params.talent.mobility ?? '');

  const contactsByAcc = new Map<number, ContactRow[]>();
  for (const c of params.contacts) {
    const list = contactsByAcc.get(c.account_id) ?? [];
    list.push(c);
    contactsByAcc.set(c.account_id, list);
  }

  const signalsByAcc = new Map<number, SignalRow[]>();
  for (const s of params.signals) {
    const list = signalsByAcc.get(s.account_id) ?? [];
    list.push(s);
    signalsByAcc.set(s.account_id, list);
  }

  const oppsByAcc = new Map<number, OpportunityRow[]>();
  for (const o of params.opportunities) {
    if (o.stage === 'Gagne' || o.stage === 'Perdu') continue;
    const list = oppsByAcc.get(o.account_id) ?? [];
    list.push(o);
    oppsByAcc.set(o.account_id, list);
  }

  const matches: PushProfileProspectMatch[] = [];

  for (const account of params.accounts) {
    if (account.pipeline_stage === 'Perdu') continue;

    const accSignals = signalsByAcc.get(account.id) ?? [];
    const accOpps = oppsByAcc.get(account.id) ?? [];
    const accContacts = contactsByAcc.get(account.id) ?? [];

    const matchedSkillsSet = new Set<string>();
    const matchedSignals: SignalRow[] = [];
    const matchedOpportunities: OpportunityRow[] = [];
    const reasons: string[] = [];

    let score = Math.round(account.opportunity_score * 0.2);

    // 1. Correspondance sur opportunités ouvertes
    for (const opp of accOpps) {
      const oppSkills = parseJsonSkills(opp.required_skills).map(normalize);
      const oppText = normalize(`${opp.title} ${oppSkills.join(' ')}`);
      const hits = talentSkills.filter((_sk, idx) => {
        const n = normSkills[idx];
        return n && (oppSkills.some((os) => os.includes(n) || n.includes(os)) || oppText.includes(n));
      });
      if (hits.length > 0) {
        hits.forEach((h) => matchedSkillsSet.add(h));
        matchedOpportunities.push(opp);
        score += Math.min(35, 16 + hits.length * 6);
        reasons.push(`Opportunité ouverte « ${opp.title} » (${hits.length} compétence(s) matchée(s))`);
      }
    }

    // 2. Correspondance sur signaux (offres >30j, BOAMP, besoins futurs inférés)
    for (const sig of accSignals) {
      const sigText = normalize(
        `${sig.title} ${sig.description ?? ''} ${sig.inferred_future_needs ?? ''}`,
      );
      const hits = talentSkills.filter((_sk, idx) => {
        const n = normSkills[idx];
        return n && sigText.includes(n);
      });
      const titleWordHit =
        normTitle
          .split(/\s+/)
          .filter((w) => w.length >= 5)
          .some((w) => sigText.includes(w));

      if (hits.length > 0 || titleWordHit) {
        hits.forEach((h) => matchedSkillsSet.add(h));
        matchedSignals.push(sig);
        const tensionBonus = sig.days_open >= 30 ? 12 : 4;
        score += Math.min(30, 10 + hits.length * 5 + tensionBonus);
        const cleanTitle = sig.title.replace(/->/g, '→');
        reasons.push(
          sig.days_open >= 30
            ? `Signal tendu (${sig.days_open} j) : ${cleanTitle}`
            : `Signal détecté : ${cleanTitle}`,
        );
      }
    }

    // 3. Correspondance dossier compte
    const dossierText = normalize(`${account.sector ?? ''} ${account.dossier_md ?? ''}`);
    const dossierHits = talentSkills.filter((_sk, idx) => {
      const n = normSkills[idx];
      return n && dossierText.includes(n);
    });
    if (dossierHits.length > 0) {
      dossierHits.forEach((h) => matchedSkillsSet.add(h));
      score += Math.min(15, dossierHits.length * 4);
    }

    // 4. Proximité géographique
    const accLoc = normalize(account.location ?? '');
    if (
      accLoc &&
      ((normLocation && (accLoc.includes(normLocation) || normLocation.includes(accLoc))) ||
        (normMobility && accLoc.split(/\s+/).some((tok) => tok.length >= 4 && normMobility.includes(tok))))
    ) {
      score += 12;
      reasons.push(`Proximité géographique (${account.location})`);
    }

    const primaryContact =
      accContacts.find((c) => Boolean(c.email)) ?? accContacts[0] ?? null;

    if (reasons.length === 0) {
      reasons.push(
        `Compte actif (${formatPipelineStage(account.pipeline_stage)}) — approche proactive`,
      );
    }

    matches.push({
      account,
      primaryContact,
      matchScore: Math.min(100, Math.max(5, score)),
      matchedSkills: Array.from(matchedSkillsSet),
      matchedSignals,
      matchedOpportunities,
      reasons: reasons.slice(0, 3),
    });
  }

  return matches
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, Math.max(1, limit));
}

/**
 * Construit un Dossier de Compétences (DC) 1 page strictement anonymisé par défaut
 * à partir d'un talent (0 token, zéro PII).
 */
export function buildDefaultAnonymizedDc(
  talent: TalentRow,
  ndaTerms: string[] = [],
): string {
  const skills = parseJsonSkills(talent.skills);
  const rawSummary = [
    `# DOSSIER DE COMPÉTENCES ANONYMISÉ — ${talent.anonymized_code}`,
    '',
    `**Profil :** ${talent.current_title}`,
    `**Expérience :** ${talent.years_experience} ans d'expérience`,
    `**Zone / Mobilité :** ${talent.mobility || talent.location || 'France'}`,
    `**Disponibilité :** ${talent.availability || 'À confirmer'}`,
    '',
    '## Compétences Clés',
    skills.length > 0 ? skills.map((s) => `- ${s}`).join('\n') : '- Expertise technique confirmée',
    '',
    '## Synthèse Parcours & Valeur Ajoutée',
    `- Consultant confirmé en poste depuis ${talent.tenure_months} mois dans son environnement actuel.`,
    `- Intervention opérationnelle rapide en assistance technique, binôme ou workpackage.`,
    `- Double exigence qualité / delivery, prêt pour un entretien technique sous 48 h.`,
  ].join('\n');

  // Passe systématique par l'anonymiseur (incluant employeur actuel si connu)
  const effectiveNda = Array.from(
    new Set([
      ...ndaTerms,
      ...(talent.current_company && talent.current_company.trim().length >= 3
        ? [talent.current_company.trim()]
        : []),
    ]),
  );
  const cleaned = anonymizeText(rawSummary, {
    knownNames: [talent.full_name],
    ndaTerms: effectiveNda,
  });
  return cleaned.anonymizedText;
}

/**
 * Nettoie automatiquement un texte de DC ou d'email de toute PII / NDA connue
 * avant re-validation par le verrou bloquant assertClientExportSafe.
 */
export function sanitizeClientDeliverable(
  text: string,
  knownNames: string[],
  ndaTerms: string[],
): string {
  return anonymizeText(text, { knownNames, ndaTerms }).anonymizedText;
}

/**
 * Génère les brouillons d'emails Push Profil personnalisés et exécute OBLIGATOIREMENT
 * le verrou anti-fuite assertClientExportSafe() sur l'INTÉGRALITÉ du DC imprimable
 * (en-tête, compétences, localisation, disponibilité, corps Markdown) et sur chaque email.
 * Si une seule violation subsiste, `allSafe` vaut `false` et l'appelant DOIT bloquer l'export.
 */
export function validateAndBuildPushProfileDrafts(params: {
  talent: TalentRow;
  dcMarkdown: string;
  selectedMatches: PushProfileProspectMatch[];
  knownPiiNames: string[];
  ndaTerms: string[];
}): PushProfileValidationResult {
  const guardNames = Array.from(
    new Set([params.talent.full_name, ...params.knownPiiNames].filter(Boolean)),
  );
  const effectiveNdaTerms = Array.from(
    new Set([
      ...params.ndaTerms,
      ...(params.talent.current_company && params.talent.current_company.trim().length >= 3
        ? [params.talent.current_company.trim()]
        : []),
    ]),
  );

  const allSkills = parseJsonSkills(params.talent.skills);
  // Contrôle l'ensemble des champs rendus dans AnonymizedDcPrintView.tsx (zéro bypass d'en-tête)
  const fullRenderedDcText = [
    params.talent.current_title,
    params.talent.mobility ?? '',
    params.talent.location ?? '',
    params.talent.availability ?? '',
    allSkills.join(' '),
    params.dcMarkdown,
  ].join('\n');

  const dcSafety = assertClientExportSafe(fullRenderedDcText, {
    knownNames: guardNames,
    ndaTerms: effectiveNdaTerms,
  });

  const skills = allSkills.slice(0, 5);
  const attachmentsNote = `Joindre le PDF : DC_${params.talent.anonymized_code}_Anonyme.pdf`;

  const drafts: PushProfileEmailDraft[] = [];
  const emailSafetyByAccountId: Record<number, ExportSafetyReport> = {};
  let allEmailsSafe = true;

  for (const match of params.selectedMatches) {
    const contactName = match.primaryContact?.full_name ?? `Direction ${match.account.name}`;
    const contactFirstName = contactName.split(/\s+/)[0] ?? 'Bonjour';
    const recipientEmail =
      match.primaryContact?.email ??
      `contact@${match.account.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.example`;

    const rawContextLine =
      match.matchedSignals[0]?.title ??
      match.matchedOpportunities[0]?.title ??
      `vos enjeux ${match.account.sector ?? 'techniques'}`;
    const contextLine = rawContextLine.replace(/->/g, '→');

    const matchedList =
      match.matchedSkills.length > 0 ? match.matchedSkills.join(', ') : skills.join(', ');

    const subject = `Profil ${params.talent.current_title} disponible (${params.talent.anonymized_code})`;
    const body = [
      `Bonjour ${contactFirstName},`,
      '',
      `Suite à votre contexte autour de « ${contextLine} », je vous partage en avant-première le profil anonymisé ${params.talent.anonymized_code} (${params.talent.years_experience} ans d'expérience, spécialisé ${matchedList || 'sur votre stack'}).`,
      '',
      `Points clés :`,
      `- Disponibilité : ${params.talent.availability ?? 'rapide'}`,
      `- Zone : ${params.talent.mobility || params.talent.location || match.account.location || 'France'}`,
      `- Dossier de compétences strictement anonymisé joint à cet email.`,
      '',
      `Souhaitez-vous que nous organisions un échange technique de 20 minutes cette semaine ?`,
      '',
      `Bien cordialement,`,
    ].join('\n');

    // Vérifie qu'aucune identité tiers/CANDIDAT (nom, email, tél, LinkedIn) ni terme NDA ne fuit dans l'email
    // en excluant uniquement la salutation destinataire « Bonjour <PrénomContact>, » (cas d'homonymie de prénom).
    const bodyWithoutRecipientGreeting = body.replace(
      new RegExp(`^Bonjour\\s+${contactFirstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\s*`),
      '',
    );
    const recipientNorm = contactName.trim().toLowerCase();
    const emailGuardNames = guardNames.filter((n) => n.trim().toLowerCase() !== recipientNorm);
    const emailSafety = assertClientExportSafe(`${subject}\n${bodyWithoutRecipientGreeting}`, {
      knownNames: emailGuardNames.length > 0 ? emailGuardNames : [params.talent.full_name],
      ndaTerms: effectiveNdaTerms,
    });
    emailSafetyByAccountId[match.account.id] = emailSafety;
    if (!emailSafety.isSafe) {
      allEmailsSafe = false;
    }

    drafts.push({
      accountId: match.account.id,
      accountName: match.account.name,
      recipientName: contactName,
      recipientEmail,
      triggerContext: `Push Profil ${params.talent.anonymized_code} (Score match ${match.matchScore}/100) — ${contextLine}`,
      subject,
      body,
      attachmentsNote,
    });
  }

  return {
    dcSafety,
    emailSafetyByAccountId,
    allSafe: dcSafety.isSafe && allEmailsSafe,
    drafts,
  };
}
