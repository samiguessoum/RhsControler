import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthRequest } from '../middleware/auth.middleware.js';
import { createAuditLog } from './audit.controller.js';
import { AppError } from '../lib/errors.js';
import logger from '../lib/logger.js';
import planningService from '../services/planning.service.js';
import { userCan } from '../middleware/role.middleware.js';
import { compareNumeros } from '../utils/natural-sort.js';
import { analyserFiche, lireReglages, normaliserReglages, REGLAGES_DEFAUT } from '../services/analyse-tendances.service.js';

const STATUTS_TERRAIN = ['DRAFT', 'IN_PROGRESS'];

// Terrain : fiche en brouillon / en cours. Bureau : peut aussi corriger une fiche soumise ou validée
// (sans devoir la rouvrir ni refaire de rapport) — les corrections après validation sont tracées.
function assertModifiable(req: AuthRequest, fi: { statut: string }) {
  if (STATUTS_TERRAIN.includes(fi.statut)) return;
  if ((fi.statut === 'SUBMITTED' || fi.statut === 'VALIDATED') && userCan(req.user!.role as any, 'manageInterventions')) return;
  throw new AppError(400, 'Cette intervention ne peut plus être modifiée');
}

// Une saisie fait passer un brouillon « en cours », mais ne fait jamais reculer une fiche soumise ou validée
const statutApresSaisie = (statut: string) => (STATUTS_TERRAIN.includes(statut) ? 'IN_PROGRESS' : statut) as any;

async function tracer(fieldInterventionId: string, userId: string, action: string, details?: string | null) {
  await prisma.fieldInterventionEvent.create({ data: { fieldInterventionId, userId, action, details: details ?? null } });
}

// Correction d'une fiche validée : regroupée avec la correction précédente du même utilisateur (moins de 30 min)
async function tracerCorrection(fi: { id: string; statut: string }, userId: string, lignes: string[]) {
  if (fi.statut !== 'VALIDATED' || lignes.length === 0) return;
  // Fusion seulement si la dernière chose arrivée à la fiche est cette correction (pas par-dessus une validation)
  const derniere = await prisma.fieldInterventionEvent.findFirst({
    where: { fieldInterventionId: fi.id },
    orderBy: { updatedAt: 'desc' },
  });
  const recente = derniere && derniere.action === 'MODIFICATION' && derniere.userId === userId
    && derniere.updatedAt.getTime() >= Date.now() - 30 * 60_000 ? derniere : null;
  if (recente) {
    // Une même chose modifiée plusieurs fois : on garde la dernière valeur
    const cle = (l: string) => l.split(' : ')[0];
    const nouvellesCles = new Set(lignes.map(cle));
    const fusion = [...(recente.details ?? '').split('\n').filter((l) => l && !nouvellesCles.has(cle(l))), ...lignes].slice(-60);
    await prisma.fieldInterventionEvent.update({ where: { id: recente.id }, data: { details: fusion.join('\n') } });
  } else {
    await tracer(fi.id, userId, 'MODIFICATION', lignes.slice(-60).join('\n'));
  }
}

// ── Stock : sorties liées à une fiche validée ──
const MOTIF_SORTIE = (id: string) => `Intervention terrain #${id}`;
const MOTIF_RETOUR = (id: string) => `Annulation intervention terrain #${id}`;

/** Remet en stock ce que la fiche a sorti (annulation de validation, ou avant de recalculer après correction). */
async function annulerSortiesStock(tx: any, id: string, userId: string) {
  const mouvements = await tx.mouvementStock.findMany({
    where: { OR: [{ type: 'SORTIE', motif: MOTIF_SORTIE(id) }, { type: 'ENTREE', motif: MOTIF_RETOUR(id) }] },
    select: { produitServiceId: true, type: true, quantite: true },
  });
  const net = new Map<string, number>();
  for (const m of mouvements) {
    net.set(m.produitServiceId, (net.get(m.produitServiceId) ?? 0) + (m.type === 'SORTIE' ? m.quantite : -m.quantite));
  }
  for (const [produitServiceId, quantite] of net) {
    if (quantite <= 0.0001) continue;
    const ps = await tx.produitService.findUnique({ where: { id: produitServiceId }, select: { quantite: true } });
    if (!ps) continue;
    await tx.produitService.update({ where: { id: produitServiceId }, data: { quantite: ps.quantite + quantite } });
    await tx.mouvementStock.create({
      data: {
        produitServiceId, type: 'ENTREE', quantite,
        quantiteAvant: ps.quantite, quantiteApres: ps.quantite + quantite,
        motif: MOTIF_RETOUR(id), userId,
      },
    });
  }
}

/** Sort du stock les produits utilisés sur la fiche (à la validation). */
async function appliquerSortiesStock(tx: any, id: string, userId: string) {
  const fiProducts = await tx.fIProduct.findMany({
    where: { fieldInterventionId: id, produitId: { not: null }, quantite: { not: null } },
    select: { produitId: true, quantite: true, lot: true },
  });
  for (const fp of fiProducts) {
    if (!fp.produitId || !fp.quantite) continue;
    const ps = await tx.produitService.findUnique({ where: { id: fp.produitId }, select: { id: true, quantite: true, aStock: true } });
    if (!ps || !ps.aStock) continue;
    const quantiteAvant = ps.quantite;
    const quantiteApres = Math.max(0, quantiteAvant - fp.quantite);
    // On ne trace que ce qui est réellement sorti (stock insuffisant : pas de stock négatif),
    // pour qu'une annulation ne remette pas en stock plus que ce qui a été retiré
    const sorti = quantiteAvant - quantiteApres;
    if (sorti <= 0) continue;
    await tx.produitService.update({ where: { id: ps.id }, data: { quantite: quantiteApres } });
    await tx.mouvementStock.create({
      data: {
        produitServiceId: ps.id, type: 'SORTIE', quantite: sorti,
        quantiteAvant, quantiteApres, motif: MOTIF_SORTIE(id),
        numeroLot: fp.lot ?? undefined, userId,
      },
    });
  }
}

// EQUIPE : vérifie que l'employé lié à req.user est bien affecté à cette intervention terrain.
// Les autres rôles (bureau) ont accès à toutes les interventions.
async function assertFieldInterventionAccess(req: AuthRequest, fieldInterventionId: string) {
  if (req.user!.role !== 'EQUIPE') return;
  if (!req.user!.employeId) throw new AppError(403, 'Compte non lié à une fiche employé');
  const assigned = await prisma.fIApplicateur.findFirst({
    where: { fieldInterventionId, employeId: req.user!.employeId },
    select: { id: true },
  });
  if (!assigned) throw new AppError(403, "Vous n'êtes pas affecté à cette intervention");
}

export const fieldInterventionController = {

  // GET /api/field-interventions?siteId=&clientId=&statut=&dateFrom=&dateTo=&page=&limit=
  async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId, clientId, statut, type, dateFrom, dateTo, search, page = '1', limit = '20' } = req.query;
      const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
      const where: any = {};

      if (siteId) where.siteId = siteId;
      if (clientId) where.clientId = clientId;
      // statut=VALIDATED ou plusieurs : statut=DRAFT,IN_PROGRESS
      if (statut) where.statut = String(statut).includes(',') ? { in: String(statut).split(',') } : statut;
      if (type) where.type = type;
      if (search) {
        const q = String(search).trim();
        where.OR = [
          { site: { nom: { contains: q, mode: 'insensitive' } } },
          { client: { nomEntreprise: { contains: q, mode: 'insensitive' } } },
        ];
      }
      if (dateFrom || dateTo) {
        where.dateIntervention = {};
        if (dateFrom) where.dateIntervention.gte = new Date(dateFrom as string);
        if (dateTo) where.dateIntervention.lte = new Date(dateTo as string);
      }

      // EQUIPE: ne voit que ses propres interventions
      if (req.user!.role === 'EQUIPE' && req.user!.employeId) {
        where.applicateurs = { some: { employeId: req.user!.employeId } };
      }

      const [total, items] = await Promise.all([
        prisma.fieldIntervention.count({ where }),
        prisma.fieldIntervention.findMany({
          where,
          skip,
          take: parseInt(limit as string),
          include: {
            site: { select: { id: true, nom: true, ville: true } },
            client: { select: { id: true, nomEntreprise: true } },
            createdBy: { select: { id: true, nom: true, prenom: true } },
            applicateurs: {
              include: { employe: { select: { id: true, nom: true, prenom: true } } },
            },
            _count: { select: { controls: true, products: true, reports: true } },
          },
          orderBy: { dateIntervention: 'desc' },
        }),
      ]);

      res.json({ total, page: parseInt(page as string), limit: parseInt(limit as string), items });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/field-interventions/a-faire?siteId=… — tout ce qui attend une action, en une fois :
  // visites réalisées sans fiche, fiches en cours, fiches à valider, et compteurs
  async aFaire(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const siteId = req.query.siteId ? String(req.query.siteId) : undefined;
      const depuis = new Date();
      depuis.setMonth(depuis.getMonth() - 12);
      const debutMois = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      const equipe = req.user!.role === 'EQUIPE' && req.user!.employeId ? req.user!.employeId : null;

      const filtreFiche: any = { ...(siteId && { siteId }), ...(equipe && { applicateurs: { some: { employeId: equipe } } }) };
      const includeFiche = {
        site: { select: { id: true, nom: true, ville: true } },
        client: { select: { id: true, nomEntreprise: true } },
        applicateurs: { include: { employe: { select: { id: true, nom: true, prenom: true } } } },
        _count: { select: { controls: true } },
      };

      const [manquantes, enCours, aValider, valideesCeMois] = await Promise.all([
        prisma.intervention.findMany({
          where: {
            statut: 'REALISEE',
            type: { in: ['OPERATION', 'CONTROLE'] },
            fieldIntervention: null,
            siteId: siteId ?? { not: null },
            dateRealisee: { gte: depuis },
            ...(equipe && { interventionEmployes: { some: { employeId: equipe } } }),
          },
          include: {
            site: { select: { id: true, nom: true, ville: true } },
            client: { select: { id: true, nomEntreprise: true } },
          },
          orderBy: { dateRealisee: 'desc' },
          take: 300,
        }),
        prisma.fieldIntervention.findMany({
          where: { ...filtreFiche, statut: { in: ['DRAFT', 'IN_PROGRESS'] } },
          include: includeFiche,
          orderBy: { dateIntervention: 'desc' },
          take: 300,
        }),
        prisma.fieldIntervention.findMany({
          where: { ...filtreFiche, statut: 'SUBMITTED' },
          include: includeFiche,
          orderBy: { dateIntervention: 'desc' },
          take: 300,
        }),
        prisma.fieldIntervention.count({ where: { ...filtreFiche, statut: 'VALIDATED', validatedAt: { gte: debutMois } } }),
      ]);

      // Une fiche ne peut être créée que si le site a un zoning actif
      const sitesAvecZoning = new Set(
        (await prisma.zoningVersion.findMany({
          where: { statut: 'ACTIVE', siteId: { in: [...new Set(manquantes.map((m) => m.siteId!))] } },
          select: { siteId: true },
        })).map((z) => z.siteId),
      );

      res.json({
        compteurs: { manquantes: manquantes.length, enCours: enCours.length, aValider: aValider.length, valideesCeMois },
        manquantes: manquantes.map((m) => ({ ...m, zoningActif: sitesAvecZoning.has(m.siteId!) })),
        enCours,
        aValider,
      });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/field-interventions/:id
  async get(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const fi = await prisma.fieldIntervention.findUnique({
        where: { id },
        include: {
          site: { select: { id: true, nom: true, ville: true, adresse: true } },
          client: { select: { id: true, nomEntreprise: true } },
          contrat: { select: { id: true, type: true, numeroBonCommande: true } },
          zoningVersion: {
            include: {
              zones: {
                orderBy: { ordre: 'asc' },
                include: { devices: { orderBy: [{ type: 'asc' }, { displayNumber: 'asc' }] } },
              },
            },
          },
          createdBy: { select: { id: true, nom: true, prenom: true } },
          validatedBy: { select: { id: true, nom: true, prenom: true } },
          applicateurs: {
            include: { employe: { select: { id: true, nom: true, prenom: true } } },
          },
          controls: {
            include: {
              device: { include: { zone: { select: { id: true, nom: true } } } },
              insectCounts: true,
              photos: true,
              updatedBy: { select: { id: true, prenom: true, nom: true } },
            },
          },
          simpleChecks: {
            include: { updatedBy: { select: { id: true, prenom: true, nom: true } } },
          },
          products: true,
          reports: {
            include: { generatedBy: { select: { id: true, nom: true, prenom: true } } },
            orderBy: { generatedAt: 'desc' },
          },
          documents: true,
          events: {
            include: { user: { select: { id: true, nom: true, prenom: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
      });
      if (!fi) throw new AppError(404, 'Intervention terrain introuvable');
      res.json(fi);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/field-interventions
  async create(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (req.user!.role === 'EQUIPE') {
        // EQUIPE ne crée pas d'intervention terrain libre : elle démarre depuis une visite
        // planifiée via POST /interventions/:id/field-report (intervention.controller.ts).
        throw new AppError(403, 'Utilisez une visite planifiée pour démarrer une fiche terrain');
      }
      const {
        siteId, clientId, zoningVersionId, type, dateIntervention,
        heureDebut, heureFin, commentaire, applicateurIds, contratId,
      } = req.body;

      if (!siteId || !clientId || !zoningVersionId || !type || !dateIntervention) {
        throw new AppError(400, 'siteId, clientId, zoningVersionId, type et dateIntervention sont requis');
      }

      const fi = await prisma.fieldIntervention.create({
        data: {
          siteId, clientId, zoningVersionId, type, contratId,
          dateIntervention: new Date(dateIntervention),
          heureDebut, heureFin, commentaire,
          createdById: req.user!.id,
          applicateurs: applicateurIds?.length
            ? { create: applicateurIds.map((eid: string) => ({ employeId: eid })) }
            : undefined,
        },
        include: {
          applicateurs: { include: { employe: { select: { id: true, nom: true, prenom: true } } } },
        },
      });

      await createAuditLog(req.user!.id, 'CREATE', 'FieldIntervention', fi.id, { after: { siteId, type, dateIntervention } });
      res.status(201).json(fi);
    } catch (err) {
      next(err);
    }
  },

  // PATCH /api/field-interventions/:id — mise à jour terrain (DRAFT / IN_PROGRESS)
  async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const existing = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'Intervention introuvable');
      assertModifiable(req, existing);

      const { heureDebut, heureFin, commentaire, applicateurIds } = req.body;

      const updated = await prisma.$transaction(async (tx) => {
        if (applicateurIds !== undefined) {
          await tx.fIApplicateur.deleteMany({ where: { fieldInterventionId: id } });
          if (applicateurIds.length > 0) {
            await tx.fIApplicateur.createMany({
              data: applicateurIds.map((eid: string) => ({ fieldInterventionId: id, employeId: eid })),
            });
          }
        }
        return tx.fieldIntervention.update({
          where: { id },
          data: {
            heureDebut, heureFin, commentaire,
            statut: statutApresSaisie(existing.statut),
            draftSavedAt: new Date(),
          },
        });
      });

      const lignes: string[] = [];
      if (commentaire !== undefined && (commentaire ?? '') !== (existing.commentaire ?? '')) lignes.push(`Commentaire général : « ${String(commentaire ?? '').slice(0, 120)} »`);
      if (heureDebut !== undefined && heureDebut !== existing.heureDebut) lignes.push(`Heure de début : ${heureDebut || '—'}`);
      if (heureFin !== undefined && heureFin !== existing.heureFin) lignes.push(`Heure de fin : ${heureFin || '—'}`);
      if (applicateurIds !== undefined) lignes.push('Applicateurs : modifiés');
      await tracerCorrection(existing, req.user!.id, lignes);

      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/field-interventions/:id/submit — applicateur soumet
  async submit(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const existing = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'Intervention introuvable');
      if (!['DRAFT', 'IN_PROGRESS'].includes(existing.statut)) {
        throw new AppError(400, 'Cette intervention ne peut pas être soumise');
      }

      const updated = await prisma.fieldIntervention.update({
        where: { id },
        data: { statut: 'SUBMITTED', submittedAt: new Date() },
      });

      // Répercute la soumission sur la visite planifiée liée (si présente)
      if (existing.interventionId) {
        try {
          await planningService.marquerRealisee(existing.interventionId, req.user!.id, {
            dateRealisee: existing.dateIntervention,
            notesTerrain: existing.commentaire || undefined,
          });
        } catch (e) {
          logger.warn({ err: e, interventionId: existing.interventionId }, 'Impossible de marquer la visite planning comme réalisée');
        }
      }

      await tracer(id, req.user!.id, 'SOUMISSION');
      await createAuditLog(req.user!.id, 'UPDATE', 'FieldIntervention', id, { after: { statut: 'SUBMITTED' } });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/field-interventions/:id/validate — bureau valide
  async validate(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      if (!['ADMIN', 'DIRECTION', 'SUPER_ADMIN'].includes(req.user!.role)) {
        throw new AppError(403, 'Droits insuffisants');
      }
      const existing = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'Intervention introuvable');
      // Parcours simplifié : le bureau peut valider directement une fiche en cours (sans étape « soumise »)
      if (!['DRAFT', 'IN_PROGRESS', 'SUBMITTED'].includes(existing.statut)) {
        throw new AppError(400, existing.statut === 'VALIDATED' ? 'Fiche déjà validée' : 'Cette fiche ne peut pas être validée');
      }

      const updated = await prisma.$transaction(async (tx) => {
        const fi = await tx.fieldIntervention.update({
          where: { id },
          data: {
            statut: 'VALIDATED', validatedById: req.user!.id, validatedAt: new Date(),
            submittedAt: existing.submittedAt ?? new Date(),
          },
        });
        // Sécurité : rien ne doit rester sorti d'une validation précédente avant de sortir le stock
        await annulerSortiesStock(tx, id, req.user!.id);
        await appliquerSortiesStock(tx, id, req.user!.id);
        return fi;
      });

      // Validée sans passer par « soumise » : la visite planifiée liée devient réalisée
      if (STATUTS_TERRAIN.includes(existing.statut) && existing.interventionId) {
        try {
          await planningService.marquerRealisee(existing.interventionId, req.user!.id, {
            dateRealisee: existing.dateIntervention,
            notesTerrain: existing.commentaire || undefined,
          });
        } catch (e) {
          logger.warn({ err: e, interventionId: existing.interventionId }, 'Impossible de marquer la visite planning comme réalisée');
        }
      }

      await tracer(id, req.user!.id, 'VALIDATION');
      await createAuditLog(req.user!.id, 'UPDATE', 'FieldIntervention', id, { after: { statut: 'VALIDATED' } });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/field-interventions/:id/cancel
  async cancel(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const existing = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'Intervention introuvable');
      if (existing.statut === 'VALIDATED') throw new AppError(400, 'Une intervention validée ne peut pas être annulée');

      await prisma.fieldIntervention.update({ where: { id }, data: { statut: 'CANCELLED' } });
      await tracer(id, req.user!.id, 'ANNULATION');
      await createAuditLog(req.user!.id, 'UPDATE', 'FieldIntervention', id, { after: { statut: 'CANCELLED' } });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },

  // POST /api/field-interventions/:id/reject — bureau renvoie au technicien pour correction
  async reject(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      if (!['ADMIN', 'DIRECTION', 'SUPER_ADMIN', 'COORDINATEUR', 'SUPER_CHEF_EQUIPE'].includes(req.user!.role)) {
        throw new AppError(403, 'Droits insuffisants');
      }
      const existing = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'Intervention introuvable');
      if (existing.statut !== 'SUBMITTED') throw new AppError(400, "Seule une intervention soumise peut être renvoyée en correction");

      const updated = await prisma.fieldIntervention.update({
        where: { id },
        data: { statut: 'IN_PROGRESS', submittedAt: null },
      });
      await tracer(id, req.user!.id, 'RENVOI');
      await createAuditLog(req.user!.id, 'UPDATE', 'FieldIntervention', id, { after: { statut: 'IN_PROGRESS', reason: 'rejected_for_correction' } });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/field-interventions/:id/devalider — annule la validation (retour « soumise »), stock remis
  async devalider(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      if (!['ADMIN', 'DIRECTION', 'SUPER_ADMIN'].includes(req.user!.role)) {
        throw new AppError(403, 'Droits insuffisants');
      }
      const existing = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'Intervention introuvable');
      if (existing.statut !== 'VALIDATED') throw new AppError(400, "Cette fiche n'est pas validée");

      const updated = await prisma.$transaction(async (tx) => {
        await annulerSortiesStock(tx, id, req.user!.id);
        return tx.fieldIntervention.update({
          where: { id },
          data: { statut: 'SUBMITTED', validatedById: null, validatedAt: null },
        });
      });
      await tracer(id, req.user!.id, 'DEVALIDATION', req.body?.motif ? String(req.body.motif).slice(0, 500) : null);
      await createAuditLog(req.user!.id, 'UPDATE', 'FieldIntervention', id, { after: { statut: 'SUBMITTED', reason: 'devalidation' } });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  // ─── Contrôles des dispositifs ─────────────────────────────────────────────

  // PUT /api/field-interventions/:id/controls — upsert batch (formulaire terrain)
  async upsertControls(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const { controls } = req.body as {
        controls: Array<{
          deviceId: string;
          statusCode?: string;
          observation?: string;
          insectCounts?: Array<{ espece: string; count: number }>;
        }>;
      };

      if (!Array.isArray(controls)) throw new AppError(400, 'controls doit être un tableau');

      const fi = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!fi) throw new AppError(404, 'Intervention introuvable');
      assertModifiable(req, fi);
      const changements: { deviceId: string; avant: string | null; apres: string | null; obs: boolean; insectes: boolean }[] = [];

      await prisma.$transaction(async (tx) => {
        for (const ctrl of controls) {
          const existing = await tx.deviceControl.findUnique({
            where: { fieldInterventionId_deviceId: { fieldInterventionId: id, deviceId: ctrl.deviceId } },
            select: { id: true, statusCode: true, observation: true },
          });

          const dc = await tx.deviceControl.upsert({
            where: { fieldInterventionId_deviceId: { fieldInterventionId: id, deviceId: ctrl.deviceId } },
            create: {
              fieldInterventionId: id,
              deviceId: ctrl.deviceId,
              statusCode: ctrl.statusCode,
              observation: ctrl.observation,
              updatedById: req.user!.id,
            },
            update: {
              statusCode: ctrl.statusCode,
              observation: ctrl.observation,
              updatedById: req.user!.id,
            },
          });

          const statutChange = (existing?.statusCode ?? null) !== (ctrl.statusCode ?? null);
          const obsChange = (existing?.observation ?? null) !== (ctrl.observation ?? null);
          let insectesChange = false;
          if (ctrl.insectCounts && fi.statut === 'VALIDATED') {
            const cle = (l: { espece: string; count: number }[]) =>
              l.filter((x) => x.count > 0).map((x) => `${x.espece}:${x.count}`).sort().join('|');
            const anciens = existing ? await tx.insectCount.findMany({ where: { deviceControlId: existing.id }, select: { espece: true, count: true } }) : [];
            insectesChange = cle(anciens) !== cle(ctrl.insectCounts);
          }
          if (statutChange || obsChange || insectesChange) {
            changements.push({ deviceId: ctrl.deviceId, avant: existing?.statusCode ?? null, apres: ctrl.statusCode ?? null, obs: obsChange, insectes: insectesChange });
          }

          if (existing && (existing.statusCode !== (ctrl.statusCode ?? null) || existing.observation !== (ctrl.observation ?? null))) {
            await tx.deviceControlAudit.create({
              data: {
                deviceControlId: dc.id,
                fieldInterventionId: id,
                deviceId: ctrl.deviceId,
                oldStatusCode: existing.statusCode,
                newStatusCode: ctrl.statusCode ?? null,
                oldObservation: existing.observation,
                newObservation: ctrl.observation ?? null,
                changedById: req.user!.id,
              },
            });
          }

          if (ctrl.insectCounts) {
            // Supprime les anciens puis recrée
            await tx.insectCount.deleteMany({ where: { deviceControlId: dc.id } });
            if (ctrl.insectCounts.length > 0) {
              await tx.insectCount.createMany({
                data: ctrl.insectCounts.map((ic) => ({
                  deviceControlId: dc.id,
                  espece: ic.espece,
                  count: ic.count,
                })),
              });
            }
          }
        }

        await tx.fieldIntervention.update({
          where: { id },
          data: { statut: statutApresSaisie(fi.statut), draftSavedAt: new Date() },
        });
      });

      if (fi.statut === 'VALIDATED' && changements.length > 0) {
        const devices = await prisma.monitoringDevice.findMany({
          where: { id: { in: changements.map((c) => c.deviceId) } },
          select: { id: true, type: true, displayNumber: true, zone: { select: { nom: true } } },
        });
        const types = await prisma.deviceTypeConfig.findMany({ select: { code: true, label: true, numerote: true } });
        const typeMap = new Map(types.map((t) => [t.code, t]));
        const devMap = new Map(devices.map((d) => [d.id, d]));
        const lignes = changements
          .sort((a, b) => compareNumeros(devMap.get(a.deviceId)?.displayNumber, devMap.get(b.deviceId)?.displayNumber))
          .map((c) => {
            const d = devMap.get(c.deviceId);
            const t = d ? typeMap.get(d.type) : undefined;
            // Zone toujours indiquée : avec une numérotation par zone, « #01 » seul serait ambigu
            const zoneTxt = d?.zone?.nom ? ` (${d.zone.nom})` : '';
            const nom = d ? `${t?.label ?? d.type}${t?.numerote === false ? zoneTxt : ` #${d.displayNumber}${zoneTxt}`}` : 'Dispositif';
            const quoi = c.avant !== c.apres ? `${c.avant ?? '—'} → ${c.apres ?? '—'}` : c.obs ? 'observation modifiée' : 'comptage modifié';
            return `${nom} : ${quoi}`;
          });
        await tracerCorrection(fi, req.user!.id, lignes);
      }

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },

  // ─── Contrôles simples (Regards, Goliath, Autre) ──────────────────────────

  // GET /api/field-interventions/:id/simple-checks
  async getSimpleChecks(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const checks = await prisma.fISimpleCheck.findMany({
        where: { fieldInterventionId: id },
        include: { updatedBy: { select: { id: true, prenom: true, nom: true } } },
      });
      res.json(checks);
    } catch (err) {
      next(err);
    }
  },

  // PUT /api/field-interventions/:id/simple-checks
  async upsertSimpleCheck(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const fi = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!fi) throw new AppError(404, 'Intervention introuvable');
      assertModifiable(req, fi);

      const { category, subType, statut, commentaire } = req.body;
      if (!category) throw new AppError(400, 'category est requis');
      const sub = subType ?? '';

      const check = await prisma.fISimpleCheck.upsert({
        where: { fieldInterventionId_category_subType: { fieldInterventionId: id, category, subType: sub } },
        create: { fieldInterventionId: id, category, subType: sub, statut, commentaire, updatedById: req.user!.id },
        update: { statut, commentaire, updatedById: req.user!.id },
        include: { updatedBy: { select: { id: true, prenom: true, nom: true } } },
      });

      await prisma.fieldIntervention.update({
        where: { id },
        data: { statut: statutApresSaisie(fi.statut), draftSavedAt: new Date() },
      });
      const libelles: Record<string, string> = { REGARDS: 'Regards / Avaloirs', GOLIATH: 'Goliath (état général)', AUTRE: 'Autre' };
      await tracerCorrection(fi, req.user!.id, [
        `${libelles[category] ?? category}${sub ? ` · ${sub.replace(/_/g, ' ').toLowerCase()}` : ''} : ${statut === 'OK' ? 'OK' : statut === 'PAS_OK' ? 'Pas OK' : '—'}${commentaire ? ` (« ${String(commentaire).slice(0, 80)} »)` : ''}`,
      ]);

      res.json(check);
    } catch (err) {
      next(err);
    }
  },

  // GET /api/field-interventions/:id/audit — traçabilité bureau
  async getAudit(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const [audits, controls, simpleChecks] = await Promise.all([
        prisma.deviceControlAudit.findMany({
          where: { fieldInterventionId: id },
          include: { changedBy: { select: { id: true, prenom: true, nom: true } } },
          orderBy: { changedAt: 'desc' },
        }),
        prisma.deviceControl.findMany({
          where: { fieldInterventionId: id },
          include: {
            device: { select: { displayNumber: true, type: true, nom: true, zone: { select: { nom: true, ordre: true } } } },
            updatedBy: { select: { id: true, prenom: true, nom: true } },
          },
        }),
        prisma.fISimpleCheck.findMany({
          where: { fieldInterventionId: id },
          include: { updatedBy: { select: { id: true, prenom: true, nom: true } } },
        }),
      ]);
      res.json({ audits, controls, simpleChecks });
    } catch (err) {
      next(err);
    }
  },

  // ─── Produits ──────────────────────────────────────────────────────────────

  // PUT /api/field-interventions/:id/products — remplace la liste entière
  async upsertProducts(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await assertFieldInterventionAccess(req, id);
      const { products } = req.body as {
        products: Array<{
          produitId?: string; nom: string; lot?: string;
          dateFabrication?: string; datePeremption?: string;
          quantite?: number; unite?: string; notes?: string;
        }>;
      };

      if (!Array.isArray(products)) throw new AppError(400, 'products doit être un tableau');
      const fi = await prisma.fieldIntervention.findUnique({ where: { id } });
      if (!fi) throw new AppError(404, 'Intervention introuvable');
      assertModifiable(req, fi);
      const avant = await prisma.fIProduct.findMany({ where: { fieldInterventionId: id }, select: { nom: true, quantite: true, unite: true, lot: true } });

      await prisma.$transaction(async (tx) => {
        // Fiche déjà validée : le stock suit la correction (on remet l'ancien, on sort le nouveau)
        if (fi.statut === 'VALIDATED') await annulerSortiesStock(tx, id, req.user!.id);
        await tx.fIProduct.deleteMany({ where: { fieldInterventionId: id } });
        if (products.length > 0) {
          await tx.fIProduct.createMany({
            data: products.map((p) => ({
              fieldInterventionId: id,
              produitId: p.produitId,
              nom: p.nom,
              lot: p.lot,
              dateFabrication: p.dateFabrication ? new Date(p.dateFabrication) : null,
              datePeremption: p.datePeremption ? new Date(p.datePeremption) : null,
              quantite: p.quantite,
              unite: p.unite,
              notes: p.notes,
            })),
          });
        }
        if (fi.statut === 'VALIDATED') await appliquerSortiesStock(tx, id, req.user!.id);
      });

      const resume = (l: { nom: string; quantite?: number | null; unite?: string | null; lot?: string | null }[]) =>
        l.map((p) => `${p.nom}${p.quantite ? ` ${p.quantite}${p.unite ? ` ${p.unite}` : ''}` : ''}${p.lot ? ` (lot ${p.lot})` : ''}`).join(', ') || 'aucun';
      if (resume(avant) !== resume(products)) {
        await tracerCorrection(fi, req.user!.id, [`Produits : ${resume(products)}`]);
      }

      const updated = await prisma.fIProduct.findMany({ where: { fieldInterventionId: id } });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  // ─── Analytics / Tendances ─────────────────────────────────────────────────

  // GET /api/sites/:siteId/zoning-analytics?zoningVersionId=&dateFrom=&dateTo=
  async getSiteAnalytics(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const { zoningVersionId, dateFrom, dateTo } = req.query;

      const fiWhere: any = { siteId, statut: { in: ['SUBMITTED', 'VALIDATED'] } };
      if (zoningVersionId) fiWhere.zoningVersionId = zoningVersionId;
      if (dateFrom || dateTo) {
        fiWhere.dateIntervention = {};
        if (dateFrom) fiWhere.dateIntervention.gte = new Date(dateFrom as string);
        if (dateTo) fiWhere.dateIntervention.lte = new Date(dateTo as string);
      }

      const interventions = await prisma.fieldIntervention.findMany({
        where: fiWhere,
        include: {
          controls: {
            include: { device: { select: { id: true, type: true, displayNumber: true, zoneId: true } }, insectCounts: true },
          },
        },
        orderBy: { dateIntervention: 'asc' },
      });

      // Types exclus des tendances (case du paramétrage) ; les points Goliath sont suivis à part (OK / Pas OK)
      const deviceTypes = await prisma.deviceTypeConfig.findMany({ select: { code: true, mode: true, inclureTendances: true } });
      const goliathCodes = new Set(deviceTypes.filter((t) => t.mode === 'GOLIATH').map((t) => t.code));
      const excludedCodes = new Set(deviceTypes.filter((t) => !t.inclureTendances).map((t) => t.code));
      const goliathPoints = new Set<string>();
      const goliathByMonth: Record<string, { ok: number; pasOk: number }> = {};
      for (const fi of interventions) {
        const month = fi.dateIntervention.toISOString().slice(0, 7);
        for (const ctrl of fi.controls) {
          if (!goliathCodes.has(ctrl.device.type) || !ctrl.statusCode) continue;
          goliathPoints.add(ctrl.deviceId);
          goliathByMonth[month] ??= { ok: 0, pasOk: 0 };
          if (ctrl.statusCode === 'OK') goliathByMonth[month].ok++;
          else goliathByMonth[month].pasOk++;
        }
      }
      for (const fi of interventions) fi.controls = fi.controls.filter((c) => !excludedCodes.has(c.device.type));

      // Agrégations par dispositif
      const deviceStats: Record<string, { interventionCount: number; statusCodes: string[]; insectTotal: number }> = {};
      for (const fi of interventions) {
        for (const ctrl of fi.controls) {
          const key = ctrl.deviceId;
          if (!deviceStats[key]) deviceStats[key] = { interventionCount: 0, statusCodes: [], insectTotal: 0 };
          deviceStats[key].interventionCount++;
          if (ctrl.statusCode) deviceStats[key].statusCodes.push(ctrl.statusCode);
          deviceStats[key].insectTotal += ctrl.insectCounts.reduce((s, ic) => s + ic.count, 0);
        }
      }

      // Tendance insectes par mois
      const insectByMonth: Record<string, number> = {};
      for (const fi of interventions) {
        const month = fi.dateIntervention.toISOString().slice(0, 7);
        for (const ctrl of fi.controls) {
          const total = ctrl.insectCounts.reduce((s, ic) => s + ic.count, 0);
          insectByMonth[month] = (insectByMonth[month] ?? 0) + total;
        }
      }

      res.json({
        totalInterventions: interventions.length,
        deviceStats,
        insectTrend: Object.entries(insectByMonth)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, count]) => ({ month, count })),
        goliath: {
          pointCount: goliathPoints.size,
          trend: Object.entries(goliathByMonth)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([month, c]) => ({ month, ...c })),
        },
      });
    } catch (err) {
      next(err);
    }
  },

  // ─── Rapports (livrable Excel agrégé) ──────────────────────────────────────

  // GET /api/sites/:siteId/field-reports
  async listSiteFieldReports(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const reports = await prisma.fieldReport.findMany({
        where: { siteId },
        include: {
          generatedBy: { select: { id: true, nom: true, prenom: true } },
          misAJourPar: { select: { id: true, nom: true, prenom: true } },
        },
        orderBy: { generatedAt: 'desc' },
      });
      res.json(reports);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/sites/:siteId/field-reports — génère le rapport Excel agrégé sur une période
  async generateSiteFieldReport(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const { dateFrom, dateTo } = req.body;
      if (!dateFrom || !dateTo) throw new AppError(400, 'dateFrom et dateTo sont requis');

      const { fieldReportService } = await import('../services/field-report.service.js');
      const report = await fieldReportService.generateSiteHistoryReport(
        siteId,
        new Date(dateFrom),
        new Date(dateTo),
        req.user!.id,
      );
      res.status(201).json(report);
    } catch (err) {
      next(err);
    }
  },

  // GET /api/field-reports/:id/download — télécharge Excel ou PDF
  async downloadFieldReport(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const report = await prisma.fieldReport.findUnique({ where: { id } });
      // ?format=docx : version Word du rapport écrit
      const filePath = req.query.format === 'docx' ? report?.docxPath : (report?.xlsxPath ?? report?.pdfPath);
      if (!filePath) throw new AppError(404, 'Rapport introuvable');

      const pathMod = await import('path');
      const absolutePath = pathMod.join(process.cwd(), filePath);
      const ext = pathMod.extname(filePath).toLowerCase();

      const MIME: Record<string, string> = {
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.pdf':  'application/pdf',
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };

      res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.download(absolutePath, pathMod.basename(filePath));
    } catch (err) {
      next(err);
    }
  },

  // GET /api/sites/:siteId/rapport-context — données pour pré-remplir l'éditeur
  async getWrittenReportContext(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const { writtenReportService } = await import('../services/written-report.service.js');
      const context = await writtenReportService.getReportContext(siteId);
      res.json(context);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/sites/:siteId/written-reports — génère le PDF rapport écrit
  async generateWrittenReport(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const { titre, contenu } = req.body;
      // Rapport structuré (rubriques, listes, tableaux) → Word + PDF
      if (contenu && typeof contenu === 'object') {
        const { enregistrerRapport } = await import('../services/rapport-ecrit.service.js');
        const report = await enregistrerRapport(siteId, contenu, req.user!.id, undefined, req.body.fieldInterventionId);
        await createAuditLog(req.user!.id, 'CREATE', 'FieldReport', report.id, { after: { titre: report.titre } });
        return res.status(201).json(report);
      }
      if (!titre?.trim()) throw new AppError(400, 'Le titre est requis');
      if (!contenu?.trim()) throw new AppError(400, 'Le contenu est requis');

      const { writtenReportService } = await import('../services/written-report.service.js');
      const report = await writtenReportService.generateWrittenReport(siteId, titre.trim(), contenu.trim(), req.user!.id);
      res.status(201).json(report);
    } catch (err) {
      next(err);
    }
  },

  // PUT /api/field-reports/:id/written — modifie un rapport écrit existant (PDF refait, trace conservée)
  async updateWrittenReport(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { titre, contenu } = req.body;
      const existant = await prisma.fieldReport.findUnique({ where: { id }, select: { siteId: true } });
      if (!existant?.siteId) throw new AppError(404, 'Rapport introuvable');
      if (contenu && typeof contenu === 'object') {
        const { enregistrerRapport } = await import('../services/rapport-ecrit.service.js');
        const report = await enregistrerRapport(existant.siteId, contenu, req.user!.id, id);
        await createAuditLog(req.user!.id, 'UPDATE', 'FieldReport', id, { after: { titre: report.titre } });
        return res.json(report);
      }
      if (!titre?.trim()) throw new AppError(400, 'Le titre est requis');
      if (!contenu?.trim()) throw new AppError(400, 'Le contenu est requis');
      const { writtenReportService } = await import('../services/written-report.service.js');
      const report = await writtenReportService.generateWrittenReport(existant.siteId, titre.trim(), contenu.trim(), req.user!.id, id);
      await createAuditLog(req.user!.id, 'UPDATE', 'FieldReport', id, { after: { titre: report.titre } });
      res.json(report);
    } catch (err) {
      next(err);
    }
  },

  // GET /api/sites/:siteId/rapport-brouillon?fieldInterventionId=… — rapport pré-rempli depuis une fiche
  // GET /api/field-interventions/:id/analyse-tendances — analyse automatique de cette visite
  async analyseTendances(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const r = await analyserFiche(req.params.id);
      if (!r) throw new AppError(404, 'Fiche introuvable');
      res.json(r);
    } catch (err) {
      next(err);
    }
  },

  // GET /api/settings/analyse-tendances — réglages (états et seuils)
  async getReglagesAnalyse(_req: AuthRequest, res: Response, next: NextFunction) {
    try {
      res.json({ reglages: await lireReglages(), defaut: REGLAGES_DEFAUT });
    } catch (err) {
      next(err);
    }
  },

  // PUT /api/settings/analyse-tendances
  async setReglagesAnalyse(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const reglages = normaliserReglages(req.body?.reglages ?? req.body);
      const s = await prisma.companySettings.findFirst({ select: { id: true } });
      if (!s) throw new AppError(400, "Renseignez d'abord les paramètres de l'entreprise");
      await prisma.companySettings.update({ where: { id: s.id }, data: { analyseTendances: reglages as any } });
      await createAuditLog(req.user!.id, 'UPDATE', 'CompanySettings', s.id, { after: { analyseTendances: reglages } });
      res.json({ reglages });
    } catch (err) {
      next(err);
    }
  },

  async brouillonRapportEcrit(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { brouillonRapport } = await import('../services/rapport-ecrit.service.js');
      const fid = req.query.fieldInterventionId ? String(req.query.fieldInterventionId) : undefined;
      res.json(await brouillonRapport(req.params.siteId, fid));
    } catch (err) {
      next(err);
    }
  },

  // GET /api/sites/:siteId/written-reports — liste des rapports écrits PDF
  async listWrittenReports(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const reports = await prisma.fieldReport.findMany({
        where: { siteId, pdfPath: { not: null } },
        include: {
          generatedBy: { select: { id: true, prenom: true, nom: true } },
          misAJourPar: { select: { id: true, prenom: true, nom: true } },
        },
        orderBy: { generatedAt: 'desc' },
      });
      res.json(reports);
    } catch (err) {
      next(err);
    }
  },

  // ─── Documents ─────────────────────────────────────────────────────────────

  // GET /api/sites/:siteId/documents
  async listSiteDocuments(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const docs = await prisma.siteDocument.findMany({
        where: { siteId },
        include: { uploadedBy: { select: { id: true, nom: true, prenom: true } } },
        orderBy: { createdAt: 'desc' },
      });
      res.json(docs);
    } catch (err) {
      next(err);
    }
  },

  // POST /api/sites/:siteId/documents
  async createSiteDocument(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { siteId } = req.params;
      const { titre, type, filename, path, size, mimeType, date, annee, commentaire } = req.body;
      if (!titre || !filename || !path) throw new AppError(400, 'titre, filename et path sont requis');

      const doc = await prisma.siteDocument.create({
        data: {
          siteId, titre, type: type ?? 'autre', filename, path,
          size, mimeType,
          date: date ? new Date(date) : null,
          annee,
          commentaire,
          uploadedById: req.user!.id,
        },
      });
      res.status(201).json(doc);
    } catch (err) {
      next(err);
    }
  },

  // DELETE /api/site-documents/:id
  async deleteSiteDocument(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      await prisma.siteDocument.delete({ where: { id } });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
};
