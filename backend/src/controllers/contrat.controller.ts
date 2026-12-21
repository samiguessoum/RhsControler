import { Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { prisma } from '../config/database.js';
import { AuthRequest } from '../middleware/auth.middleware.js';
import { createAuditLog } from './audit.controller.js';
import planningService from '../services/planning.service.js';
import logger from '../lib/logger.js';
import { AppError } from '../lib/errors.js';
import { permissions } from '../middleware/role.middleware.js';
import { resoudreOptions, chargerFichePrevisionnelle, chargerHistoriqueAnnee } from '../services/fiche-previsionnelle.service.js';
import { generateFichePrevisionnellePDF } from '../services/pdf.service.js';


type SiteInput = Record<string, any>;

/**
 * Données d'un ContratSite à enregistrer (identiques en création et en modification).
 * `precedent` : ContratSite existant du même site (modification). Les ContratSites sont recréés à
 * chaque modification : les champs que le formulaire ne gère pas (import CSV : montant, règles,
 * contrôles…) et les périodes saisonnières non transmises sont repris de l'existant au lieu
 * d'être remis à null.
 */
function contratSiteData(cs: SiteInput, precedent?: SiteInput | null) {
  const garder = (k: string) => (cs[k] !== undefined ? cs[k] : precedent?.[k]) ?? null;
  return {
    siteId: cs.siteId,
    prestations: cs.prestations || [],
    prixPrestations: cs.prixPrestations ?? {},
    frequenceOperationsJours: cs.frequenceOperationsJours ?? null,
    frequenceOperationsMois: cs.frequenceOperationsMois ?? null,
    premiereDateOperation: cs.premiereDateOperation ?? null,
    nombreOperations: cs.nombreOperations ?? null,
    nombreVisitesControleEntreOps: cs.nombreVisitesControleEntreOps ?? null,
    nombreVisitesControle: garder('nombreVisitesControle'),
    frequenceControleJours: garder('frequenceControleJours'),
    frequenceControleMois: garder('frequenceControleMois'),
    premiereDateControle: garder('premiereDateControle'),
    frequenceRegles: garder('frequenceRegles'),
    frequenceReglesControle: garder('frequenceReglesControle'),
    nombrePassagesAnnuels: garder('nombrePassagesAnnuels'),
    montantHT: garder('montantHT'),
    periodesFrequence: garder('periodesFrequence') ?? [],
    notes: cs.notes ?? null,
  };
}

/** Dates explicites saisies par site dans le formulaire (prioritaires sur la fréquence). */
function siteOverrides(contratSites?: SiteInput[]) {
  const overrides = (contratSites || [])
    .filter((cs) => cs.datesPrevuesOperations?.length || cs.datesPrevuesControles?.length)
    .map((cs) => ({
      siteId: cs.siteId as string,
      datesPrevuesOperations: cs.datesPrevuesOperations?.map((d: string) => new Date(d)),
      datesPrevuesControles: cs.datesPrevuesControles?.map((d: string) => new Date(d)),
    }));
  return overrides.length ? overrides : undefined;
}

/**
 * Garde-fou : aucune date saisie dans la projection avant la signature de la convention (à défaut,
 * avant le début de la période) ni après la fin de convention. Renvoie le message d'erreur éventuel.
 */
function dateHorsConvention(contrat: Record<string, any>, contratSites?: SiteInput[]): string | null {
  const jour = (d: any) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const debut = jour(contrat.dateDebutConvention) ?? jour(contrat.dateDebut);
  const fin = jour(contrat.dateFinConvention);
  if (contrat.dateDebutConvention && fin && fin < debut!) return 'La fin de convention est antérieure à sa date de signature';
  for (const cs of contratSites || []) {
    const dates: string[] = [...(cs.datesPrevuesOperations || []), ...(cs.datesPrevuesControles || [])].map(jour).filter(Boolean) as string[];
    for (const j of dates) {
      if (debut && j < debut) return `Intervention prévue le ${j} avant le début de la convention (${debut})`;
      if (fin && j > fin) return `Intervention prévue le ${j} après la fin de la convention (${fin})`;
    }
  }
  return null;
}

/**
 * Empreinte des paramètres qui déterminent le planning d'un contrat : si elle ne change pas
 * (nom, notes, responsable, BC, convention…), le planning existant n'est pas touché.
 */
function empreintePlanning(contrat: Record<string, any>, sites: SiteInput[]) {
  const jour = (d: any) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const champsSite = (cs: SiteInput) => ({
    siteId: cs.siteId,
    prestations: [...(cs.prestations || [])].sort(),
    fOpJ: cs.frequenceOperationsJours ?? null,
    fOpM: cs.frequenceOperationsMois ?? null,
    dOp: jour(cs.premiereDateOperation),
    nOp: cs.nombreOperations ?? null,
    nCtEO: cs.nombreVisitesControleEntreOps ?? null,
    periodes: cs.periodesFrequence ?? [],
  });
  return JSON.stringify({
    type: contrat.type,
    dateFin: jour(contrat.dateFin),
    prestations: [...(contrat.prestations || [])].sort(),
    fOpJ: contrat.frequenceOperationsJours ?? null,
    fOpM: contrat.frequenceOperationsMois ?? null,
    dOp: jour(contrat.premiereDateOperation),
    nOp: contrat.nombreOperations ?? null,
    nCtEO: contrat.nombreVisitesControleEntreOps ?? null,
    debutConvention: jour(contrat.dateDebutConvention),
    finConvention: jour(contrat.dateFinConvention),
    dateReprise: jour(contrat.datePriseEnComptePlanification),
    sites: sites.map(champsSite).sort((a, b) => a.siteId.localeCompare(b.siteId)),
  });
}

const statsVides = () => ({
  operations: { realisees: 0, total: 0 },
  controles: { realisees: 0, total: 0 },
  prochainPassage: null as Date | null,
  dernierPassage: null as Date | null,
});

/**
 * Avancement des passages du contrat par avenant ou par site : réalisés / prévus (hors annulés et
 * visites couvertes par une opération), dernier passage réalisé et prochain passage non réalisé.
 */
async function statsPassages(contratId: string, par: 'avenantId' | 'siteId') {
  const groupes = await prisma.intervention.groupBy({
    by: [par, 'type', 'statut'],
    where: {
      contratId,
      [par]: { not: null },
      type: { in: ['OPERATION', 'CONTROLE'] },
      statut: { not: 'ANNULEE' },
      remplaceeParOperation: false,
    },
    _count: { _all: true },
    _min: { datePrevue: true },
    _max: { dateRealisee: true, datePrevue: true },
  });
  const stats = new Map<string, ReturnType<typeof statsVides>>();
  for (const g of groupes as any[]) {
    const cle = g[par] as string;
    const s = stats.get(cle) ?? statsVides();
    const serie = g.type === 'OPERATION' ? s.operations : s.controles;
    serie.total += g._count._all;
    if (g.statut === 'REALISEE') {
      serie.realisees += g._count._all;
      const dernier = g._max.dateRealisee ?? g._max.datePrevue;
      if (dernier && (!s.dernierPassage || dernier > s.dernierPassage)) s.dernierPassage = dernier;
    } else if (g._min.datePrevue && (!s.prochainPassage || g._min.datePrevue < s.prochainPassage)) {
      s.prochainPassage = g._min.datePrevue;
    }
    stats.set(cle, s);
  }
  return stats;
}

export const contratController = {
  /**
   * GET /api/contrats
   */
  async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { clientId, statut, type, page = '1', limit = '20' } = req.query;

      const where: any = {};

      if (clientId) where.clientId = clientId;
      if (statut) where.statut = statut;
      if (type) where.type = type;

      const pageNum = parseInt(page as string) || 1;
      const limitNum = Math.min(parseInt(limit as string) || 20, 1000);
      const skip = (pageNum - 1) * limitNum;

      const [contrats, total] = await Promise.all([
        prisma.contrat.findMany({
          where,
          skip,
          take: limitNum,
          orderBy: { dateDebut: 'desc' },
          include: {
            client: {
              select: {
                id: true,
                nomEntreprise: true,
                sites: { select: { id: true, nom: true, adresse: true } },
              },
            },
            responsablePlanning: {
              select: { id: true, nom: true, prenom: true },
            },
            contratSites: {
              include: {
                site: { select: { id: true, nom: true, adresse: true } },
              },
            },
            _count: {
              select: { interventions: true, avenants: true },
            },
            bonsCommandes: {
              select: { id: true, numero: true, date: true, sites: { select: { siteId: true } } },
              where: { actif: true },
              orderBy: { createdAt: 'desc' },
              take: 10,
            },
          },
        }),
        prisma.contrat.count({ where }),
      ]);

      res.json({
        contrats,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'List contrats error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/contrats/:id
   */
  async get(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const contrat = await prisma.contrat.findUnique({
        where: { id },
        include: {
          client: {
            include: { sites: true },
          },
          responsablePlanning: {
            select: { id: true, nom: true, prenom: true, email: true },
          },
          contratSites: {
            include: {
              site: {
                include: {
                  contacts: { where: { actif: true }, orderBy: [{ estPrincipal: 'desc' }, { nom: 'asc' }], take: 3 },
                },
              },
            },
          },
          interventions: {
            where: { remplaceeParOperation: false },
            orderBy: { datePrevue: 'asc' },
            take: 200,
            include: {
              site: { select: { id: true, nom: true } },
            },
          },
          bonsCommandes: {
            orderBy: { createdAt: 'desc' },
            where: { actif: true },
            include: {
              sites: { select: { siteId: true } },
            },
          },
          avenants: {
            orderBy: { numero: 'asc' },
            include: {
              createdBy: { select: { id: true, nom: true, prenom: true } },
              bonCommande: { select: { id: true, numero: true, quotaPassages: true, passagesConsommes: true, actif: true } },
            },
          },
        },
      });

      if (!contrat) {
        return res.status(404).json({ error: 'Contrat non trouvé' });
      }

      const [statsAvenants, statsSites] = await Promise.all([statsPassages(id, 'avenantId'), statsPassages(id, 'siteId')]);
      res.json({
        contrat: {
          ...contrat,
          contratSites: contrat.contratSites.map((cs) => ({ ...cs, stats: statsSites.get(cs.siteId) ?? statsVides() })),
          avenants: contrat.avenants.map((av) => ({ ...av, stats: statsAvenants.get(av.id) ?? statsVides() })),
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'Get contrat error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * POST /api/contrats
   * Crée le contrat ET génère automatiquement le planning
   */
  async create(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const data = req.body;

      // Vérifier que le client existe
      const client = await prisma.client.findUnique({
        where: { id: data.clientId },
      });

      if (!client) {
        return res.status(400).json({ error: 'Client non trouvé' });
      }

      if (!client.actif) {
        return res.status(400).json({ error: 'Impossible de créer un contrat pour un client inactif' });
      }

      const horsConvention = dateHorsConvention(data, data.contratSites);
      if (horsConvention) {
        return res.status(400).json({ error: horsConvention });
      }

      const contrat = await prisma.contrat.create({
        data: {
          clientId: data.clientId,
          nom: data.nom || null,
          type: data.type,
          dateDebut: data.dateDebut,
          dateFin: data.dateFin,
          reconductionAuto: data.reconductionAuto ?? false,
          prestations: data.prestations,
          frequenceOperationsJours: data.frequenceOperationsJours ?? null,
          frequenceOperationsMois: data.frequenceOperationsMois ?? null,
          premiereDateOperation: data.premiereDateOperation ?? null,
          nombreVisitesControleEntreOps: data.nombreVisitesControleEntreOps ?? null,
          montantHT: data.montantHT ?? null,
          planningAajuster: data.planningAajuster ?? false,
          datePriseEnComptePlanification: data.datePriseEnComptePlanification ?? null,
          responsablePlanningId: data.responsablePlanningId ?? null,
          statut: data.statut ?? 'ACTIF',
          notes: data.notes ?? null,
          autoCreerProchaine: true,
          numeroBonCommande: data.numeroBonCommande ?? null,
          nombreOperations: data.nombreOperations ?? null,
          dateDebutConvention: data.dateDebutConvention ?? null,
          dateFinConvention: data.dateFinConvention ?? null,
          premiereDateControle: data.premiereDateControle ?? null,
          frequenceControleJours: data.frequenceControleJours ?? null,
          frequenceControleMois: data.frequenceControleMois ?? null,
          nombreVisitesControle: data.nombreVisitesControle ?? null,
          frequenceRegles: data.frequenceRegles ?? null,
          frequenceReglesControle: data.frequenceReglesControle ?? null,
          nombrePassagesAnnuels: data.nombrePassagesAnnuels ?? null,
          dureeType: data.dureeType ?? null,
          attestationMessageTemplate: data.attestationMessageTemplate ?? null,
          attestationGarantieMessageTemplate: data.attestationGarantieMessageTemplate ?? null,
          attestationControleMessageTemplate: data.attestationControleMessageTemplate ?? null,
        },
        include: {
          client: {
            select: { id: true, nomEntreprise: true },
          },
        },
      });

      // Créer les ContratSites dans la même transaction que le contrat
      await prisma.$transaction(async (tx) => {
        for (const cs of data.contratSites || []) {
          await tx.contratSite.create({ data: { contratId: contrat.id, ...contratSiteData(cs) } });
        }
        // Contrat créé depuis un bon de commande (« Créer une OP ») : le BC est rattaché au nouveau contrat,
        // ses passages seront décomptés par les opérations planifiées
        if (data.bonCommandeId) {
          const bc = await tx.bonCommande.findUnique({ where: { id: String(data.bonCommandeId) }, select: { clientId: true, contratId: true } });
          if (bc && bc.clientId === contrat.clientId && !bc.contratId) {
            await tx.bonCommande.update({ where: { id: String(data.bonCommandeId) }, data: { contratId: contrat.id } });
          }
        }
      });

      // Audit log
      await createAuditLog(req.user!.id, 'CREATE', 'Contrat', contrat.id, { after: contrat });

      // Générer automatiquement le planning si le contrat est ACTIF
      let planningResult = null;
      let planningErreur: string | null = null;
      if (contrat.statut === 'ACTIF') {
        try {
          planningResult = await planningService.genererPlanningContrat(contrat.id, req.user!.id, siteOverrides(data.contratSites));
        } catch (planningError: any) {
          logger.error({ err: planningError }, 'Auto-planning generation error');
          planningErreur = planningError?.message ?? 'Erreur inconnue';
        }
      }

      res.status(201).json({
        contrat,
        planning: planningResult ? { interventionsCreees: planningResult.count } : null,
        planningErreur,
      });
    } catch (error) {
      logger.error({ err: error }, 'Create contrat error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * PUT /api/contrats/:id
   */
  async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const data = req.body;

      const existing = await prisma.contrat.findUnique({ where: { id }, include: { contratSites: true } });

      if (!existing) {
        return res.status(404).json({ error: 'Contrat non trouvé' });
      }

      // Validation spéciale si on passe en ACTIF
      if (data.statut === 'ACTIF' && existing.statut !== 'ACTIF') {
        const hasContratSites = data.contratSites && data.contratSites.length > 0;
        if (!hasContratSites) {
          const hasFrequenceOp = data.frequenceOperationsJours ?? existing.frequenceOperationsJours;
          const hasDateOp = data.premiereDateOperation ?? existing.premiereDateOperation;
          if (hasFrequenceOp && !hasDateOp) {
            return res.status(400).json({
              error: 'Date de première opération requise pour la fréquence d\'opérations',
            });
          }
        }
      }

      const horsConvention = dateHorsConvention(
        {
          dateDebut: data.dateDebut ?? existing.dateDebut,
          dateDebutConvention: data.dateDebutConvention !== undefined ? data.dateDebutConvention : existing.dateDebutConvention,
          dateFinConvention: data.dateFinConvention !== undefined ? data.dateFinConvention : existing.dateFinConvention,
        },
        data.contratSites,
      );
      if (horsConvention) {
        return res.status(400).json({ error: horsConvention });
      }

      const contrat = await prisma.contrat.update({
        where: { id },
        data: {
          clientId: data.clientId ?? existing.clientId,
          nom: data.nom !== undefined ? (data.nom || null) : existing.nom,
          type: data.type ?? existing.type,
          dateDebut: data.dateDebut ?? existing.dateDebut,
          dateFin: data.dateFin !== undefined ? data.dateFin : existing.dateFin,
          reconductionAuto: data.reconductionAuto ?? existing.reconductionAuto,
          prestations: data.prestations ?? existing.prestations,
          frequenceOperationsJours: data.frequenceOperationsJours !== undefined ? data.frequenceOperationsJours : existing.frequenceOperationsJours,
          frequenceOperationsMois: data.frequenceOperationsMois !== undefined ? data.frequenceOperationsMois : (existing as any).frequenceOperationsMois,
          premiereDateOperation: data.premiereDateOperation !== undefined ? data.premiereDateOperation : existing.premiereDateOperation,
          nombreVisitesControleEntreOps: data.nombreVisitesControleEntreOps !== undefined ? data.nombreVisitesControleEntreOps : (existing as any).nombreVisitesControleEntreOps,
          montantHT: data.montantHT !== undefined ? data.montantHT : (existing as any).montantHT,
          planningAajuster: data.planningAajuster !== undefined ? data.planningAajuster : (existing as any).planningAajuster,
          datePriseEnComptePlanification: data.datePriseEnComptePlanification !== undefined ? data.datePriseEnComptePlanification : existing.datePriseEnComptePlanification,
          responsablePlanningId: data.responsablePlanningId !== undefined ? data.responsablePlanningId : existing.responsablePlanningId,
          statut: data.statut ?? existing.statut,
          notes: data.notes !== undefined ? (data.notes || null) : existing.notes,
          autoCreerProchaine: data.autoCreerProchaine !== undefined ? data.autoCreerProchaine : existing.autoCreerProchaine,
          numeroBonCommande: data.numeroBonCommande !== undefined ? data.numeroBonCommande : existing.numeroBonCommande,
          nombreOperations: data.nombreOperations !== undefined ? data.nombreOperations : existing.nombreOperations,
          dateDebutConvention: data.dateDebutConvention !== undefined ? data.dateDebutConvention : existing.dateDebutConvention,
          dateFinConvention: data.dateFinConvention !== undefined ? data.dateFinConvention : existing.dateFinConvention,
          premiereDateControle: data.premiereDateControle !== undefined ? data.premiereDateControle : (existing as any).premiereDateControle,
          frequenceControleJours: data.frequenceControleJours !== undefined ? data.frequenceControleJours : (existing as any).frequenceControleJours,
          frequenceControleMois: data.frequenceControleMois !== undefined ? data.frequenceControleMois : (existing as any).frequenceControleMois,
          nombreVisitesControle: data.nombreVisitesControle !== undefined ? data.nombreVisitesControle : (existing as any).nombreVisitesControle,
          frequenceRegles: data.frequenceRegles !== undefined ? data.frequenceRegles : (existing as any).frequenceRegles,
          frequenceReglesControle: data.frequenceReglesControle !== undefined ? data.frequenceReglesControle : (existing as any).frequenceReglesControle,
          nombrePassagesAnnuels: data.nombrePassagesAnnuels !== undefined ? data.nombrePassagesAnnuels : (existing as any).nombrePassagesAnnuels,
          dureeType: data.dureeType !== undefined ? data.dureeType : (existing as any).dureeType,
          attestationMessageTemplate: data.attestationMessageTemplate !== undefined ? data.attestationMessageTemplate : (existing as any).attestationMessageTemplate,
          attestationGarantieMessageTemplate: data.attestationGarantieMessageTemplate !== undefined ? data.attestationGarantieMessageTemplate : (existing as any).attestationGarantieMessageTemplate,
          attestationControleMessageTemplate: data.attestationControleMessageTemplate !== undefined ? data.attestationControleMessageTemplate : (existing as any).attestationControleMessageTemplate,
        },
        include: {
          client: {
            select: { id: true, nomEntreprise: true },
          },
        },
      });

      // Mettre à jour les ContratSites dans une transaction (delete + recreate atomique)
      if (data.contratSites !== undefined) {
        await prisma.$transaction(async (tx) => {
          await tx.contratSite.deleteMany({ where: { contratId: id } });
          for (const cs of data.contratSites || []) {
            const precedent = existing.contratSites.find((e) => e.siteId === cs.siteId);
            await tx.contratSite.create({ data: { contratId: id, ...contratSiteData(cs, precedent) } });
          }
        });
      }

      // Régénérer le planning uniquement si ses paramètres ont changé (ou si le contrat est
      // réactivé, ou si des dates ont été saisies explicitement). Les interventions réalisées,
      // supprimées par un utilisateur, issues d'avenants ou de bons de commande et les autres types
      // (réclamations…) sont conservées, et les échéances déjà réalisées ne sont pas recréées.
      const sitesApres = data.contratSites !== undefined ? data.contratSites : existing.contratSites;
      const planningModifie =
        empreintePlanning(existing, existing.contratSites) !== empreintePlanning(contrat, sitesApres) ||
        existing.statut !== 'ACTIF' ||
        !!siteOverrides(data.contratSites);

      let planningErreurUpdate: string | null = null;
      if (contrat.statut === 'ACTIF' && planningModifie) {
        try {
          await planningService.regenererPlanningContrat(id, req.user!.id, siteOverrides(data.contratSites));
        } catch (planningError: any) {
          logger.error({ err: planningError }, 'Auto-planning update error');
          planningErreurUpdate = planningError?.message ?? 'Erreur inconnue';
        }
      }

      // Audit log
      await createAuditLog(req.user!.id, 'UPDATE', 'Contrat', contrat.id, {
        before: existing,
        after: contrat,
      });

      res.json({ contrat, planningErreur: planningErreurUpdate });
    } catch (error) {
      logger.error({ err: error }, 'Update contrat error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * DELETE /api/contrats/:id
   */
  async delete(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const existing = await prisma.contrat.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ error: 'Contrat non trouvé' });
      }

      // Bloquer si des factures sont liées (données financières — ne pas supprimer silencieusement)
      const facturesCount = await prisma.facture.count({ where: { contratId: id } });
      if (facturesCount > 0) {
        return next(new AppError(409, `Impossible de supprimer ce contrat : ${facturesCount} facture(s) y sont liées. Annulez ou dissociez les factures avant de continuer.`));
      }

      // Bloquer si des bons de commande sont liés
      const bcCount = await prisma.bonCommande.count({ where: { contratId: id } });
      if (bcCount > 0) {
        return next(new AppError(409, `Impossible de supprimer ce contrat : ${bcCount} bon(s) de commande y sont liés. Désactivez-les avant de continuer.`));
      }

      await prisma.$transaction(async (tx) => {
        // Supprimer toutes les interventions associées
        await tx.intervention.deleteMany({ where: { contratId: id } });
        // ContratSites, avenants supprimés en cascade (onDelete: Cascade)
        await tx.contrat.delete({ where: { id } });
      });

      await createAuditLog(req.user!.id, 'DELETE', 'Contrat', id);

      res.json({ message: 'Contrat supprimé' });
    } catch (error) {
      logger.error({ err: error }, 'Delete contrat error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/contrats/:id/fiche-previsionnelle/historique?annee=2026 — réalisé de l'année (fiche N+1)
   */
  async fichePrevisionnelleHistorique(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const annee = parseInt(String(req.query.annee ?? new Date().getFullYear()), 10);
      if (!Number.isFinite(annee)) throw new AppError(400, 'Année invalide');
      res.json(await chargerHistoriqueAnnee(req.params.id, annee));
    } catch (error) {
      next(error);
    }
  },

  /**
   * POST /api/contrats/:id/fiche-previsionnelle.pdf
   * Body : { options, enregistrer } — `enregistrer` mémorise les réglages sur le contrat.
   */
  async fichePrevisionnelle(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const contrat = await prisma.contrat.findUnique({ where: { id }, select: { id: true, fichePrevisionnelleOptions: true } });
      if (!contrat) throw new AppError(404, 'Contrat non trouvé');

      const options = resoudreOptions(req.body?.options, contrat.fichePrevisionnelleOptions);
      // Les prix ne sont visibles que des profils ayant accès à la facturation
      if (!(permissions.viewFacturation as readonly string[]).includes(req.user!.role)) options.afficherPrix = false;

      if (req.body?.enregistrer) {
        await prisma.contrat.update({ where: { id }, data: { fichePrevisionnelleOptions: options } });
      }

      const data = await chargerFichePrevisionnelle(id, options);
      const pdf = await generateFichePrevisionnellePDF(data);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${data.ref}.pdf"`);
      res.setHeader('Content-Length', pdf.length);
      res.send(pdf);
    } catch (error) {
      if (error instanceof ZodError) return next(new AppError(400, 'Réglages de la fiche invalides', error.flatten()));
      next(error);
    }
  },
};

export default contratController;
