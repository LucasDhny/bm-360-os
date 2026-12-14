import {
  DEFAULT_FINANCIAL_SETTINGS,
  type AccountRow,
  type FinancialSettings,
  type OpportunityRow,
  type SignalRow,
  type VerticalId,
} from '../db/types';
import { anonymizeText, assertClientExportSafe } from './anonymizer';
import { calculateTalentPnl, type MarginHealthColor, type TalentPnlResult } from './talentPnl';
import {
  estimateMarketCompensation,
  getVerticalCartridge,
  isIleDeFranceLocation,
} from './verticals';

export interface ProposalScenarioSpec {
  id: 'at' | 'binome' | 'value';
  name: string;
  pitch: string;
  headcount: number;
  tjm: number;
  cjm: number;
  durationMonths: number;
  deliverables: string[];
  sla?: string;
}

export interface EvaluatedProposalScenario extends ProposalScenarioSpec {
  billedDaysTotal: number;
  totalRevenueEur: number;
  totalCostEur: number;
  totalMarginEur: number;
  marginPct: number;
  healthColor: MarginHealthColor;
  isBelowMinMargin: boolean;
}

export interface ProposalBundle {
  opportunityTitle: string;
  accountName: string;
  version: string;
  cctpSummaryMd: string;
  scenarios: {
    at: ProposalScenarioSpec;
    binome: ProposalScenarioSpec;
    value: ProposalScenarioSpec;
  };
  recommendedScenario: string;
  coverEmailSubject: string;
  coverEmailBody: string;
}

export interface EsnTargetAccountItem {
  name: string;
  sector: string;
  openNeeds: string;
  attackAngle: string;
  source: 'base-locale' | 'benchmark-territorial';
}

export interface EsnSampleProfilePnl {
  title: string;
  brutFixe: number;
  tjmTarget: number;
  rationale: string;
  pnl: TalentPnlResult;
}

export interface EsnRampUpMonth {
  month: string;
  meetings: number;
  openNeeds: number;
  activePlacements: number;
  monthlyRevenueEur: number;
  monthlyMarginEur: number;
  cumulativeRevenueEur: number;
  cumulativeMarginEur: number;
}

export interface EsnPrepBusinessPlan {
  esnName: string;
  cityRegion: string;
  vertical: VerticalId;
  generatedAt: string;
  executiveSummaryMd: string;
  targetAccounts: EsnTargetAccountItem[];
  attackAngles: string[];
  sampleProfiles: EsnSampleProfilePnl[];
  rampUp6Months: EsnRampUpMonth[];
  total6mRevenueEur: number;
  total6mMarginEur: number;
}

const BILLED_DAYS_PER_MONTH = 18;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function safeFinite(value: unknown, fallback: number, min = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, num);
}

/**
 * Évalue de façon 100 % déterministe (0 token) la rentabilité d'un scénario commercial.
 */
export function evaluateProposalScenario(
  spec: ProposalScenarioSpec,
  defaults: FinancialSettings = DEFAULT_FINANCIAL_SETTINGS,
): EvaluatedProposalScenario {
  const safeHeadcount = Math.max(1, Math.round(safeFinite(spec.headcount, 1, 1)));
  const safeDuration = Math.max(1, Math.round(safeFinite(spec.durationMonths, 6, 1)));
  const safeTjm = safeFinite(spec.tjm, 0, 0);
  const safeCjm = safeFinite(spec.cjm, 0, 0);
  const safeMinMargin = Math.min(95, safeFinite(defaults.minMarginPct, 28, 0));
  const safeWarningMargin = Math.max(
    safeMinMargin,
    Math.min(99, safeFinite(defaults.warningMarginPct, 32, 0)),
  );

  const billedDaysTotal = safeHeadcount * safeDuration * BILLED_DAYS_PER_MONTH;
  const totalRevenueEur = Math.round(safeTjm * billedDaysTotal);
  const totalCostEur = Math.round(safeCjm * billedDaysTotal);
  const totalMarginEur = totalRevenueEur - totalCostEur;
  const marginPct = safeTjm > 0 ? round2(((safeTjm - safeCjm) / safeTjm) * 100) : -100;

  // Vérifie toujours le plancher rouge EN PREMIER
  const healthColor: MarginHealthColor =
    marginPct < safeMinMargin
      ? 'red'
      : marginPct >= safeWarningMargin
        ? 'green'
        : 'orange';

  return {
    ...spec,
    headcount: safeHeadcount,
    durationMonths: safeDuration,
    tjm: safeTjm,
    cjm: safeCjm,
    billedDaysTotal,
    totalRevenueEur,
    totalCostEur,
    totalMarginEur,
    marginPct,
    healthColor,
    isBelowMinMargin: marginPct < safeMinMargin,
  };
}

/**
 * Génère instantanément (0 token) 3 scénarios chiffrés et cohérents depuis une opportunité et un CCTP.
 */
export function buildDefaultThreeScenarios(params: {
  opportunity?: OpportunityRow | null;
  accountName: string;
  vertical: VerticalId;
  cctpText?: string;
  defaults?: FinancialSettings;
  ndaTerms?: string[];
  knownNames?: string[];
}): ProposalBundle {
  const defaults = params.defaults ?? DEFAULT_FINANCIAL_SETTINGS;
  const cartridge = getVerticalCartridge(params.vertical);
  const baseTjm = Math.max(450, Math.round(safeFinite(params.opportunity?.estimated_tjm, 680, 0)));
  const baseDuration = Math.max(3, Math.round(safeFinite(params.opportunity?.duration_months, 6, 1)));
  const targetCjm = Math.round(baseTjm * (1 - 0.34)); // ~34% de marge cible saine

  const oppTitle = params.opportunity?.title ?? `Renfort ${cartridge.shortName}`;
  const rawCctpPreview = params.cctpText?.trim()
    ? params.cctpText.trim().slice(0, 600)
    : `Périmètre ${oppTitle} chez ${params.accountName} sur ${baseDuration} mois.`;
  const cctpPreview =
    params.cctpText?.trim() && ((params.ndaTerms?.length ?? 0) > 0 || (params.knownNames?.length ?? 0) > 0)
      ? anonymizeText(rawCctpPreview, {
          ndaTerms: params.ndaTerms ?? [],
          knownNames: params.knownNames ?? [],
        }).anonymizedText
      : rawCctpPreview;

  const cctpSummaryMd = [
    `## Synthèse Exigences & Enjeux (${oppTitle})`,
    `- **Contexte analysé :** ${cctpPreview}`,
    `- **Risques majeurs identifiés :** dépendance à un profil unique, dérive de charge en phase de montée en compétence, sécurisation des jalons critiques.`,
    '',
    '## 5 Questions Clés à Poser au Décideur avant Chiffrage Définitif',
    '1. Quels livrables ou jalons sont non négociables sur les 90 premiers jours ?',
    '2. Quel niveau d’autonomie / d’encadrement existe côté équipe interne ?',
    '3. Quels outils / environnements d’accès nécessitent une habilitation préalable ?',
    '4. Souhaitez-vous une réversibilité documentée en fin de mission ?',
    '5. Quel mode de pilotage (comité bi-mensuel, KPIs qualité/vélocité) privilégiez-vous ?',
  ].join('\n');

  const at: ProposalScenarioSpec = {
    id: 'at',
    name: 'Tactique AT',
    pitch: 'Renfort immédiat d’un consultant senior intégré à votre équipe avec démarrage rapide.',
    headcount: 1,
    tjm: Math.round((baseTjm * 0.96) / 5) * 5,
    cjm: targetCjm,
    durationMonths: baseDuration,
    deliverables: [
      'Onboarding technique accéléré (S1)',
      'Compte-rendu d’avancement hebdomadaire',
      'Passation documentaire de fin de mission',
    ],
  };

  const binome: ProposalScenarioSpec = {
    id: 'binome',
    name: 'Optimisé Binôme',
    pitch:
      'Binôme Lead + Confirmé maximisant la vélocité tout en optimisant le TJM moyen et la continuité de service.',
    headcount: 2,
    tjm: baseTjm,
    cjm: Math.round(targetCjm * 0.95),
    durationMonths: baseDuration,
    deliverables: [
      'Architecture & revue qualité par le profil Lead',
      'Production continue sécurisée (zéro SPOF congés/aléas)',
      'Comité de pilotage mensuel KPIs & risques',
    ],
  };

  const value: ProposalScenarioSpec = {
    id: 'value',
    name: 'Valeur Workpackage / CDS avec SLA',
    pitch:
      'Engagement sur lots structurés avec pilotage forfaitisé, indicateurs SLA et transfert de compétences garanti.',
    headcount: 2,
    tjm: Math.round((baseTjm * 1.08) / 5) * 5,
    cjm: Math.round(targetCjm * 0.97),
    durationMonths: baseDuration,
    deliverables: [
      'Cadrage de lots & plan d’assurance qualité (PAQ)',
      'Suivi d’engagements SLA (délais, taux de défauts, réactivité)',
      'Dossier complet d’exploitation et transfert aux équipes internes',
    ],
    sla: 'SLA : Respect jalons ≥ 95 %, délai de remplacement garanti < 15 j ouvrés, revue qualité chaque sprint/lot.',
  };

  // Vérifie que le scénario recommandé respecte au moins le plancher
  const evalBinome = evaluateProposalScenario(binome, defaults);
  const recommendedScenario = evalBinome.isBelowMinMargin ? value.name : binome.name;
  const binomeTag =
    recommendedScenario === binome.name ? ' — scénario recommandé : continuité + vélocité' : ' — continuité + vélocité';
  const valueTag =
    recommendedScenario === value.name
      ? ' — scénario recommandé : engagements SLA & pilotage par livrables'
      : ' — engagements SLA & pilotage par livrables';

  return {
    opportunityTitle: oppTitle,
    accountName: params.accountName,
    version: 'V1',
    cctpSummaryMd,
    scenarios: { at, binome, value },
    recommendedScenario,
    coverEmailSubject: `Proposition d’accompagnement — ${oppTitle} (3 scénarios)`,
    coverEmailBody: [
      'Bonjour,',
      '',
      `Suite à l’analyse de votre besoin « ${oppTitle} », vous trouverez ci-joint notre proposition structurée en 3 scénarios progressifs :`,
      `1. ${at.name} (${at.tjm} €/j — démarrage immédiat)`,
      `2. ${binome.name} (${binome.tjm} €/j${binomeTag})`,
      `3. ${value.name} (${value.tjm} €/j${valueTag})`,
      '',
      'Je reste disponible pour vous présenter ces options et affiner ensemble les jalons lors d’un échange de 30 minutes.',
      '',
      'Bien cordialement,',
    ].join('\n'),
  };
}

/**
 * Calcule la simulation Ramp-Up CA & Marge Brute sur 6 mois (M1 -> M6) à partir des profils locomotives.
 */
export function computeEsnRampUp6Months(sampleProfiles: EsnSampleProfilePnl[]): {
  rampUp6Months: EsnRampUpMonth[];
  total6mRevenueEur: number;
  total6mMarginEur: number;
} {
  const validProfiles = sampleProfiles.length > 0 ? sampleProfiles : [];
  const avgTjm =
    validProfiles.length > 0
      ? Math.round(
          validProfiles.reduce((acc, p) => acc + safeFinite(p.tjmTarget, 0, 0), 0) /
            validProfiles.length,
        )
      : 680;
  const avgDailyMargin =
    validProfiles.length > 0
      ? Math.round(
          validProfiles.reduce(
            (acc, p) => acc + safeFinite(p.pnl.scenarios.target.dailyMarginEur, 0, -10_000),
            0,
          ) / validProfiles.length,
        )
      : 220;

  const schedule = [
    { month: 'M1', meetings: 10, openNeeds: 3, activePlacements: 0 },
    { month: 'M2', meetings: 14, openNeeds: 5, activePlacements: 1 },
    { month: 'M3', meetings: 16, openNeeds: 6, activePlacements: 2 },
    { month: 'M4', meetings: 16, openNeeds: 7, activePlacements: 4 },
    { month: 'M5', meetings: 18, openNeeds: 8, activePlacements: 5 },
    { month: 'M6', meetings: 18, openNeeds: 9, activePlacements: 6 },
  ];

  let cumRev = 0;
  let cumMargin = 0;
  const rampUp6Months: EsnRampUpMonth[] = schedule.map((row) => {
    const monthlyRevenueEur = row.activePlacements * avgTjm * BILLED_DAYS_PER_MONTH;
    const monthlyMarginEur = row.activePlacements * avgDailyMargin * BILLED_DAYS_PER_MONTH;
    cumRev += monthlyRevenueEur;
    cumMargin += monthlyMarginEur;
    return {
      ...row,
      monthlyRevenueEur,
      monthlyMarginEur,
      cumulativeRevenueEur: cumRev,
      cumulativeMarginEur: cumMargin,
    };
  });

  return {
    rampUp6Months,
    total6mRevenueEur: cumRev,
    total6mMarginEur: cumMargin,
  };
}

/**
 * Construit localement (0 token) un Mini Business Plan Territorial ESN complet :
 * 10 comptes locaux, 3 angles d'attaque, 2 profils évalués au Talent P&L et ramp-up 6 mois.
 * Sécurité RSSI : exclut automatiquement tout compte sous NDA et anonymise les PII dans les signaux
 * avant export d'un Business Plan d'entretien destiné à une ESN tierce.
 */
export function buildLocalEsnPrepPlan(params: {
  esnName: string;
  cityRegion: string;
  vertical: VerticalId;
  localAccounts: AccountRow[];
  localSignals: SignalRow[];
  defaults?: FinancialSettings;
  ndaTerms?: string[];
  knownNames?: string[];
}): EsnPrepBusinessPlan {
  const defaults = params.defaults ?? DEFAULT_FINANCIAL_SETTINGS;
  const cartridge = getVerticalCartridge(params.vertical);
  const cleanEsnName = params.esnName.trim() || 'ESN Cible';
  const cleanCityRegion = params.cityRegion.trim() || 'France';
  const regionZone = isIleDeFranceLocation(cleanCityRegion) ? 'IDF' : 'Regions';
  const ndaTerms = params.ndaTerms ?? [];
  const knownNames = params.knownNames ?? [];

  // 1. Mix des comptes locaux SQLite NON-NDA de la verticale + benchmarks territoriaux pour atteindre 10 comptes
  const verticalAccounts = params.localAccounts.filter((a) => {
    if (a.vertical !== params.vertical) return false;
    if (ndaTerms.length === 0) return true;
    const safety = assertClientExportSafe(`${a.name} ${a.sector ?? ''}`, { ndaTerms });
    return safety.isSafe;
  });

  const signalsByAcc = new Map<number, SignalRow[]>();
  for (const s of params.localSignals) {
    const arr = signalsByAcc.get(s.account_id) ?? [];
    arr.push(s);
    signalsByAcc.set(s.account_id, arr);
  }

  const targetAccounts: EsnTargetAccountItem[] = verticalAccounts.slice(0, 10).map((acc) => {
    const accSigs = signalsByAcc.get(acc.id) ?? [];
    return {
      name: acc.name,
      sector: acc.sector ?? cartridge.shortName,
      openNeeds:
        accSigs.length > 0
          ? accSigs
              .slice(0, 2)
              .map((s) => {
                const anonymized = anonymizeText(s.title, { knownNames, ndaTerms }).anonymizedText;
                const cleanTitle = anonymized.replace(/->/g, '→');
                const alreadyHasDays = /\(\d+\s*j/i.test(cleanTitle);
                return alreadyHasDays || s.days_open <= 0
                  ? cleanTitle
                  : `${cleanTitle} (${s.days_open} j)`;
              })
              .join(' · ')
          : `Renforts ${cartridge.jobFamilies[0].label} / ${cartridge.jobFamilies[1].label}`,
      attackAngle:
        acc.referencement_status === 'Rang 1'
          ? 'Foisonnement comptes actifs & proposition de Workpackage'
          : `Approche ${cartridge.decisionMakers[0]} via Push Profil anonymisé sur tension capacitaire`,
      source: 'base-locale',
    };
  });

  const territorialTemplates: Array<Omit<EsnTargetAccountItem, 'source'>> =
    params.vertical === 'it-digital'
      ? [
          {
            name: `Banque & Assurance Régionale (${cleanCityRegion})`,
            sector: 'Banque / Assurance',
            openNeeds: 'Data Engineers Snowflake/dbt, Conformité DORA & DevSecOps',
            attackAngle: 'Binôme Senior + Confirmé avec engagement de transfert',
          },
          {
            name: `Retail Omnicanal ETI (${cleanCityRegion})`,
            sector: 'Retail / E-Commerce',
            openNeeds: 'Squad Fullstack React/Node & modernisation API Cloud',
            attackAngle: 'Approche CTO/VP Eng sur accélération roadmap trimestrielle',
          },
          {
            name: `Opérateur Énergie & Utilities (${cleanCityRegion})`,
            sector: 'Énergie / Smart Grid',
            openNeeds: 'Architecte Cloud Azure/AWS, FinOps & Data Platform',
            attackAngle: 'Diagnostic FinOps + renfort SRE/Platform Engineering',
          },
          {
            name: `Acteur Santé / Mutuelle (${cleanCityRegion})`,
            sector: 'Santé / Protection Sociale',
            openNeeds: 'Cybersécurité IAM, SOC & migration SI legacy',
            attackAngle: 'Audit rapide NIS2 + lot de remédiation encadré',
          },
          {
            name: `Industriel 4.0 & Logistique (${cleanCityRegion})`,
            sector: 'Supply Chain / ERP',
            openNeeds: 'Migration SAP S/4HANA & intégration BI temps réel',
            attackAngle: 'Profils hybrides métier/tech en sous-traitance ou CDI pré-placé',
          },
          {
            name: `Scale-up SaaS B2B (${cleanCityRegion})`,
            sector: 'Éditeur Logiciel',
            openNeeds: 'SRE Kubernetes, Terraform & QA Automation',
            attackAngle: 'Push Profil ciblé sur postes ouverts > 30 jours',
          },
          {
            name: `Collectivité / Marché Public BOAMP (${cleanCityRegion})`,
            sector: 'Secteur Public',
            openNeeds: 'Refonte portails usagers & urbanisation SI',
            attackAngle: 'Veille BOAMP anticipée + réponse groupée Workpackage',
          },
          {
            name: `Groupe Transport & Mobilité (${cleanCityRegion})`,
            sector: 'Transport / Mobilité',
            openNeeds: 'Ingénieurs Data Streaming Kafka, Mobile & Cyber',
            attackAngle: 'Approche Direction Études sur pics projets saisonniers',
          },
          {
            name: `Groupe Agroalimentaire ETI (${cleanCityRegion})`,
            sector: 'Agro / Distribution',
            openNeeds: 'ERP, BI PowerBI/Snowflake & Pilotage PMO',
            attackAngle: 'Accompagnement de proximité & profils locaux pérennes',
          },
          {
            name: `Acteur Télécom / Médias (${cleanCityRegion})`,
            sector: 'Télécom & Digital',
            openNeeds: 'Cloud Native Go/Java & Product Ownership Agile',
            attackAngle: 'Séquence multicanale J0/J+4/J+10 sur nouveaux décideurs < 90j',
          },
        ]
      : [
          {
            name: `Donneur d’Ordres Aéronautique / Spatial (${cleanCityRegion})`,
            sector: 'Aéronautique & Défense',
            openNeeds: 'Calcul Structures Ansys, Embarqué DO-178C & Qualité EN9100',
            attackAngle: 'Workpackage Bureau d’Études avec jalons livrables',
          },
          {
            name: `Équipementier Mobilité / Ferroviaire (${cleanCityRegion})`,
            sector: 'Ferroviaire & Automobile',
            openNeeds: 'Systèmes Embarqués C/C++, AUTOSAR, Validation Bancs',
            attackAngle: 'Push Profil ciblé sur pénurie C/C++ critique > 45j',
          },
          {
            name: `Opérateur Énergie / Nucléaire (${cleanCityRegion})`,
            sector: 'Énergie & Nucléaire',
            openNeeds: 'Ingénieurs Procédés, Sûreté, Calcul Thermique & Qualité',
            attackAngle: 'Binôme Senior + Junior pour optimiser le TJM référencé',
          },
          {
            name: `Site Pharmaceutique / MedTech (${cleanCityRegion})`,
            sector: 'Pharma & Santé',
            openNeeds: 'Validation BPF/GMP, Qualification Équipements & Automatisme',
            attackAngle: 'Approche Responsable Qualité/Industrialisation sur audits',
          },
          {
            name: `Constructeur Machines Spéciales (${cleanCityRegion})`,
            sector: 'Industrie Manufacturière',
            openNeeds: 'Conception CAO CATIA/SolidWorks & Automatisme Siemens TIA Portal',
            attackAngle: 'Renfort pic de charge BE sans immobilisation interne',
          },
          {
            name: `Acteur Hydrogène / Décarbonation (${cleanCityRegion})`,
            sector: 'CleanTech / Industrie',
            openNeeds: 'Industrialisation nouvelles lignes, Méthodes & Supply Chain',
            attackAngle: 'Veille investissements Usine Nouvelle → approche Directeur Industriel',
          },
          {
            name: `Groupe BTP / Infrastructures (${cleanCityRegion})`,
            sector: 'Infrastructures & Génie Civil',
            openNeeds: 'Chef de Projet Travaux, BIM, Planification & Contrôle Coûts',
            attackAngle: 'Veille BOAMP + déploiement PMO terrain',
          },
          {
            name: `Électronique de Puissance & Défense (${cleanCityRegion})`,
            sector: 'Électronique / Hardware',
            openNeeds: 'FPGA/VHDL, Routage PCB Altium & Essais CEM',
            attackAngle: 'Chasse de profils rares + comparatif CDI vs Freelance sécurisé',
          },
          {
            name: `Site Chimie / Matériaux Avancés (${cleanCityRegion})`,
            sector: 'Chimie & Procédés',
            openNeeds: 'Ingénieur Process, HSE, Maintenance & Amélioration Continue',
            attackAngle: 'Approche direction d’usine sur arrêts techniques planifiés',
          },
          {
            name: `ETI Robotique & Intralogistique (${cleanCityRegion})`,
            sector: 'Robotique Industrielle',
            openNeeds: 'Automaticiens Fanuc/KUKA, Vision & Mise en service site',
            attackAngle: 'Séquence J0/J+4/J+10 ciblant Directeur BE / R&D',
          },
        ];

  for (const tpl of territorialTemplates) {
    if (targetAccounts.length >= 10) break;
    targetAccounts.push({ ...tpl, source: 'benchmark-territorial' });
  }

  // 2. 3 Angles d'attaque commerciaux
  const attackAngles =
    params.vertical === 'it-digital'
      ? [
          `Attaque « Tension Capacitaire > 30 j » : cibler les DSI/CTO de ${cleanCityRegion} ayant des postes Data/Cloud republiés via Push Profil anonymisé livré sous 48 h.`,
          `Montée en valeur « Binôme & Workpackage » : transformer les demandes d’AT classiques en binômes Senior+Confirmé pour protéger la marge (> 33 %) face aux grilles achats.`,
          `Anticipation 2–6 mois : détecter les nominations de CTO (< 90 j), levées de fonds et chantiers NIS2/DORA avant ouverture des appels d’offres concurrentiels.`,
        ]
      : [
          `Attaque « Pic de Charge Bureau d’Études » : capter les gains de programmes R&D et extensions d’usines en ${cleanCityRegion} avec des lots Workpackage CAO/Calcul/Embarqué.`,
          `Stratégie « Pénurie Critique + Arbitrage CDI/Freelance » : sécuriser la rentabilité (> 32 %) en réservant le recrutement sur profil aux stacks liquides et le freelance aux niches ponctuelles.`,
          `Proximité Territoriale & Référencement : binômer conquête ETI hors-grille (cycle court, forte marge) et foisonnement Grands Comptes déjà référencés chez ${cleanEsnName}.`,
        ];

  // 3. 2 Profils types évalués au Talent P&L (100 % déterministe via calculateTalentPnl)
  const family1 = cartridge.jobFamilies[1] ?? cartridge.jobFamilies[0]; // Data ou Calcul/Embarqué
  const family2 = cartridge.jobFamilies[2] ?? cartridge.jobFamilies[0]; // Cloud/DevOps ou Embarqué
  const band1 = estimateMarketCompensation(params.vertical, family1.id, 'Senior', regionZone);
  const band2 = estimateMarketCompensation(params.vertical, family2.id, 'Confirme', regionZone);

  const profile1Pnl = calculateTalentPnl(
    {
      brutFixe: band1.salaryMid,
      estVariable: 0,
      mobilityPremiumPct: defaults.defaultMobilityPremiumPct,
      tjmConservative: band1.tjmConservative,
      tjmTarget: band1.tjmTarget,
      tjmOptimistic: band1.tjmOptimistic,
      freelanceAltTjmCost: Math.round((band1.tjmTarget * 0.85) / 10) * 10,
      marketLiquidityScore: 78,
    },
    defaults,
  );

  const profile2Pnl = calculateTalentPnl(
    {
      brutFixe: band2.salaryMid,
      estVariable: 0,
      mobilityPremiumPct: defaults.defaultMobilityPremiumPct,
      tjmConservative: band2.tjmConservative,
      tjmTarget: band2.tjmTarget,
      tjmOptimistic: band2.tjmOptimistic,
      freelanceAltTjmCost: Math.round((band2.tjmTarget * 0.85) / 10) * 10,
      marketLiquidityScore: 72,
    },
    defaults,
  );

  const sampleProfiles: EsnSampleProfilePnl[] = [
    {
      title: `${family1.label} — Senior (${regionZone})`,
      brutFixe: band1.salaryMid,
      tjmTarget: band1.tjmTarget,
      rationale: `Profil locomotive à forte demande sur ${cleanCityRegion}, idéal en ouverture de compte ou chef de file binôme.`,
      pnl: profile1Pnl,
    },
    {
      title: `${family2.label} — Confirmé (${regionZone})`,
      brutFixe: band2.salaryMid,
      tjmTarget: band2.tjmTarget,
      rationale: `Profil à forte liquidité et temps de placement court, optimisant le ratio marge/intercontrat sur la zone ${cleanCityRegion}.`,
      pnl: profile2Pnl,
    },
  ];

  // 4. Simulation Ramp-Up 6 mois (M1 -> M6) indexée sur les TJM/CJM moyens calculés ci-dessus
  const { rampUp6Months, total6mRevenueEur, total6mMarginEur } =
    computeEsnRampUp6Months(sampleProfiles);

  const executiveSummaryMd = `Plan d’attaque territorial 180 jours préparé pour **${cleanEsnName}** sur la zone **${cleanCityRegion}** (verticale **${cartridge.name}**). Objectif à M+6 : **6 consultants en mission active**, générant **${total6mRevenueEur.toLocaleString('fr-FR')} € de CA cumulé** et **${total6mMarginEur.toLocaleString('fr-FR')} € de Marge Brute cumulée** en combinant conquête ETI hors-grille et foisonnement Grands Comptes.`;

  return {
    esnName: cleanEsnName,
    cityRegion: cleanCityRegion,
    vertical: params.vertical,
    generatedAt: new Date().toISOString().slice(0, 10),
    executiveSummaryMd,
    targetAccounts,
    attackAngles,
    sampleProfiles,
    rampUp6Months,
    total6mRevenueEur,
    total6mMarginEur,
  };
}
