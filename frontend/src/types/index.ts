// ============ ENUMS ============
export type Role = 'SUPER_ADMIN' | 'DIRECTION' | 'COORDINATEUR' | 'SUPER_CHEF_EQUIPE' | 'EQUIPE' | 'LECTURE';
export type ContratType = 'ANNUEL' | 'PONCTUEL';
export type ContratStatut = 'ACTIF' | 'SUSPENDU' | 'TERMINE';
export type InterventionType = 'OPERATION' | 'CONTROLE' | 'RECLAMATION' | 'PREMIERE_VISITE' | 'DEPLACEMENT_COMMERCIAL';
export type InterventionStatut = 'A_PLANIFIER' | 'PLANIFIEE' | 'REALISEE' | 'REPORTEE' | 'ANNULEE';

// ============ USER ============
export interface User {
  id: string;
  email: string;
  nom: string;
  prenom: string;
  tel?: string;
  role: Role;
  actif: boolean;
  employeId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface Employe {
  id: string;
  prenom: string;
  nom: string;
  postes: Poste[];
  salaireBase?: number | null;
  dateEntree?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { interventionEmployes: number };
}

export interface Poste {
  id: string;
  nom: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InterventionEmploye {
  id: string;
  interventionId: string;
  employeId: string;
  employe?: Employe;
  posteId: string;
  poste?: Poste;
  createdAt: string;
}

// ============ CLIENT ============
export interface Client {
  id: string;
  nomEntreprise: string;
  secteur?: string;
  siegeNom: string;
  siegeAdresse?: string;
  siegeTel?: string;
  siegeEmail?: string;
  siegeNotes?: string;
  siegeRC?: string;
  siegeNIF?: string;
  siegeAI?: string;
  siegeNIS?: string;
  siegeNIN?: string;
  siegeBP?: string;
  siegeTIN?: string;
  siegeContacts?: SiegeContact[];
  sites?: Site[];
  actif: boolean;
  createdAt: string;
  updatedAt: string;
  contrats?: Contrat[];
  interventions?: Intervention[];
  _count?: {
    contrats: number;
    interventions: number;
  };
}

// ============ PRESTATION ============
export interface Prestation {
  id: string;
  nom: string;
  description?: string;
  actif: boolean;
  ordre: number;
  createdAt: string;
}

// ============ CONTRAT SITE ============
// Période saisonnière répétée chaque année : du jour `debut` au jour `fin` ("MM-JJ", inclus ; à
// cheval sur l'année si debut > fin), passages tous les `frequenceJours` jours ou `frequenceMois` mois.
export interface PeriodeFrequence {
  debut: string;
  fin: string;
  frequenceJours: number | null;
  frequenceMois: number | null;
  // VC entre deux opérations pendant la période (null = même nombre qu'en dehors, 0 = aucune)
  nombreVisitesControleEntreOps?: number | null;
}

/** Avancement des passages (avenant ou site d'un contrat), calculé par l'API */
export interface StatsPassages {
  operations: { realisees: number; total: number };
  controles: { realisees: number; total: number };
  prochainPassage: string | null;
  dernierPassage: string | null;
}

export interface ContratSite {
  id: string;
  contratId: string;
  siteId: string;
  site?: Site;
  prestations: string[];
  prixPrestations?: Record<string, number>;
  frequenceOperationsJours?: number;
  frequenceOperationsMois?: number;
  premiereDateOperation?: string;
  nombreOperations?: number;
  nombreVisitesControleEntreOps?: number;
  periodesFrequence?: PeriodeFrequence[];
  notes?: string;
  stats?: StatsPassages;
  createdAt: string;
  updatedAt: string;
}

export interface ContratSiteInput {
  siteId: string;
  prestations?: string[];
  prixPrestations?: Record<string, number>;
  frequenceOperationsJours?: number;
  frequenceOperationsMois?: number;
  premiereDateOperation?: string;
  nombreOperations?: number;
  nombreVisitesControleEntreOps?: number;
  periodesFrequence?: PeriodeFrequence[];
  notes?: string;
  datesPrevuesOperations?: string[];
  datesPrevuesControles?: string[];
}

// ============ CONTRAT ============
export interface Contrat {
  id: string;
  clientId: string;
  client?: Client;
  type: ContratType;
  dateDebut: string;
  dateFin?: string;
  reconductionAuto: boolean;
  prestations: string[];
  frequenceOperationsJours?: number;
  premiereDateOperation?: string;
  responsablePlanningId?: string;
  responsablePlanning?: User;
  statut: ContratStatut;
  notes?: string;
  autoCreerProchaine: boolean;
  // Ponctuel fields
  numeroBonCommande?: string;
  nombreOperations?: number;
  // Identification / convention
  nom?: string;
  refExterne?: string;
  dateSignature?: string;
  dateDebutConvention?: string;
  dateFinConvention?: string;
  montantHT?: number;
  // Réglages mémorisés de la fiche prévisionnelle
  fichePrevisionnelleOptions?: Partial<FichePrevisionnelleOptions> | null;
  // Sites
  contratSites?: ContratSite[];
  createdAt: string;
  updatedAt: string;
  interventions?: Intervention[];
  bonsCommandes?: BonCommande[];
  avenants?: Avenant[];
  _count?: {
    interventions: number;
    avenants: number;
  };
}

// ============ FICHE PRÉVISIONNELLE ============
export interface FichePrevisionnelleOptions {
  contenu: 'OPERATIONS' | 'OPERATIONS_CONTROLES';
  periode: 'A_VENIR' | 'CONVENTION' | 'PERSONNALISEE' | 'ANNEE_SUIVANTE';
  dateDebut?: string | null;
  dateFin?: string | null;
  // Année N+1 : planning calculé à partir de la dernière intervention réalisée et de la fréquence saisie
  anneeCible?: number | null;
  freqOpValeur?: number;
  freqOpUnite?: 'JOURS' | 'SEMAINES' | 'MOIS';
  freqCtrlValeur?: number; // 0 = pas de visites de contrôle
  freqCtrlUnite?: 'JOURS' | 'SEMAINES' | 'MOIS';
  precision: 'JOUR' | 'SEMAINE' | 'MOIS';
  siteIds: string[]; // vide = tous les sites
  presentation: 'SITE' | 'CHRONO';
  afficherPrestations: boolean;
  afficherBC: boolean;
  inclureAvenants: boolean;
  afficherRealises: boolean;
  afficherPrix: boolean;
  bonPourAccord: boolean;
  titre: string;
  libelleOperation: string;
  libelleControle: string;
  observations?: string | null;
}

export interface HistoriqueFicheSite {
  siteId: string | null;
  siteNom: string;
  operations: { nombre: number; derniere: string | null; intervalleMoyenJours: number | null };
  controles: { nombre: number; derniere: string | null; intervalleMoyenJours: number | null };
}

// ============ BON DE COMMANDE (contrats annuels) ============
export interface BonCommande {
  id: string;
  numero: string;
  clientId: string;
  contratId?: string | null;
  contrat?: { id: string; type: string; contratSites?: { siteId: string; site: { id: string; nom: string } }[] } | null;
  date?: string | null;
  dateFinValidite?: string | null;
  quotaPassages?: number | null;
  passagesConsommes: number;
  passagesRestants?: number | null;
  seuilAlerte: number;
  notes?: string | null;
  actif: boolean;
  sites?: { siteId: string; site?: { id: string; nom: string } }[];
  createdAt: string;
  updatedAt: string;
}

// ============ AVENANT (contrats ponctuels) ============
export interface Avenant {
  id: string;
  contratId: string;
  numero: number;
  nom?: string | null;
  numeroBonCommande?: string | null;
  bonCommandeId?: string | null; // BC décompté par les opérations de l'avenant
  dateSignature?: string | null;
  dateExpiration?: string | null;
  montantHT?: number | null;
  nombreOperationsSupplementaires: number;
  nombreVisitesControleSupplementaires: number;
  /** Sites du contrat concernés (vide = tous) */
  siteIds?: string[];
  notes?: string | null;
  createdById: string;
  createdBy?: User;
  createdAt: string;
  interventions?: Pick<Intervention, 'id' | 'type' | 'datePrevue' | 'statut'>[];
  bonCommande?: { id: string; numero: string; quotaPassages: number | null; passagesConsommes: number; actif: boolean } | null;
  /** Avancement calculé par l'API (passages hors annulés) */
  stats?: StatsPassages;
}

// ============ INTERVENTION ============
export interface PreviousIntervention {
  id: string;
  type: InterventionType;
  dateRealisee: string;
  notesTerrain: string;
}

export interface Intervention {
  id: string;
  contratId?: string;
  contrat?: Contrat;
  clientId: string;
  client?: Client;
  siteId?: string;
  site?: Site;
  type: InterventionType;
  prestation?: string;
  datePrevue: string;
  dateRealisee?: string;
  heurePrevue?: string;
  duree?: number;
  statut: InterventionStatut;
  notesTerrain?: string;
  responsable?: string;
  exporteGCal: boolean;
  createdById: string;
  createdBy?: User;
  updatedById?: string;
  updatedBy?: User;
  createdAt: string;
  updatedAt: string;
  remainingOperations?: number | null;
  remainingControles?: number | null;
  frequenceOperationsJours?: number | null;
  interventionEmployes?: InterventionEmploye[];
  remplaceeParOperation?: boolean;
  avenant?: { id: string; numero: number; nom?: string | null; numeroBonCommande?: string | null } | null;
  bonCommandeId?: string | null;
  bonCommande?: { id: string; numero: string } | null;
  previousIntervention?: PreviousIntervention | null;
  fieldIntervention?: {
    id: string;
    statut: FieldInterventionStatut;
    submittedAt?: string;
    validatedAt?: string;
  } | null;
}

// ============ DASHBOARD ============
export interface DashboardStats {
  aPlanifier: number;
  enRetard: number;
  controles30j: number;
  contratsEnAlerte: number;
  ponctuelAlerte: number;
}

export interface DashboardStatsExtended {
  // Stats de base
  aPlanifier: number;
  enRetard: number;
  controles30j: number;
  contratsEnAlerte: number;
  ponctuelAlerte: number;
  contratsAnnuelsFinProche: number;
  // Stats aujourd'hui
  interventionsAujourdhui: number;
  realiseeAujourdhui: number;
  // Stats mois
  totalMois: number;
  realiseeMois: number;
  annuleeMois: number;
  enAttenteMois: number;
  tauxRealisationMois: number;
  // Tendances
  tendanceTaux: number;
  tendanceVolume: number;
  // Totaux
  totalClients: number;
  totalContrats: number;
}

export interface JourCalendrier {
  date: string;
  jour: string;
  jourComplet: string;
  count: number;
  isToday: boolean;
}

export interface DashboardStatsExtendedResponse {
  stats: DashboardStatsExtended;
  prochains7Jours: JourCalendrier[];
  moisCourant: string;
}

// Interface pour les interventions d'aujourd'hui avec employés simplifiés
// Note: utilisée par le dashboard, les employés sont inclus via la relation standard

export interface Alerte {
  id: string;
  type: 'CONTRAT_SANS_INTERVENTION' | 'PONCTUEL_FIN_PROCHE' | 'CONTRAT_HORS_VALIDITE' | 'ANNUEL_FIN_PROCHE' | string;
  message: string;
  client: { id: string; nomEntreprise: string };
  contratId: string;
  dateDebut?: string | null;
  dateFin?: string | null;
  prestations: string[];
  numeroBonCommande?: string;
  nextDate?: string | Date;
  count?: number;
  operationsRestantes?: number;
  joursRestants?: number;
  reconductionAuto?: boolean;
}

// ============ PAGINATION ============
export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: Pagination;
}

// ============ API RESPONSES ============
export interface ApiError {
  error: string;
  message?: string;
  details?: Array<{ field: string; message: string }>;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface ImportPreviewResult {
  success: boolean;
  created: number;
  updated: number;
  errors: Array<{ row: number; field: string; message: string; value?: string }>;
  preview?: any[];
}

export interface CreateContratResponse extends Contrat {
  planning?: {
    interventionsCreees: number;
  };
  planningErreur?: string | null;
}

// ============ FORM INPUTS ============
export interface LoginInput {
  email: string;
  password: string;
}

export interface CreateClientInput {
  nomEntreprise: string;
  secteur?: string;
  siegeNom: string;
  siegeAdresse?: string;
  siegeTel?: string;
  siegeEmail?: string;
  siegeNotes?: string;
  siegeRC?: string;
  siegeNIF?: string;
  siegeAI?: string;
  siegeNIS?: string;
  siegeNIN?: string;
  siegeBP?: string;
  siegeTIN?: string;
  siegeContacts: SiegeContactInput[];
  sites: SiteInput[];
}

export interface SiegeContact {
  id: string;
  clientId: string;
  nom: string;
  fonction: string;
  tel: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface SiegeContactInput {
  nom: string;
  fonction: string;
  tel: string;
  email: string;
}

export interface SiteContact {
  id: string;
  siteId: string;
  civilite?: Civilite;
  nom: string;
  prenom?: string;
  fonction?: string;
  tel?: string;
  telMobile?: string;
  email?: string;
  notes?: string;
  estPrincipal: boolean;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  clientId: string;
  code?: string;
  nom: string;
  adresse?: string;
  complement?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
  latitude?: number;
  longitude?: number;
  tel?: string;
  fax?: string;
  email?: string;
  horairesOuverture?: string;
  accessibilite?: string;
  notes?: string;
  noteServiceDefaut?: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
  contacts?: SiteContact[];
  _count?: {
    contratSites: number;
    interventions: number;
  };
}

export interface SiteInput {
  id?: string; // Pour la mise à jour de sites existants
  code?: string;
  nom: string;
  adresse?: string;
  complement?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
  latitude?: number;
  longitude?: number;
  tel?: string;
  fax?: string;
  email?: string;
  horairesOuverture?: string;
  accessibilite?: string;
  notes?: string;
  contacts?: CreateSiteContactInput[];
}

export interface CreateSiteContactInput {
  civilite?: Civilite;
  nom: string;
  prenom?: string;
  fonction?: string;
  tel?: string;
  telMobile?: string;
  email?: string;
  notes?: string;
  estPrincipal?: boolean;
}

export interface CreateContratInput {
  clientId: string;
  nom?: string;
  type: ContratType;
  dateDebut: string;
  dateFin?: string | null;
  reconductionAuto?: boolean;
  prestations: string[];
  frequenceOperationsJours?: number;
  premiereDateOperation?: string;
  responsablePlanningId?: string | null;
  statut?: ContratStatut;
  notes?: string;
  autoCreerProchaine?: boolean;
  // Ponctuel fields
  numeroBonCommande?: string | null; // obligatoire en ponctuel, facultatif en annuel (null = effacer)
  nombreOperations?: number;
  // Convention
  dateDebutConvention?: string | null;
  dateFinConvention?: string | null;
  // Sites
  contratSites?: ContratSiteInput[];
}

export interface InterventionEmployeInput {
  employeId: string;
  posteId: string;
}

export interface CreateInterventionInput {
  contratId?: string;
  clientId: string;
  siteId?: string;
  type: InterventionType;
  prestation?: string;
  datePrevue: string;
  heurePrevue?: string;
  duree?: number;
  statut?: InterventionStatut;
  notesTerrain?: string;
  responsable?: string;
  employes?: InterventionEmployeInput[];
  bonCommandeId?: string | null;
}

// ============ STOCK ============
export type TypeMouvement = 'ENTREE' | 'SORTIE' | 'AJUSTEMENT';

export interface Produit {
  id: string;
  reference: string;
  nom: string;
  description?: string;
  unite: string;
  quantite: number;
  stockMinimum: number;
  prixUnitaire?: number;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
  mouvements?: MouvementStock[];
}

export interface MouvementStock {
  id: string;
  produitId: string;
  produit?: Produit;
  type: TypeMouvement;
  quantite: number;
  quantiteAvant: number;
  quantiteApres: number;
  motif?: string;
  interventionId?: string;
  intervention?: {
    id: string;
    type: InterventionType;
    datePrevue: string;
    client?: { id: string; nomEntreprise: string };
  };
  userId: string;
  user?: { id: string; nom: string; prenom: string };
  createdAt: string;
}

export interface CreateProduitInput {
  reference: string;
  nom: string;
  description?: string;
  unite?: string;
  quantite?: number;
  stockMinimum?: number;
  prixUnitaire?: number;
}

export interface CreateMouvementInput {
  produitId: string;
  type: TypeMouvement;
  quantite: number;
  motif?: string;
  interventionId?: string;
}

export interface StockStats {
  totalProduits: number;
  produitsActifs: number;
  stockBas: number;
  mouvementsRecents: number;
}

export interface StockAlerte extends Produit {
  deficit: number;
}

// ============ RH ============
export type TypeConge = 'ANNUEL' | 'MALADIE' | 'RECUPERATION' | 'SANS_SOLDE' | 'EXCEPTIONNEL';
export type StatutConge = 'EN_ATTENTE' | 'APPROUVE' | 'REFUSE' | 'ANNULE';

export interface Conge {
  id: string;
  employeId: string;
  employe?: { id: string; nom: string; prenom: string };
  type: TypeConge;
  dateDebut: string;
  dateFin: string;
  nbJours: number;
  motif?: string;
  statut: StatutConge;
  approuveParId?: string;
  approuvePar?: { id: string; nom: string; prenom: string };
  dateReponse?: string;
  commentaire?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JourWeekendTravaille {
  id: string;
  employeId: string;
  employe?: { id: string; nom: string; prenom: string };
  date: string;
  estVendredi: boolean;
  notes?: string;
  createdAt: string;
}

export interface SoldeConge {
  id: string;
  employeId: string;
  employe?: { id: string; nom: string; prenom: string };
  annee: number;
  type: TypeConge;
  joursAcquis: number;
  joursReportes: number;
  joursPris: number;
  joursIndemnises: number;
  joursRestants: number;
  createdAt: string;
  updatedAt: string;
}

export interface MouvementConge {
  id: string;
  employeId: string;
  employe?: { id: string; nom: string; prenom: string };
  typeOp: string;
  jours: number;
  sens: string;
  soldeApres: number;
  motif?: string;
  annee: number;
  mois?: number;
  auteurId?: string;
  auteur?: { id: string; nom: string; prenom: string };
  createdAt: string;
}

export interface CreateCongeInput {
  employeId: string;
  type: TypeConge;
  dateDebut: string;
  dateFin: string;
  nbJours: number;
  motif?: string;
}

export interface ApprouverCongeInput {
  approuve: boolean;
  commentaire?: string;
}

export interface CreateWeekendTravailleInput {
  employeId: string;
  date: string;
  notes?: string;
}

export interface UpdateSoldeInput {
  employeId: string;
  annee: number;
  type: TypeConge;
  joursAcquis: number;
}

export interface RHDashboard {
  stats: {
    congesEnAttente: number;
    employesEnConge: number;
    totalEmployes: number;
  };
  congesEnCours: Conge[];
  employesAvecRecup: SoldeConge[];
}

export interface EmployeRecap {
  employe: Employe;
  annee: number;
  soldes: SoldeConge[];
  conges: Conge[];
  weekendsTravailles: JourWeekendTravaille[];
  stats: {
    totalWeekendsTravailles: number;
    joursRecupAcquis: number;
  };
}

export interface RecuperationAccordee {
  id: string;
  employeId: string;
  employe?: { id: string; nom: string; prenom: string };
  nbJours: number;
  motif?: string;
  accordeeParId?: string;
  annee: number;
  dateAccordee: string;
  createdAt: string;
}

export interface RecuperationEmploye {
  employe: { id: string; nom: string; prenom: string; postes: { id: string; nom: string }[] };
  weekends: JourWeekendTravaille[];
  accordees: RecuperationAccordee[];
  congesRecup: Conge[];
  solde: SoldeConge | null;
}

// ============ TIERS (Dolibarr-style) ============
export type TypeTiers = 'CLIENT' | 'FOURNISSEUR' | 'PROSPECT' | 'CLIENT_FOURNISSEUR';
export type FormeJuridique = 'SARL' | 'EURL' | 'SPA' | 'SNC' | 'AUTO_ENTREPRENEUR' | 'ASSOCIATION' | 'PARTICULIER' | 'AUTRE';
export type Civilite = 'M' | 'MME' | 'MLLE';
export type TypeAdresse = 'SIEGE' | 'FACTURATION' | 'LIVRAISON' | 'SITE';

export interface ModePaiement {
  id: string;
  code: string;
  libelle: string;
  actif: boolean;
  ordre: number;
  createdAt: string;
}

export interface ConditionPaiement {
  id: string;
  code: string;
  libelle: string;
  nbJours: number;
  actif: boolean;
  ordre: number;
  createdAt: string;
}

export interface Contact {
  id: string;
  clientId: string;
  civilite?: Civilite;
  nom: string;
  prenom?: string;
  fonction: string;
  tel?: string;
  telMobile?: string;
  fax?: string;
  email?: string;
  dateNaissance?: string;
  notes?: string;
  estPrincipal: boolean;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Adresse {
  id: string;
  clientId: string;
  type: TypeAdresse;
  libelle?: string;
  adresse?: string;
  complement?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
  contactNom?: string;
  contactTel?: string;
  contactEmail?: string;
  estDefaut: boolean;
  notes?: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompteBancaire {
  id: string;
  clientId: string;
  libelle: string;
  banque: string;
  agence?: string;
  codeBanque?: string;
  codeGuichet?: string;
  numeroCompte?: string;
  cleRib?: string;
  iban?: string;
  bic?: string;
  titulaire?: string;
  devise?: string;
  estDefaut: boolean;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Tiers {
  id: string;
  code?: string;
  nomEntreprise: string;
  nomAlias?: string;
  typeTiers: TypeTiers;

  // Informations légales
  formeJuridique?: FormeJuridique;
  siegeRC?: string;
  siegeNIF?: string;
  siegeAI?: string;
  siegeNIS?: string;
  siegeNIN?: string;
  siegeBP?: string;
  siegeTIN?: string;
  tvaIntracom?: string;
  capital?: number;
  dateCreation?: string;

  // Siège social
  siegeNom: string;
  siegeAdresse?: string;
  siegeCodePostal?: string;
  siegeVille?: string;
  siegePays?: string;
  siegeTel?: string;
  siegeFax?: string;
  siegeEmail?: string;
  siegeWebsite?: string;
  siegeNotes?: string;

  // Classification
  secteur?: string;
  categorie?: string;
  codeComptaClient?: string;
  codeComptaFournisseur?: string;

  // Conditions commerciales
  modePaiementId?: string;
  modePaiement?: ModePaiement;
  conditionPaiementId?: string;
  conditionPaiement?: ConditionPaiement;
  remiseParDefaut?: number;
  encoursMaximum?: number;

  // Devises
  devise?: string;

  // Notes
  notePublique?: string;
  notePrivee?: string;

  // Prospect
  prospectNiveau?: number;
  prospectStatut?: string;

  // Statut
  actif: boolean;
  createdAt: string;
  updatedAt: string;

  // Relations
  siegeContacts?: Contact[];
  sites?: Site[];
  adresses?: Adresse[];
  comptesBancaires?: CompteBancaire[];
  contrats?: Contrat[];
  interventions?: Intervention[];

  _count?: {
    contrats: number;
    interventions: number;
    comptesBancaires: number;
  };
}

export interface CreateTiersInput {
  code?: string;
  nomEntreprise: string;
  nomAlias?: string;
  typeTiers?: TypeTiers;

  formeJuridique?: FormeJuridique;
  siegeRC?: string;
  siegeNIF?: string;
  siegeAI?: string;
  siegeNIS?: string;
  siegeNIN?: string;
  siegeBP?: string;
  siegeTIN?: string;
  tvaIntracom?: string;
  capital?: number;
  dateCreation?: string;

  siegeNom?: string;
  siegeAdresse?: string;
  siegeCodePostal?: string;
  siegeVille?: string;
  siegePays?: string;
  siegeTel?: string;
  siegeFax?: string;
  siegeEmail?: string;
  siegeWebsite?: string;
  siegeNotes?: string;

  secteur?: string;
  categorie?: string;
  codeComptaClient?: string;
  codeComptaFournisseur?: string;

  modePaiementId?: string;
  conditionPaiementId?: string;
  remiseParDefaut?: number;
  encoursMaximum?: number;

  devise?: string;

  notePublique?: string;
  notePrivee?: string;

  prospectNiveau?: number;
  prospectStatut?: string;

  contacts?: CreateContactInput[];
  sites?: SiteInput[];
  adresses?: CreateAdresseInput[];
  comptesBancaires?: CreateCompteBancaireInput[];
}

export interface CreateContactInput {
  civilite?: Civilite;
  nom: string;
  prenom?: string;
  fonction?: string;
  tel?: string;
  telMobile?: string;
  fax?: string;
  email?: string;
  dateNaissance?: string;
  notes?: string;
  estPrincipal?: boolean;
  // Association aux sites : indices (création) ou IDs (édition)
  siteIndices?: number[];
  siteIds?: string[];
}

export interface CreateAdresseInput {
  type?: TypeAdresse;
  libelle?: string;
  adresse?: string;
  complement?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
  contactNom?: string;
  contactTel?: string;
  contactEmail?: string;
  estDefaut?: boolean;
  notes?: string;
}

export interface CreateCompteBancaireInput {
  libelle: string;
  banque: string;
  agence?: string;
  codeBanque?: string;
  codeGuichet?: string;
  numeroCompte?: string;
  cleRib?: string;
  iban?: string;
  bic?: string;
  titulaire?: string;
  devise?: string;
  estDefaut?: boolean;
}

export interface TiersStats {
  clients: { total: number; actifs: number };
  fournisseurs: { total: number; actifs: number };
  prospects: { total: number; actifs: number };
}

// ============ PRODUITS/SERVICES (Dolibarr-style) ============
export type TypeProduit = 'PRODUIT' | 'SERVICE';
export type NatureProduit = 'CONSOMMABLE' | 'EPI' | 'MATERIEL_ANTI_NUISIBLES';
export type TypeMouvementPS = 'ENTREE' | 'SORTIE' | 'AJUSTEMENT' | 'TRANSFERT' | 'INVENTAIRE';

// Catégorie de produit
export interface CategorieProduit {
  id: string;
  code?: string;
  nom: string;
  description?: string;
  parentId?: string;
  parent?: { id: string; nom: string };
  enfants?: CategorieProduit[];
  couleur?: string;
  icone?: string;
  ordre: number;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    produits: number;
    enfants: number;
  };
}

// Entrepôt
export interface Entrepot {
  id: string;
  code: string;
  nom: string;
  description?: string;
  adresse?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
  responsable?: string;
  tel?: string;
  email?: string;
  estDefaut: boolean;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    stocks: number;
  };
  // Détail (retourné par GET /entrepots/:id)
  stocks?: EntrepotStockDetail[];
  mouvements?: EntrepotMouvementDetail[];
}

export interface EntrepotStockDetail {
  id: string;
  quantite: number;
  emplacement?: string;
  produit: {
    id: string;
    reference: string;
    nom: string;
    unite: string;
    prixVenteHT?: number;
    prixVenteTTC?: number;
    prixAchatHT?: number;
    stockMinimum?: number;
    type?: string;
    actif?: boolean;
  };
}

export interface EntrepotMouvementDetail {
  id: string;
  type: string;
  quantite: number;
  quantiteAvant: number;
  quantiteApres: number;
  motif?: string;
  createdAt: string;
  produitService?: { id: string; reference: string; nom: string; unite: string };
  user?: { id: string; nom: string; prenom: string };
}

// Stock par entrepôt
export interface StockEntrepot {
  id: string;
  produitId: string;
  entrepotId: string;
  entrepot?: { id: string; code: string; nom: string };
  quantite: number;
  emplacement?: string;
  createdAt: string;
  updatedAt: string;
}

// Produit/Service
export interface ProduitService {
  id: string;
  reference: string;
  codeBarres?: string;
  nom: string;
  description?: string;
  descriptionLongue?: string;

  type: TypeProduit;
  nature?: NatureProduit;

  unite: string;
  uniteAchat?: string;
  ratioUnites?: number;

  prixVenteHT?: number;
  tauxTVA?: number;
  prixVenteTTC?: number;
  prixAchatHT?: number;
  margeParDefaut?: number;

  aStock: boolean;
  modeGestion?: string;
  quantite: number;
  stockMinimum: number;
  stockMaximum?: number;
  lotSuivi: boolean;
  dlcSuivi: boolean;

  dureeService?: number;

  fournisseurId?: string;
  fournisseur?: { id: string; nomEntreprise: string; code?: string };
  delaiLivraison?: number;

  marque?: string;
  modele?: string;
  poids?: number;
  longueur?: number;
  largeur?: number;
  hauteur?: number;

  compteVente?: string;
  compteAchat?: string;

  notePublique?: string;
  notePrivee?: string;
  urlExterne?: string;
  ficheTechniqueUrl?: string | null;
  ficheTechniqueNom?: string | null;
  fichesTechniques?: FicheTechnique[];

  enVente: boolean;
  enAchat: boolean;
  actif: boolean;
  createdAt: string;
  updatedAt: string;

  categories?: {
    categorie: { id: string; nom: string; couleur?: string };
  }[];
  fournisseursDefaut?: ProduitFournisseurDefaut[];
  prixFournisseurs?: PrixFournisseur[];
  prixClients?: PrixClient[];
  stocks?: StockEntrepot[];
  lots?: LotProduit[];
  mouvements?: MouvementStockPS[];

  _count?: {
    prixFournisseurs: number;
    prixClients: number;
    stocks: number;
  };
}

// Fournisseur par défaut (avec ordre de préférence)
export interface ProduitFournisseurDefaut {
  id: string;
  produitId: string;
  fournisseurId: string;
  fournisseur?: { id: string; nomEntreprise: string; code?: string };
  ordre: number;
  createdAt: string;
}

// Prix fournisseur
export interface PrixFournisseur {
  id: string;
  produitId: string;
  produit?: { id: string; reference: string; nom: string };
  fournisseurId: string;
  fournisseur?: { id: string; nomEntreprise: string; code?: string };
  refFournisseur?: string;
  prixAchatHT: number;
  remise?: number;
  quantiteMin?: number;
  delaiLivraison?: number;
  dateDebut?: string;
  dateFin?: string;
  estDefaut: boolean;
  notes?: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

// Prix client
export interface PrixClient {
  id: string;
  produitId: string;
  produit?: { id: string; reference: string; nom: string };
  clientId: string;
  client?: { id: string; nomEntreprise: string; code?: string };
  prixVenteHT: number;
  remise?: number;
  quantiteMin?: number;
  dateDebut?: string;
  dateFin?: string;
  notes?: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

// Lot de produit
export interface LotProduit {
  id: string;
  produitId: string;
  numeroLot: string;
  quantite: number;
  datePeremption?: string;
  dateFabrication?: string;
  notes?: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

// Mouvement de stock (nouveau modèle)
export interface MouvementStockPS {
  id: string;
  produitServiceId?: string;
  produitService?: { id: string; reference: string; nom: string; unite: string };
  entrepotId?: string;
  entrepot?: { id: string; code: string; nom: string };
  entrepotDestId?: string;
  type: TypeMouvementPS;
  quantite: number;
  quantiteAvant: number;
  quantiteApres: number;
  motif?: string;
  numeroLot?: string;
  interventionId?: string;
  userId: string;
  user?: { id: string; nom: string; prenom: string };
  createdAt: string;
}

// Inputs
export interface CreateProduitServiceInput {
  reference: string;
  codeBarres?: string;
  nom: string;
  description?: string;
  descriptionLongue?: string;
  type?: TypeProduit;
  nature?: NatureProduit;
  unite?: string;
  uniteAchat?: string;
  ratioUnites?: number;
  prixVenteHT?: number;
  tauxTVA?: number;
  prixAchatHT?: number;
  margeParDefaut?: number;
  aStock?: boolean;
  modeGestion?: string;
  quantite?: number;
  stockMinimum?: number;
  stockMaximum?: number;
  lotSuivi?: boolean;
  dlcSuivi?: boolean;
  dureeService?: number;
  fournisseurId?: string;  // Deprecated: use fournisseursDefaut
  fournisseursDefaut?: { fournisseurId: string; ordre: number }[];
  delaiLivraison?: number;
  marque?: string;
  modele?: string;
  poids?: number;
  longueur?: number;
  largeur?: number;
  hauteur?: number;
  compteVente?: string;
  compteAchat?: string;
  notePublique?: string;
  notePrivee?: string;
  urlExterne?: string;
  enVente?: boolean;
  enAchat?: boolean;
  categorieIds?: string[];
  entrepotInitialId?: string;  // Entrepôt où placer le stock initial (création uniquement)
}

export interface CreateCategorieProduitInput {
  code?: string;
  nom: string;
  description?: string;
  parentId?: string;
  couleur?: string;
  icone?: string;
  ordre?: number;
}

export interface CreateEntrepotInput {
  code: string;
  nom: string;
  description?: string;
  adresse?: string;
  codePostal?: string;
  ville?: string;
  pays?: string;
  responsable?: string;
  tel?: string;
  email?: string;
  estDefaut?: boolean;
}

export interface CreatePrixFournisseurInput {
  produitId: string;
  fournisseurId: string;
  refFournisseur?: string;
  prixAchatHT: number;
  remise?: number;
  quantiteMin?: number;
  delaiLivraison?: number;
  dateDebut?: string;
  dateFin?: string;
  estDefaut?: boolean;
  notes?: string;
}

export interface CreatePrixClientInput {
  produitId: string;
  clientId: string;
  prixVenteHT: number;
  remise?: number;
  quantiteMin?: number;
  dateDebut?: string;
  dateFin?: string;
  notes?: string;
}

export interface CreateMouvementPSInput {
  type: TypeMouvementPS;
  quantite: number;
  entrepotId?: string;
  entrepotDestId?: string;
  motif?: string;
  numeroLot?: string;
  interventionId?: string;
}

// Stats
export interface ProduitsServicesStats {
  totalProduits: number;
  totalServices: number;
  produitsActifs: number;
  servicesActifs: number;
  stockBas: number;
  totalCategories: number;
  totalEntrepots: number;
  mouvementsRecents: number;
}

export interface ProduitServiceAlerte extends ProduitService {
  deficit: number;
}

// ============ COMMERCE ============

export type DevisStatut = 'BROUILLON' | 'VALIDE' | 'SIGNE' | 'REFUSE' | 'EXPIRE' | 'ANNULE';
export type CommandeStatut = 'BROUILLON' | 'VALIDEE' | 'EN_PREPARATION' | 'EXPEDIEE' | 'LIVREE' | 'ANNULEE';
export type BonLivraisonStatut = 'BROUILLON' | 'CONFIRME' | 'LIVRE' | 'ANNULE';
export type FactureStatut = 'BROUILLON' | 'VALIDEE' | 'EN_RETARD' | 'PARTIELLEMENT_PAYEE' | 'EN_ATTENTE_ENCAISSEMENT' | 'PAYEE' | 'ANNULEE';
export type FactureType = 'FACTURE' | 'AVOIR';
export type PaiementStatut = 'RECU' | 'DEPOSE' | 'ENCAISSE' | 'REJETE' | 'ANNULE';

export interface CommerceLigne {
  id?: string;
  produitServiceId?: string;
  produitService?: { id: string; nom: string; reference?: string };
  libelle: string;
  description?: string;
  quantite: number;
  unite?: string;
  prixUnitaireHT: number;
  tauxTVA: number;
  remisePct?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  ordre?: number;
}

export type TypeDocument = 'PRODUIT' | 'SERVICE';

export interface Devis {
  id: string;
  ref: string;
  clientId: string;
  client?: { id: string; nomEntreprise: string; code?: string };
  siteId?: string;
  site?: { id: string; nom: string; ville?: string };
  typeDocument?: TypeDocument;
  dateDevis: string;
  dateValidite?: string;
  statut: DevisStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes?: CommerceLigne[];
}

export type PipelineVenteStatut =
  | 'VERIFICATION_STOCK'
  | 'COMMANDE_FOURNISSEUR'
  | 'EN_TRANSIT'
  | 'LIVRE'
  | 'A_ENCAISSER'
  | 'PAYE';

export interface Commande {
  id: string;
  ref: string;
  clientId: string;
  client?: { id: string; nomEntreprise: string; code?: string; siegeAdresse?: string; siegeVille?: string; siegeTel?: string; siegeEmail?: string };
  siteId?: string;
  site?: { id: string; nom: string; ville?: string };
  typeDocument?: TypeDocument;
  devisId?: string;
  devis?: { id: string; ref: string };
  dateCommande: string;
  dateLivraisonSouhaitee?: string;
  refBonCommandeClient?: string;
  statut: CommandeStatut;
  pipelineStatut?: PipelineVenteStatut | null;
  livraisonDirect?: boolean;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes?: CommerceLigne[];
  bonsLivraison?: {
    id: string;
    ref: string;
    statut: string;
    dateBonLivraison?: string;
    dateLivraisonEffective?: string;
    createdBy?: { nom: string; prenom: string };
    lignes?: { commandeLigneId?: string | null; libelle?: string; quantiteCommandee?: number; quantiteLivree: number; unite?: string }[];
  }[];
  factures?: { id: string; ref: string; statut: string; totalTTC: number }[];
  createdBy?: { id: string; nom: string; prenom: string };
  updatedAt?: string;
}

export interface BonLivraisonLigne {
  id: string;
  bonLivraisonId: string;
  commandeLigneId?: string;
  produitServiceId?: string;
  libelle: string;
  description?: string;
  quantiteCommandee?: number;
  quantiteLivree: number;
  unite?: string;
  prixUnitaireHT: number;
  tauxTVA: number;
  remisePct?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  ordre?: number;
}

export interface BonLivraison {
  id: string;
  ref: string;
  clientId: string;
  client?: { id: string; nomEntreprise: string; code?: string; siegeAdresse?: string; siegeVille?: string; siegePays?: string; siegeRC?: string; siegeNIF?: string; siegeAI?: string; siegeNIS?: string; siegeNIN?: string };
  commandeId?: string;
  commande?: { id: string; ref: string };
  siteId?: string;
  site?: { id: string; nom: string; ville?: string; adresse?: string };
  adresseLivraisonId?: string;
  adresseLivraison?: { adresse?: string; ville?: string; codePostal?: string };
  dateBonLivraison: string;
  dateLivraisonEffective?: string;
  statut: BonLivraisonStatut;
  notes?: string;
  devise?: string;
  lignes?: BonLivraisonLigne[];
  createdBy?: { id: string; nom: string; prenom: string };
  createdAt?: string;
}

export interface CreateBonLivraisonInput {
  clientId: string;
  commandeId?: string;
  adresseLivraisonId?: string;
  siteId?: string;
  dateBonLivraison?: string;
  notes?: string;
  devise?: string;
  lignes: Array<{
    commandeLigneId?: string;
    produitServiceId?: string;
    libelle: string;
    description?: string;
    quantiteCommandee?: number;
    quantiteLivree: number;
    unite?: string;
    prixUnitaireHT?: number;
    tauxTVA?: number;
    remisePct?: number;
    ordre?: number;
  }>;
}

export interface CommandeProgressionLivraison {
  lignes: Array<{
    commandeLigneId: string;
    libelle: string;
    quantiteCommandee: number;
    quantiteDejaLivree: number;
    quantiteRestante: number;
  }>;
  pctLivre: number;
}

export interface Facture {
  id: string;
  ref: string;
  clientId: string;
  client?: { id: string; nomEntreprise: string; code?: string };
  siteId?: string;
  site?: { id: string; nom: string; ville?: string };
  avenantId?: string | null;
  avenant?: { id: string; numero: number; nom?: string | null } | null;
  typeDocument?: TypeDocument;
  devisId?: string;
  commandeId?: string;
  dateFacture: string;
  dateOperation?: string;
  dateEcheance?: string;
  delaiPaiementJours?: number;
  type: FactureType;
  statut: FactureStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  totalPaye: number;
  totalEnAttente?: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  mentionSpeciale?: string;
  totalAvoirs?: number;
  factureOrigineId?: string | null;
  factureOrigine?: { id: string; ref: string } | null;
  avoirs?: { id: string; ref: string; statut: FactureStatut }[];
  lignes?: CommerceLigne[];
  paiements?: Paiement[];
  relances?: FactureRelance[];
}

export interface Paiement {
  id: string;
  factureId: string;
  modePaiementId?: string;
  modePaiement?: { code: string; libelle: string };
  mode?: string;
  datePaiement: string;
  montant: number;
  droitTimbre?: number;
  reference?: string;
  banque?: string;
  dateDepot?: string;
  dateEncaissement?: string;
  notes?: string;
  statut: PaiementStatut;
}

export interface CreateDevisInput {
  clientId: string;
  siteId?: string;
  typeDocument?: TypeDocument;
  adresseFacturationId?: string;
  adresseLivraisonId?: string;
  dateDevis?: string;
  dateValidite?: string;
  statut?: DevisStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes: Array<{
    produitServiceId?: string;
    libelle?: string;
    description?: string;
    quantite: number;
    unite?: string;
    prixUnitaireHT?: number;
    tauxTVA?: number;
    remisePct?: number;
    ordre?: number;
  }>;
}

export type CreateCommandeInput = Omit<CreateDevisInput, 'statut' | 'dateDevis' | 'dateValidite'> & {
  devisId?: string;
  dateCommande?: string;
  dateLivraisonSouhaitee?: string;
  statut?: CommandeStatut;
};

export type CreateFactureInput = Omit<CreateDevisInput, 'statut' | 'dateDevis' | 'dateValidite'> & {
  devisId?: string;
  commandeId?: string;
  contratId?: string;
  avenantId?: string;
  dateFacture?: string;
  dateOperation?: string;
  dateEcheance?: string;
  delaiPaiementJours?: number;
  statut?: FactureStatut;
  type?: FactureType;
  mentionSpeciale?: string;
  factureOrigineId?: string;
  retourStock?: boolean;
};

export interface FactureRelance {
  id: string;
  factureId: string;
  niveau: number;
  canal: 'EMAIL' | 'SMS' | 'COURRIER' | 'APPEL';
  commentaire?: string;
  dateRelance: string;
  createdBy?: { id: string; nom: string; prenom: string };
}

export interface CreateFactureRelanceInput {
  niveau?: number;
  canal: 'EMAIL' | 'SMS' | 'COURRIER' | 'APPEL';
  commentaire?: string;
  dateRelance?: string;
}

export interface CreatePaiementInput {
  factureId: string;
  modePaiementId?: string;
  modePaiement?: string;
  datePaiement?: string;
  montant: number;
  reference?: string;
  banque?: string;
  notes?: string;
}

// ============ COMMANDES FOURNISSEURS ============

export type CommandeFournisseurStatut = 'BROUILLON' | 'ENVOYEE' | 'CONFIRMEE' | 'EN_RECEPTION' | 'RECUE' | 'ANNULEE';

export interface CommandeFournisseurLigne {
  id: string;
  commandeFournisseurId: string;
  produitServiceId?: string;
  produitService?: {
    id: string;
    nom: string;
    reference: string;
  };
  libelle: string;
  description?: string;
  quantite: number;
  unite?: string;
  prixUnitaireHT: number;
  tauxTVA: number;
  remisePct?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  quantiteRecue: number;
  ordre: number;
}

export interface CommandeFournisseur {
  id: string;
  ref: string;
  fournisseurId: string;
  fournisseur?: {
    id: string;
    nomEntreprise: string;
    code?: string;
  };
  dateCommande: string;
  dateLivraisonSouhaitee?: string;
  dateLivraison?: string;
  statut: CommandeFournisseurStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes?: CommandeFournisseurLigne[];
  createdAt: string;
  updatedAt: string;
  _count?: {
    lignes: number;
  };
}

export interface CreateCommandeFournisseurLigneInput {
  produitServiceId?: string;
  libelle?: string;
  description?: string;
  quantite: number;
  unite?: string;
  prixUnitaireHT?: number;
  tauxTVA?: number;
  remisePct?: number;
  quantiteRecue?: number;
  ordre?: number;
}

export interface CreateCommandeFournisseurInput {
  fournisseurId: string;
  dateCommande?: string;
  dateLivraisonSouhaitee?: string;
  statut?: CommandeFournisseurStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes: CreateCommandeFournisseurLigneInput[];
}

export interface ReceptionLigneInput {
  id: string;
  quantiteRecue: number;
}

export interface ReceptionCommandeFournisseurInput {
  dateLivraison?: string;
  lignes?: ReceptionLigneInput[];
}

// ============ FACTURATION ============

export type FactureFournisseurStatut = 'BROUILLON' | 'VALIDEE' | 'EN_RETARD' | 'PARTIELLEMENT_PAYEE' | 'PAYEE' | 'ANNULEE';

export interface FactureFournisseurLigne {
  id: string;
  factureFournisseurId: string;
  produitServiceId?: string;
  produitService?: {
    id: string;
    nom: string;
    reference: string;
  };
  libelle: string;
  description?: string;
  quantite: number;
  unite?: string;
  prixUnitaireHT: number;
  tauxTVA: number;
  remisePct?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  ordre: number;
}

export interface PaiementFournisseur {
  id: string;
  factureFournisseurId: string;
  modePaiementId?: string;
  datePaiement: string;
  montant: number;
  reference?: string;
  banque?: string;
  notes?: string;
  statut: 'RECU' | 'ANNULE';
}

export interface FactureFournisseur {
  id: string;
  ref: string;
  refFournisseur?: string;
  fournisseurId: string;
  fournisseur?: { id: string; nomEntreprise: string; code?: string };
  commandeFournisseurId?: string;
  dateFacture: string;
  dateEcheance?: string;
  dateReception?: string;
  statut: FactureFournisseurStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  totalPaye: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes?: FactureFournisseurLigne[];
  paiements?: PaiementFournisseur[];
  _count?: { lignes: number; paiements: number };
}

export interface CreateFactureFournisseurLigneInput {
  produitServiceId?: string;
  libelle?: string;
  description?: string;
  quantite: number;
  unite?: string;
  prixUnitaireHT?: number;
  tauxTVA?: number;
  remisePct?: number;
  ordre?: number;
}

export interface CreateFactureFournisseurInput {
  fournisseurId: string;
  commandeFournisseurId?: string;
  refFournisseur?: string;
  dateFacture?: string;
  dateEcheance?: string;
  dateReception?: string;
  statut?: FactureFournisseurStatut;
  remiseGlobalPct?: number;
  remiseGlobalMontant?: number;
  devise?: string;
  notes?: string;
  conditions?: string;
  lignes: CreateFactureFournisseurLigneInput[];
}

export interface CreatePaiementFournisseurInput {
  modePaiementId?: string;
  datePaiement?: string;
  montant: number;
  reference?: string;
  banque?: string;
  notes?: string;
}

export type TypeCharge = 'FOURNISSEUR' | 'FISCALE' | 'SOCIALE' | 'DIVERSE';
export type ChargeStatut = 'A_PAYER' | 'PARTIELLEMENT_PAYEE' | 'PAYEE' | 'ANNULEE';

export interface Charge {
  id: string;
  ref: string;
  typeCharge: TypeCharge;
  libelle: string;
  description?: string;
  fournisseurId?: string;
  fournisseur?: { id: string; nomEntreprise: string; code?: string };
  categorie?: string;
  sousCategorie?: string;
  dateCharge: string;
  dateEcheance?: string;
  periodeDebut?: string;
  periodeFin?: string;
  montantHT: number;
  tauxTVA: number;
  montantTVA: number;
  montantTTC: number;
  montantPaye: number;
  devise?: string;
  statut: ChargeStatut;
  estRecurrente?: boolean;
  frequenceRecurrence?: string;
  notes?: string;
  paiements?: PaiementCharge[];
}

export interface PaiementCharge {
  id: string;
  chargeId: string;
  modePaiementId?: string;
  datePaiement: string;
  montant: number;
  reference?: string;
  banque?: string;
  notes?: string;
  statut: 'RECU' | 'ANNULE';
}

export interface CreateChargeInput {
  typeCharge: TypeCharge;
  libelle: string;
  description?: string;
  fournisseurId?: string;
  categorie?: string;
  sousCategorie?: string;
  dateCharge?: string;
  dateEcheance?: string;
  periodeDebut?: string;
  periodeFin?: string;
  montantHT?: number;
  tauxTVA?: number;
  devise?: string;
  estRecurrente?: boolean;
  frequenceRecurrence?: string;
  notes?: string;
}

export interface CreatePaiementChargeInput {
  modePaiementId?: string;
  datePaiement?: string;
  montant: number;
  reference?: string;
  banque?: string;
  notes?: string;
}

export type TypePaiementDivers = 'ENCAISSEMENT' | 'DECAISSEMENT';

export interface PaiementDivers {
  id: string;
  ref: string;
  libelle: string;
  description?: string;
  typeOperation: TypePaiementDivers;
  categorie?: string;
  tiersId?: string;
  tiers?: { id: string; nomEntreprise: string; code?: string };
  montant: number;
  devise?: string;
  datePaiement: string;
  modePaiementId?: string;
  reference?: string;
  banque?: string;
  notes?: string;
  statut: string;
}

export interface CreatePaiementDiversInput {
  libelle: string;
  description?: string;
  typeOperation: TypePaiementDivers;
  categorie?: string;
  tiersId?: string;
  montant: number;
  devise?: string;
  datePaiement?: string;
  modePaiementId?: string;
  reference?: string;
  banque?: string;
  notes?: string;
}

// ============ SETTINGS (Company Configuration) ============

export interface CompanySettings {
  id: string;

  // Informations générales
  nomEntreprise: string;
  formeJuridique?: string;
  logoPath?: string;
  logoCarrePath?: string;

  // Coordonnées
  adresse?: string;
  codePostal?: string;
  ville?: string;
  villeDocuments?: string | null;
  pays?: string;
  telephone?: string;
  fax?: string;
  email?: string;
  siteWeb?: string;

  // Informations légales
  rc?: string;
  nif?: string;
  ai?: string;
  nis?: string;
  nin?: string;
  bp?: string;
  capitalSocial?: string;
  compteBancaire?: string;
  rib?: string;
  banque?: string;

  // Paramètres commerciaux
  devisePrincipale: string;
  tauxTVADefaut: number;

  // Préfixes de numérotation - Documents vente
  prefixDevis: string;
  prefixCommande: string;
  prefixBonLivraison: string;
  prefixFacture: string;
  prefixAvoir: string;

  // Préfixes de numérotation - Documents achat
  prefixCommandeFournisseur: string;
  prefixFactureFournisseur: string;
  prefixCharge: string;

  // Préfixes de numérotation - Tiers
  prefixClient: string;
  prefixFournisseur: string;
  prefixProspect: string;

  // Préfixes de numérotation - Autres
  prefixProduit: string;
  prefixService: string;

  // Format numérotation
  longueurNumero: number;
  inclureAnnee: boolean;
  separateur: string;

  // Décalages de numérotation
  offsetDevis: number;
  offsetCommande: number;
  offsetBonLivraison: number;
  offsetFacture: number;
  offsetAvoir: number;
  offsetCommandeFournisseur: number;
  offsetFactureFournisseur: number;
  offsetCharge: number;
  offsetClient: number;
  offsetFournisseur: number;
  offsetProspect: number;

  // RH - Congés
  modeAllocationConges: string;
  joursCongesAnnuels: number;
  joursCongesMensuels: number;

  createdAt: string;
  updatedAt: string;
}

export interface UpdateCompanySettingsInput {
  // Informations générales
  nomEntreprise?: string;
  formeJuridique?: string;
  logoPath?: string;
  logoCarrePath?: string;

  // Coordonnées
  adresse?: string;
  codePostal?: string;
  ville?: string;
  villeDocuments?: string | null;
  pays?: string;
  telephone?: string;
  fax?: string;
  email?: string;
  siteWeb?: string;

  // Informations légales
  rc?: string;
  nif?: string;
  ai?: string;
  nis?: string;
  nin?: string;
  bp?: string;
  capitalSocial?: string;
  compteBancaire?: string;
  rib?: string;
  banque?: string;

  // Paramètres commerciaux
  devisePrincipale?: string;
  tauxTVADefaut?: number;

  // Préfixes de numérotation - Documents vente
  prefixDevis?: string;
  prefixCommande?: string;
  prefixFacture?: string;
  prefixAvoir?: string;

  // Préfixes de numérotation - Documents achat
  prefixCommandeFournisseur?: string;
  prefixFactureFournisseur?: string;
  prefixCharge?: string;

  // Préfixes de numérotation - Tiers
  prefixClient?: string;
  prefixFournisseur?: string;
  prefixProspect?: string;

  // Préfixes de numérotation - Autres
  prefixProduit?: string;
  prefixService?: string;

  // Format numérotation
  longueurNumero?: number;
  inclureAnnee?: boolean;
  separateur?: string;

  // Décalages de numérotation
  offsetDevis?: number;
  offsetCommande?: number;
  offsetFacture?: number;
  offsetAvoir?: number;
  offsetCommandeFournisseur?: number;
  offsetFactureFournisseur?: number;
  offsetCharge?: number;
  offsetClient?: number;
  offsetFournisseur?: number;
  offsetProspect?: number;

  // RH - Congés
  modeAllocationConges?: string;
  joursCongesAnnuels?: number;
  joursCongesMensuels?: number;
}

// ─── Module Zoning ────────────────────────────────────────────────────────────

export type ZoningStatut = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
// Code d'un type de dispositif (paramétrable, cf. DeviceTypeConfig)
export type DeviceType = string;
// APPATAGE / PIEGE : contrôle par états ; COMPTAGE : comptage d'insectes (type FK) ; GOLIATH : OK / Pas OK (onglet Goliath)
export type DeviceTypeMode = 'APPATAGE' | 'PIEGE' | 'COMPTAGE' | 'GOLIATH';

export interface DeviceTypeConfig {
  id: string;
  code: string;
  label: string;
  abreviation: string;
  emoji?: string | null;
  color: string;
  mode: DeviceTypeMode;
  inclureTendances: boolean; // false : hors statistiques / graphes des rapports
  numerote?: boolean; // false : aucun numéro affiché (Goliath, Tornado…)
  designationExcel?: string | null; // nom utilisé dans les rapports Excel
  actif: boolean;
  ordre: number;
  devicesCount?: number;
}
export type DeviceStatut = 'ACTIVE' | 'REMOVED' | 'INACTIVE';
export type FieldInterventionType = 'OPERATION' | 'VISITE';
export type FieldInterventionStatut = 'DRAFT' | 'IN_PROGRESS' | 'SUBMITTED' | 'VALIDATED' | 'CANCELLED';
export type FieldReportStatut = 'DRAFT' | 'FINAL';

export interface ZoningVersion {
  id: string;
  siteId: string;
  version: number;
  nom: string;
  statut: ZoningStatut;
  dateActivation?: string;
  dateFin?: string;
  notes?: string;
  createdById: string;
  createdBy?: { id: string; nom: string; prenom: string };
  createdAt: string;
  updatedAt: string;
  zones?: Zone[];
  plans?: ZoningPlan[];
  _count?: { zones: number; devices: number };
}

export interface ZoningPlan {
  id: string;
  zoningVersionId: string;
  nom: string;
  filename: string;
  path: string;
  mimeType?: string;
  ordre: number;
  createdAt: string;
}

export interface Zone {
  id: string;
  zoningVersionId: string;
  nom: string;
  description?: string;
  etage?: string;
  ordre: number;
  actif: boolean;
  devices?: MonitoringDevice[];
  createdAt: string;
  updatedAt: string;
}

export interface MonitoringDevice {
  id: string;
  zoningVersionId: string;
  zoneId: string;
  zone?: { id: string; nom: string; etage?: string };
  type: DeviceType;
  displayNumber: string;
  nom?: string;
  statut: DeviceStatut;
  dateInstallation?: string;
  dateRetrait?: string;
  planId?: string;
  planX?: number;
  planY?: number;
  notes?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ControlStatus {
  id: string;
  code: string;
  label: string;
  description?: string;
  color?: string;
  actif: boolean;
  ordre: number;
}

export interface FieldIntervention {
  id: string;
  siteId: string;
  site?: { id: string; nom: string; ville?: string; adresse?: string };
  clientId: string;
  client?: { id: string; nomEntreprise: string };
  contratId?: string;
  contrat?: { id: string; type: string; numeroBonCommande?: string };
  interventionId?: string;
  zoningVersionId: string;
  zoningVersion?: ZoningVersion;
  type: FieldInterventionType;
  statut: FieldInterventionStatut;
  dateIntervention: string;
  heureDebut?: string;
  heureFin?: string;
  commentaire?: string;
  draftSavedAt?: string;
  createdById: string;
  createdBy?: { id: string; nom: string; prenom: string };
  submittedAt?: string;
  validatedById?: string;
  validatedBy?: { id: string; nom: string; prenom: string };
  validatedAt?: string;
  createdAt: string;
  updatedAt: string;
  applicateurs?: FIApplicateur[];
  controls?: DeviceControl[];
  simpleChecks?: FISimpleCheck[];
  products?: FIProduct[];
  reports?: FieldReport[];
  events?: FieldInterventionEvent[];
  _count?: { controls: number; products: number; reports: number };
}

// Rapport écrit structuré (produit en Word et en PDF)
export type BlocRapport =
  | { type: 'titre'; texte: string }
  | { type: 'sousTitre'; texte: string }
  | { type: 'texte'; texte: string }
  | { type: 'liste'; items: string[] }
  | { type: 'tableau'; titre?: string; colonnes: string[]; lignes: string[][] }
  | { type: 'conclusion'; texte: string; items?: string[] };

export interface ContenuRapport {
  lieuDate: string;
  destinataire: string;
  objet: string;
  introduction: string;
  produits: { nom: string; lot: string; fabrication: string; peremption: string }[];
  blocs: BlocRapport[];
}

export interface FichesAFaire {
  compteurs: { manquantes: number; enCours: number; aValider: number; valideesCeMois: number };
  manquantes: Array<Intervention & { zoningActif: boolean }>;
  enCours: FieldIntervention[];
  aValider: FieldIntervention[];
}

export interface FieldInterventionEvent {
  id: string;
  action: 'SOUMISSION' | 'VALIDATION' | 'DEVALIDATION' | 'RENVOI' | 'ANNULATION' | 'MODIFICATION' | string;
  details?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: { id: string; nom: string; prenom: string };
}

export interface FIApplicateur {
  id: string;
  fieldInterventionId: string;
  employeId: string;
  employe?: { id: string; nom: string; prenom: string };
}

export interface DeviceControl {
  id: string;
  fieldInterventionId: string;
  deviceId: string;
  device?: MonitoringDevice & { zone?: { id: string; nom: string } };
  statusCode?: string;
  observation?: string;
  insectCounts?: InsectCount[];
  photos?: ControlPhoto[];
  createdAt: string;
  updatedAt: string;
}

export interface InsectCount {
  id: string;
  deviceControlId: string;
  espece: string;
  count: number;
}

export interface ControlPhoto {
  id: string;
  deviceControlId: string;
  filename: string;
  path: string;
  size?: number;
  mimeType?: string;
}

export interface FIProduct {
  id: string;
  fieldInterventionId: string;
  produitId?: string;
  nom: string;
  lot?: string;
  dateFabrication?: string;
  datePeremption?: string;
  quantite?: number;
  unite?: string;
  notes?: string;
}

export interface FieldReport {
  id: string;
  fieldInterventionId?: string;
  siteId?: string;
  dateDebut?: string;
  dateFin?: string;
  version: number;
  statut: FieldReportStatut;
  titre?: string;
  conclusion?: string;
  recommandations?: string;
  pdfPath?: string;
  xlsxPath?: string;
  generatedById: string;
  generatedBy?: { id: string; nom: string; prenom: string };
  generatedAt: string;
  misAJourLe?: string | null;
  misAJourPar?: { id: string; nom: string; prenom: string } | null;
}

export type FICheckCategory = 'REGARDS' | 'GOLIATH' | 'AUTRE';

export interface FISimpleCheck {
  id: string;
  fieldInterventionId: string;
  category: FICheckCategory;
  subType: string;
  statut?: string;
  commentaire?: string;
  updatedById?: string;
  updatedBy?: { id: string; prenom: string; nom: string };
  createdAt: string;
  updatedAt: string;
}

export interface SiteDocument {
  id: string;
  siteId: string;
  titre: string;
  type: string;
  filename: string;
  path: string;
  size?: number;
  mimeType?: string;
  date?: string;
  annee?: number;
  commentaire?: string;
  uploadedById: string;
  uploadedBy?: { id: string; nom: string; prenom: string };
  createdAt: string;
}

export interface FicheTechnique {
  id: string;
  produitId: string;
  nom: string;
  filename: string;
  path: string;
  taille?: number | null;
  createdAt: string;
}

export type ReclamationStatut = 'OUVERT' | 'RESOLU';

export interface Reclamation {
  id: string;
  siteId: string;
  date: string;
  commentaire: string;
  statut: ReclamationStatut;
  createdById: string;
  createdBy?: { id: string; prenom: string; nom: string };
  createdAt: string;
  updatedAt: string;
}

export interface SiteAnalytics {
  totalInterventions: number;
  deviceStats: Record<string, { interventionCount: number; statusCodes: string[]; insectTotal: number }>;
  insectTrend: Array<{ month: string; count: number }>;
  // Points Goliath : hors dispositifs, suivis en OK / Pas OK
  goliath?: { pointCount: number; trend: Array<{ month: string; ok: number; pasOk: number }> };
}

// ── Email ──────────────────────────────────────────────────────

export type EmailProfileType = 'DEVIS' | 'FACTURATION' | 'RAPPORT' | 'INTERVENTION' | 'COMMANDE_FOURNISSEUR';
export type EmailStatut = 'ENVOYE' | 'ERREUR';

export interface EmailProfile {
  id: string;
  type: EmailProfileType;
  nom: string;
  emailFrom: string;
  nomFrom?: string | null;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailLog {
  id: string;
  profileId?: string | null;
  profile?: { nom: string; emailFrom: string } | null;
  to: string;
  toNom?: string | null;
  cc?: string | null;
  subject: string;
  statut: EmailStatut;
  errorMessage?: string | null;
  devisId?: string | null;
  factureId?: string | null;
  interventionId?: string | null;
  commandeId?: string | null;
  sentBy?: { nom: string; prenom: string } | null;
  createdAt: string;
}

export interface SendEmailPayload {
  to: string;
  toNom?: string;
  cc?: string;
  subject: string;
  body: string;
}

// ── Messagerie ────────────────────────────────────────────────

export type MessageDirection = 'INBOUND' | 'OUTBOUND';

export interface EmailMessageAttachment {
  id: string;
  filename: string;
  contentType: string;
  size?: number | null;
  path?: string | null;
}

export interface EmailMessageItem {
  id: string;
  threadId: string;
  messageId?: string | null;
  direction: MessageDirection;
  fromEmail: string;
  fromNom?: string | null;
  toEmail: string;
  ccEmail?: string | null;
  subject: string;
  bodyHtml?: string | null;
  bodyText?: string | null;
  readAt?: string | null;
  sentBy?: { id: string; nom: string; prenom: string } | null;
  attachments: EmailMessageAttachment[];
  createdAt: string;
}

export interface EmailThread {
  id: string;
  profileId: string;
  profile: { id: string; type: EmailProfileType; nom: string; emailFrom: string };
  subject: string;
  devisId?: string | null;
  factureId?: string | null;
  commandeId?: string | null;
  interventionId?: string | null;
  lastMessageAt: string;
  unreadCount: number;
  archived: boolean;
  messages: EmailMessageItem[];
  createdAt: string;
}
