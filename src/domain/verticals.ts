import type { VerticalId } from '../db/types';

export type SeniorityLevel = 'Junior' | 'Confirme' | 'Senior' | 'Lead';
export type RegionZone = 'IDF' | 'Regions';

export interface CompensationBand {
  salaryLow: number;
  salaryMid: number;
  salaryHigh: number;
  tjmConservative: number;
  tjmTarget: number;
  tjmOptimistic: number;
}

export interface JobFamilyGrid {
  id: string;
  label: string;
  keywords: string[];
  bands: Record<SeniorityLevel, CompensationBand>;
}

export interface FutureNeedInferenceRule {
  trigger: string;
  triggerKeywords: string[];
  inferredNeeds: string[];
  horizonMonths: string;
  rationale: string;
}

export interface VerticalCartridge {
  id: VerticalId;
  name: string;
  shortName: string;
  accentColor: 'indigo' | 'amber';
  regionalDiscountPct: number;
  decisionMakers: string[];
  priorityRadarSources: string[];
  jobFamilies: JobFamilyGrid[];
  inferenceRules: FutureNeedInferenceRule[];
}

export const VERTICAL_CARTRIDGES: Record<VerticalId, VerticalCartridge> = {
  'it-digital': {
    id: 'it-digital',
    name: 'IT / Digital / Data / Cloud',
    shortName: 'IT & Digital',
    accentColor: 'indigo',
    regionalDiscountPct: 12,
    decisionMakers: [
      'DSI',
      'CTO',
      'VP Engineering',
      'Head of Data',
      'Head of Cloud / Cyber',
      'Responsable Études',
      'Achats IT',
    ],
    priorityRadarSources: [
      'Pages carrières',
      'Welcome to the Jungle',
      'APEC',
      'HelloWork',
      'Free-Work',
      'BOAMP',
      'Presse Tech',
    ],
    jobFamilies: [
      {
        id: 'dev-fullstack',
        label: 'Dev Fullstack / Backend',
        keywords: ['react', 'typescript', 'node', 'java', 'spring', 'python', 'dotnet', 'go', 'fullstack', 'backend'],
        bands: {
          Junior: { salaryLow: 38000, salaryMid: 42000, salaryHigh: 45000, tjmConservative: 430, tjmTarget: 470, tjmOptimistic: 510 },
          Confirme: { salaryLow: 46000, salaryMid: 52000, salaryHigh: 56000, tjmConservative: 520, tjmTarget: 570, tjmOptimistic: 620 },
          Senior: { salaryLow: 58000, salaryMid: 65000, salaryHigh: 72000, tjmConservative: 620, tjmTarget: 680, tjmOptimistic: 750 },
          Lead: { salaryLow: 70000, salaryMid: 78000, salaryHigh: 88000, tjmConservative: 720, tjmTarget: 800, tjmOptimistic: 900 },
        },
      },
      {
        id: 'data-ai',
        label: 'Data Engineer / Scientist',
        keywords: ['data', 'spark', 'dbt', 'snowflake', 'bigquery', 'airflow', 'databricks', 'python', 'ml', 'ia'],
        bands: {
          Junior: { salaryLow: 42000, salaryMid: 45000, salaryHigh: 49000, tjmConservative: 470, tjmTarget: 510, tjmOptimistic: 560 },
          Confirme: { salaryLow: 50000, salaryMid: 56000, salaryHigh: 62000, tjmConservative: 570, tjmTarget: 630, tjmOptimistic: 690 },
          Senior: { salaryLow: 62000, salaryMid: 70000, salaryHigh: 78000, tjmConservative: 680, tjmTarget: 750, tjmOptimistic: 830 },
          Lead: { salaryLow: 75000, salaryMid: 84000, salaryHigh: 95000, tjmConservative: 780, tjmTarget: 860, tjmOptimistic: 960 },
        },
      },
      {
        id: 'cloud-devops',
        label: 'Cloud / DevOps / SRE',
        keywords: ['aws', 'azure', 'gcp', 'kubernetes', 'terraform', 'devops', 'sre', 'docker', 'ci/cd', 'finops'],
        bands: {
          Junior: { salaryLow: 42000, salaryMid: 46000, salaryHigh: 50000, tjmConservative: 480, tjmTarget: 530, tjmOptimistic: 580 },
          Confirme: { salaryLow: 52000, salaryMid: 58000, salaryHigh: 64000, tjmConservative: 590, tjmTarget: 650, tjmOptimistic: 710 },
          Senior: { salaryLow: 64000, salaryMid: 72000, salaryHigh: 80000, tjmConservative: 690, tjmTarget: 760, tjmOptimistic: 840 },
          Lead: { salaryLow: 76000, salaryMid: 85000, salaryHigh: 96000, tjmConservative: 800, tjmTarget: 890, tjmOptimistic: 980 },
        },
      },
      {
        id: 'architecte',
        label: 'Architecte Solutions / Cloud',
        keywords: ['architecte', 'architecture', 'togaf', 'microservices', 'cloud', 'urbanisation'],
        bands: {
          Junior: { salaryLow: 50000, salaryMid: 55000, salaryHigh: 60000, tjmConservative: 560, tjmTarget: 620, tjmOptimistic: 680 },
          Confirme: { salaryLow: 62000, salaryMid: 68000, salaryHigh: 74000, tjmConservative: 680, tjmTarget: 750, tjmOptimistic: 820 },
          Senior: { salaryLow: 72000, salaryMid: 80000, salaryHigh: 88000, tjmConservative: 780, tjmTarget: 860, tjmOptimistic: 950 },
          Lead: { salaryLow: 85000, salaryMid: 95000, salaryHigh: 110000, tjmConservative: 900, tjmTarget: 1000, tjmOptimistic: 1150 },
        },
      },
      {
        id: 'cyber',
        label: 'Cybersécurité',
        keywords: ['cyber', 'soc', 'siem', 'pentest', 'iso 27001', 'devsecops', 'rssi', 'iam'],
        bands: {
          Junior: { salaryLow: 43000, salaryMid: 47000, salaryHigh: 52000, tjmConservative: 500, tjmTarget: 550, tjmOptimistic: 600 },
          Confirme: { salaryLow: 54000, salaryMid: 60000, salaryHigh: 66000, tjmConservative: 620, tjmTarget: 680, tjmOptimistic: 750 },
          Senior: { salaryLow: 66000, salaryMid: 75000, salaryHigh: 84000, tjmConservative: 730, tjmTarget: 820, tjmOptimistic: 920 },
          Lead: { salaryLow: 80000, salaryMid: 90000, salaryHigh: 105000, tjmConservative: 860, tjmTarget: 960, tjmOptimistic: 1100 },
        },
      },
      {
        id: 'sap-erp',
        label: 'SAP / ERP',
        keywords: ['sap', 's/4hana', 'abap', 'fi/co', 'mm/sd', 'erp', 'salesforce', 'dynamics'],
        bands: {
          Junior: { salaryLow: 40000, salaryMid: 44000, salaryHigh: 48000, tjmConservative: 470, tjmTarget: 520, tjmOptimistic: 570 },
          Confirme: { salaryLow: 52000, salaryMid: 58000, salaryHigh: 65000, tjmConservative: 600, tjmTarget: 670, tjmOptimistic: 740 },
          Senior: { salaryLow: 65000, salaryMid: 74000, salaryHigh: 82000, tjmConservative: 740, tjmTarget: 830, tjmOptimistic: 930 },
          Lead: { salaryLow: 78000, salaryMid: 88000, salaryHigh: 100000, tjmConservative: 860, tjmTarget: 970, tjmOptimistic: 1100 },
        },
      },
      {
        id: 'pm-po',
        label: 'PM / PO / Agile Delivery',
        keywords: ['product owner', 'product manager', 'scrum', 'chef de projet', 'agile', 'pmo'],
        bands: {
          Junior: { salaryLow: 40000, salaryMid: 44000, salaryHigh: 48000, tjmConservative: 450, tjmTarget: 500, tjmOptimistic: 550 },
          Confirme: { salaryLow: 50000, salaryMid: 55000, salaryHigh: 61000, tjmConservative: 560, tjmTarget: 620, tjmOptimistic: 680 },
          Senior: { salaryLow: 60000, salaryMid: 68000, salaryHigh: 76000, tjmConservative: 660, tjmTarget: 730, tjmOptimistic: 810 },
          Lead: { salaryLow: 72000, salaryMid: 80000, salaryHigh: 90000, tjmConservative: 760, tjmTarget: 840, tjmOptimistic: 940 },
        },
      },
    ],
    inferenceRules: [
      {
        trigger: 'Recrutement Lead Architect Cloud / Data',
        triggerKeywords: ['architect', 'cloud', 'head of data', 'vp data', 'plateforme data'],
        inferredNeeds: ['Data Engineers', 'DevOps / SRE', 'FinOps', 'Analytics Engineers'],
        horizonMonths: '2-4 mois',
        rationale: "Un architecte définit la cible puis lance les chantiers d'implémentation en renfort externe.",
      },
      {
        trigger: 'Refonte SI / Levée de fonds',
        triggerKeywords: ['levée', 'série a', 'série b', 'refonte si', 'migration s/4hana', 'modernisation'],
        inferredNeeds: ['Squad Dev Fullstack', 'QA Automation', 'Product Owner', 'Tech Lead'],
        horizonMonths: '2-6 mois',
        rationale: "L'accélération roadmap impose un delivery immédiat avant la montée en charge des recrutements internes.",
      },
      {
        trigger: 'Audit Sécurité / NIS2 / DORA',
        triggerKeywords: ['nis2', 'dora', 'iso 27001', 'cyber', 'rssi', 'soc'],
        inferredNeeds: ['Ingénieurs IAM / DevSecOps', 'Analystes SOC', 'Consultants GRC'],
        horizonMonths: '3-6 mois',
        rationale: 'Les mises en conformité réglementaires déclenchent des lots de remédiation techniques sous délai contraint.',
      },
    ],
  },

  'ingenierie-industrie': {
    id: 'ingenierie-industrie',
    name: 'Ingénierie Industrielle',
    shortName: 'Ingénierie Ind.',
    accentColor: 'amber',
    regionalDiscountPct: 10,
    decisionMakers: [
      'Directeur BE',
      'Directeur R&D',
      'Directeur Industriel',
      'Responsable Qualité / Supply',
      'Achats Techniques',
    ],
    priorityRadarSources: [
      'Pages carrières',
      'APEC',
      'HelloWork',
      'Indeed',
      'Cadremploi',
      'BOAMP',
      'Usine Nouvelle',
    ],
    jobFamilies: [
      {
        id: 'mecanique-cao',
        label: 'Ingénieur Mécanique / CAO',
        keywords: ['catia', 'solidworks', 'creo', 'nx', 'mécanique', 'cao', 'conception', 'bureau études'],
        bands: {
          Junior: { salaryLow: 36000, salaryMid: 39000, salaryHigh: 42000, tjmConservative: 410, tjmTarget: 450, tjmOptimistic: 490 },
          Confirme: { salaryLow: 43000, salaryMid: 48000, salaryHigh: 52000, tjmConservative: 490, tjmTarget: 540, tjmOptimistic: 590 },
          Senior: { salaryLow: 52000, salaryMid: 58000, salaryHigh: 64000, tjmConservative: 580, tjmTarget: 640, tjmOptimistic: 700 },
          Lead: { salaryLow: 62000, salaryMid: 70000, salaryHigh: 78000, tjmConservative: 670, tjmTarget: 740, tjmOptimistic: 820 },
        },
      },
      {
        id: 'calcul-simulation',
        label: 'Calcul / Simulation (FEA/CFD)',
        keywords: ['ansys', 'abaqus', 'nastran', 'calcul', 'simulation', 'éléments finis', 'thermique', 'cfd'],
        bands: {
          Junior: { salaryLow: 38000, salaryMid: 41000, salaryHigh: 45000, tjmConservative: 440, tjmTarget: 480, tjmOptimistic: 530 },
          Confirme: { salaryLow: 46000, salaryMid: 51000, salaryHigh: 56000, tjmConservative: 530, tjmTarget: 580, tjmOptimistic: 640 },
          Senior: { salaryLow: 56000, salaryMid: 63000, salaryHigh: 70000, tjmConservative: 620, tjmTarget: 690, tjmOptimistic: 760 },
          Lead: { salaryLow: 66000, salaryMid: 74000, salaryHigh: 84000, tjmConservative: 720, tjmTarget: 800, tjmOptimistic: 890 },
        },
      },
      {
        id: 'systemes-embarques',
        label: 'Systèmes Embarqués',
        keywords: ['c/c++', 'embarqué', 'rtos', 'autosar', 'do-178', 'linux embarqué', 'stm32', 'can', 'firmware'],
        bands: {
          Junior: { salaryLow: 39000, salaryMid: 43000, salaryHigh: 46000, tjmConservative: 450, tjmTarget: 500, tjmOptimistic: 550 },
          Confirme: { salaryLow: 48000, salaryMid: 54000, salaryHigh: 59000, tjmConservative: 550, tjmTarget: 610, tjmOptimistic: 670 },
          Senior: { salaryLow: 58000, salaryMid: 66000, salaryHigh: 74000, tjmConservative: 650, tjmTarget: 720, tjmOptimistic: 800 },
          Lead: { salaryLow: 70000, salaryMid: 78000, salaryHigh: 88000, tjmConservative: 750, tjmTarget: 840, tjmOptimistic: 930 },
        },
      },
      {
        id: 'electronique',
        label: 'Électronique / Hardware',
        keywords: ['électronique', 'pcb', 'altium', 'fpga', 'vhdl', 'puissance', 'cem', 'hardware'],
        bands: {
          Junior: { salaryLow: 38000, salaryMid: 42000, salaryHigh: 45000, tjmConservative: 440, tjmTarget: 480, tjmOptimistic: 530 },
          Confirme: { salaryLow: 46000, salaryMid: 52000, salaryHigh: 57000, tjmConservative: 530, tjmTarget: 590, tjmOptimistic: 650 },
          Senior: { salaryLow: 56000, salaryMid: 63000, salaryHigh: 70000, tjmConservative: 630, tjmTarget: 700, tjmOptimistic: 770 },
          Lead: { salaryLow: 66000, salaryMid: 74000, salaryHigh: 83000, tjmConservative: 720, tjmTarget: 800, tjmOptimistic: 890 },
        },
      },
      {
        id: 'automatisme',
        label: 'Automatisme / Robotique',
        keywords: ['siemens', 'tia portal', 'schneider', 'plc', 'automate', 'scada', 'robotique', 'fanuc'],
        bands: {
          Junior: { salaryLow: 36000, salaryMid: 40000, salaryHigh: 44000, tjmConservative: 430, tjmTarget: 470, tjmOptimistic: 520 },
          Confirme: { salaryLow: 45000, salaryMid: 50000, salaryHigh: 55000, tjmConservative: 520, tjmTarget: 570, tjmOptimistic: 630 },
          Senior: { salaryLow: 54000, salaryMid: 60000, salaryHigh: 67000, tjmConservative: 610, tjmTarget: 670, tjmOptimistic: 740 },
          Lead: { salaryLow: 64000, salaryMid: 72000, salaryHigh: 80000, tjmConservative: 700, tjmTarget: 770, tjmOptimistic: 850 },
        },
      },
      {
        id: 'qualite-process',
        label: 'Qualité / Process / Méthodes',
        keywords: ['qualité', 'en 9100', 'iatf', 'gmp', 'lean', 'six sigma', 'méthodes', 'validation', 'amdec'],
        bands: {
          Junior: { salaryLow: 36000, salaryMid: 39000, salaryHigh: 43000, tjmConservative: 420, tjmTarget: 460, tjmOptimistic: 500 },
          Confirme: { salaryLow: 44000, salaryMid: 49000, salaryHigh: 54000, tjmConservative: 500, tjmTarget: 550, tjmOptimistic: 610 },
          Senior: { salaryLow: 53000, salaryMid: 60000, salaryHigh: 66000, tjmConservative: 590, tjmTarget: 660, tjmOptimistic: 720 },
          Lead: { salaryLow: 63000, salaryMid: 71000, salaryHigh: 80000, tjmConservative: 690, tjmTarget: 760, tjmOptimistic: 840 },
        },
      },
      {
        id: 'supply-chain',
        label: 'Supply Chain / Industrialisation',
        keywords: ['supply chain', 'industrialisation', 'ordonnancement', 'sap pp', 'logistique', 'approvisionnement'],
        bands: {
          Junior: { salaryLow: 36000, salaryMid: 40000, salaryHigh: 43000, tjmConservative: 420, tjmTarget: 460, tjmOptimistic: 510 },
          Confirme: { salaryLow: 44000, salaryMid: 50000, salaryHigh: 55000, tjmConservative: 510, tjmTarget: 560, tjmOptimistic: 620 },
          Senior: { salaryLow: 54000, salaryMid: 61000, salaryHigh: 68000, tjmConservative: 600, tjmTarget: 670, tjmOptimistic: 740 },
          Lead: { salaryLow: 64000, salaryMid: 72000, salaryHigh: 82000, tjmConservative: 700, tjmTarget: 780, tjmOptimistic: 860 },
        },
      },
      {
        id: 'cdp-industriel',
        label: 'Chef de Projet Industriel / R&D',
        keywords: ['chef de projet', 'programme', 'pmo', 'r&d', 'coûts délais qualité', 'industrialisation'],
        bands: {
          Junior: { salaryLow: 40000, salaryMid: 44000, salaryHigh: 48000, tjmConservative: 460, tjmTarget: 510, tjmOptimistic: 560 },
          Confirme: { salaryLow: 50000, salaryMid: 56000, salaryHigh: 62000, tjmConservative: 560, tjmTarget: 620, tjmOptimistic: 690 },
          Senior: { salaryLow: 60000, salaryMid: 68000, salaryHigh: 76000, tjmConservative: 670, tjmTarget: 740, tjmOptimistic: 820 },
          Lead: { salaryLow: 72000, salaryMid: 82000, salaryHigh: 94000, tjmConservative: 780, tjmTarget: 870, tjmOptimistic: 970 },
        },
      },
    ],
    inferenceRules: [
      {
        trigger: 'Gain de programme / Recrutement Chef de Projet R&D',
        triggerKeywords: ['programme', 'chef de projet r&d', 'contrat défense', 'nouveau modèle', 'marché boamp'],
        inferredNeeds: ['Ingénieurs Études Mécanique/CAO', 'Calcul & Simulation', 'Essais & Validation', 'Qualité Programme'],
        horizonMonths: '2-5 mois',
        rationale: 'Le démarrage programme crée un pic de charge Bureau d’Études absorbé en Workpackage ou Assistance Technique.',
      },
      {
        trigger: 'Ouverture ligne / extension usine / investissement industriel',
        triggerKeywords: ['nouvelle ligne', 'usine', 'gigafactory', 'extension site', 'investissement industriel'],
        inferredNeeds: ['Automaticiens / Roboticiens', 'Ingénieurs Méthodes & Process', 'Qualité Fournisseurs', 'Supply Chain'],
        horizonMonths: '3-6 mois',
        rationale: "L'industrialisation d'une nouvelle ligne mobilise des renforts terrain sur 6 à 18 mois.",
      },
    ],
  },
};

export function getVerticalCartridge(vertical: VerticalId): VerticalCartridge {
  return VERTICAL_CARTRIDGES[vertical];
}

export function inferSeniorityFromExperience(yearsExperience: number): SeniorityLevel {
  if (yearsExperience < 2.5) return 'Junior';
  if (yearsExperience < 5.5) return 'Confirme';
  if (yearsExperience < 9.5) return 'Senior';
  return 'Lead';
}

export function isIleDeFranceLocation(location: string | null | undefined): boolean {
  if (!location) return true;
  const normalized = location
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /(paris|ile-de-france|ile de france|idf|la defense|hauts-de-seine|yvelines|essonne|val-de-marne|boulogne|neuilly|courbevoie|nanterre|velizy|saclay|massy|levallois|issy)/.test(
    normalized,
  );
}

/**
 * Estime les fourchettes salaire et TJM (avec décote régionale -12 % IT / -10 % Ingénierie).
 */
export function estimateMarketCompensation(
  vertical: VerticalId,
  familyId: string,
  seniority: SeniorityLevel,
  region: RegionZone = 'IDF',
): CompensationBand {
  const cartridge = VERTICAL_CARTRIDGES[vertical];
  const family =
    cartridge.jobFamilies.find((f) => f.id === familyId) ?? cartridge.jobFamilies[0];
  const base = family.bands[seniority];

  if (region === 'IDF') {
    return { ...base };
  }

  const factor = 1 - cartridge.regionalDiscountPct / 100;
  return {
    salaryLow: Math.round((base.salaryLow * factor) / 500) * 500,
    salaryMid: Math.round((base.salaryMid * factor) / 500) * 500,
    salaryHigh: Math.round((base.salaryHigh * factor) / 500) * 500,
    tjmConservative: Math.round((base.tjmConservative * factor) / 10) * 10,
    tjmTarget: Math.round((base.tjmTarget * factor) / 10) * 10,
    tjmOptimistic: Math.round((base.tjmOptimistic * factor) / 10) * 10,
  };
}

/**
 * Infère automatiquement les besoins aval (2-6 mois) à partir d'un texte de signal.
 */
export function inferFutureNeedsFromSignal(
  vertical: VerticalId,
  signalText: string,
): FutureNeedInferenceRule[] {
  const normalized = signalText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const cartridge = VERTICAL_CARTRIDGES[vertical];

  return cartridge.inferenceRules.filter((rule) =>
    rule.triggerKeywords.some((kw) => {
      const normalizedKw = kw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return normalized.includes(normalizedKw);
    }),
  );
}
