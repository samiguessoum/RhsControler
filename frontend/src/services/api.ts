import axios, { AxiosError, AxiosInstance } from 'axios';
import { useAuthStore } from '@/store/auth.store';
import type {
  User,
  Client,
  Contrat,
  FichePrevisionnelleOptions,
  HistoriqueFicheSite,
  FichesAFaire,
  ContenuRapport,
  Intervention,
  Prestation,
  DashboardStats,
  Alerte,
  LoginResponse,
  ImportPreviewResult,
  CreateClientInput,
  CreateContratInput,
  CreateContratResponse,
  CreateInterventionInput,
  Employe,
  Poste,
  Produit,
  MouvementStock,
  CreateProduitInput,
  CreateMouvementInput,
  StockStats,
  StockAlerte,
  Conge,
  JourWeekendTravaille,
  SoldeConge,
  CreateCongeInput,
  ApprouverCongeInput,
  CreateWeekendTravailleInput,
  UpdateSoldeInput,
  RHDashboard,
  EmployeRecap,
  RecuperationEmploye,
  RecuperationAccordee,
  MouvementConge,
  // Tiers
  Tiers,
  Contact,
  Adresse,
  CompteBancaire,
  ModePaiement,
  ConditionPaiement,
  CreateTiersInput,
  CreateContactInput,
  CreateAdresseInput,
  CreateCompteBancaireInput,
  TiersStats,
  TypeTiers,
  // Produits/Services
  ProduitService,
  CategorieProduit,
  Entrepot,
  PrixFournisseur,
  PrixClient,
  MouvementStockPS,
  CreateProduitServiceInput,
  CreateCategorieProduitInput,
  CreateEntrepotInput,
  CreatePrixFournisseurInput,
  CreatePrixClientInput,
  CreateMouvementPSInput,
  ProduitsServicesStats,
  ProduitServiceAlerte,
  TypeProduit,
  // Commerce
  Devis,
  Commande,
  Facture,
  Paiement,
  CreateDevisInput,
  CreateCommandeInput,
  CreateFactureInput,
  CreatePaiementInput,
  FactureType,
  FactureRelance,
  CreateFactureRelanceInput,
  // Commandes Fournisseurs
  CommandeFournisseur,
  CreateCommandeFournisseurInput,
  ReceptionCommandeFournisseurInput,
  CommandeFournisseurStatut,
  // Facturation
  FactureFournisseur,
  FactureFournisseurStatut,
  CreateFactureFournisseurInput,
  CreatePaiementFournisseurInput,
  Charge,
  TypeCharge,
  ChargeStatut,
  CreateChargeInput,
  CreatePaiementChargeInput,
  PaiementDivers,
  CreatePaiementDiversInput,
  // Settings
  CompanySettings,
  UpdateCompanySettingsInput,
  // Zoning / Terrain
  ControlStatus,
  DeviceTypeConfig,
  FieldIntervention,
  PeriodeFrequence,
} from '@/types';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor - add token
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor - handle 401
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// ============ AUTH ============
export const authApi = {
  login: async (email: string, password: string): Promise<LoginResponse> => {
    const { data } = await api.post('/auth/login', { email, password });
    return data;
  },

  me: async (): Promise<User> => {
    const { data } = await api.get('/auth/me');
    return data.user;
  },

  logout: async (): Promise<void> => {
    await api.post('/auth/logout');
  },

  // Renvoie le nouveau jeton de session (les anciens sont invalidés)
  changePassword: async (currentPassword: string, newPassword: string): Promise<string | undefined> => {
    const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
    return data.token;
  },
};

// ============ USERS ============
export const usersApi = {
  list: async (): Promise<User[]> => {
    const { data } = await api.get('/users');
    return data.users;
  },

  get: async (id: string): Promise<User> => {
    const { data } = await api.get(`/users/${id}`);
    return data.user;
  },

  create: async (userData: Partial<User> & { password: string; createEmploye?: { posteIds: string[]; dateEntree?: string } }): Promise<User> => {
    const { data } = await api.post('/users', userData);
    return data.user;
  },

  update: async (id: string, userData: Partial<User>): Promise<User> => {
    const { data } = await api.put(`/users/${id}`, userData);
    return data.user;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/users/${id}`);
  },

  permanentDelete: async (id: string): Promise<void> => {
    await api.delete(`/users/${id}/permanent`);
  },

  usages: async (id: string): Promise<DeletionUsages> => {
    const { data } = await api.get(`/users/${id}/usages`);
    return data;
  },
};

// Opérations rattachées à une personne, affichées avant suppression
export interface DeletionUsages {
  aRemplacer: { kind: 'intervention' | 'fiche_terrain' | 'contrat'; id: string; libelle: string; date: string | null; statut: string }[];
  historique: Record<string, number>;
  compteLie?: { prenom: string; nom: string; email?: string } | null;
}

// ============ EMPLOYES ============
export const employesApi = {
  list: async (): Promise<Employe[]> => {
    const { data } = await api.get('/employes');
    return data.employes;
  },

  get: async (id: string): Promise<Employe> => {
    const { data } = await api.get(`/employes/${id}`);
    return data.employe;
  },

  create: async (payload: { prenom: string; nom: string; posteIds: string[]; salaireBase?: number; dateEntree?: string }): Promise<Employe> => {
    const { data } = await api.post('/employes', payload);
    return data.employe;
  },

  update: async (id: string, payload: Partial<{ prenom: string; nom: string; posteIds: string[]; salaireBase: number | null; dateEntree: string | null }>): Promise<Employe> => {
    const { data } = await api.put(`/employes/${id}`, payload);
    return data.employe;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/employes/${id}`);
  },

  usages: async (id: string): Promise<DeletionUsages> => {
    const { data } = await api.get(`/employes/${id}/usages`);
    return data;
  },
};

// ============ POSTES ============
export const postesApi = {
  list: async (actif?: boolean): Promise<Poste[]> => {
    const { data } = await api.get('/postes', { params: { actif } });
    return data.postes;
  },

  get: async (id: string): Promise<Poste> => {
    const { data } = await api.get(`/postes/${id}`);
    return data.poste;
  },

  create: async (payload: { nom: string }): Promise<Poste> => {
    const { data } = await api.post('/postes', payload);
    return data.poste;
  },

  update: async (id: string, payload: Partial<{ nom: string; actif: boolean }>): Promise<Poste> => {
    const { data } = await api.put(`/postes/${id}`, payload);
    return data.poste;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/postes/${id}`);
  },
};

// ============ CLIENTS ============
export const clientsApi = {
  list: async (params?: { search?: string; actif?: boolean; page?: number; limit?: number }) => {
    const { data } = await api.get('/clients', { params });
    return { clients: data.clients as Client[], pagination: data.pagination };
  },

  get: async (id: string): Promise<Client> => {
    const { data } = await api.get(`/clients/${id}`);
    return data.client;
  },

  create: async (clientData: CreateClientInput): Promise<Client> => {
    const { data } = await api.post('/clients', clientData);
    return data.client;
  },

  update: async (id: string, clientData: Partial<CreateClientInput & { actif: boolean }>): Promise<Client> => {
    const { data } = await api.put(`/clients/${id}`, clientData);
    return data.client;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/clients/${id}`);
  },
};

// ============ PRESTATIONS ============
export const prestationsApi = {
  list: async (actif?: boolean): Promise<Prestation[]> => {
    const { data } = await api.get('/prestations', { params: { actif } });
    return data.prestations;
  },

  create: async (payload: { nom: string; ordre?: number; description?: string }): Promise<Prestation> => {
    const { data } = await api.post('/prestations', payload);
    return data.prestation;
  },

  update: async (
    id: string,
    updates: { nom?: string; ordre?: number; description?: string; actif?: boolean }
  ): Promise<Prestation> => {
    const { data } = await api.put(`/prestations/${id}`, updates);
    return data.prestation;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/prestations/${id}`);
  },
};

// ============ CONTRATS ============
export const contratsApi = {
  list: async (params?: { clientId?: string; statut?: string; type?: string; page?: number; limit?: number }) => {
    const { data } = await api.get('/contrats', { params });
    return { contrats: data.contrats as Contrat[], pagination: data.pagination };
  },

  get: async (id: string): Promise<Contrat> => {
    const { data } = await api.get(`/contrats/${id}`);
    return data.contrat;
  },

  create: async (contratData: CreateContratInput): Promise<CreateContratResponse> => {
    const { data } = await api.post('/contrats', contratData);
    return { ...data.contrat, planning: data.planning };
  },

  update: async (id: string, contratData: Partial<CreateContratInput>): Promise<Contrat> => {
    const { data } = await api.put(`/contrats/${id}`, contratData);
    return data.contrat;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/contrats/${id}`);
  },

  /** PDF de la fiche prévisionnelle ; `enregistrer` mémorise les réglages sur le contrat. */
  fichePrevisionnelle: async (id: string, options: FichePrevisionnelleOptions, enregistrer = false): Promise<Blob> => {
    const response = await api.post(`/contrats/${id}/fiche-previsionnelle.pdf`, { options, enregistrer }, { responseType: 'blob' });
    return new Blob([response.data], { type: 'application/pdf' });
  },

  /** Réalisé d'une année par site (fiche N+1, à titre indicatif) et fréquence du contrat. */
  fichePrevisionnelleHistorique: async (id: string, annee: number): Promise<{
    annee: number;
    sites: HistoriqueFicheSite[];
    frequenceContrat: { jours: number | null; mois: number | null };
  }> => {
    const { data } = await api.get(`/contrats/${id}/fiche-previsionnelle/historique`, { params: { annee } });
    return data;
  },
};

// ============ INTERVENTIONS ============
export const interventionsApi = {
  list: async (params?: {
    clientId?: string;
    contratId?: string;
    siteId?: string;
    employeId?: string;
    type?: string;
    statut?: string;
    prestation?: string;
    dateDebut?: string;
    dateFin?: string;
    page?: number;
    limit?: number;
    sort?: 'asc' | 'desc';
  }) => {
    const { data } = await api.get('/interventions', { params });
    return { interventions: data.interventions as Intervention[], pagination: data.pagination };
  },

  aPlanifier: async (days?: number): Promise<Intervention[]> => {
    const { data } = await api.get('/interventions/a-planifier', { params: { days } });
    return data.interventions;
  },

  enRetard: async (): Promise<Intervention[]> => {
    const { data } = await api.get('/interventions/en-retard');
    return data.interventions;
  },

  semaine: async (): Promise<Intervention[]> => {
    const { data } = await api.get('/interventions/semaine');
    return data.interventions;
  },

  get: async (id: string): Promise<Intervention> => {
    const { data } = await api.get(`/interventions/${id}`);
    return data.intervention;
  },

  create: async (interventionData: CreateInterventionInput): Promise<Intervention> => {
    const { data } = await api.post('/interventions', interventionData);
    return data.intervention;
  },

  update: async (id: string, interventionData: Partial<CreateInterventionInput>): Promise<Intervention> => {
    const { data } = await api.put(`/interventions/${id}`, interventionData);
    return data.intervention;
  },

  realiser: async (id: string, options?: { notesTerrain?: string; creerProchaine?: boolean; dateRealisee?: string }) => {
    const { data } = await api.put(`/interventions/${id}/realiser`, options);
    return data;
  },

  reporter: async (id: string, nouvelleDatePrevue: string, raison: string) => {
    const { data } = await api.post(`/interventions/${id}/reporter`, { nouvelleDatePrevue, raison });
    return data.intervention;
  },

  annuler: async (id: string, raison: string) => {
    const { data } = await api.post(`/interventions/${id}/annuler`, { raison });
    return data.intervention;
  },

  // Démarre (ou reprend) la fiche terrain structurée liée à cette visite planifiée
  startFieldReport: async (id: string) => {
    const { data } = await api.post(`/interventions/${id}/field-report`);
    return data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/interventions/${id}`);
  },

  getLastNotes: async (clientId: string, siteId?: string): Promise<{
    previousIntervention: {
      id: string;
      type: string;
      dateRealisee: string;
      notesTerrain: string;
      site?: { id: string; nom: string };
    } | null;
  }> => {
    const { data } = await api.get(`/interventions/last-notes/${clientId}`, {
      params: siteId ? { siteId } : undefined,
    });
    return data;
  },

  downloadAttestationPassage: async (
    id: string,
    options?: { garantieMois?: number; ville?: string }
  ): Promise<Blob> => {
    const response = await api.get(`/interventions/${id}/attestation-passage.pdf`, {
      params: options,
      responseType: 'blob',
    });
    return new Blob([response.data], {
      type: 'application/pdf',
    });
  },

  getAttestationBody: async (
    id: string,
    options?: { garantieMois?: number; ville?: string }
  ): Promise<{ bodyText: string; hasCustomTemplate: boolean }> => {
    const { data } = await api.get(`/interventions/${id}/attestation-passage/body`, {
      params: options,
    });
    return data;
  },

  updateAttestationBody: async (
    id: string,
    payload: { bodyText: string; garantieMois?: number; ville?: string }
  ): Promise<{ templateSaved: string }> => {
    const { data } = await api.put(`/interventions/${id}/attestation-passage/body`, payload);
    return data;
  },

  downloadAttestationGarantie: async (
    id: string,
    options?: { garantieMois?: number; ville?: string }
  ): Promise<Blob> => {
    const response = await api.get(`/interventions/${id}/attestation-garantie.pdf`, {
      params: options,
      responseType: 'blob',
    });
    return new Blob([response.data], {
      type: 'application/pdf',
    });
  },

  getAttestationGarantieBody: async (
    id: string,
    options?: { garantieMois?: number; ville?: string }
  ): Promise<{ bodyText: string; hasCustomTemplate: boolean }> => {
    const { data } = await api.get(`/interventions/${id}/attestation-garantie/body`, {
      params: options,
    });
    return data;
  },

  updateAttestationGarantieBody: async (
    id: string,
    payload: { bodyText: string; garantieMois?: number; ville?: string }
  ): Promise<{ templateSaved: string }> => {
    const { data } = await api.put(`/interventions/${id}/attestation-garantie/body`, payload);
    return data;
  },

  downloadAttestationControle: async (
    id: string,
    options?: { garantieMois?: number; ville?: string }
  ): Promise<Blob> => {
    const response = await api.get(`/interventions/${id}/attestation-controle.pdf`, {
      params: options,
      responseType: 'blob',
    });
    return new Blob([response.data], {
      type: 'application/pdf',
    });
  },

  getAttestationControleBody: async (
    id: string,
    options?: { garantieMois?: number; ville?: string }
  ): Promise<{ bodyText: string; hasCustomTemplate: boolean }> => {
    const { data } = await api.get(`/interventions/${id}/attestation-controle/body`, {
      params: options,
    });
    return data;
  },

  updateAttestationControleBody: async (
    id: string,
    payload: { bodyText: string; garantieMois?: number; ville?: string }
  ): Promise<{ templateSaved: string }> => {
    const { data } = await api.put(`/interventions/${id}/attestation-controle/body`, payload);
    return data;
  },
};

// ============ DASHBOARD ============
export const dashboardApi = {
  stats: async (): Promise<DashboardStats> => {
    const { data } = await api.get('/dashboard/stats');
    return data.stats;
  },

  statsExtended: async (): Promise<{
    stats: {
      aPlanifier: number;
      enRetard: number;
      controles30j: number;
      contratsEnAlerte: number;
      ponctuelAlerte: number;
      contratsAnnuelsFinProche: number;
      interventionsAujourdhui: number;
      realiseeAujourdhui: number;
      totalMois: number;
      realiseeMois: number;
      annuleeMois: number;
      enAttenteMois: number;
      tauxRealisationMois: number;
      tendanceTaux: number;
      tendanceVolume: number;
      totalClients: number;
      totalContrats: number;
    };
    prochains7Jours: {
      date: string;
      jour: string;
      jourComplet: string;
      count: number;
      isToday: boolean;
    }[];
    moisCourant: string;
  }> => {
    const { data } = await api.get('/dashboard/stats-extended');
    return data;
  },

  aujourdhui: async (): Promise<{ interventions: Intervention[]; count: number }> => {
    const { data } = await api.get('/dashboard/aujourdhui');
    return data;
  },

  alertes: async (): Promise<{ alertes: Alerte[]; count: number }> => {
    const { data } = await api.get('/dashboard/alertes');
    return data;
  },

  employesStats: async (): Promise<{
    employes: {
      id: string;
      nom: string;
      prenom: string;
      postes: { id: string; nom: string }[];
      totalMissionsSemaine: number;
      missionsRealisees: number;
      missionsAVenir: number;
      dureeTotaleSemaine: number;
      heuresTravaillees: number;
      missionsSemaineDerniere: number;
      tendance: number;
      missionsParJour: Record<string, number>;
      detailsMissions: {
        id: string;
        date: string;
        heure: string | null;
        client: string;
        site: string | null;
        adresse: string | null;
        statut: string;
        duree: number;
      }[];
    }[];
    employesSansMission: {
      id: string;
      nom: string;
      prenom: string;
      postes: { id: string; nom: string }[];
      totalMissionsSemaine: number;
    }[];
    topEmployes: {
      id: string;
      nom: string;
      prenom: string;
      totalMissionsSemaine: number;
      heuresTravaillees: number;
      tendance: number;
    }[];
    stats: {
      totalEmployes: number;
      employesAvecMission: number;
      employesSansMissionCount: number;
      totalMissionsSemaine: number;
      totalMissionsAssignees: number;
      totalMissionsNonAssignees: number;
      moyenneMissionsParEmploye: number;
    };
    periode: {
      debut: string;
      fin: string;
      debutFormate: string;
      finFormate: string;
    };
  }> => {
    const { data } = await api.get('/dashboard/employes-stats');
    return data;
  },

  operationsStats: async (): Promise<{
    parType: { type: string; count: number }[];
    parStatut: { statut: string; count: number }[];
    parPrestation: { prestation: string; count: number }[];
    topClients: { clientId: string; nomEntreprise: string; count: number }[];
    semaineParJour: {
      date: string;
      jour: string;
      jourCourt: string;
      count: number;
      isToday: boolean;
    }[];
    durees: {
      moyenne: number;
      total: number;
      totalHeures: number;
      count: number;
    };
    moisCourant: string;
  }> => {
    const { data } = await api.get('/dashboard/operations-stats');
    return data;
  },
};

// ============ IMPORT/EXPORT ============
export const importExportApi = {
  exportClients: () => `${API_URL}/export/clients`,
  exportContrats: () => `${API_URL}/export/contrats`,
  exportInterventions: (params?: { dateDebut?: string; dateFin?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.dateDebut) searchParams.set('dateDebut', params.dateDebut);
    if (params?.dateFin) searchParams.set('dateFin', params.dateFin);
    return `${API_URL}/export/interventions${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
  },
  exportEmployes: () => `${API_URL}/export/employes`,
  exportGoogleCalendar: (params?: { dateDebut?: string; dateFin?: string; statuts?: string[]; clientId?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.dateDebut) searchParams.set('dateDebut', params.dateDebut);
    if (params?.dateFin) searchParams.set('dateFin', params.dateFin);
    if (params?.statuts) searchParams.set('statuts', params.statuts.join(','));
    if (params?.clientId) searchParams.set('clientId', params.clientId);
    return `${API_URL}/export/google-calendar${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
  },
  downloadGoogleCalendar: async (params?: { dateDebut?: string; dateFin?: string; statuts?: string[]; clientId?: string }): Promise<Blob> => {
    const searchParams = new URLSearchParams();
    if (params?.dateDebut) searchParams.set('dateDebut', params.dateDebut);
    if (params?.dateFin) searchParams.set('dateFin', params.dateFin);
    if (params?.statuts) searchParams.set('statuts', params.statuts.join(','));
    if (params?.clientId) searchParams.set('clientId', params.clientId);
    const { data } = await api.get(`/export/google-calendar${searchParams.toString() ? '?' + searchParams.toString() : ''}`, {
      responseType: 'blob',
    });
    return data;
  },

  getTemplate: (type: 'clients' | 'contrats' | 'interventions' | 'employes') => `${API_URL}/import/templates/${type}`,

  preview: async (type: string, content: string): Promise<ImportPreviewResult> => {
    const { data } = await api.post('/import/preview', { type, content });
    return data;
  },

  execute: async (type: string, content: string) => {
    const { data } = await api.post('/import/execute', { type, content });
    return data;
  },
};

// ============ RH ============
// ============ DOSSIER DU PERSONNEL ============
export interface DocumentEmploye {
  id: string;
  employeId: string;
  type: string;
  titre: string;
  filename: string;
  size?: number | null;
  mimeType?: string | null;
  dateDocument?: string | null;
  dateExpiration?: string | null;
  commentaire?: string | null;
  createdAt: string;
  uploadedBy?: { nom: string; prenom: string } | null;
}

export interface ResumeDossierEmploye {
  id: string;
  prenom: string;
  nom: string;
  dateEntree?: string | null;
  postes: string[];
  actif: boolean;
  nbDocuments: number;
  manquants: string[];
  expires: number;
}

export const dossiersApi = {
  resume: async (): Promise<ResumeDossierEmploye[]> => {
    const { data } = await api.get('/rh/dossiers');
    return data.employes;
  },
  list: async (employeId: string): Promise<DocumentEmploye[]> => {
    const { data } = await api.get(`/employes/${employeId}/documents`);
    return data.documents;
  },
  upload: async (
    employeId: string,
    payload: { fichier: File; type: string; titre?: string; dateDocument?: string; dateExpiration?: string; commentaire?: string },
  ): Promise<DocumentEmploye> => {
    const form = new FormData();
    form.append('type', payload.type);
    if (payload.titre) form.append('titre', payload.titre);
    if (payload.dateDocument) form.append('dateDocument', payload.dateDocument);
    if (payload.dateExpiration) form.append('dateExpiration', payload.dateExpiration);
    if (payload.commentaire) form.append('commentaire', payload.commentaire);
    form.append('fichier', payload.fichier); // en dernier : multer lit les champs texte avant le fichier
    const { data } = await api.post(`/employes/${employeId}/documents`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    return data.document;
  },
  update: async (id: string, payload: Partial<{ type: string; titre: string; dateDocument: string | null; dateExpiration: string | null; commentaire: string | null }>) => {
    const { data } = await api.put(`/employe-documents/${id}`, payload);
    return data.document as DocumentEmploye;
  },
  remove: async (id: string) => {
    await api.delete(`/employe-documents/${id}`);
  },
  download: async (id: string): Promise<Blob> => {
    const { data } = await api.get(`/employe-documents/${id}/download`, { responseType: 'blob' });
    return data;
  },
};

export const rhApi = {
  // Dashboard
  getDashboard: async (): Promise<RHDashboard> => {
    const { data } = await api.get('/rh/dashboard');
    return data;
  },

  // Congés
  listConges: async (params?: {
    employeId?: string;
    statut?: string;
    type?: string;
    dateDebut?: string;
    dateFin?: string;
    page?: number;
    limit?: number;
  }) => {
    const { data } = await api.get('/rh/conges', { params });
    return { conges: data.conges as Conge[], pagination: data.pagination };
  },

  createConge: async (congeData: CreateCongeInput): Promise<{ conge: Conge }> => {
    const { data } = await api.post('/rh/conges', congeData);
    return data;
  },

  approuverConge: async (id: string, payload: ApprouverCongeInput): Promise<{ conge: Conge }> => {
    const { data } = await api.put(`/rh/conges/${id}/approuver`, payload);
    return data;
  },

  annulerConge: async (id: string): Promise<void> => {
    await api.delete(`/rh/conges/${id}`);
  },

  // Weekend travaillés
  listWeekendTravailles: async (params?: {
    employeId?: string;
    dateDebut?: string;
    dateFin?: string;
  }): Promise<{ jours: JourWeekendTravaille[] }> => {
    const { data } = await api.get('/rh/weekend-travailles', { params });
    return data;
  },

  createWeekendTravaille: async (payload: CreateWeekendTravailleInput): Promise<{ jour: JourWeekendTravaille }> => {
    const { data } = await api.post('/rh/weekend-travailles', payload);
    return data;
  },

  deleteWeekendTravaille: async (id: string): Promise<void> => {
    await api.delete(`/rh/weekend-travailles/${id}`);
  },

  // Soldes
  getSoldes: async (params?: { employeId?: string; annee?: number }): Promise<{ soldes: SoldeConge[] }> => {
    const { data } = await api.get('/rh/soldes', { params });
    return data;
  },

  updateSolde: async (payload: UpdateSoldeInput): Promise<{ solde: SoldeConge }> => {
    const { data } = await api.put('/rh/soldes', payload);
    return data;
  },

  listMouvements: async (params?: { employeId?: string; annee?: number }): Promise<{ mouvements: MouvementConge[] }> => {
    const { data } = await api.get('/rh/soldes/mouvements', { params });
    return data;
  },

  // Récap employé
  getEmployeRecap: async (employeId: string, annee?: number): Promise<EmployeRecap> => {
    const { data } = await api.get(`/rh/employes/${employeId}/recap`, { params: { annee } });
    return data;
  },

  // Récupérations accordées
  listRecuperations: async (params?: { annee?: number; employeId?: string }): Promise<{ recuperations: RecuperationEmploye[]; annee: number }> => {
    const { data } = await api.get('/rh/recuperations', { params });
    return data;
  },

  accorderRecuperation: async (payload: { employeId: string; nbJours: number; motif?: string; annee?: number }): Promise<{ accordee: RecuperationAccordee }> => {
    const { data } = await api.post('/rh/recuperations/accorder', payload);
    return data;
  },

  deleteRecuperationAccordee: async (id: string): Promise<void> => {
    await api.delete(`/rh/recuperations/accordees/${id}`);
  },
};

// ============ TIERS ============
export const tiersApi = {
  // Liste et CRUD
  list: async (params?: {
    search?: string;
    typeTiers?: TypeTiers;
    actif?: boolean;
    formeJuridique?: string;
    secteur?: string;
    page?: number;
    limit?: number;
  }) => {
    const { data } = await api.get('/tiers', { params });
    return { tiers: data.tiers as Tiers[], pagination: data.pagination };
  },

  get: async (id: string): Promise<Tiers> => {
    const { data } = await api.get(`/tiers/${id}`);
    return data.tiers;
  },

  create: async (tiersData: CreateTiersInput): Promise<{ tiers: Tiers }> => {
    const { data } = await api.post('/tiers', tiersData);
    return data;
  },

  update: async (id: string, tiersData: Partial<CreateTiersInput & { actif: boolean }>): Promise<{ tiers: Tiers }> => {
    const { data } = await api.put(`/tiers/${id}`, tiersData);
    return data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/tiers/${id}`);
  },

  convertirProspect: async (id: string): Promise<{ tiers: Tiers; message: string }> => {
    const { data } = await api.post(`/tiers/${id}/convertir`);
    return data;
  },

  getStats: async (): Promise<TiersStats> => {
    const { data } = await api.get('/tiers/stats');
    return data.stats;
  },

  // Contacts
  addContact: async (tiersId: string, contact: CreateContactInput): Promise<{ contact: Contact }> => {
    const { data } = await api.post(`/tiers/${tiersId}/contacts`, contact);
    return data;
  },

  updateContact: async (tiersId: string, contactId: string, contact: Partial<CreateContactInput & { actif: boolean }>): Promise<{ contact: Contact }> => {
    const { data } = await api.put(`/tiers/${tiersId}/contacts/${contactId}`, contact);
    return data;
  },

  deleteContact: async (tiersId: string, contactId: string): Promise<void> => {
    await api.delete(`/tiers/${tiersId}/contacts/${contactId}`);
  },

  // Adresses
  addAdresse: async (tiersId: string, adresse: CreateAdresseInput): Promise<{ adresse: Adresse }> => {
    const { data } = await api.post(`/tiers/${tiersId}/adresses`, adresse);
    return data;
  },

  updateAdresse: async (tiersId: string, adresseId: string, adresse: Partial<CreateAdresseInput & { actif: boolean }>): Promise<{ adresse: Adresse }> => {
    const { data } = await api.put(`/tiers/${tiersId}/adresses/${adresseId}`, adresse);
    return data;
  },

  deleteAdresse: async (tiersId: string, adresseId: string): Promise<void> => {
    await api.delete(`/tiers/${tiersId}/adresses/${adresseId}`);
  },

  // Comptes bancaires
  addCompteBancaire: async (tiersId: string, compte: CreateCompteBancaireInput): Promise<{ compte: CompteBancaire }> => {
    const { data } = await api.post(`/tiers/${tiersId}/comptes-bancaires`, compte);
    return data;
  },

  updateCompteBancaire: async (tiersId: string, compteId: string, compte: Partial<CreateCompteBancaireInput & { actif: boolean }>): Promise<{ compte: CompteBancaire }> => {
    const { data } = await api.put(`/tiers/${tiersId}/comptes-bancaires/${compteId}`, compte);
    return data;
  },

  deleteCompteBancaire: async (tiersId: string, compteId: string): Promise<void> => {
    await api.delete(`/tiers/${tiersId}/comptes-bancaires/${compteId}`);
  },
};

// ============ RÉFÉRENTIELS ============
export const referentielsApi = {
  getModesPaiement: async (): Promise<ModePaiement[]> => {
    const { data } = await api.get('/modes-paiement');
    return data.modes;
  },

  createModePaiement: async (mode: { code: string; libelle: string; ordre?: number }): Promise<{ mode: ModePaiement }> => {
    const { data } = await api.post('/modes-paiement', mode);
    return data;
  },

  getConditionsPaiement: async (): Promise<ConditionPaiement[]> => {
    const { data } = await api.get('/conditions-paiement');
    return data.conditions;
  },

  createConditionPaiement: async (condition: { code: string; libelle: string; nbJours?: number; ordre?: number }): Promise<{ condition: ConditionPaiement }> => {
    const { data } = await api.post('/conditions-paiement', condition);
    return data;
  },
};

// ============ PRODUITS/SERVICES (Dolibarr-style) ============
export const produitsServicesApi = {
  // Produits/Services
  list: async (params?: {
    search?: string;
    type?: TypeProduit;
    nature?: string;
    categorieId?: string;
    fournisseurId?: string;
    actif?: boolean;
    stockBas?: boolean;
    enVente?: boolean;
    enAchat?: boolean;
    page?: number;
    limit?: number;
  }) => {
    const { data } = await api.get('/produits-services', { params });
    return { produits: data.produits as ProduitService[], pagination: data.pagination };
  },

  get: async (id: string): Promise<ProduitService> => {
    const { data } = await api.get(`/produits-services/${id}`);
    return data.produit;
  },

  create: async (produitData: CreateProduitServiceInput): Promise<ProduitService> => {
    const { data } = await api.post('/produits-services', produitData);
    return data.produit;
  },

  update: async (id: string, produitData: Partial<CreateProduitServiceInput & { actif: boolean }>): Promise<ProduitService> => {
    const { data } = await api.put(`/produits-services/${id}`, produitData);
    return data.produit;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`/produits-services/${id}`);
    return data;
  },

  createMouvement: async (id: string, mouvementData: CreateMouvementPSInput): Promise<MouvementStockPS> => {
    const { data } = await api.post(`/produits-services/${id}/mouvement`, mouvementData);
    return data.mouvement;
  },

  getStats: async (): Promise<ProduitsServicesStats> => {
    const { data } = await api.get('/produits-services/stats');
    return data.stats;
  },

  getAlertes: async (): Promise<{ alertes: ProduitServiceAlerte[]; count: number }> => {
    const { data } = await api.get('/produits-services/alertes');
    return data;
  },

  uploadFicheTechnique: async (id: string, file: File): Promise<{ id: string; ficheTechniqueUrl: string; ficheTechniqueNom: string }> => {
    const formData = new FormData();
    formData.append('ficheTechnique', file);
    const { data } = await api.post(`/produits-services/${id}/fiche-technique`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  deleteFicheTechnique: async (id: string): Promise<{ success: boolean }> => {
    const { data } = await api.delete(`/produits-services/${id}/fiche-technique`);
    return data;
  },

  // Fiches techniques multiples
  uploadFichesTechniques: async (produitId: string, files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append('fiches', f));
    const { data } = await api.post(`/produits-services/${produitId}/fiches-techniques`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  deleteFicheTechniqueById: async (ficheId: string): Promise<{ success: boolean }> => {
    const { data } = await api.delete(`/fiches-techniques/${ficheId}`);
    return data;
  },
};

// ============ CATEGORIES PRODUITS ============
export const categoriesProduitsApi = {
  list: async (params?: { search?: string; actif?: boolean; parentId?: string }): Promise<CategorieProduit[]> => {
    const { data } = await api.get('/categories-produits', { params });
    return data.categories;
  },

  get: async (id: string): Promise<CategorieProduit> => {
    const { data } = await api.get(`/categories-produits/${id}`);
    return data.categorie;
  },

  create: async (categorieData: CreateCategorieProduitInput): Promise<CategorieProduit> => {
    const { data } = await api.post('/categories-produits', categorieData);
    return data.categorie;
  },

  update: async (id: string, categorieData: Partial<CreateCategorieProduitInput & { actif: boolean }>): Promise<CategorieProduit> => {
    const { data } = await api.put(`/categories-produits/${id}`, categorieData);
    return data.categorie;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`/categories-produits/${id}`);
    return data;
  },
};

// ============ ENTREPOTS ============
export const entrepotsApi = {
  list: async (params?: { search?: string; actif?: boolean }): Promise<Entrepot[]> => {
    const { data } = await api.get('/entrepots', { params });
    return data.entrepots;
  },

  get: async (id: string): Promise<Entrepot> => {
    const { data } = await api.get(`/entrepots/${id}`);
    return data.entrepot;
  },

  create: async (entrepotData: CreateEntrepotInput): Promise<Entrepot> => {
    const { data } = await api.post('/entrepots', entrepotData);
    return data.entrepot;
  },

  update: async (id: string, entrepotData: Partial<CreateEntrepotInput & { actif: boolean }>): Promise<Entrepot> => {
    const { data } = await api.put(`/entrepots/${id}`, entrepotData);
    return data.entrepot;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`/entrepots/${id}`);
    return data;
  },
};

// ============ PRIX FOURNISSEURS ============
export const prixFournisseursApi = {
  list: async (params?: { produitId?: string; fournisseurId?: string; actif?: boolean }): Promise<PrixFournisseur[]> => {
    const { data } = await api.get('/prix-fournisseurs', { params });
    return data.prix;
  },

  create: async (prixData: CreatePrixFournisseurInput): Promise<PrixFournisseur> => {
    const { data } = await api.post('/prix-fournisseurs', prixData);
    return data.prix;
  },

  update: async (id: string, prixData: Partial<Omit<CreatePrixFournisseurInput, 'produitId' | 'fournisseurId'> & { actif: boolean }>): Promise<PrixFournisseur> => {
    const { data } = await api.put(`/prix-fournisseurs/${id}`, prixData);
    return data.prix;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`/prix-fournisseurs/${id}`);
    return data;
  },
};

// ============ PRIX CLIENTS ============
export const prixClientsApi = {
  list: async (params?: { produitId?: string; clientId?: string; actif?: boolean }): Promise<PrixClient[]> => {
    const { data } = await api.get('/prix-clients', { params });
    return data.prix;
  },

  create: async (prixData: CreatePrixClientInput): Promise<PrixClient> => {
    const { data } = await api.post('/prix-clients', prixData);
    return data.prix;
  },

  update: async (id: string, prixData: Partial<Omit<CreatePrixClientInput, 'produitId' | 'clientId'> & { actif: boolean }>): Promise<PrixClient> => {
    const { data } = await api.put(`/prix-clients/${id}`, prixData);
    return data.prix;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`/prix-clients/${id}`);
    return data;
  },
};

// ============ COMMERCE ============
export const commerceApi = {
  // Devis
  listDevis: async (params?: { search?: string; clientId?: string; statut?: string; page?: number; limit?: number }) => {
    const { data } = await api.get('/commerce/devis', { params });
    return { devis: data.devis as Devis[], pagination: data.pagination };
  },
  getDevis: async (id: string): Promise<Devis> => {
    const { data } = await api.get(`/commerce/devis/${id}`);
    return data.devis;
  },
  createDevis: async (payload: CreateDevisInput): Promise<Devis> => {
    const { data } = await api.post('/commerce/devis', payload);
    return data.devis;
  },
  updateDevis: async (id: string, payload: Partial<CreateDevisInput & { statut: string }>): Promise<Devis> => {
    const { data } = await api.put(`/commerce/devis/${id}`, payload);
    return data.devis;
  },
  deleteDevis: async (id: string): Promise<void> => {
    await api.delete(`/commerce/devis/${id}`);
  },
  validerDevis: async (id: string): Promise<{ devis: Devis; message: string }> => {
    const { data } = await api.post(`/commerce/devis/${id}/valider`);
    return data;
  },
  convertirDevisCommande: async (id: string): Promise<{ commande: Commande; message: string }> => {
    const { data } = await api.post(`/commerce/devis/${id}/convertir-commande`);
    return data;
  },

  // Commandes
  listCommandes: async (params?: { search?: string; clientId?: string; statut?: string; page?: number; limit?: number }) => {
    const { data } = await api.get('/commerce/commandes', { params });
    return { commandes: data.commandes as Commande[], pagination: data.pagination };
  },
  getCommande: async (id: string): Promise<Commande> => {
    const { data } = await api.get(`/commerce/commandes/${id}`);
    return data.commande;
  },
  createCommande: async (payload: CreateCommandeInput): Promise<Commande> => {
    const { data } = await api.post('/commerce/commandes', payload);
    return data.commande;
  },
  updateCommande: async (id: string, payload: Partial<CreateCommandeInput & { statut: string }>): Promise<Commande> => {
    const { data } = await api.put(`/commerce/commandes/${id}`, payload);
    return data.commande;
  },
  deleteCommande: async (id: string): Promise<void> => {
    await api.delete(`/commerce/commandes/${id}`);
  },
  validerCommande: async (id: string, payload: {
    refBonCommandeClient: string;
    dateCommande?: string;
    dateLivraisonSouhaitee?: string;
    notes?: string;
    conditions?: string;
  }): Promise<{ commande: Commande; message: string }> => {
    const { data } = await api.post(`/commerce/commandes/${id}/valider`, payload);
    return data;
  },
  convertirCommandeFacture: async (id: string): Promise<{ facture: Facture; message: string }> => {
    const { data } = await api.post(`/commerce/commandes/${id}/convertir-facture`);
    return data;
  },

  // Pipeline ventes
  getPipelineVentes: async (): Promise<Commande[]> => {
    const { data } = await api.get('/commerce/pipeline');
    return data.commandes;
  },
  updatePipelineStatut: async (id: string, pipelineStatut: import('@/types').PipelineVenteStatut, livraisonDirect?: boolean): Promise<Commande> => {
    const { data } = await api.patch(`/commerce/commandes/${id}/pipeline-statut`, { pipelineStatut, livraisonDirect });
    return data.commande;
  },
  addCommandeToPipeline: async (id: string): Promise<Commande> => {
    const { data } = await api.post(`/commerce/commandes/${id}/pipeline-add`);
    return data.commande;
  },
  removeCommandeFromPipeline: async (id: string): Promise<void> => {
    await api.post(`/commerce/commandes/${id}/pipeline-remove`);
  },

  // Factures
  listFactures: async (params?: { search?: string; clientId?: string; statut?: string; page?: number; limit?: number }) => {
    const { data } = await api.get('/commerce/factures', { params });
    return { factures: data.factures as Facture[], pagination: data.pagination };
  },
  getFacture: async (id: string): Promise<Facture> => {
    const { data } = await api.get(`/commerce/factures/${id}`);
    return data.facture;
  },
  createFacture: async (payload: CreateFactureInput): Promise<Facture> => {
    const { data } = await api.post('/commerce/factures', payload);
    return data.facture;
  },
  updateFacture: async (id: string, payload: Partial<CreateFactureInput & { statut: string; type: FactureType }>): Promise<Facture> => {
    const { data } = await api.put(`/commerce/factures/${id}`, payload);
    return data.facture;
  },
  deleteFacture: async (id: string): Promise<void> => {
    await api.delete(`/commerce/factures/${id}`);
  },
  validerFacture: async (id: string, payload?: {
    delaiPaiementJours?: number;
    dateFacture?: string;
    notes?: string;
    conditions?: string;
  }): Promise<{ facture: Facture; message: string }> => {
    const { data } = await api.post(`/commerce/factures/${id}/valider`, payload || {});
    return data;
  },
  listRelances: async (id: string): Promise<FactureRelance[]> => {
    const { data } = await api.get(`/commerce/factures/${id}/relances`);
    return data.relances;
  },
  createRelance: async (id: string, payload: CreateFactureRelanceInput): Promise<FactureRelance> => {
    const { data } = await api.post(`/commerce/factures/${id}/relances`, payload);
    return data.relance;
  },

  // Paiements
  createPaiement: async (payload: CreatePaiementInput): Promise<Paiement> => {
    const { data } = await api.post('/commerce/paiements', payload);
    return data.paiement;
  },
  updateStatutCheque: async (id: string, statut: string, date?: string): Promise<void> => {
    await api.patch(`/commerce/paiements/${id}/statut-cheque`, { statut, date });
  },
  deletePaiement: async (id: string): Promise<void> => {
    await api.delete(`/commerce/paiements/${id}`);
  },

  // PDF exports
  downloadDevisPdf: async (id: string): Promise<void> => {
    const response = await api.get(`/commerce/devis/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const cd = response.headers['content-disposition'] || '';
    const match = cd.match(/filename="(.+?)"/);
    const filename = match ? match[1] : `devis.pdf`;
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },
  downloadCommandePdf: async (id: string): Promise<void> => {
    const response = await api.get(`/commerce/commandes/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const cd = response.headers['content-disposition'] || '';
    const match = cd.match(/filename="(.+?)"/);
    const filename = match ? match[1] : `commande.pdf`;
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },
  downloadFacturePdf: async (id: string, options?: { duplicata?: boolean }): Promise<void> => {
    const response = await api.get(`/commerce/factures/${id}/pdf`, {
      responseType: 'blob',
      params: options?.duplicata ? { duplicata: 1 } : undefined,
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const cd = response.headers['content-disposition'] || '';
    const match = cd.match(/filename="(.+?)"/);
    const filename = match ? match[1] : `facture.pdf`;
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },

  // ── Bons de Livraison ──────────────────────────────────────────────────────
  listBonsLivraison: async (params?: { clientId?: string; commandeId?: string; statut?: string; search?: string; page?: number; limit?: number }) => {
    const { data } = await api.get('/commerce/bons-livraison', { params });
    return data as { items: import('../types').BonLivraison[]; total: number; page: number; limit: number };
  },
  getBonLivraison: async (id: string) => {
    const { data } = await api.get(`/commerce/bons-livraison/${id}`);
    return data as import('../types').BonLivraison;
  },
  createBonLivraison: async (payload: import('../types').CreateBonLivraisonInput) => {
    const { data } = await api.post('/commerce/bons-livraison', payload);
    return data as import('../types').BonLivraison;
  },
  updateBonLivraison: async (id: string, payload: Partial<import('../types').CreateBonLivraisonInput>) => {
    const { data } = await api.put(`/commerce/bons-livraison/${id}`, payload);
    return data as import('../types').BonLivraison;
  },
  deleteBonLivraison: async (id: string): Promise<void> => {
    await api.delete(`/commerce/bons-livraison/${id}`);
  },
  validerBonLivraison: async (id: string) => {
    const { data } = await api.post(`/commerce/bons-livraison/${id}/valider`);
    return data as import('../types').BonLivraison;
  },
  livrerBonLivraison: async (id: string) => {
    const { data } = await api.post(`/commerce/bons-livraison/${id}/livrer`);
    return data as import('../types').BonLivraison;
  },
  annulerBonLivraison: async (id: string) => {
    const { data } = await api.post(`/commerce/bons-livraison/${id}/annuler`);
    return data as import('../types').BonLivraison;
  },
  creerBLFromCommande: async (commandeId: string) => {
    const { data } = await api.post(`/commerce/commandes/${commandeId}/creer-bl`);
    return data as import('../types').BonLivraison;
  },
  getCommandeProgressionLivraison: async (commandeId: string) => {
    const { data } = await api.get(`/commerce/commandes/${commandeId}/progression-livraison`);
    return data as import('../types').CommandeProgressionLivraison;
  },
  downloadBonLivraisonPdf: async (id: string): Promise<void> => {
    const response = await api.get(`/commerce/bons-livraison/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const cd = response.headers['content-disposition'] || '';
    const match = cd.match(/filename="(.+?)"/);
    const filename = match ? match[1] : `bon-livraison.pdf`;
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },
};

// ============ COMMANDES FOURNISSEURS ============
export const commandesFournisseursApi = {
  list: async (params?: {
    search?: string;
    fournisseurId?: string;
    statut?: CommandeFournisseurStatut;
    page?: number;
    limit?: number;
  }) => {
    const { data } = await api.get('/commandes-fournisseurs', { params });
    return { commandes: data.commandes as CommandeFournisseur[], pagination: data.pagination };
  },

  get: async (id: string): Promise<CommandeFournisseur> => {
    const { data } = await api.get(`/commandes-fournisseurs/${id}`);
    return data.commande;
  },

  create: async (payload: CreateCommandeFournisseurInput): Promise<CommandeFournisseur> => {
    const { data } = await api.post('/commandes-fournisseurs', payload);
    return data.commande;
  },

  update: async (id: string, payload: Partial<CreateCommandeFournisseurInput & { statut: CommandeFournisseurStatut }>): Promise<CommandeFournisseur> => {
    const { data } = await api.put(`/commandes-fournisseurs/${id}`, payload);
    return data.commande;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/commandes-fournisseurs/${id}`);
  },

  reception: async (id: string, payload: ReceptionCommandeFournisseurInput): Promise<{ commande: CommandeFournisseur; message: string }> => {
    const { data } = await api.post(`/commandes-fournisseurs/${id}/reception`, payload);
    return data;
  },

  downloadPdf: async (id: string): Promise<void> => {
    const response = await api.get(`/commandes-fournisseurs/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    window.open(url, '_blank');
  },
  valider: async (id: string): Promise<{ commande: CommandeFournisseur; message: string }> => {
    const { data } = await api.post(`/commandes-fournisseurs/${id}/valider`);
    return data;
  },
};

// ============ FACTURATION ============
export const facturesFournisseursApi = {
  list: async (params?: { search?: string; fournisseurId?: string; statut?: FactureFournisseurStatut; page?: number; limit?: number }) => {
    const { data } = await api.get('/factures-fournisseurs', { params });
    return { factures: data.factures as FactureFournisseur[], pagination: data.pagination };
  },
  get: async (id: string): Promise<FactureFournisseur> => {
    const { data } = await api.get(`/factures-fournisseurs/${id}`);
    return data.facture;
  },
  create: async (payload: CreateFactureFournisseurInput): Promise<FactureFournisseur> => {
    const { data } = await api.post('/factures-fournisseurs', payload);
    return data.facture;
  },
  update: async (id: string, payload: Partial<CreateFactureFournisseurInput & { statut: FactureFournisseurStatut }>): Promise<FactureFournisseur> => {
    const { data } = await api.put(`/factures-fournisseurs/${id}`, payload);
    return data.facture;
  },
  delete: async (id: string): Promise<void> => {
    await api.delete(`/factures-fournisseurs/${id}`);
  },
  createPaiement: async (id: string, payload: CreatePaiementFournisseurInput): Promise<void> => {
    await api.post(`/factures-fournisseurs/${id}/paiements`, payload);
  },
  deletePaiement: async (id: string, paiementId: string): Promise<void> => {
    await api.delete(`/factures-fournisseurs/${id}/paiements/${paiementId}`);
  },
  convertirDepuisCommande: async (commandeId: string): Promise<FactureFournisseur> => {
    const { data } = await api.post(`/factures-fournisseurs/convertir-commande/${commandeId}`);
    return data.facture;
  },
  downloadPdf: async (id: string): Promise<void> => {
    const response = await api.get(`/factures-fournisseurs/${id}/pdf`, { responseType: 'blob' });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    window.open(url, '_blank');
  },
  valider: async (id: string): Promise<{ facture: FactureFournisseur; message: string }> => {
    const { data } = await api.post(`/factures-fournisseurs/${id}/valider`);
    return data;
  },
};

export const chargesApi = {
  list: async (params?: { search?: string; typeCharge?: TypeCharge; categorie?: string; statut?: ChargeStatut; page?: number; limit?: number }) => {
    const { data } = await api.get('/charges', { params });
    return { charges: data.charges as Charge[], pagination: data.pagination };
  },
  get: async (id: string): Promise<Charge> => {
    const { data } = await api.get(`/charges/${id}`);
    return data.charge;
  },
  create: async (payload: CreateChargeInput): Promise<Charge> => {
    const { data } = await api.post('/charges', payload);
    return data.charge;
  },
  update: async (id: string, payload: Partial<CreateChargeInput & { statut: ChargeStatut }>): Promise<Charge> => {
    const { data } = await api.put(`/charges/${id}`, payload);
    return data.charge;
  },
  delete: async (id: string): Promise<void> => {
    await api.delete(`/charges/${id}`);
  },
  annuler: async (id: string): Promise<Charge> => {
    const { data } = await api.post(`/charges/${id}/annuler`);
    return data.charge;
  },
  createPaiement: async (id: string, payload: CreatePaiementChargeInput): Promise<void> => {
    await api.post(`/charges/${id}/paiements`, payload);
  },
  deletePaiement: async (id: string, paiementId: string): Promise<void> => {
    await api.delete(`/charges/${id}/paiements/${paiementId}`);
  },
  getCategories: async (): Promise<string[]> => {
    const { data } = await api.get('/charges/categories');
    return data.categories;
  },
  getStats: async (): Promise<any> => {
    const { data } = await api.get('/charges/stats');
    return data.stats;
  },
};

export const paiementsDiversApi = {
  list: async (params?: { search?: string; typeOperation?: string; categorie?: string; tiersId?: string; page?: number; limit?: number }) => {
    const { data } = await api.get('/paiements-divers', { params });
    return { paiements: data.paiements as PaiementDivers[], pagination: data.pagination };
  },
  get: async (id: string): Promise<PaiementDivers> => {
    const { data } = await api.get(`/paiements-divers/${id}`);
    return data.paiement;
  },
  create: async (payload: CreatePaiementDiversInput): Promise<PaiementDivers> => {
    const { data } = await api.post('/paiements-divers', payload);
    return data.paiement;
  },
  update: async (id: string, payload: Partial<CreatePaiementDiversInput>): Promise<PaiementDivers> => {
    const { data } = await api.put(`/paiements-divers/${id}`, payload);
    return data.paiement;
  },
  delete: async (id: string): Promise<void> => {
    await api.delete(`/paiements-divers/${id}`);
  },
  getCategories: async (): Promise<string[]> => {
    const { data } = await api.get('/paiements-divers/categories');
    return data.categories;
  },
  getStats: async (): Promise<any> => {
    const { data } = await api.get('/paiements-divers/stats');
    return data.stats;
  },
};

export interface EncaissementAnterieur {
  id: string;
  clientId?: string | null;
  client?: { id: string; nomEntreprise: string } | null;
  clientNom?: string | null;
  referenceFacture: string;
  dateFacture?: string | null;
  dateEncaissement: string;
  nature: 'PRESTATION' | 'PRODUIT';
  mode?: string | null;
  montantTTC: number;
  tauxTVA: number;
  montantHT: number;
  montantTVA: number;
  droitTimbre: number;
  notes?: string | null;
  createdBy?: { prenom: string; nom: string };
}

export const encaissementsAnterieursApi = {
  list: async (annee: number): Promise<EncaissementAnterieur[]> => {
    const { data } = await api.get('/facturation/encaissements-anterieurs', { params: { annee } });
    return data.encaissements;
  },
  create: async (payload: Partial<EncaissementAnterieur>) => {
    const { data } = await api.post('/facturation/encaissements-anterieurs', payload);
    return data.encaissement as EncaissementAnterieur;
  },
  update: async (id: string, payload: Partial<EncaissementAnterieur>) => {
    const { data } = await api.put(`/facturation/encaissements-anterieurs/${id}`, payload);
    return data.encaissement as EncaissementAnterieur;
  },
  delete: async (id: string) => {
    await api.delete(`/facturation/encaissements-anterieurs/${id}`);
  },
};

export const facturationStatsApi = {
  getGlobal: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/stats/global', { params: { annee } });
    return data; // Backend returns data directly, not wrapped in stats
  },
  getTva: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/stats/tva', { params: { annee } });
    return data; // Backend returns data directly
  },
  getMarges: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/stats/marges', { params: { annee } });
    return data; // Backend returns data directly
  },
  getCommandesFacturables: async (): Promise<any> => {
    const { data } = await api.get('/facturation/stats/commandes-facturables');
    return data; // Backend returns data directly
  },
  getTresorerie: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/stats/tresorerie', { params: { annee } });
    return data; // Backend returns data directly
  },
  getRetards: async (): Promise<any> => {
    const { data } = await api.get('/facturation/stats/retards');
    return data; // Backend returns data directly
  },
  getAnneesDisponibles: async (): Promise<number[]> => {
    const { data } = await api.get('/facturation/tva/annees');
    return data;
  },
  getG50: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/tva/g50', { params: { annee } });
    return data;
  },
  getMensuel: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/stats/mensuel', { params: { annee } });
    return data;
  },
  getTopClients: async (annee?: number): Promise<any> => {
    const { data } = await api.get('/facturation/stats/top-clients', { params: { annee } });
    return data;
  },
};

// ============ SETTINGS ============
export const settingsApi = {
  getSettings: async (): Promise<CompanySettings> => {
    const { data } = await api.get('/settings');
    return data.settings;
  },

  updateSettings: async (settingsData: UpdateCompanySettingsInput): Promise<{ settings: CompanySettings; message: string }> => {
    const { data } = await api.put('/settings', settingsData);
    return data;
  },

  uploadLogo: async (file: File): Promise<{ settings: CompanySettings; logoPath: string; message: string }> => {
    const formData = new FormData();
    formData.append('logo', file);
    const { data } = await api.post('/settings/logo', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return data;
  },

  uploadLogoCarre: async (file: File): Promise<{ settings: CompanySettings; logoCarrePath: string; message: string }> => {
    const formData = new FormData();
    formData.append('logo', file);
    const { data } = await api.post('/settings/logo-carre', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return data;
  },
};

// ─── Zoning API ───────────────────────────────────────────────────────────────
export const zoningApi = {
  // Numérotation des dispositifs du site : par zone (01 dans chaque zone) ou sur tout le site
  getNumerotation: async (siteId: string): Promise<{ parZone: boolean }> => {
    const { data } = await api.get(`/sites/${siteId}/numerotation`);
    return data;
  },
  setNumerotation: async (siteId: string, parZone: boolean): Promise<{ parZone: boolean }> => {
    const { data } = await api.put(`/sites/${siteId}/numerotation`, { parZone });
    return data;
  },
  // Versions
  listVersions: async (siteId: string) => {
    const { data } = await api.get(`/sites/${siteId}/zoning-versions`);
    return data;
  },
  getVersion: async (id: string) => {
    const { data } = await api.get(`/zoning-versions/${id}`);
    return data;
  },
  createVersion: async (siteId: string, payload: { nom: string; notes?: string }) => {
    const { data } = await api.post(`/sites/${siteId}/zoning-versions`, payload);
    return data;
  },
  updateVersion: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await api.patch(`/zoning-versions/${id}`, payload);
    return data;
  },
  deleteVersion: async (id: string) => {
    await api.delete(`/zoning-versions/${id}`);
  },

  // Zones
  createZone: async (versionId: string, payload: { nom: string; description?: string; etage?: string; ordre?: number }) => {
    const { data } = await api.post(`/zoning-versions/${versionId}/zones`, payload);
    return data;
  },
  updateZone: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await api.patch(`/zones/${id}`, payload);
    return data;
  },
  deleteZone: async (id: string) => {
    await api.delete(`/zones/${id}`);
  },

  // Devices
  listDevices: async (versionId: string, params?: { type?: string; zoneId?: string; statut?: string }) => {
    const { data } = await api.get(`/zoning-versions/${versionId}/devices`, { params });
    return data;
  },
  createDevice: async (zoneId: string, payload: Record<string, unknown>) => {
    const { data } = await api.post(`/zones/${zoneId}/devices`, payload);
    return data;
  },
  createDevicesBulk: async (
    zoneId: string,
    payload: { type: string; displayNumbers: string[]; nom?: string | null; notes?: string | null; statut?: string }
  ): Promise<{ created: number }> => {
    const { data } = await api.post(`/zones/${zoneId}/devices/bulk`, payload);
    return data;
  },
  updateDevice: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await api.patch(`/devices/${id}`, payload);
    return data;
  },
  deleteDevice: async (id: string) => {
    await api.delete(`/devices/${id}`);
  },
  deleteDevicesBulk: async (ids: string[]): Promise<{ supprimes: number; retires: number }> => {
    const { data } = await api.post('/devices/bulk-delete', { ids });
    return data;
  },

  // Types de dispositifs
  listDeviceTypes: async (all = false): Promise<DeviceTypeConfig[]> => {
    const { data } = await api.get('/device-types', { params: all ? { all: 'true' } : undefined });
    return data;
  },
  createDeviceType: async (payload: Partial<DeviceTypeConfig>): Promise<DeviceTypeConfig> => {
    const { data } = await api.post('/device-types', payload);
    return data;
  },
  updateDeviceType: async (id: string, payload: Partial<DeviceTypeConfig>): Promise<DeviceTypeConfig> => {
    const { data } = await api.patch(`/device-types/${id}`, payload);
    return data;
  },
  deleteDeviceType: async (id: string) => {
    await api.delete(`/device-types/${id}`);
  },

  // ControlStatus
  listControlStatuses: async (): Promise<ControlStatus[]> => {
    const { data } = await api.get('/control-statuses');
    return data;
  },

  // Import zoning
  downloadImportTemplate: (versionId: string) =>
    `${api.defaults.baseURL}/zoning-versions/${versionId}/import-template`,
  importZoning: async (versionId: string, file: File): Promise<{
    createdZones: number;
    createdDevices: number;
    skippedRows: number;
    skipped?: { line: number; reason: string }[];
  }> => {
    const form = new FormData();
    form.append('file', file);
    const { data } = await api.post(`/zoning-versions/${versionId}/import`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
};

// ─── Field Interventions API ──────────────────────────────────────────────────
export const fieldInterventionsApi = {
  list: async (params?: {
    siteId?: string; clientId?: string; statut?: string; type?: string;
    dateFrom?: string; dateTo?: string; search?: string; page?: number; limit?: number;
  }) => {
    const { data } = await api.get('/field-interventions', { params });
    return data;
  },
  /** Tout ce qui attend une action : visites réalisées sans fiche, fiches en cours, fiches à valider. */
  aFaire: async (siteId?: string): Promise<FichesAFaire> => {
    const { data } = await api.get('/field-interventions/a-faire', { params: { siteId } });
    return data;
  },
  get: async (id: string): Promise<FieldIntervention> => {
    const { data } = await api.get(`/field-interventions/${id}`);
    return data;
  },
  create: async (payload: Record<string, unknown>) => {
    const { data } = await api.post('/field-interventions', payload);
    return data;
  },
  update: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await api.patch(`/field-interventions/${id}`, payload);
    return data;
  },
  submit: async (id: string) => {
    const { data } = await api.post(`/field-interventions/${id}/submit`);
    return data;
  },
  validate: async (id: string) => {
    const { data } = await api.post(`/field-interventions/${id}/validate`);
    return data;
  },
  cancel: async (id: string) => {
    await api.post(`/field-interventions/${id}/cancel`);
  },
  reject: async (id: string) => {
    const { data } = await api.post(`/field-interventions/${id}/reject`);
    return data;
  },
  devalider: async (id: string, motif?: string) => {
    const { data } = await api.post(`/field-interventions/${id}/devalider`, { motif });
    return data;
  },
  upsertControls: async (id: string, controls: unknown[]) => {
    const { data } = await api.put(`/field-interventions/${id}/controls`, { controls });
    return data;
  },
  upsertProducts: async (id: string, products: unknown[]) => {
    const { data } = await api.put(`/field-interventions/${id}/products`, { products });
    return data;
  },
  getAudit: async (id: string) => {
    const { data } = await api.get(`/field-interventions/${id}/audit`);
    return data;
  },
  getSimpleChecks: async (id: string) => {
    const { data } = await api.get(`/field-interventions/${id}/simple-checks`);
    return data;
  },
  upsertSimpleCheck: async (id: string, payload: { category: string; subType?: string; statut?: string; commentaire?: string }) => {
    const { data } = await api.put(`/field-interventions/${id}/simple-checks`, payload);
    return data;
  },
  getAnalytics: async (siteId: string, params?: { zoningVersionId?: string; dateFrom?: string; dateTo?: string }) => {
    const { data } = await api.get(`/sites/${siteId}/zoning-analytics`, { params });
    return data;
  },

  // Documents de site
  listSiteDocuments: async (siteId: string) => {
    const { data } = await api.get(`/sites/${siteId}/documents`);
    return data;
  },
  createSiteDocument: async (siteId: string, payload: Record<string, unknown>) => {
    const { data } = await api.post(`/sites/${siteId}/documents`, payload);
    return data;
  },
  deleteSiteDocument: async (id: string) => {
    await api.delete(`/site-documents/${id}`);
  },
};

// ─── Réclamations ────────────────────────────────────────────────────────────
export const reclamationsApi = {
  list: async (siteId: string) => {
    const { data } = await api.get(`/sites/${siteId}/reclamations`);
    return data.reclamations;
  },
  create: async (siteId: string, payload: { commentaire: string; date?: string }) => {
    const { data } = await api.post(`/sites/${siteId}/reclamations`, payload);
    return data.reclamation;
  },
  update: async (id: string, payload: { commentaire?: string; statut?: string; date?: string }) => {
    const { data } = await api.patch(`/reclamations/${id}`, payload);
    return data.reclamation;
  },
  delete: async (id: string) => {
    await api.delete(`/reclamations/${id}`);
  },
};

// ─── Rapports terrain (Excel + PDF écrits) ───────────────────────────────────
export const fieldReportsApi = {
  list: async (siteId: string) => {
    const { data } = await api.get(`/sites/${siteId}/field-reports`);
    return data;
  },
  generate: async (siteId: string, payload: { dateFrom: string; dateTo: string }) => {
    const { data } = await api.post(`/sites/${siteId}/field-reports`, payload);
    return data;
  },
  download: async (id: string, format?: 'docx'): Promise<Blob> => {
    const { data } = await api.get(`/field-reports/${id}/download`, { responseType: 'blob', params: format ? { format } : undefined });
    return data;
  },
  // Rapports écrits PDF
  listWritten: async (siteId: string) => {
    const { data } = await api.get(`/sites/${siteId}/written-reports`);
    return data as any[];
  },
  getContext: async (siteId: string) => {
    const { data } = await api.get(`/sites/${siteId}/rapport-context`);
    return data;
  },
  /** Rapport écrit pré-rempli à partir d'une fiche terrain (la dernière du site par défaut). */
  brouillon: async (siteId: string, fieldInterventionId?: string): Promise<{ contenu: ContenuRapport; fieldInterventionId: string | null }> => {
    const { data } = await api.get(`/sites/${siteId}/rapport-brouillon`, { params: { fieldInterventionId } });
    return data;
  },
  generateWritten: async (siteId: string, payload: { titre?: string; contenu: string | ContenuRapport; fieldInterventionId?: string | null }) => {
    const { data } = await api.post(`/sites/${siteId}/written-reports`, payload);
    return data;
  },
  updateWritten: async (reportId: string, payload: { titre?: string; contenu: string | ContenuRapport }) => {
    const { data } = await api.put(`/field-reports/${reportId}/written`, payload);
    return data;
  },
};

// ─── Email ───────────────────────────────────────────────────────────────────
export const emailApi = {
  // Profils SMTP
  listProfiles: async () => {
    const { data } = await api.get('/email/profiles');
    return data;
  },
  upsertProfile: async (payload: any) => {
    const { data } = await api.post('/email/profiles', payload);
    return data;
  },
  updateProfile: async (id: string, payload: any) => {
    const { data } = await api.put(`/email/profiles/${id}`, payload);
    return data;
  },
  deleteProfile: async (id: string) => {
    const { data } = await api.delete(`/email/profiles/${id}`);
    return data;
  },
  testProfile: async (id: string): Promise<{ smtpOk: boolean; smtpError: string | null; imapOk: boolean | null; imapError: string | null }> => {
    const { data } = await api.post(`/email/profiles/${id}/test`);
    return data;
  },
  // Envoi
  sendDevis: async (devisId: string, payload: { to: string; toNom?: string; cc?: string; subject: string; body: string }) => {
    const { data } = await api.post(`/email/send/devis/${devisId}`, payload);
    return data;
  },
  sendFacture: async (factureId: string, payload: { to: string; toNom?: string; cc?: string; subject: string; body: string }) => {
    const { data } = await api.post(`/email/send/facture/${factureId}`, payload);
    return data;
  },
  sendIntervention: async (interventionId: string, payload: { to: string; toNom?: string; cc?: string; subject: string; body: string }) => {
    const { data } = await api.post(`/email/send/intervention/${interventionId}`, payload);
    return data;
  },
  sendCommandeFournisseur: async (commandeId: string, payload: { to: string; toNom?: string; cc?: string; subject: string; body: string }) => {
    const { data } = await api.post(`/email/send/commande-fournisseur/${commandeId}`, payload);
    return data;
  },
  sendRapport: async (payload: { to: string; toNom?: string; cc?: string; subject: string; body: string; fieldInterventionId?: string }) => {
    const { data } = await api.post('/email/send/rapport', payload);
    return data;
  },
  // Logs
  listLogs: async (filters?: { devisId?: string; factureId?: string; interventionId?: string; commandeId?: string }) => {
    const { data } = await api.get('/email/logs', { params: filters });
    return data;
  },
};

// ─── Bons de commande ────────────────────────────────────────────────────────
export const bonCommandeApi = {
  list: async (params?: { clientId?: string; contratId?: string; actif?: boolean; enAlerte?: boolean }) => {
    const { data } = await api.get('/bons-commandes', { params });
    return data as { bonsCommandes: any[]; count: number };
  },
  getOne: async (id: string) => {
    const { data } = await api.get(`/bons-commandes/${id}`);
    return data as { bonCommande: any };
  },
  getAlerts: async () => {
    const { data } = await api.get('/bons-commandes/alertes');
    return data as { bonsCommandes: any[]; count: number };
  },
  create: async (payload: { numero: string; clientId: string; contratId?: string; date?: string | null; dateFinValidite?: string | null; quotaPassages?: number | null; seuilAlerte?: number; notes?: string; siteIds?: string[] }) => {
    const { data } = await api.post('/bons-commandes', payload);
    return data as { bonCommande: any };
  },
  update: async (id: string, payload: { date?: string | null; dateFinValidite?: string | null; quotaPassages?: number | null; notes?: string; seuilAlerte?: number; actif?: boolean; numero?: string; siteIds?: string[] }) => {
    const { data } = await api.put(`/bons-commandes/${id}`, payload);
    return data as { bonCommande: any };
  },
  delete: async (id: string) => {
    const { data } = await api.delete(`/bons-commandes/${id}`);
    return data;
  },
  addSite: async (id: string, siteId: string) => {
    const { data } = await api.post(`/bons-commandes/${id}/sites`, { siteId });
    return data;
  },
  removeSite: async (id: string, siteId: string) => {
    const { data } = await api.delete(`/bons-commandes/${id}/sites/${siteId}`);
    return data;
  },
};

export const avenantApi = {
  list: async (contratId: string) => {
    const { data } = await api.get(`/contrats/${contratId}/avenants`);
    return data as { avenants: any[]; count: number };
  },
  create: async (
    contratId: string,
    payload: {
      nom?: string;
      numeroBonCommande?: string;
      dateSignature?: string;
      dateExpiration?: string;
      montantHT?: number;
      nombreOperationsSupplementaires?: number;
      nombreVisitesControleEntreOps?: number;
      datesOperations?: string[];
      datesControles?: string[];
      frequenceOperationsJours?: number | null;
      frequenceOperationsMois?: number | null;
      periodesFrequence?: PeriodeFrequence[];
      siteIds?: string[];
      bonCommandeId?: string;
      nouveauBC?: { numero: string; quotaPassages?: number | null; dateFinValidite?: string | null; siteIds?: string[] };
      notes?: string;
    }
  ) => {
    const { data } = await api.post(`/contrats/${contratId}/avenants`, payload);
    return data as { avenant: any; interventionsCreees: any[]; count?: number; warning?: string };
  },
  update: async (
    contratId: string,
    avenantId: string,
    payload: {
      nom?: string;
      numeroBonCommande?: string;
      dateSignature?: string;
      dateExpiration?: string;
      montantHT?: number | null;
      notes?: string;
      // absent = BC inchangé, null = plus de BC, id = BC existant lié
      bonCommandeId?: string | null;
      nouveauBC?: { numero: string; quotaPassages?: number | null; dateFinValidite?: string | null; siteIds?: string[] };
    }
  ) => {
    const { data } = await api.put(`/contrats/${contratId}/avenants/${avenantId}`, payload);
    return data as { avenant: any; bonCommande?: any };
  },
  delete: async (contratId: string, avenantId: string, options?: { supprimerBC?: boolean }) => {
    const { data } = await api.delete(`/contrats/${contratId}/avenants/${avenantId}`, {
      params: options?.supprimerBC ? { supprimerBC: 1 } : undefined,
    });
    return data as { message: string; bcSupprime?: boolean; warning?: string };
  },
};

// ─── Messagerie ──────────────────────────────────────────────────────────────
export const messerieApi = {
  listThreads: async (filters?: {
    profileType?: string; devisId?: string; factureId?: string;
    commandeId?: string; interventionId?: string; archived?: boolean;
    limit?: number; offset?: number;
  }) => {
    const { data } = await api.get('/messagerie/threads', { params: filters });
    return data as { threads: any[]; total: number };
  },
  getThread: async (id: string) => {
    const { data } = await api.get(`/messagerie/threads/${id}`);
    return data;
  },
  reply: async (threadId: string, payload: { body: string; cc?: string }) => {
    const { data } = await api.post(`/messagerie/threads/${threadId}/reply`, payload);
    return data;
  },
  updateThread: async (id: string, patch: { archived?: boolean; devisId?: string; factureId?: string; commandeId?: string }) => {
    const { data } = await api.patch(`/messagerie/threads/${id}`, patch);
    return data;
  },
  deleteThread: async (id: string) => {
    const { data } = await api.delete(`/messagerie/threads/${id}`);
    return data;
  },
  sync: async (profileId?: string) => {
    const { data } = await api.post('/messagerie/sync', profileId ? { profileId } : {});
    return data;
  },
  unreadCount: async (): Promise<{ total: number }> => {
    const { data } = await api.get('/messagerie/unread-count');
    return data;
  },
};

export default api;
