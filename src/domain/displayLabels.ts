import type {
  AccountPipelineStage,
  ContractModel,
  OpportunityStage,
  TalentPnlVerdict,
  TalentStatus,
} from '../db/types';

const PIPELINE_STAGE_LABELS: Record<AccountPipelineStage, string> = {
  Cible: 'Cible',
  'Signal detecte': 'Signal détecté',
  Approche: 'Approché',
  'RDV qualif': 'RDV qualif',
  'Besoin ouvert': 'Besoin ouvert',
  'Envoi CV / Propale': 'Envoi CV / Propale',
  Gagne: 'Gagné',
  Perdu: 'Perdu',
};

const OPP_STAGE_LABELS: Record<OpportunityStage, string> = {
  Qualification: 'Qualification',
  Sourcing: 'Sourcing',
  'CV envoyes': 'CV envoyés',
  'Entretien client': 'Entretien client',
  'Propale envoyee': 'Propale envoyée',
  Negociation: 'Négociation',
  Gagne: 'Gagné',
  Perdu: 'Perdu',
};

const TALENT_STATUS_LABELS: Record<TalentStatus, string> = {
  Identifie: 'Identifié',
  Approche: 'Approché',
  Qualifie: 'Qualifié',
  'Presente client': 'Présenté client',
  'Offre emise': 'Offre émise',
  Recrute: 'Recruté',
  'Vivier froid': 'Vivier froid',
  Refuse: 'Refusé',
};

const CONTRACT_MODEL_LABELS: Record<ContractModel, string> = {
  AT: 'AT',
  Binome: 'Binôme',
  Workpackage: 'Workpackage',
  Forfait: 'Forfait',
  CDS: 'CDS',
};

const VERDICT_LABELS: Record<TalentPnlVerdict, string> = {
  GO_RECRUTEMENT_PROFIL: 'GO Recrutement Profil',
  GO_SUR_MISSION_SIGNEE: 'GO sur Mission Signée',
  PRIVILEGIER_FREELANCE: 'Privilégier Freelance',
  NO_GO_RENTABILITE: 'NO-GO Rentabilité',
};

export function formatPipelineStage(stage: string): string {
  return PIPELINE_STAGE_LABELS[stage as AccountPipelineStage] ?? stage;
}

export function formatOpportunityStage(stage: string): string {
  return OPP_STAGE_LABELS[stage as OpportunityStage] ?? stage;
}

export function formatTalentStatus(status: string): string {
  return TALENT_STATUS_LABELS[status as TalentStatus] ?? status;
}

export function formatContractModel(model: string): string {
  return CONTRACT_MODEL_LABELS[model as ContractModel] ?? model;
}

export function formatVerdictLabel(verdict: string): string {
  return VERDICT_LABELS[verdict as TalentPnlVerdict] ?? verdict;
}

export function formatDisplayArrows(text: string): string {
  return text.replace(/->/g, '→');
}
