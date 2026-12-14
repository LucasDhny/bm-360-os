import { describe, expect, it } from 'vitest';
import { buildBooleanQueries, parseTermsInput } from '../src/domain/booleanBuilder';

describe('Boolean Builder (0 Token) — LinkedIn, Google X-Ray & GitHub / Ingé', () => {
  it('génère 3 requêtes valides pour la verticale IT / Digital avec exclusions', () => {
    const res = buildBooleanQueries({
      vertical: 'it-digital',
      roleTitles: ['Data Engineer', 'Analytics Engineer'],
      mustHaveSkills: ['Python', 'Snowflake', 'dbt'],
      niceToHaveSkills: ['Airflow', 'AWS'],
      location: 'Paris, Île-de-France',
      excludeJuniorNoise: true,
      excludeFreelance: true,
    });

    expect(res.linkedin).toContain('("Data Engineer" OR "Analytics Engineer")');
    expect(res.linkedin).toContain('Python AND Snowflake AND dbt');
    expect(res.linkedin).toContain('NOT (stagiaire OR alternant');
    expect(res.linkedin).toContain('freelance');

    expect(res.googleXray).toContain('site:fr.linkedin.com/in/');
    expect(res.googleXray).toContain('-intitle:profiles -inurl:dir');
    expect(res.googleXray).toContain('-stagiaire');

    expect(res.specializedLabel).toBe('GitHub People Search');
    expect(res.githubOrSpecialized).toContain('type:user');
    expect(res.githubOrSpecialized).toContain('location:Paris');
    expect(res.githubOrSpecialized).toContain('language:python');
  });

  it('adapte la 3e requête pour la verticale Ingénierie Industrielle et nettoie les doublons', () => {
    expect(parseTermsInput('CATIA, Ansys, catia; SolidWorks\n')).toEqual([
      'CATIA',
      'Ansys',
      'SolidWorks',
    ]);

    const res = buildBooleanQueries({
      vertical: 'ingenierie-industrie',
      roleTitles: ['Ingénieur Systèmes Embarqués'],
      mustHaveSkills: ['C/C++', 'DO-178C'],
      location: 'Toulouse',
    });

    expect(res.specializedLabel).toContain('Ingénierie');
    expect(res.githubOrSpecialized).toContain('filetype:pdf');
    expect(res.githubOrSpecialized).toContain('"C/C++"');
    expect(res.githubOrSpecialized).toContain('"DO-178C"');
  });
});
