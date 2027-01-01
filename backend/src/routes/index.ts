import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { requireRole, canDo } from '../middleware/role.middleware.js';
import { Role } from '@prisma/client';
import { validate } from '../middleware/validation.middleware.js';
import {
  loginSchema,
  createUserSchema,
  updateUserSchema,
  createClientSchema,
  updateClientSchema,
  createPrestationSchema,
  updatePrestationSchema,
  createPosteSchema,
  updatePosteSchema,
  createEmployeSchema,
  updateEmployeSchema,
  createContratSchema,
  updateContratSchema,
  createAvenantSchema,
  updateAvenantSchema,
  createInterventionSchema,
  updateInterventionSchema,
  realiserInterventionSchema,
  reporterInterventionSchema,
  annulerInterventionSchema,
  createCongeSchema,
  approuverCongeSchema,
  ajusterSoldeSchema,
  cloturerAnneeSchema,
  crediterMoisSchema,
  accorderRecuperationSchema,
  changePasswordSchema,
  createWeekendTravailleSchema,
  updateSoldeSchema,
  // Tiers
  createTiersSchema,
  updateTiersSchema,
  createContactSchema,
  updateContactSchema,
  createAdresseSchema,
  updateAdresseSchema,
  createCompteBancaireSchema,
  updateCompteBancaireSchema,
  createModePaiementSchema,
  createConditionPaiementSchema,
  // Sites
  createSiteSchema,
  updateSiteSchema,
  createSiteContactSchema,
  updateSiteContactSchema,
  // Produits/Services (Dolibarr-style)
  createProduitServiceSchema,
  updateProduitServiceSchema,
  createCategorieProduitSchema,
  updateCategorieProduitSchema,
  createEntrepotSchema,
  updateEntrepotSchema,
  createPrixFournisseurSchema,
  updatePrixFournisseurSchema,
  createPrixClientSchema,
  updatePrixClientSchema,
  createMouvementProduitServiceSchema,
  // Commerce
  createDevisSchema,
  updateDevisSchema,
  createCommandeSchema,
  updateCommandeSchema,
  createBonLivraisonSchema,
  updateBonLivraisonSchema,
  createFactureSchema,
  updateFactureSchema,
  createPaiementSchema,
  updateStatutChequeSchema,
  createFactureRelanceSchema,
  // Commandes Fournisseurs
  createCommandeFournisseurSchema,
  updateCommandeFournisseurSchema,
  receptionCommandeFournisseurSchema,
  // Facturation
  createFactureFournisseurSchema,
  updateFactureFournisseurSchema,
  createPaiementFournisseurSchema,
  createChargeSchema,
  updateChargeSchema,
  createPaiementChargeSchema,
  createPaiementDiversSchema,
  updatePaiementDiversSchema,
} from '../validators/schemas.js';

import authController from '../controllers/auth.controller.js';
import userController from '../controllers/user.controller.js';
import clientController from '../controllers/client.controller.js';
import prestationController from '../controllers/prestation.controller.js';
import employeController from '../controllers/employe.controller.js';
import employeDocumentController, { DOSSIER_EMPLOYES } from '../controllers/employe-document.controller.js';
import posteController from '../controllers/poste.controller.js';
import contratController from '../controllers/contrat.controller.js';
import interventionController from '../controllers/intervention.controller.js';
import dashboardController from '../controllers/dashboard.controller.js';
import importExportController from '../controllers/import-export.controller.js';
import rhController from '../controllers/rh.controller.js';
import tiersController from '../controllers/tiers.controller.js';
import produitsServicesController from '../controllers/produits-services.controller.js';
import commerceController from '../controllers/commerce.controller.js';
import commandeFournisseurController from '../controllers/commande-fournisseur.controller.js';
import factureFournisseurController from '../controllers/facture-fournisseur.controller.js';
import chargeController from '../controllers/charge.controller.js';
import paiementDiversController from '../controllers/paiement-divers.controller.js';
import facturationStatsController from '../controllers/facturation-stats.controller.js';
import notificationsController from '../controllers/notifications.controller.js';
import { settingsController } from '../controllers/settings.controller.js';
import bonCommandeController from '../controllers/bon-commande.controller.js';
import avenantController from '../controllers/avenant.controller.js';
import planningController from '../controllers/planning.controller.js';
import { zoningController } from '../controllers/zoning.controller.js';
import { fieldInterventionController } from '../controllers/field-intervention.controller.js';
import { encaissementAnterieurController } from '../controllers/encaissement-anterieur.controller.js';
import { reclamationController } from '../controllers/reclamation.controller.js';
import multer from 'multer';
import { AppError } from '../lib/errors.js';
import path from 'path';
import fs from 'fs';

const router = Router();

// Configuration multer pour upload des fiches techniques PDF
const ficheTechniqueStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(process.cwd(), 'uploads', 'fiches-techniques');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `fiche-${(req as any).params?.id || 'unknown'}-${Date.now()}${ext}`);
  },
});

const ficheTechniqueUpload = multer({
  storage: ficheTechniqueStorage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Type de fichier non autorisé. Utilisez un fichier PDF.'));
    }
  },
});

// Configuration multer pour upload du logo
const logoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(process.cwd(), 'uploads', 'logos');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `logo-${Date.now()}${ext}`);
  },
});

const logoUpload = multer({
  storage: logoStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Type de fichier non autorisé. Utilisez JPG, PNG, GIF ou WebP.'));
    }
  },
});

// Configuration multer pour les documents du dossier du personnel (stockés hors du statique)
const TYPES_DOC_EMPLOYE = [
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
const employeDocumentUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const id = String((req as any).params?.id ?? 'inconnu').replace(/[^a-zA-Z0-9-]/g, '');
      const dir = path.join(DOSSIER_EMPLOYES, id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 8);
      cb(null, `doc-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 Mo
  fileFilter: (_req, file, cb) => {
    if (TYPES_DOC_EMPLOYE.includes(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'Type de fichier non autorisé. Utilisez PDF, image (JPG, PNG), Word ou Excel.'));
  },
});

// ============ AUTH (public) ============
router.post('/auth/login', validate(loginSchema), authController.login);

// ============ AUTH (protected) ============
router.get('/auth/me', authMiddleware, authController.me);
router.post('/auth/logout', authMiddleware, authController.logout);
router.post('/auth/change-password', authMiddleware, validate(changePasswordSchema), authController.changePassword);

// ============ USERS (DIRECTION only) ============
router.get('/users', authMiddleware, canDo('manageUsers'), userController.list);
router.get('/users/:id', authMiddleware, canDo('manageUsers'), userController.get);
router.post('/users', authMiddleware, canDo('manageUsers'), validate(createUserSchema), userController.create);
router.put('/users/:id', authMiddleware, canDo('manageUsers'), validate(updateUserSchema), userController.update);
router.delete('/users/:id', authMiddleware, canDo('manageUsers'), userController.delete);
router.get('/users/:id/usages', authMiddleware, requireRole(Role.SUPER_ADMIN), userController.usages);
router.delete('/users/:id/permanent', authMiddleware, requireRole(Role.SUPER_ADMIN), userController.permanentDelete);

// ============ CLIENTS ============
router.get('/clients', authMiddleware, clientController.list);
router.get('/clients/:id', authMiddleware, clientController.get);
router.post('/clients', authMiddleware, canDo('createClient'), validate(createClientSchema), clientController.create);
router.put('/clients/:id', authMiddleware, canDo('editClient'), validate(updateClientSchema), clientController.update);
router.delete('/clients/:id', authMiddleware, canDo('deleteClient'), clientController.delete);

// ============ PRESTATIONS ============
router.get('/prestations', authMiddleware, prestationController.list);
router.post('/prestations', authMiddleware, canDo('managePrestations'), validate(createPrestationSchema), prestationController.create);
router.put('/prestations/:id', authMiddleware, canDo('managePrestations'), validate(updatePrestationSchema), prestationController.update);
router.delete('/prestations/:id', authMiddleware, canDo('managePrestations'), prestationController.delete);

// Employés
router.get('/employes', authMiddleware, canDo('viewEmployes'), employeController.list);
router.get('/employes/:id', authMiddleware, canDo('viewEmployes'), employeController.get);
router.get('/employes/:id/interventions-count', authMiddleware, canDo('manageEmployes'), employeController.interventionsCount);
router.get('/employes/:id/usages', authMiddleware, canDo('manageEmployes'), employeController.usages);
router.post('/employes', authMiddleware, canDo('manageEmployes'), validate(createEmployeSchema), employeController.create);
router.put('/employes/:id', authMiddleware, canDo('manageEmployes'), validate(updateEmployeSchema), employeController.update);
router.delete('/employes/:id', authMiddleware, canDo('manageEmployes'), employeController.delete);

// Dossier du personnel (documents RH) — réservé aux rôles RH
router.get('/rh/dossiers', authMiddleware, canDo('viewRH'), employeDocumentController.resume);
router.get('/employes/:id/documents', authMiddleware, canDo('viewRH'), employeDocumentController.list);
router.post('/employes/:id/documents', authMiddleware, canDo('manageRH'), employeDocumentUpload.single('fichier'), employeDocumentController.create);
router.put('/employe-documents/:id', authMiddleware, canDo('manageRH'), employeDocumentController.update);
router.get('/employe-documents/:id/download', authMiddleware, canDo('viewRH'), employeDocumentController.download);
router.delete('/employe-documents/:id', authMiddleware, canDo('manageRH'), employeDocumentController.remove);

// Postes
router.get('/postes', authMiddleware, canDo('viewPostes'), posteController.list);
router.get('/postes/:id', authMiddleware, canDo('viewPostes'), posteController.get);
router.post('/postes', authMiddleware, canDo('managePostes'), validate(createPosteSchema), posteController.create);
router.put('/postes/:id', authMiddleware, canDo('managePostes'), validate(updatePosteSchema), posteController.update);
router.delete('/postes/:id', authMiddleware, canDo('managePostes'), posteController.delete);

// ============ CONTRATS ============
router.get('/contrats', authMiddleware, contratController.list);
router.get('/contrats/:id', authMiddleware, contratController.get);
router.post('/contrats', authMiddleware, canDo('createContrat'), validate(createContratSchema), contratController.create);
router.put('/contrats/:id', authMiddleware, canDo('editContrat'), validate(updateContratSchema), contratController.update);
router.delete('/contrats/:id', authMiddleware, canDo('deleteContrat'), contratController.delete);
router.post('/contrats/:id/fiche-previsionnelle.pdf', authMiddleware, canDo('exportData'), contratController.fichePrevisionnelle);
router.get('/contrats/:id/fiche-previsionnelle/historique', authMiddleware, canDo('exportData'), contratController.fichePrevisionnelleHistorique);
router.get('/contrats/:contratId/avenants', authMiddleware, avenantController.list);
router.post('/contrats/:contratId/avenants', authMiddleware, canDo('editContrat'), validate(createAvenantSchema), avenantController.create);
router.put('/contrats/:contratId/avenants/:avenantId', authMiddleware, canDo('editContrat'), validate(updateAvenantSchema), avenantController.update);
router.delete('/contrats/:contratId/avenants/:avenantId', authMiddleware, canDo('editContrat'), avenantController.delete);

// ============ INTERVENTIONS ============
router.get('/interventions', authMiddleware, interventionController.list);
router.get('/interventions/a-planifier', authMiddleware, interventionController.aPlanifier);
router.get('/interventions/en-retard', authMiddleware, interventionController.enRetard);
router.get('/interventions/semaine', authMiddleware, interventionController.semaine);
router.get('/interventions/last-notes/:clientId', authMiddleware, interventionController.getLastNotes);
router.get('/interventions/:id/attestation-passage.pdf', authMiddleware, canDo('exportData'), interventionController.exportAttestationPassage);
router.get('/interventions/:id/attestation-passage/body', authMiddleware, canDo('exportData'), interventionController.getAttestationBody);
router.put('/interventions/:id/attestation-passage/body', authMiddleware, canDo('exportData'), interventionController.updateAttestationBody);
router.get('/interventions/:id/attestation-garantie.pdf', authMiddleware, canDo('exportData'), interventionController.exportAttestationGarantie);
router.get('/interventions/:id/attestation-garantie/body', authMiddleware, canDo('exportData'), interventionController.getAttestationGarantieBody);
router.put('/interventions/:id/attestation-garantie/body', authMiddleware, canDo('exportData'), interventionController.updateAttestationGarantieBody);
router.get('/interventions/:id/attestation-controle.pdf', authMiddleware, canDo('exportData'), interventionController.exportAttestationControle);
router.get('/interventions/:id/attestation-controle/body', authMiddleware, canDo('exportData'), interventionController.getAttestationControleBody);
router.put('/interventions/:id/attestation-controle/body', authMiddleware, canDo('exportData'), interventionController.updateAttestationControleBody);
router.get('/interventions/:id', authMiddleware, interventionController.get);
router.post('/interventions', authMiddleware, canDo('createIntervention'), validate(createInterventionSchema), interventionController.create);
router.put('/interventions/:id', authMiddleware, canDo('editIntervention'), validate(updateInterventionSchema), interventionController.update);
router.put('/interventions/:id/realiser', authMiddleware, canDo('realiserIntervention'), validate(realiserInterventionSchema), interventionController.realiser);
router.post('/interventions/:id/reporter', authMiddleware, canDo('editIntervention'), validate(reporterInterventionSchema), interventionController.reporter);
router.post('/interventions/:id/field-report', authMiddleware, canDo('realiserIntervention'), interventionController.startFieldReport);
router.post('/interventions/:id/annuler', authMiddleware, canDo('editIntervention'), validate(annulerInterventionSchema), interventionController.annuler);
router.delete('/interventions/:id', authMiddleware, canDo('deleteIntervention'), interventionController.delete);

// ============ DASHBOARD ============
router.get('/dashboard/stats', authMiddleware, dashboardController.stats);
router.get('/dashboard/stats-extended', authMiddleware, dashboardController.statsExtended);
router.get('/dashboard/aujourdhui', authMiddleware, dashboardController.aujourdhui);
router.get('/dashboard/alertes', authMiddleware, dashboardController.alertes);
router.get('/dashboard/employes-stats', authMiddleware, dashboardController.employesStats);
router.get('/dashboard/operations-stats', authMiddleware, dashboardController.operationsStats);

// ============ PLANNING ============
router.post('/planning/renouveler', authMiddleware, canDo('editContrat'), planningController.renouveler);

// ============ BONS DE COMMANDE ============
router.get('/bons-commandes/alertes', authMiddleware, bonCommandeController.getAlerts);
router.get('/bons-commandes', authMiddleware, bonCommandeController.list);
router.post('/bons-commandes', authMiddleware, canDo('editContrat'), bonCommandeController.create);
router.get('/bons-commandes/:id', authMiddleware, bonCommandeController.getOne);
router.put('/bons-commandes/:id', authMiddleware, canDo('editContrat'), bonCommandeController.update);
router.delete('/bons-commandes/:id', authMiddleware, canDo('editContrat'), bonCommandeController.delete);
router.post('/bons-commandes/:id/sites', authMiddleware, canDo('editContrat'), bonCommandeController.addSite);
router.delete('/bons-commandes/:id/sites/:siteId', authMiddleware, canDo('editContrat'), bonCommandeController.removeSite);

// ============ IMPORT/EXPORT ============
router.get('/export/clients', authMiddleware, canDo('exportData'), importExportController.exportClients);
router.get('/export/contrats', authMiddleware, canDo('exportData'), importExportController.exportContrats);
router.get('/export/interventions', authMiddleware, canDo('exportData'), importExportController.exportInterventions);
router.get('/export/employes', authMiddleware, canDo('exportData'), importExportController.exportEmployes);
router.get('/export/google-calendar', authMiddleware, canDo('exportData'), importExportController.exportGoogleCalendar);
router.get('/import/templates/:type', authMiddleware, importExportController.getTemplate);
router.get('/import-export/template/contrats', authMiddleware, importExportController.getContratsTemplate);
router.post('/import/preview', authMiddleware, canDo('importData'), importExportController.preview);
router.post('/import/execute', authMiddleware, canDo('importData'), importExportController.execute);

// ============ RH ============
router.get('/rh/dashboard', authMiddleware, canDo('viewRH'), rhController.getDashboard);

// Congés
router.get('/rh/conges', authMiddleware, canDo('viewRH'), rhController.listConges);
router.post('/rh/conges', authMiddleware, canDo('manageRH'), validate(createCongeSchema), rhController.createConge);
router.put('/rh/conges/:id/approuver', authMiddleware, canDo('manageRH'), validate(approuverCongeSchema), rhController.approuverConge);
router.delete('/rh/conges/:id', authMiddleware, canDo('manageRH'), rhController.annulerConge);

// Soldes de conges
router.get('/rh/soldes/mouvements', authMiddleware, canDo('viewRH'), rhController.listMouvements);
router.post('/rh/soldes/crediter-mois', authMiddleware, canDo('manageRH'), validate(crediterMoisSchema), rhController.crediterMois);
router.post('/rh/soldes/cloture-annee', authMiddleware, canDo('manageRH'), validate(cloturerAnneeSchema), rhController.cloturerAnnee);
router.post('/rh/soldes/:employeId/ajuster', authMiddleware, canDo('manageRH'), validate(ajusterSoldeSchema), rhController.ajusterSolde);

// Weekend travaillés
router.get('/rh/weekend-travailles', authMiddleware, canDo('viewRH'), rhController.listWeekendTravailles);
router.post('/rh/weekend-travailles', authMiddleware, canDo('manageRH'), validate(createWeekendTravailleSchema), rhController.createWeekendTravaille);
router.delete('/rh/weekend-travailles/:id', authMiddleware, canDo('manageRH'), rhController.deleteWeekendTravaille);

// Soldes
router.get('/rh/soldes', authMiddleware, canDo('viewRH'), rhController.getSoldes);
router.put('/rh/soldes', authMiddleware, canDo('manageRH'), validate(updateSoldeSchema), rhController.updateSolde);

// Récap employé
router.get('/rh/employes/:id/recap', authMiddleware, canDo('viewRH'), rhController.getEmployeRecap);

// Récupérations accordées
router.get('/rh/recuperations', authMiddleware, canDo('viewRH'), rhController.listRecuperations);
router.post('/rh/recuperations/accorder', authMiddleware, canDo('manageRH'), validate(accorderRecuperationSchema), rhController.accorderRecuperation);
router.delete('/rh/recuperations/accordees/:id', authMiddleware, canDo('manageRH'), rhController.deleteRecuperationAccordee);

// ============ TIERS (Dolibarr-style) ============
router.get('/tiers/stats', authMiddleware, tiersController.getStats);
router.get('/tiers', authMiddleware, tiersController.list);
router.get('/tiers/:id', authMiddleware, tiersController.get);
router.post('/tiers', authMiddleware, canDo('createClient'), validate(createTiersSchema), tiersController.create);
router.put('/tiers/:id', authMiddleware, canDo('editClient'), validate(updateTiersSchema), tiersController.update);
router.delete('/tiers/:id', authMiddleware, canDo('deleteClient'), tiersController.delete);
router.post('/tiers/:id/convertir', authMiddleware, canDo('editClient'), tiersController.convertirProspect);

// Contacts d'un tiers
router.post('/tiers/:id/contacts', authMiddleware, canDo('editClient'), validate(createContactSchema), tiersController.addContact);
router.put('/tiers/:tiersId/contacts/:id', authMiddleware, canDo('editClient'), validate(updateContactSchema), tiersController.updateContact);
router.delete('/tiers/:tiersId/contacts/:id', authMiddleware, canDo('editClient'), tiersController.deleteContact);

// Adresses d'un tiers
router.post('/tiers/:id/adresses', authMiddleware, canDo('editClient'), validate(createAdresseSchema), tiersController.addAdresse);
router.put('/tiers/:tiersId/adresses/:id', authMiddleware, canDo('editClient'), validate(updateAdresseSchema), tiersController.updateAdresse);
router.delete('/tiers/:tiersId/adresses/:id', authMiddleware, canDo('editClient'), tiersController.deleteAdresse);

// Comptes bancaires d'un tiers
router.post('/tiers/:id/comptes-bancaires', authMiddleware, canDo('editClient'), validate(createCompteBancaireSchema), tiersController.addCompteBancaire);
router.put('/tiers/:tiersId/comptes-bancaires/:id', authMiddleware, canDo('editClient'), validate(updateCompteBancaireSchema), tiersController.updateCompteBancaire);
router.delete('/tiers/:tiersId/comptes-bancaires/:id', authMiddleware, canDo('editClient'), tiersController.deleteCompteBancaire);

// Sites d'un tiers
router.get('/tiers/:id/sites', authMiddleware, tiersController.listSites);
router.post('/tiers/:id/sites', authMiddleware, canDo('editClient'), validate(createSiteSchema), tiersController.addSite);

// Sites (routes directes)
router.get('/sites/:id', authMiddleware, tiersController.getSite);
router.put('/sites/:id', authMiddleware, canDo('editClient'), validate(updateSiteSchema), tiersController.updateSite);
router.delete('/sites/:id', authMiddleware, canDo('editClient'), tiersController.deleteSite);

// Contacts d'un site
router.post('/sites/:id/contacts', authMiddleware, canDo('editClient'), validate(createSiteContactSchema), tiersController.addSiteContact);
router.put('/sites/:siteId/contacts/:id', authMiddleware, canDo('editClient'), validate(updateSiteContactSchema), tiersController.updateSiteContact);
router.delete('/sites/:siteId/contacts/:id', authMiddleware, canDo('editClient'), tiersController.deleteSiteContact);

// Référentiels
router.get('/modes-paiement', authMiddleware, tiersController.listModesPaiement);
router.post('/modes-paiement', authMiddleware, canDo('manageSettings'), validate(createModePaiementSchema), tiersController.createModePaiement);
router.get('/conditions-paiement', authMiddleware, tiersController.listConditionsPaiement);
router.post('/conditions-paiement', authMiddleware, canDo('manageSettings'), validate(createConditionPaiementSchema), tiersController.createConditionPaiement);

// ============ PRODUITS/SERVICES (Dolibarr-style) ============
router.get('/produits-services/stats', authMiddleware, produitsServicesController.getStats);
router.get('/produits-services/alertes', authMiddleware, produitsServicesController.getAlertes);
router.get('/produits-services', authMiddleware, produitsServicesController.list);
router.get('/produits-services/:id', authMiddleware, produitsServicesController.get);
router.post('/produits-services', authMiddleware, canDo('manageStock'), validate(createProduitServiceSchema), produitsServicesController.create);
router.put('/produits-services/:id', authMiddleware, canDo('manageStock'), validate(updateProduitServiceSchema), produitsServicesController.update);
router.delete('/produits-services/:id', authMiddleware, canDo('manageStock'), produitsServicesController.delete);
router.post('/produits-services/:id/mouvement', authMiddleware, canDo('manageStock'), validate(createMouvementProduitServiceSchema), produitsServicesController.createMouvementProduitService);
router.post('/produits-services/:id/fiche-technique', authMiddleware, canDo('manageStock'), ficheTechniqueUpload.single('ficheTechnique'), produitsServicesController.uploadFicheTechnique);
router.delete('/produits-services/:id/fiche-technique', authMiddleware, canDo('manageStock'), produitsServicesController.deleteFicheTechnique);
// Fiches techniques multiples
router.post('/produits-services/:id/fiches-techniques', authMiddleware, canDo('manageStock'), ficheTechniqueUpload.array('fiches', 10), produitsServicesController.uploadFichesTechniques);
router.delete('/fiches-techniques/:ficheId', authMiddleware, canDo('manageStock'), produitsServicesController.deleteFicheTechniqueById);

// Catégories de produits
router.get('/categories-produits', authMiddleware, produitsServicesController.listCategories);
router.get('/categories-produits/:id', authMiddleware, produitsServicesController.getCategorie);
router.post('/categories-produits', authMiddleware, canDo('manageStock'), validate(createCategorieProduitSchema), produitsServicesController.createCategorie);
router.put('/categories-produits/:id', authMiddleware, canDo('manageStock'), validate(updateCategorieProduitSchema), produitsServicesController.updateCategorie);
router.delete('/categories-produits/:id', authMiddleware, canDo('manageStock'), produitsServicesController.deleteCategorie);

// Entrepôts
router.get('/entrepots', authMiddleware, produitsServicesController.listEntrepots);
router.get('/entrepots/:id', authMiddleware, produitsServicesController.getEntrepot);
router.post('/entrepots', authMiddleware, canDo('manageStock'), validate(createEntrepotSchema), produitsServicesController.createEntrepot);
router.put('/entrepots/:id', authMiddleware, canDo('manageStock'), validate(updateEntrepotSchema), produitsServicesController.updateEntrepot);
router.delete('/entrepots/:id', authMiddleware, canDo('manageStock'), produitsServicesController.deleteEntrepot);

// Prix fournisseurs
router.get('/prix-fournisseurs', authMiddleware, produitsServicesController.listPrixFournisseurs);
router.post('/prix-fournisseurs', authMiddleware, canDo('manageStock'), validate(createPrixFournisseurSchema), produitsServicesController.createPrixFournisseur);
router.put('/prix-fournisseurs/:id', authMiddleware, canDo('manageStock'), validate(updatePrixFournisseurSchema), produitsServicesController.updatePrixFournisseur);
router.delete('/prix-fournisseurs/:id', authMiddleware, canDo('manageStock'), produitsServicesController.deletePrixFournisseur);

// Prix clients
router.get('/prix-clients', authMiddleware, produitsServicesController.listPrixClients);
router.post('/prix-clients', authMiddleware, canDo('manageStock'), validate(createPrixClientSchema), produitsServicesController.createPrixClient);
router.put('/prix-clients/:id', authMiddleware, canDo('manageStock'), validate(updatePrixClientSchema), produitsServicesController.updatePrixClient);
router.delete('/prix-clients/:id', authMiddleware, canDo('manageStock'), produitsServicesController.deletePrixClient);

// ============ COMMERCE (Dolibarr-style) ============
// Devis
router.get('/commerce/devis', authMiddleware, commerceController.listDevis);
router.get('/commerce/devis/:id', authMiddleware, commerceController.getDevis);
router.get('/commerce/devis/:id/pdf', authMiddleware, commerceController.exportDevisPDF);
router.post('/commerce/devis', authMiddleware, canDo('manageCommerce'), validate(createDevisSchema), commerceController.createDevis);
router.put('/commerce/devis/:id', authMiddleware, canDo('manageCommerce'), validate(updateDevisSchema), commerceController.updateDevis);
router.delete('/commerce/devis/:id', authMiddleware, canDo('manageCommerce'), commerceController.deleteDevis);
router.post('/commerce/devis/:id/valider', authMiddleware, canDo('manageCommerce'), commerceController.validerDevis);
router.post('/commerce/devis/:id/convertir-commande', authMiddleware, canDo('manageCommerce'), commerceController.convertirDevisCommande);

// Commandes
router.get('/commerce/commandes', authMiddleware, commerceController.listCommandes);
router.get('/commerce/commandes/:id', authMiddleware, commerceController.getCommande);
router.get('/commerce/commandes/:id/pdf', authMiddleware, commerceController.exportCommandePDF);
router.post('/commerce/commandes', authMiddleware, canDo('manageCommerce'), validate(createCommandeSchema), commerceController.createCommande);
router.put('/commerce/commandes/:id', authMiddleware, canDo('manageCommerce'), validate(updateCommandeSchema), commerceController.updateCommande);
router.delete('/commerce/commandes/:id', authMiddleware, canDo('manageCommerce'), commerceController.deleteCommande);
router.post('/commerce/commandes/:id/valider', authMiddleware, canDo('manageCommerce'), commerceController.validerCommande);
router.post('/commerce/commandes/:id/convertir-facture', authMiddleware, canDo('manageCommerce'), commerceController.convertirCommandeFacture);
router.post('/commerce/commandes/:id/creer-bl', authMiddleware, canDo('manageCommerce'), commerceController.creerBLFromCommande);
router.get('/commerce/commandes/:id/progression-livraison', authMiddleware, commerceController.getCommandeProgressionLivraison);

// Pipeline ventes
router.get('/commerce/pipeline', authMiddleware, commerceController.getPipelineVentes);
router.patch('/commerce/commandes/:id/pipeline-statut', authMiddleware, canDo('manageCommerce'), commerceController.updatePipelineStatut);
router.post('/commerce/commandes/:id/pipeline-add', authMiddleware, canDo('manageCommerce'), commerceController.addCommandeToPipeline);
router.post('/commerce/commandes/:id/pipeline-remove', authMiddleware, canDo('manageCommerce'), commerceController.removeCommandeFromPipeline);

// Bons de livraison
router.get('/commerce/bons-livraison', authMiddleware, commerceController.listBonsLivraison);
router.get('/commerce/bons-livraison/:id', authMiddleware, commerceController.getBonLivraison);
router.get('/commerce/bons-livraison/:id/pdf', authMiddleware, commerceController.exportBonLivraisonPDF);
router.post('/commerce/bons-livraison', authMiddleware, canDo('manageCommerce'), validate(createBonLivraisonSchema), commerceController.createBonLivraison);
router.put('/commerce/bons-livraison/:id', authMiddleware, canDo('manageCommerce'), validate(updateBonLivraisonSchema), commerceController.updateBonLivraison);
router.delete('/commerce/bons-livraison/:id', authMiddleware, canDo('manageCommerce'), commerceController.deleteBonLivraison);
router.post('/commerce/bons-livraison/:id/valider', authMiddleware, canDo('manageCommerce'), commerceController.validerBonLivraison);
router.post('/commerce/bons-livraison/:id/livrer', authMiddleware, canDo('manageCommerce'), commerceController.livrerBonLivraison);
router.post('/commerce/bons-livraison/:id/annuler', authMiddleware, canDo('manageCommerce'), commerceController.annulerBonLivraison);

// Factures
router.get('/commerce/factures', authMiddleware, commerceController.listFactures);
router.get('/commerce/factures/:id', authMiddleware, commerceController.getFacture);
router.get('/commerce/factures/:id/pdf', authMiddleware, commerceController.exportFacturePDF);
router.post('/commerce/factures', authMiddleware, canDo('manageCommerce'), validate(createFactureSchema), commerceController.createFacture);
router.put('/commerce/factures/:id', authMiddleware, canDo('manageCommerce'), validate(updateFactureSchema), commerceController.updateFacture);
router.delete('/commerce/factures/:id', authMiddleware, canDo('manageCommerce'), commerceController.deleteFacture);
router.post('/commerce/factures/:id/valider', authMiddleware, canDo('manageCommerce'), commerceController.validerFacture);
router.get('/commerce/factures/:id/relances', authMiddleware, canDo('manageCommerce'), commerceController.listRelances);
router.post('/commerce/factures/:id/relances', authMiddleware, canDo('manageCommerce'), validate(createFactureRelanceSchema), commerceController.createRelance);

// Paiements
router.post('/commerce/paiements', authMiddleware, canDo('manageCommerce'), validate(createPaiementSchema), commerceController.createPaiement);
router.patch('/commerce/paiements/:id/statut-cheque', authMiddleware, canDo('manageCommerce'), validate(updateStatutChequeSchema), commerceController.updateStatutCheque);
router.delete('/commerce/paiements/:id', authMiddleware, canDo('manageCommerce'), commerceController.deletePaiement);

// ============ COMMANDES FOURNISSEURS ============
router.get('/commandes-fournisseurs', authMiddleware, commandeFournisseurController.list);
router.get('/commandes-fournisseurs/:id', authMiddleware, commandeFournisseurController.get);
router.get('/commandes-fournisseurs/:id/pdf', authMiddleware, commandeFournisseurController.exportPDF);
router.post('/commandes-fournisseurs', authMiddleware, canDo('manageCommerce'), validate(createCommandeFournisseurSchema), commandeFournisseurController.create);
router.put('/commandes-fournisseurs/:id', authMiddleware, canDo('manageCommerce'), validate(updateCommandeFournisseurSchema), commandeFournisseurController.update);
router.delete('/commandes-fournisseurs/:id', authMiddleware, canDo('manageCommerce'), commandeFournisseurController.delete);
router.post('/commandes-fournisseurs/:id/reception', authMiddleware, canDo('manageCommerce'), validate(receptionCommandeFournisseurSchema), commandeFournisseurController.reception);
router.post('/commandes-fournisseurs/:id/valider', authMiddleware, canDo('manageCommerce'), commandeFournisseurController.valider);

// ============ FACTURATION ============
// Factures fournisseurs
router.get('/factures-fournisseurs', authMiddleware, canDo('viewFacturation'), factureFournisseurController.list);
router.get('/factures-fournisseurs/:id', authMiddleware, canDo('viewFacturation'), factureFournisseurController.get);
router.get('/factures-fournisseurs/:id/pdf', authMiddleware, canDo('viewFacturation'), factureFournisseurController.exportPDF);
router.post('/factures-fournisseurs', authMiddleware, canDo('manageFacturation'), validate(createFactureFournisseurSchema), factureFournisseurController.create);
router.put('/factures-fournisseurs/:id', authMiddleware, canDo('manageFacturation'), validate(updateFactureFournisseurSchema), factureFournisseurController.update);
router.delete('/factures-fournisseurs/:id', authMiddleware, canDo('manageFacturation'), factureFournisseurController.delete);
router.post('/factures-fournisseurs/:id/paiements', authMiddleware, canDo('manageFacturation'), validate(createPaiementFournisseurSchema), factureFournisseurController.createPaiement);
router.delete('/factures-fournisseurs/:id/paiements/:paiementId', authMiddleware, canDo('manageFacturation'), factureFournisseurController.deletePaiement);
router.post('/factures-fournisseurs/convertir-commande/:commandeId', authMiddleware, canDo('manageFacturation'), factureFournisseurController.convertirFromCommande);
router.post('/factures-fournisseurs/:id/valider', authMiddleware, canDo('manageFacturation'), factureFournisseurController.valider);

// Charges
router.get('/charges/categories', authMiddleware, canDo('viewFacturation'), chargeController.getCategories);
router.get('/charges/stats', authMiddleware, canDo('viewFacturation'), chargeController.getStatsByType);
router.get('/charges', authMiddleware, canDo('viewFacturation'), chargeController.list);
router.get('/charges/:id', authMiddleware, canDo('viewFacturation'), chargeController.get);
router.post('/charges', authMiddleware, canDo('manageFacturation'), validate(createChargeSchema), chargeController.create);
router.put('/charges/:id', authMiddleware, canDo('manageFacturation'), validate(updateChargeSchema), chargeController.update);
router.delete('/charges/:id', authMiddleware, canDo('manageFacturation'), chargeController.delete);
router.post('/charges/:id/paiements', authMiddleware, canDo('manageFacturation'), validate(createPaiementChargeSchema), chargeController.createPaiement);
router.delete('/charges/:id/paiements/:paiementId', authMiddleware, canDo('manageFacturation'), chargeController.deletePaiement);
router.post('/charges/:id/annuler', authMiddleware, canDo('manageFacturation'), chargeController.annuler);

// Paiements divers
router.get('/paiements-divers/categories', authMiddleware, canDo('viewFacturation'), paiementDiversController.getCategories);
router.get('/paiements-divers/stats', authMiddleware, canDo('viewFacturation'), paiementDiversController.getStats);
router.get('/paiements-divers', authMiddleware, canDo('viewFacturation'), paiementDiversController.list);
router.get('/paiements-divers/:id', authMiddleware, canDo('viewFacturation'), paiementDiversController.get);
router.post('/paiements-divers', authMiddleware, canDo('manageFacturation'), validate(createPaiementDiversSchema), paiementDiversController.create);
router.put('/paiements-divers/:id', authMiddleware, canDo('manageFacturation'), validate(updatePaiementDiversSchema), paiementDiversController.update);
router.delete('/paiements-divers/:id', authMiddleware, canDo('manageFacturation'), paiementDiversController.delete);

// Statistiques facturation
router.get('/facturation/stats/global', authMiddleware, canDo('viewFacturation'), facturationStatsController.getGlobalStats);
router.get('/facturation/stats/tva', authMiddleware, canDo('viewFacturation'), facturationStatsController.getTVASummary);
router.get('/facturation/stats/marges', authMiddleware, canDo('viewFacturation'), facturationStatsController.getMarges);
router.get('/facturation/stats/commandes-facturables', authMiddleware, canDo('viewFacturation'), facturationStatsController.getCommandesFacturables);
router.get('/facturation/stats/tresorerie', authMiddleware, canDo('viewFacturation'), facturationStatsController.getTresorerie);
router.get('/facturation/stats/retards', authMiddleware, canDo('viewFacturation'), facturationStatsController.getFacturesEnRetard);
router.get('/facturation/tva/annees', authMiddleware, canDo('viewFacturation'), facturationStatsController.getAnneesDisponibles);
router.get('/facturation/tva/g50', authMiddleware, canDo('viewFacturation'), facturationStatsController.getG50);
router.get('/facturation/encaissements-anterieurs', authMiddleware, canDo('viewFacturation'), encaissementAnterieurController.list);
router.post('/facturation/encaissements-anterieurs', authMiddleware, canDo('viewFacturation'), encaissementAnterieurController.create);
router.put('/facturation/encaissements-anterieurs/:id', authMiddleware, canDo('viewFacturation'), encaissementAnterieurController.update);
router.delete('/facturation/encaissements-anterieurs/:id', authMiddleware, canDo('viewFacturation'), encaissementAnterieurController.delete);
router.get('/facturation/stats/mensuel', authMiddleware, canDo('viewFacturation'), facturationStatsController.getMensuel);
router.get('/facturation/stats/top-clients', authMiddleware, canDo('viewFacturation'), facturationStatsController.getTopClients);

// ============ ZONING ============
// Versions de zoning par site
router.get('/sites/:siteId/zoning-versions', authMiddleware, zoningController.listVersions);
router.get('/sites/:siteId/numerotation', authMiddleware, zoningController.getNumerotation);
router.put('/sites/:siteId/numerotation', authMiddleware, canDo('manageInterventions'), zoningController.setNumerotation);
router.get('/zoning-versions/:id', authMiddleware, zoningController.getVersion);
router.post('/sites/:siteId/zoning-versions', authMiddleware, canDo('manageInterventions'), zoningController.createVersion);
router.patch('/zoning-versions/:id', authMiddleware, canDo('manageInterventions'), zoningController.updateVersion);
router.delete('/zoning-versions/:id', authMiddleware, canDo('manageInterventions'), zoningController.deleteVersion);

// Devices
router.get('/zoning-versions/:versionId/devices', authMiddleware, zoningController.listDevices);
router.post('/zones/:zoneId/devices', authMiddleware, canDo('manageInterventions'), zoningController.createDevice);
router.post('/zones/:zoneId/devices/bulk', authMiddleware, canDo('manageInterventions'), zoningController.createDevicesBulk);
router.patch('/devices/:id', authMiddleware, canDo('manageInterventions'), zoningController.updateDevice);
router.delete('/devices/:id', authMiddleware, canDo('manageInterventions'), zoningController.deleteDevice);
router.post('/devices/bulk-delete', authMiddleware, canDo('manageInterventions'), zoningController.deleteDevicesBulk);

// Zones
router.post('/zoning-versions/:versionId/zones', authMiddleware, canDo('manageInterventions'), zoningController.createZone);
router.patch('/zones/:id', authMiddleware, canDo('manageInterventions'), zoningController.updateZone);
router.delete('/zones/:id', authMiddleware, canDo('manageInterventions'), zoningController.deleteZone);

// Import zoning
const zoningImportUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
router.get('/zoning-versions/:versionId/import-template', authMiddleware, zoningController.downloadImportTemplate);
router.post('/zoning-versions/:versionId/import', authMiddleware, canDo('manageInterventions'), zoningImportUpload.single('file'), zoningController.importZoning);

// ControlStatus (référentiel)
// Types de dispositifs (paramétrables)
router.get('/device-types', authMiddleware, zoningController.listDeviceTypes);
router.post('/device-types', authMiddleware, canDo('manageSettings'), zoningController.createDeviceType);
router.patch('/device-types/:id', authMiddleware, canDo('manageSettings'), zoningController.updateDeviceType);
router.delete('/device-types/:id', authMiddleware, canDo('manageSettings'), zoningController.deleteDeviceType);

router.get('/control-statuses', authMiddleware, zoningController.listControlStatuses);
router.post('/control-statuses', authMiddleware, canDo('manageSettings'), zoningController.createControlStatus);
router.patch('/control-statuses/:id', authMiddleware, canDo('manageSettings'), zoningController.updateControlStatus);

// ============ INTERVENTIONS TERRAIN ============
router.get('/field-interventions/a-faire', authMiddleware, fieldInterventionController.aFaire);
router.get('/field-interventions', authMiddleware, fieldInterventionController.list);
router.get('/field-interventions/:id', authMiddleware, fieldInterventionController.get);
router.post('/field-interventions', authMiddleware, fieldInterventionController.create);
router.patch('/field-interventions/:id', authMiddleware, fieldInterventionController.update);
router.post('/field-interventions/:id/submit', authMiddleware, fieldInterventionController.submit);
router.post('/field-interventions/:id/validate', authMiddleware, canDo('manageInterventions'), fieldInterventionController.validate);
router.post('/field-interventions/:id/cancel', authMiddleware, canDo('manageInterventions'), fieldInterventionController.cancel);
router.post('/field-interventions/:id/reject', authMiddleware, canDo('manageInterventions'), fieldInterventionController.reject);
router.post('/field-interventions/:id/devalider', authMiddleware, canDo('manageInterventions'), fieldInterventionController.devalider);
router.put('/field-interventions/:id/controls', authMiddleware, fieldInterventionController.upsertControls);
router.put('/field-interventions/:id/products', authMiddleware, fieldInterventionController.upsertProducts);
router.get('/field-interventions/:id/simple-checks', authMiddleware, fieldInterventionController.getSimpleChecks);
router.get('/field-interventions/:id/audit', authMiddleware, canDo('manageInterventions'), fieldInterventionController.getAudit);
router.put('/field-interventions/:id/simple-checks', authMiddleware, fieldInterventionController.upsertSimpleCheck);

// Analytics terrain par site
router.get('/sites/:siteId/zoning-analytics', authMiddleware, fieldInterventionController.getSiteAnalytics);

// Rapports terrain (Excel agrégé par site)
router.get('/sites/:siteId/field-reports', authMiddleware, fieldInterventionController.listSiteFieldReports);
router.post('/sites/:siteId/field-reports', authMiddleware, canDo('manageInterventions'), fieldInterventionController.generateSiteFieldReport);
router.get('/field-reports/:id/download', authMiddleware, fieldInterventionController.downloadFieldReport);
router.put('/field-reports/:id/written', authMiddleware, canDo('manageInterventions'), fieldInterventionController.updateWrittenReport);

// Rapports écrits (PDF)
router.get('/sites/:siteId/rapport-context', authMiddleware, canDo('manageInterventions'), fieldInterventionController.getWrittenReportContext);
router.get('/field-interventions/:id/analyse-tendances', authMiddleware, fieldInterventionController.analyseTendances);
router.get('/settings/analyse-tendances', authMiddleware, fieldInterventionController.getReglagesAnalyse);
router.put('/settings/analyse-tendances', authMiddleware, canDo('manageSettings'), fieldInterventionController.setReglagesAnalyse);
router.get('/sites/:siteId/rapport-brouillon', authMiddleware, canDo('manageInterventions'), fieldInterventionController.brouillonRapportEcrit);
router.get('/sites/:siteId/written-reports', authMiddleware, fieldInterventionController.listWrittenReports);
router.post('/sites/:siteId/written-reports', authMiddleware, canDo('manageInterventions'), fieldInterventionController.generateWrittenReport);

// Documents de site
router.get('/sites/:siteId/documents', authMiddleware, fieldInterventionController.listSiteDocuments);
router.post('/sites/:siteId/documents', authMiddleware, canDo('manageInterventions'), fieldInterventionController.createSiteDocument);
router.delete('/site-documents/:id', authMiddleware, canDo('manageInterventions'), fieldInterventionController.deleteSiteDocument);

// Réclamations
router.get('/sites/:siteId/reclamations', authMiddleware, reclamationController.list);
router.post('/sites/:siteId/reclamations', authMiddleware, reclamationController.create);
router.patch('/reclamations/:id', authMiddleware, reclamationController.update);
router.delete('/reclamations/:id', authMiddleware, canDo('manageInterventions'), reclamationController.delete);

// ============ NOTIFICATIONS ============
router.get('/notifications', authMiddleware, notificationsController.list);
router.put('/notifications/:id/read', authMiddleware, notificationsController.markAsRead);
router.put('/notifications/read-all', authMiddleware, notificationsController.markAllAsRead);
router.post('/notifications/check-overdue', authMiddleware, canDo('viewFacturation'), notificationsController.checkOverdue);
router.post('/notifications/check-stock', authMiddleware, canDo('manageStock'), notificationsController.checkStock);

// ============ SETTINGS (DIRECTION only) ============
router.get('/settings', authMiddleware, settingsController.getSettings);
router.put('/settings', authMiddleware, canDo('manageSettings'), settingsController.updateSettings);
router.post('/settings/logo', authMiddleware, canDo('manageSettings'), logoUpload.single('logo'), settingsController.uploadLogo);
router.post('/settings/logo-carre', authMiddleware, canDo('manageSettings'), logoUpload.single('logo'), settingsController.uploadLogoCarre);

// ============ EMAIL ============
import { emailController } from '../controllers/email.controller.js';
import { messerieController } from '../controllers/messagerie.controller.js';
// Profils SMTP
router.get('/email/profiles', authMiddleware, canDo('manageSettings'), emailController.listProfiles);
router.post('/email/profiles', authMiddleware, canDo('manageSettings'), emailController.upsertProfile);
router.put('/email/profiles/:id', authMiddleware, canDo('manageSettings'), emailController.updateProfile);
router.delete('/email/profiles/:id', authMiddleware, canDo('manageSettings'), emailController.deleteProfile);
router.post('/email/profiles/:id/test', authMiddleware, canDo('manageSettings'), emailController.testProfile);
// Envoi
router.post('/email/send/devis/:devisId', authMiddleware, emailController.sendDevis);
router.post('/email/send/facture/:factureId', authMiddleware, emailController.sendFacture);
router.post('/email/send/intervention/:interventionId', authMiddleware, emailController.sendIntervention);
router.post('/email/send/commande/:commandeId', authMiddleware, emailController.sendCommande);
router.post('/email/send/commande-fournisseur/:commandeId', authMiddleware, emailController.sendCommandeFournisseur);
router.post('/email/send/rapport', authMiddleware, emailController.sendRapport);
// Logs
router.get('/email/logs', authMiddleware, emailController.listLogs);

// ============ MESSAGERIE ============
router.get('/messagerie/threads', authMiddleware, messerieController.listThreads);
router.get('/messagerie/threads/:id', authMiddleware, messerieController.getThread);
router.post('/messagerie/threads/:id/reply', authMiddleware, messerieController.replyToThread);
router.patch('/messagerie/threads/:id', authMiddleware, messerieController.updateThread);
router.delete('/messagerie/threads/:id', authMiddleware, messerieController.deleteThread);
router.post('/messagerie/sync', authMiddleware, messerieController.syncNow);
router.get('/messagerie/unread-count', authMiddleware, messerieController.unreadCount);

export default router;
