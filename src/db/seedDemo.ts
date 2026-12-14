import type { BM360Database } from './database';
import { calculateTalentPnl } from '../domain/talentPnl';

function daysAgoIso(days: number): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function dateOffsetYmd(daysOffset: number): string {
  const d = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

/**
 * Injecte un jeu de données réaliste multi-verticales (IT/Digital + Ingénierie Industrielle)
 * couvrant les 11 tables, les 4 verdicts Talent P&L, les alertes stagnation (>7j) et RGPD (24 mois).
 */
export async function seedDemoData(db: BM360Database): Promise<void> {
  const financialSettings = db.getFinancialSettings();

  await db.transaction((raw) => {
    // 1. Comptes (3 IT/Digital + 3 Ingénierie Industrielle)
    const accounts: Array<
      [
        string,
        'it-digital' | 'ingenierie-industrie',
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        number,
        string,
        string,
        string,
      ]
    > = [
      [
        'FinPulse Bank',
        'it-digital',
        'Banque / FinTech',
        'Paris La Défense',
        'Grand Compte',
        'https://finpulse-demo.example',
        'https://finpulse-demo.example/careers',
        'https://www.linkedin.com/company/finpulse-demo',
        'Rang 2',
        JSON.stringify(['Capgemini', 'Sopra Steria']),
        86,
        'Besoin ouvert',
        '## Enjeux FinPulse Bank\n- Migration plateforme Data vers Snowflake + dbt avant fin Q3\n- Conformité DORA et renfort DevSecOps\n- Angle d’attaque : binôme Data Engineer Senior + FinOps.',
        daysAgoIso(2),
      ],
      [
        'NovaRetail Digital',
        'it-digital',
        'E-Commerce / Retail',
        'Lyon',
        'ETI',
        'https://novaretail-demo.example',
        'https://novaretail-demo.example/jobs',
        'https://www.linkedin.com/company/novaretail-demo',
        'Hors-Grille',
        JSON.stringify(['Davidson', 'SII']),
        74,
        'RDV qualif',
        '## Enjeux NovaRetail\n- Refonte checkout omnicanal React/Node\n- Nouveau CTO nommé depuis 45 jours : fenêtre de 90j idéale.',
        daysAgoIso(11), // Stagnant > 7j pour tester les alertes
      ],
      [
        'CloudShield Cyber',
        'it-digital',
        'Cybersécurité SaaS',
        'Paris',
        'PME',
        'https://cloudshield-demo.example',
        'https://cloudshield-demo.example/careers',
        'https://www.linkedin.com/company/cloudshield-demo',
        'Inconnu',
        JSON.stringify(['Wavestone']),
        68,
        'Signal detecte',
        '## Enjeux CloudShield\n- Levée Série B de 28 M€ annoncée\n- Besoin immédiat en SRE Kubernetes et DevSecOps.',
        daysAgoIso(3),
      ],
      [
        'AeroTurbine Systems',
        'ingenierie-industrie',
        'Aéronautique & Défense',
        'Toulouse',
        'Grand Compte',
        'https://aeroturbine-demo.example',
        'https://aeroturbine-demo.example/carrieres',
        'https://www.linkedin.com/company/aeroturbine-demo',
        'Rang 1',
        JSON.stringify(['Alten', 'Akkodis']),
        91,
        'Envoi CV / Propale',
        '## Enjeux AeroTurbine\n- Programme propulsion bas-carbone 2027\n- Tension forte en Calcul Structures (Ansys) et Systèmes Embarqués DO-178C.',
        daysAgoIso(1),
      ],
      [
        'HelioGrid Energy',
        'ingenierie-industrie',
        'Énergie & Nucléaire',
        'Grenoble',
        'ETI',
        'https://heliogrid-demo.example',
        'https://heliogrid-demo.example/jobs',
        'https://www.linkedin.com/company/heliogrid-demo',
        'Rang 2',
        JSON.stringify(['Assystem', 'Segula']),
        79,
        'Approche',
        '## Enjeux HelioGrid\n- Extension de deux lignes d’assemblage électrolyseurs\n- Besoins aval : Automatisme Siemens TIA Portal, Qualité & Méthodes.',
        daysAgoIso(9), // Stagnant > 7j
      ],
      [
        'VoltDrive Mobility',
        'ingenierie-industrie',
        'Automobile / Batteries',
        'Lille',
        'ETI',
        'https://voltdrive-demo.example',
        'https://voltdrive-demo.example/careers',
        'https://www.linkedin.com/company/voltdrive-demo',
        'Inconnu',
        JSON.stringify(['Expleo', 'Bertrandt']),
        65,
        'Cible',
        '## Enjeux VoltDrive\n- Industrialisation packs batteries nouvelle génération\n- Cible prioritaire Direction BE & Supply Chain.',
        daysAgoIso(4),
      ],
    ];

    for (const acc of accounts) {
      raw.run(
        `INSERT INTO accounts (
          name, vertical, sector, location, size_tier, website, career_page_url, linkedin_url,
          referencement_status, incumbent_competitors, opportunity_score, pipeline_stage, dossier_md, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        acc,
      );
    }

    // 2. Contacts / Décideurs
    const contacts = [
      [1, 'Claire Moreau', 'Head of Data Platform', 'DSI', 'c.moreau@finpulse-demo.example', '06 11 22 33 44', 'https://www.linkedin.com/in/claire-moreau-data', 0, 'RDV fait', daysAgoIso(2), 'Sponsor interne très réceptif au modèle binôme.'],
      [1, 'Marc Delacroix', 'Achats IT', 'Direction Achats', 'm.delacroix@finpulse-demo.example', '01 44 55 66 77', 'https://www.linkedin.com/in/marc-delacroix-achats', 0, 'Echange', daysAgoIso(5), 'Grille TJM plafond 780 € sur profils Senior.'],
      [2, 'Julien Lefèvre', 'CTO', 'Engineering', 'j.lefevre@novaretail-demo.example', '06 22 33 44 55', 'https://www.linkedin.com/in/julien-lefevre-cto', 1, 'Approche', daysAgoIso(11), 'Nommé il y a 45 jours, ex-scale-up.'],
      [3, 'Sophie Garnier', 'VP Engineering', 'Tech', 's.garnier@cloudshield-demo.example', '06 33 44 55 66', 'https://www.linkedin.com/in/sophie-garnier-vp', 0, 'Froid', null, 'Recrute 4 SRE Kubernetes depuis 2 mois.'],
      [4, 'Henri Blanchard', 'Directeur Bureau d’Études', 'R&D Propulsion', 'h.blanchard@aeroturbine-demo.example', '06 44 55 66 77', 'https://www.linkedin.com/in/henri-blanchard-be', 0, 'Client actif', daysAgoIso(1), 'Attente propale Workpackage Calcul + Embarqué.'],
      [4, 'Nadia Benali', 'Responsable Programme DO-178', 'Avionique', 'n.benali@aeroturbine-demo.example', '05 61 00 11 22', 'https://www.linkedin.com/in/nadia-benali-aero', 1, 'RDV fait', daysAgoIso(3), 'Recherche 2 ingénieurs C/C++ embarqué certifiés.'],
      [5, 'Thomas Perrot', 'Directeur Industriel', 'Opérations', 't.perrot@heliogrid-demo.example', '06 55 66 77 88', 'https://www.linkedin.com/in/thomas-perrot-indus', 0, 'Approche', daysAgoIso(9), 'Lancement nouvelle ligne prévu Q2.'],
      [6, 'Élodie Carpentier', 'Directrice R&D', 'R&D Batteries', 'e.carpentier@voltdrive-demo.example', '06 66 77 88 99', 'https://www.linkedin.com/in/elodie-carpentier-rd', 1, 'Froid', null, 'Prise de poste récente, forte croissance BE.'],
    ];

    for (const c of contacts) {
      raw.run(
        `INSERT INTO contacts (
          account_id, full_name, role_title, department, email, phone, linkedin_url,
          is_new_in_role, relationship_status, last_contact_at, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        c,
      );
    }

    // 3. Signaux d'affaires
    const signals = [
      [1, 'Tension capacitaire >30j', 'Senior Data Engineer Snowflake / dbt (48j ouvert)', 'Offre republiée 3 fois sur APEC et WTTJ sans pourvoir.', 'APEC', 'https://apec-demo.example/offre/1', dateOffsetYmd(-48), 48, 3, 'Renfort DataOps, FinOps et Analytics Engineer sous 3 mois', 92, 0],
      [1, 'Besoin futur infere', 'Audit DORA -> chantier DevSecOps & IAM', 'Publication appel interne conformité DORA.', 'Presse Tech', 'https://presse-demo.example/dora', dateOffsetYmd(-12), 12, 0, 'Ingénieurs DevSecOps, Architecte IAM', 78, 0],
      [2, 'Nomination decideur', 'Nomination CTO Julien Lefèvre (< 90j)', 'Ex-VP Eng scale-up, mandat modernisation plateforme e-commerce.', 'LinkedIn', 'https://www.linkedin.com/in/julien-lefevre-cto', dateOffsetYmd(-45), 45, 0, 'Squad React/TypeScript/Node + QA Automation', 84, 0],
      [3, 'Levee / Investissement', 'Série B 28 M€ — expansion Europe & SRE', 'Annonce presse financement + 12 postes ouverts Cloud/Kubernetes.', 'Maddyness', 'https://presse-demo.example/cloudshield', dateOffsetYmd(-18), 18, 1, 'SRE Kubernetes, Terraform, SecOps', 88, 0],
      [4, 'Tension capacitaire >30j', 'Ingénieur Systèmes Embarqués DO-178C (54j ouvert)', 'Poste critique non pourvu depuis 54 jours sur Toulouse.', 'Page carrière', 'https://aeroturbine-demo.example/carrieres/do178', dateOffsetYmd(-54), 54, 2, 'Validation bancs d’essais & Qualité Logiciel', 95, 0],
      [4, 'Appel offres BOAMP', 'Lot Calcul Structures & Thermique Propulsion', 'Marché cadre ingénierie R&D 24 mois.', 'BOAMP', 'https://boamp-demo.example/avis/402', dateOffsetYmd(-10), 10, 0, 'Ingénieurs Calcul Ansys/Nastran + Chef de Projet BE', 90, 0],
      [5, 'Levee / Investissement', 'Extension usine Grenoble (+2 lignes automatisées)', 'Investissement 45 M€ annoncé dans Usine Nouvelle.', 'Usine Nouvelle', 'https://usinenouvelle-demo.example/heliogrid', dateOffsetYmd(-21), 21, 0, 'Automaticiens Siemens TIA Portal, Méthodes, Supply Chain', 85, 0],
      [6, 'Offre emploi', 'Chef de Projet Industrialisation Batteries', 'Recrutement cadre confirmant lancement phase série.', 'HelloWork', 'https://hellowork-demo.example/voltdrive', dateOffsetYmd(-33), 33, 1, 'Qualité IATF, Méthodes, Supply Chain', 76, 0],
    ];

    for (const s of signals) {
      raw.run(
        `INSERT INTO signals (
          account_id, signal_type, title, description, source_name, source_url, published_at,
          days_open, repost_count, inferred_future_needs, urgency_score, is_processed
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s,
      );
    }

    // 4. Opportunités
    const opportunities = [
      [1, 1, 'Renfort Data Engineer Senior Snowflake / dbt', 'Binome', JSON.stringify(['Python', 'Snowflake', 'dbt', 'Airflow', 'SQL']), 'Paris La Défense', 'Hybride 2j/sem', 740, 12, 65, 'CV envoyes', 'Débriefer la shortlist de 2 CV avec Claire Moreau', dateOffsetYmd(0), null, daysAgoIso(2)],
      [2, 3, 'Squad Refonte Checkout React / TypeScript / Node', 'Workpackage', JSON.stringify(['React', 'TypeScript', 'Node.js', 'AWS']), 'Lyon', 'Hybride 3j/sem', 620, 9, 35, 'Qualification', 'Relancer Julien Lefèvre pour cadrage périmètre', dateOffsetYmd(-2), null, daysAgoIso(10)],
      [3, 4, 'SRE Kubernetes / Terraform CloudShield', 'AT', JSON.stringify(['Kubernetes', 'Terraform', 'AWS', 'Go', 'CI/CD']), 'Paris', 'Full Remote partiel', 760, 6, 40, 'Sourcing', 'Envoyer 2 profils anonymisés Push Profil', dateOffsetYmd(1), null, daysAgoIso(3)],
      [4, 5, 'Workpackage Calcul Ansys & Embarqué DO-178C', 'Workpackage', JSON.stringify(['C/C++', 'DO-178C', 'RTOS', 'Ansys', 'CATIA']), 'Toulouse', 'Sur site / 1j remote', 690, 12, 75, 'Propale envoyee', 'Soutenance propale 3 scénarios avec Henri Blanchard', dateOffsetYmd(0), null, daysAgoIso(1)],
      [5, 7, 'Automaticien Siemens TIA Portal — Nouvelle Ligne', 'AT', JSON.stringify(['Siemens', 'TIA Portal', 'SCADA', 'Robotique']), 'Grenoble', 'Sur site', 600, 9, 30, 'Qualification', 'Valider date démarrage chantier avec Thomas Perrot', dateOffsetYmd(-1), null, daysAgoIso(9)],
      [4, 6, 'Mission Validation Banc Essais Avionique', 'AT', JSON.stringify(['LabVIEW', 'C/C++', 'DO-178C', 'Tests']), 'Toulouse', 'Sur site', 640, 6, 100, 'Gagne', null, null, null, daysAgoIso(5)],
    ];

    for (const o of opportunities) {
      raw.run(
        `INSERT INTO opportunities (
          account_id, contact_id, title, contract_model, required_skills, location, remote_policy,
          estimated_tjm, duration_months, probability, stage, next_action, next_action_date, loss_reason, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        o,
      );
    }

    // 5. Talents (3 IT + 3 Ingénierie) + calcul P&L exact couvrant les 4 verdicts
    const talents: Array<{
      code: string;
      fullName: string;
      title: string;
      company: string;
      tenureMonths: number;
      yearsExp: number;
      location: string;
      mobility: string;
      skills: string[];
      email: string;
      phone: string;
      linkedin: string;
      availability: string;
      status: string;
      rgpdDate: string;
      pnl: {
        salaryLow: number;
        salaryMid: number;
        salaryHigh: number;
        variable: number;
        mobilityPct: number;
        tjmCons: number;
        tjmTarget: number;
        tjmOpt: number;
        freelanceCost: number;
        liquidity: number;
        matchedSignals: number;
      };
    }> = [
      {
        code: 'TAL-2026-001',
        fullName: 'Lucas Martin',
        title: 'Senior Data Engineer (Snowflake / dbt / Python)',
        company: 'DataCraft Consulting',
        tenureMonths: 34,
        yearsExp: 6.5,
        location: 'Paris',
        mobility: 'IDF Hybride',
        skills: ['Python', 'Snowflake', 'dbt', 'Airflow', 'SQL', 'AWS'],
        email: 'lucas.martin.demo@example.com',
        phone: '06 12 34 56 78',
        linkedin: 'https://www.linkedin.com/in/lucas-martin-data-demo',
        availability: 'Préavis 2 mois (négociable 1 mois)',
        status: 'Qualifie',
        rgpdDate: dateOffsetYmd(-90),
        pnl: {
          // GO_RECRUTEMENT_PROFIL : Brut 60k + 10% = 66k -> Coût 98 700 € -> CJM 452.75 € -> Marge ~38.8% >= 32%, bench >= 25j, liquidité 82
          salaryLow: 57000,
          salaryMid: 60000,
          salaryHigh: 64000,
          variable: 0,
          mobilityPct: 10,
          tjmCons: 690,
          tjmTarget: 740,
          tjmOpt: 800,
          freelanceCost: 620,
          liquidity: 82,
          matchedSignals: 3,
        },
      },
      {
        code: 'TAL-2026-002',
        fullName: 'Camille Laurent',
        title: 'DevOps / SRE Kubernetes & Terraform',
        company: 'ScaleCloud SAS',
        tenureMonths: 28,
        yearsExp: 5.5,
        location: 'Paris',
        mobility: 'Paris / Remote',
        skills: ['Kubernetes', 'Terraform', 'AWS', 'Go', 'CI/CD', 'Docker'],
        email: 'camille.laurent.demo@example.com',
        phone: '06 23 45 67 89',
        linkedin: 'https://www.linkedin.com/in/camille-laurent-sre-demo',
        availability: 'Disponible sous 1 mois',
        status: 'Presente client',
        rgpdDate: dateOffsetYmd(-40),
        pnl: {
          // GO_SUR_MISSION_SIGNEE : Marge ~30.5% (entre 28% et 32%) ou liquidité modérée
          salaryLow: 66000,
          salaryMid: 70000,
          salaryHigh: 75000,
          variable: 2000,
          mobilityPct: 10,
          tjmCons: 700,
          tjmTarget: 760,
          tjmOpt: 820,
          freelanceCost: 640,
          liquidity: 55,
          matchedSignals: 2,
        },
      },
      {
        code: 'TAL-2026-003',
        fullName: 'Mehdi Benkacem',
        title: 'Lead Architecte SAP S/4HANA',
        company: 'Indépendant / Ex-Big4',
        tenureMonths: 42,
        yearsExp: 11,
        location: 'Lyon',
        mobility: 'Lyon / Paris',
        skills: ['SAP', 'S/4HANA', 'FI/CO', 'Architecture', 'Migration'],
        email: 'mehdi.benkacem.demo@example.com',
        phone: '06 34 56 78 90',
        linkedin: 'https://www.linkedin.com/in/mehdi-benkacem-sap-demo',
        availability: 'Immédiate',
        status: 'Identifie',
        rgpdDate: dateOffsetYmd(-710), // ~23 mois -> Alerte RGPD préventive !
        pnl: {
          // PRIVILEGIER_FREELANCE : Brut 92k + 10% -> CDI marge < 28 %, mais freelance à 730 € pour TJM 880 € -> 17 % >= 12 %
          salaryLow: 88000,
          salaryMid: 92000,
          salaryHigh: 98000,
          variable: 5000,
          mobilityPct: 10,
          tjmCons: 820,
          tjmTarget: 880,
          tjmOpt: 950,
          freelanceCost: 730,
          liquidity: 64,
          matchedSignals: 1,
        },
      },
      {
        code: 'TAL-2026-004',
        fullName: 'Antoine Mercier',
        title: 'Ingénieur Systèmes Embarqués C/C++ DO-178C',
        company: 'AvioTech Sud',
        tenureMonths: 38,
        yearsExp: 7,
        location: 'Toulouse',
        mobility: 'Occitanie / Toulouse',
        skills: ['C/C++', 'DO-178C', 'RTOS', 'AUTOSAR', 'Tests', 'CAN'],
        email: 'antoine.mercier.demo@example.com',
        phone: '06 45 67 89 01',
        linkedin: 'https://www.linkedin.com/in/antoine-mercier-emb-demo',
        availability: 'Préavis 3 mois',
        status: 'Qualifie',
        rgpdDate: dateOffsetYmd(-120),
        pnl: {
          // GO_RECRUTEMENT_PROFIL (Ingénierie) : Brut 54k + 10% = 59.4k -> Coût 89 130 € -> CJM 408.85 € -> TJM 690 -> Marge 40.7%, bench >= 35j, liq 85
          salaryLow: 52000,
          salaryMid: 54000,
          salaryHigh: 58000,
          variable: 0,
          mobilityPct: 10,
          tjmCons: 640,
          tjmTarget: 690,
          tjmOpt: 740,
          freelanceCost: 580,
          liquidity: 85,
          matchedSignals: 3,
        },
      },
      {
        code: 'TAL-2026-005',
        fullName: 'Sarah Chevalier',
        title: 'Ingénieure Automatisme Siemens TIA Portal & Robotique',
        company: 'IndusAuto Rhône',
        tenureMonths: 31,
        yearsExp: 6,
        location: 'Grenoble',
        mobility: 'Auvergne-Rhône-Alpes',
        skills: ['Siemens', 'TIA Portal', 'SCADA', 'Robotique', 'Fanuc'],
        email: 'sarah.chevalier.demo@example.com',
        phone: '06 56 78 90 12',
        linkedin: 'https://www.linkedin.com/in/sarah-chevalier-auto-demo',
        availability: 'Préavis 2 mois',
        status: 'Approche',
        rgpdDate: dateOffsetYmd(-180),
        pnl: {
          // GO_SUR_MISSION_SIGNEE : Brut 52k + 10% = 57.2k -> CJM ~394 € -> TJM 570 € -> Marge ~30.8% (28..32%)
          salaryLow: 50000,
          salaryMid: 52000,
          salaryHigh: 56000,
          variable: 0,
          mobilityPct: 10,
          tjmCons: 540,
          tjmTarget: 570,
          tjmOpt: 620,
          freelanceCost: 490,
          liquidity: 70,
          matchedSignals: 2,
        },
      },
      {
        code: 'TAL-2026-006',
        fullName: 'Romain Vasseur',
        title: 'Ingénieur Calcul & Simulation Junior (Ansys)',
        company: 'MecaSim Lab',
        tenureMonths: 14,
        yearsExp: 2,
        location: 'Lille',
        mobility: 'Hauts-de-France',
        skills: ['Ansys', 'CATIA', 'Calcul', 'Éléments Finis'],
        email: 'romain.vasseur.demo@example.com',
        phone: '06 67 89 01 23',
        linkedin: 'https://www.linkedin.com/in/romain-vasseur-calc-demo',
        availability: 'Disponible sous 1 mois',
        status: 'Vivier froid',
        rgpdDate: dateOffsetYmd(-750), // > 24 mois -> RGPD expiré !
        pnl: {
          // NO_GO_RENTABILITE : prétentions 48k + 10% sur TJM junior 420 € -> marge CDI < 28 % ET freelance 390 € -> marge 7.1% < 12%
          salaryLow: 46000,
          salaryMid: 48000,
          salaryHigh: 51000,
          variable: 0,
          mobilityPct: 10,
          tjmCons: 400,
          tjmTarget: 420,
          tjmOpt: 450,
          freelanceCost: 390,
          liquidity: 45,
          matchedSignals: 1,
        },
      },
    ];

    talents.forEach((t, idx) => {
      const talentId = idx + 1;
      raw.run(
        `INSERT INTO talents (
          anonymized_code, full_name, current_title, current_company, tenure_months, years_experience,
          location, mobility, skills, email, phone, linkedin_url, availability, status, rgpd_consent_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.code,
          t.fullName,
          t.title,
          t.company,
          t.tenureMonths,
          t.yearsExp,
          t.location,
          t.mobility,
          JSON.stringify(t.skills),
          t.email,
          t.phone,
          t.linkedin,
          t.availability,
          t.status,
          t.rgpdDate,
        ],
      );

      const pnlResult = calculateTalentPnl(
        {
          brutFixe: t.pnl.salaryMid,
          estVariable: t.pnl.variable,
          mobilityPremiumPct: t.pnl.mobilityPct,
          tjmConservative: t.pnl.tjmCons,
          tjmTarget: t.pnl.tjmTarget,
          tjmOptimistic: t.pnl.tjmOpt,
          freelanceAltTjmCost: t.pnl.freelanceCost,
          marketLiquidityScore: t.pnl.liquidity,
        },
        financialSettings,
      );

      raw.run(
        `INSERT INTO talent_financials (
          talent_id, est_salary_low, est_salary_mid, est_salary_high, est_variable,
          mobility_premium_pct, employer_coeff, annual_fixed_costs, billable_days_year,
          calculated_cjm, tjm_conservative, tjm_target, tjm_optimistic,
          margin_pct_target, annual_gross_margin_target, max_bench_days,
          freelance_alt_tjm_cost, freelance_alt_margin_pct, market_liquidity_score,
          matched_signals_count, verdict, verdict_rationale
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          talentId,
          t.pnl.salaryLow,
          t.pnl.salaryMid,
          t.pnl.salaryHigh,
          t.pnl.variable,
          pnlResult.mobilityPremiumPct,
          pnlResult.employerCoeff,
          pnlResult.annualFixedCosts,
          pnlResult.billableDaysYear,
          pnlResult.calculatedCjm,
          pnlResult.scenarios.conservative.tjm,
          pnlResult.scenarios.target.tjm,
          pnlResult.scenarios.optimistic.tjm,
          pnlResult.marginPctTarget,
          pnlResult.annualGrossMarginTarget,
          pnlResult.maxBenchDays,
          pnlResult.freelanceComparison.freelanceCostTjm,
          pnlResult.freelanceComparison.freelanceMarginPct,
          pnlResult.marketLiquidityScore,
          t.pnl.matchedSignals,
          pnlResult.verdict,
          pnlResult.verdictRationale,
        ],
      );
    });

    // 6. Brouillon de proposition commerciale
    raw.run(
      `INSERT INTO proposals (
        opportunity_id, version, cctp_summary_md, scenario_at_json, scenario_binome_json,
        scenario_value_json, recommended_scenario, estimated_margin_pct, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        4,
        'V1',
        'Renfort Bureau d’Études AeroTurbine : calcul structures Ansys + développement logiciel embarqué DO-178C sur 12 mois.',
        JSON.stringify({ name: 'Tactique AT', tjm: 660, headcount: 2, marginPct: 33.5 }),
        JSON.stringify({ name: 'Optimisé Binôme', tjm: 690, headcount: 2, marginPct: 36.8 }),
        JSON.stringify({ name: 'Valeur Workpackage SLA', tjm: 730, headcount: 2, marginPct: 40.2 }),
        'Optimisé Binôme',
        36.8,
        'Pret',
      ],
    );

    // 7. Activités & Relances
    const activities = [
      ['account', 1, 'Appel', 'Qualification du besoin Snowflake/dbt avec Claire Moreau', 'Besoin validé Q2', null, 1],
      ['account', 1, 'RDV Client', 'RDV découverte FinPulse Bank — enjeux DORA & Data', 'Envoi de 2 CV convenu', null, 1],
      ['opportunity', 1, 'Relance', 'Point shortlist Data Engineer avec Claire Moreau', null, dateOffsetYmd(0), 0],
      ['account', 4, 'RDV Client', 'Revue CCTP Calcul & Embarqué avec Henri Blanchard', 'Propale 3 scénarios attendue', null, 1],
      ['talent', 1, 'Entretien Candidat', 'Entretien qualification technique & motivations TAL-2026-001', 'Très motivé, préavis négociable', null, 1],
      ['account', 2, 'Appel', 'Premier appel prise de contact CTO NovaRetail', 'Message vocal laissé', dateOffsetYmd(-1), 0],
    ];

    for (const act of activities) {
      raw.run(
        `INSERT INTO activities (entity_type, entity_id, activity_type, summary, outcome, due_date, is_done)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        act,
      );
    }

    // 8. Sas d'Approbation Humaine 1-Clic (Outbox Queue — PENDING_APPROVAL)
    const outboxItems = [
      [
        'email',
        'Claire Moreau',
        'c.moreau@finpulse-demo.example',
        'opportunity',
        1,
        'Push Profil TAL-2026-001 — Offre Data Engineer Snowflake ouverte depuis 48 jours',
        'Profil Senior Data Engineer Snowflake / dbt disponible — Réf. TAL-2026-001',
        'Bonjour Claire,\n\nSuite à notre échange sur votre migration Snowflake/dbt, je vous partage le dossier anonymisé du profil TAL-2026-001 (6,5 ans d’expérience, expertise Python, Snowflake, dbt et Airflow en environnement bancaire).\n\nSeriez-vous disponible jeudi entre 14h et 16h pour un premier échange de 20 minutes ?\n\nBien cordialement,',
        'Joindre le PDF : DC_TAL-2026-001_Anonyme.pdf',
        'PENDING_APPROVAL',
      ],
      [
        'linkedin_message',
        'Julien Lefèvre',
        'https://www.linkedin.com/in/julien-lefevre-cto',
        'account',
        2,
        'Nomination CTO NovaRetail (< 90 jours) + refonte omnicanale',
        null,
        'Bonjour Julien, félicitations pour votre prise de poste chez NovaRetail ! Nous accompagnons plusieurs ETI retail lyonnaises sur des refontes checkout React/Node en format squad courte. Seriez-vous ouvert à un café ou un appel de 15 min la semaine prochaine ?',
        null,
        'PENDING_APPROVAL',
      ],
      [
        'email',
        'Henri Blanchard',
        'h.blanchard@aeroturbine-demo.example',
        'opportunity',
        4,
        'Envoi Proposition Commerciale 3 scénarios — Workpackage Calcul & DO-178C',
        'Proposition d’accompagnement — Programme Propulsion Bas-Carbone (3 scénarios)',
        'Bonjour Henri,\n\nComme convenu lors de notre revue du CCTP, vous trouverez ci-joint notre proposition structurée en 3 scénarios (Tactique AT, Binôme Optimisé et Workpackage avec engagements de jalons).\n\nJe reste disponible pour préparer ensemble la soutenance de demain.\n\nBien cordialement,',
        'Joindre le PDF : Propale_AeroTurbine_V1.pdf',
        'PENDING_APPROVAL',
      ],
    ];

    for (const item of outboxItems) {
      raw.run(
        `INSERT INTO outbox_queue (
          channel, recipient_name, recipient_address, related_entity_type, related_entity_id,
          trigger_context, subject, body, attachments_note, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        item,
      );
    }

    // 9. Journal FinOps IA (échantillon)
    raw.run(
      `INSERT INTO ai_usage_logs (
        feature_name, provider, model_name, tier, input_tokens, output_tokens, estimated_cost_eur, pii_items_masked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['Demo Init (0 token)', 'manual', 'deterministic-local', 'manual', 0, 0, 0.0, 0],
    );
  });
}
