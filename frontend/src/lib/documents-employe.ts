/**
 * Catalogue des documents du dossier du personnel.
 * Copie identique dans backend/src/constants/documents-employe.ts — garder les deux en phase.
 * `essentiel` : document attendu dans tout dossier (sert à l'indicateur « dossier complet »).
 */
export const CATEGORIES_DOCUMENT_EMPLOYE = [
  { code: 'EMBAUCHE', label: 'Embauche et poste' },
  { code: 'EVALUATION', label: 'Évaluations et formations' },
  { code: 'CONGES', label: 'Congés et récupérations' },
  { code: 'ATTESTATIONS', label: 'Attestations' },
  { code: 'SECURITE', label: 'Sécurité (EPI, incidents)' },
  { code: 'DISCIPLINE', label: 'Discipline' },
  { code: 'DEPART', label: 'Départ de l\'entreprise' },
  { code: 'AUTRE', label: 'Autres documents' },
] as const;

export const TYPES_DOCUMENT_EMPLOYE = [
  { code: 'CONTRAT_TRAVAIL', label: 'Contrat de travail', categorie: 'EMBAUCHE', essentiel: true },
  { code: 'FICHE_POSTE', label: 'Fiche de poste', categorie: 'EMBAUCHE', essentiel: true },
  { code: 'CHANGEMENT_POSTE', label: 'Changement de poste ou de fonction', categorie: 'EMBAUCHE' },
  { code: 'DECISION_PROMOTION', label: 'Décision de promotion', categorie: 'EMBAUCHE' },

  { code: 'FICHE_EVALUATION', label: 'Fiche d\'évaluation', categorie: 'EVALUATION' },
  { code: 'EVALUATION_PERIODIQUE', label: 'Évaluation périodique', categorie: 'EVALUATION' },
  { code: 'ATTESTATION_FORMATION', label: 'Attestation de formation', categorie: 'EVALUATION' },
  { code: 'ATTESTATION_MISE_A_NIVEAU', label: 'Attestation de mise à niveau', categorie: 'EVALUATION' },

  { code: 'TITRE_CONGE', label: 'Titre de congé', categorie: 'CONGES' },
  { code: 'FICHE_RECUPERATION', label: 'Fiche de récupération', categorie: 'CONGES' },

  { code: 'ATTESTATION_TRAVAIL', label: 'Attestation de travail', categorie: 'ATTESTATIONS' },
  { code: 'CERTIFICAT_TRAVAIL', label: 'Certificat de travail', categorie: 'ATTESTATIONS' },

  { code: 'FICHE_EPI', label: 'Fiche des EPI reçus', categorie: 'SECURITE', essentiel: true },
  { code: 'RAPPORT_INCIDENT', label: 'Rapport d\'incident', categorie: 'SECURITE' },

  { code: 'AVERTISSEMENT', label: 'Avertissement', categorie: 'DISCIPLINE' },
  { code: 'MISE_EN_DEMEURE', label: 'Mise en demeure', categorie: 'DISCIPLINE' },
  { code: 'NOTIFICATION_DISCIPLINAIRE', label: 'Notification disciplinaire', categorie: 'DISCIPLINE' },

  { code: 'PREAVIS', label: 'Préavis', categorie: 'DEPART' },
  { code: 'DECISION_LICENCIEMENT', label: 'Décision de licenciement', categorie: 'DEPART' },
  { code: 'SOLDE_TOUT_COMPTE', label: 'Solde de tout compte', categorie: 'DEPART' },
  { code: 'PV_RESTITUTION_MATERIEL', label: 'Procès-verbal de restitution du matériel', categorie: 'DEPART' },
  { code: 'ATTESTATION_RESTITUTION_BIENS', label: 'Attestation de restitution des biens de l\'entreprise', categorie: 'DEPART' },

  { code: 'AUTRE', label: 'Autre document', categorie: 'AUTRE' },
] as const;

export type TypeDocumentEmploye = (typeof TYPES_DOCUMENT_EMPLOYE)[number]['code'];
export const CODES_DOCUMENT_EMPLOYE = TYPES_DOCUMENT_EMPLOYE.map((t) => t.code) as string[];
export const CODES_ESSENTIELS = TYPES_DOCUMENT_EMPLOYE.filter((t) => 'essentiel' in t && t.essentiel).map((t) => t.code) as string[];
