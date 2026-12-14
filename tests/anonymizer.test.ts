import { describe, expect, it } from 'vitest';
import {
  anonymizeText,
  assertClientExportSafe,
  rehydrateForInternalView,
} from '../src/domain/anonymizer';

describe('Bouclier RSSI — Anonymiseur PII/NDA pré-API & Verrou DC Client', () => {
  it('masque noms, emails, téléphones FR/INTL, LinkedIn, adresses et termes NDA avant appel API', () => {
    const rawCv = `
      Candidat : Élodie Beauregard (Beauregard Élodie)
      Email : elodie.beauregard@mail-pro.fr
      Téléphone : +33 6 12 34 56 78 / 01.42.68.55.12
      LinkedIn : https://www.linkedin.com/in/elodie-beauregard-data
      Adresse : 24 bis avenue Jean Jaurès, 69007 Lyon
      Expérience 2022-2026 : Lead Data Engineer sur le Projet Hélios pour BanqueSecrète SA.
      Salaire actuel : 64 000 € brut fixe.
    `;

    const result = anonymizeText(rawCv, {
      knownNames: ['Élodie Beauregard'],
      ndaTerms: ['Projet Hélios', 'BanqueSecrète SA'],
    });

    // Zéro fuite dans le texte anonymisé
    expect(result.anonymizedText).not.toContain('Élodie');
    expect(result.anonymizedText).not.toContain('Beauregard');
    expect(result.anonymizedText).not.toContain('elodie.beauregard@mail-pro.fr');
    expect(result.anonymizedText).not.toContain('06 12 34 56 78');
    expect(result.anonymizedText).not.toContain('01.42.68.55.12');
    expect(result.anonymizedText).not.toContain('linkedin.com/in/elodie');
    expect(result.anonymizedText).not.toContain('avenue Jean Jaurès');
    expect(result.anonymizedText).not.toContain('Projet Hélios');
    expect(result.anonymizedText).not.toContain('BanqueSecrète SA');

    // Les données non-PII (années, salaire, rôle) sont préservées intactes
    expect(result.anonymizedText).toContain('2022-2026');
    expect(result.anonymizedText).toContain('64 000 €');
    expect(result.anonymizedText).toContain('Lead Data Engineer');

    expect(result.stats.totalMasked).toBeGreaterThanOrEqual(8);
    expect(result.stats.byCategory.email).toBe(1);
    expect(result.stats.byCategory.phone).toBe(2);
    expect(result.stats.byCategory.linkedin).toBe(1);
    expect(result.stats.byCategory.address).toBe(1);
    expect(result.stats.byCategory.nda).toBe(2);
    expect(result.stats.byCategory.name).toBeGreaterThanOrEqual(2);

    // Réinjection interne fidèle
    const rehydrated = rehydrateForInternalView(result.anonymizedText, result.tokenMap);
    expect(rehydrated).toContain('Élodie Beauregard');
    expect(rehydrated).toContain('elodie.beauregard@mail-pro.fr');
    expect(rehydrated).toContain('+33 6 12 34 56 78');
    expect(rehydrated).toContain('Projet Hélios');
    expect(rehydrated).toContain('BanqueSecrète SA');
  });

  it('bloque strictement tout export de DC anonymisé ou Push Profil contenant une fuite PII ou NDA', () => {
    const leakyDc = `
      Dossier de Compétences — Réf. TAL-2026-001
      Consultant Senior Data (Snowflake / dbt)
      Contact direct : lucas.martin@gmail.com — 06 88 99 00 11
      Mission récente chez Projet Saturne.
      Encadrement par Lucas Martin.
    `;

    const report = assertClientExportSafe(leakyDc, {
      knownNames: ['Lucas Martin'],
      ndaTerms: ['Projet Saturne'],
    });

    expect(report.isSafe).toBe(false);
    const categories = new Set(report.violations.map((v) => v.category));
    expect(categories).toEqual(new Set(['email', 'phone', 'nda', 'name']));
  });

  it('autorise un DC strictement anonymisé sans aucune donnée personnelle ni terme NDA', () => {
    const cleanDc = `
      Dossier de Compétences Anonymisé — Réf. TAL-2026-001
      Senior Data Engineer · 6,5 ans d'expérience · Île-de-France
      Stack : Python, Snowflake, dbt, Airflow, AWS.
      Expériences (2020-2026) : Migration plateforme analytique dans le secteur bancaire (Grand Compte).
    `;

    const report = assertClientExportSafe(cleanDc, {
      knownNames: ['Lucas Martin'],
      ndaTerms: ['Projet Saturne'],
    });

    expect(report.isSafe).toBe(true);
    expect(report.violations).toHaveLength(0);
  });
});
