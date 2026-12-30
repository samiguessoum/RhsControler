import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthRequest } from '../middleware/auth.middleware.js';
import { createAuditLog } from './audit.controller.js';
import planningService from '../services/planning.service.js';
import { startOfDay, endOfDay, parseISO } from 'date-fns';
import attestationService from '../services/attestation.service.js';
import logger from '../lib/logger.js';
import { AppError } from '../lib/errors.js';
import { frequenceOperationsALaDate } from '../utils/frequence.utils.js';
import { rattacherEtConsommerBC } from '../services/bon-commande.service.js';


export const interventionController = {
  /**
   * GET /api/interventions
   */
  async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const {
        clientId,
        contratId,
        siteId,
        employeId,
        type,
        statut,
        prestation,
        dateDebut,
        dateFin,
        page = '1',
        limit = '50',
        sort = 'asc',
      } = req.query;
      const sortOrder: 'asc' | 'desc' = sort === 'desc' ? 'desc' : 'asc';

      const where: any = {};

      // EQUIPE : ne voit que les interventions qui lui sont assignées
      if (req.user?.role === 'EQUIPE') {
        if (req.user.employeId) {
          where.interventionEmployes = { some: { employeId: req.user.employeId } };
        } else {
          // Pas de fiche employé liée → aucune intervention visible
          where.id = { in: [] };
        }
      }

      // Visites masquées car remplacées par une opération : jamais affichées
      where.remplaceeParOperation = false;

      if (clientId) where.clientId = clientId;
      if (contratId) where.contratId = contratId;
      if (siteId) where.siteId = siteId;
      // Filtre employé côté serveur (priorité sur le filtre EQUIPE déjà appliqué)
      if (employeId && req.user?.role !== 'EQUIPE') {
        where.interventionEmployes = { some: { employeId } };
      }
      if (type) where.type = type;
      if (statut) where.statut = statut;
      if (prestation) where.prestation = { contains: prestation as string, mode: 'insensitive' };

      if (dateDebut || dateFin) {
        // Pour les interventions réalisées, on filtre sur la date effective de
        // réalisation plutôt que sur la date planifiée (pertinent pour le suivi
        // des rapports terrain, qui raisonne en dates réelles).
        const dateField = statut === 'REALISEE' ? 'dateRealisee' : 'datePrevue';
        where[dateField] = {};
        if (dateDebut) where[dateField].gte = startOfDay(parseISO(dateDebut as string));
        if (dateFin) where[dateField].lte = endOfDay(parseISO(dateFin as string));
      }

      const pageNum = parseInt(page as string) || 1;
      const limitNum = Math.min(parseInt(limit as string) || 50, 1000);
      const skip = (pageNum - 1) * limitNum;

      const [interventions, total] = await Promise.all([
        prisma.intervention.findMany({
          where,
          skip,
          take: limitNum,
          orderBy: [{ datePrevue: sortOrder }, { heurePrevue: sortOrder }],
          include: {
            client: {
              select: {
                id: true,
                nomEntreprise: true,
                siegeTel: true,
                siegeEmail: true,
                siegeContacts: {
                  select: { id: true, nom: true, fonction: true, tel: true, email: true },
                },
                sites: {
                  select: {
                    id: true,
                    nom: true,
                    adresse: true,
                    tel: true,
                    email: true,
                    notes: true,
                    contacts: {
                      select: {
                        id: true,
                        nom: true,
                        prenom: true,
                        fonction: true,
                        tel: true,
                        telMobile: true,
                        email: true,
                        estPrincipal: true,
                      },
                    },
                  },
                },
              },
            },
            avenant: { select: { id: true, numero: true, nom: true, numeroBonCommande: true } },
            bonCommande: { select: { id: true, numero: true } },
            site: {
              select: {
                id: true,
                nom: true,
                adresse: true,
                codePostal: true,
                ville: true,
                latitude: true,
                longitude: true,
                tel: true,
                email: true,
                notes: true,
                contacts: {
                  select: {
                    id: true,
                    nom: true,
                    prenom: true,
                    fonction: true,
                    tel: true,
                    telMobile: true,
                    email: true,
                    estPrincipal: true,
                  },
                },
              },
            },
            contrat: {
              select: { id: true, type: true, prestations: true },
            },
            createdBy: {
              select: { id: true, nom: true, prenom: true },
            },
            interventionEmployes: {
              include: {
                employe: {
                  include: { postes: { select: { id: true, nom: true } } },
                },
                poste: true,
              },
            },
            fieldIntervention: {
              select: { id: true, statut: true, submittedAt: true, validatedAt: true },
            },
          },
        }),
        prisma.intervention.count({ where }),
      ]);

      res.json({
        interventions,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'List interventions error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/interventions/a-planifier
   */
  async aPlanifier(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { days = '7' } = req.query;
      const employeId = req.user?.role === 'EQUIPE'
        ? (req.user.employeId ?? '__none__')
        : undefined;
      const interventions = await planningService.getAPlanifier(parseInt(days as string), employeId);
      res.json({ interventions });
    } catch (error) {
      logger.error({ err: error }, 'A planifier error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/interventions/en-retard
   */
  async enRetard(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const employeId = req.user?.role === 'EQUIPE'
        ? (req.user.employeId ?? '__none__')
        : undefined;
      const interventions = await planningService.getEnRetard(employeId);
      res.json({ interventions });
    } catch (error) {
      logger.error({ err: error }, 'En retard error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/interventions/semaine
   */
  async semaine(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const employeId = req.user?.role === 'EQUIPE'
        ? (req.user.employeId ?? '__none__')
        : undefined;
      const interventions = await planningService.getSemaineCourante(employeId);
      res.json({ interventions });
    } catch (error) {
      logger.error({ err: error }, 'Semaine error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/interventions/:id
   */
  async get(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const intervention = await prisma.intervention.findUnique({
        where: { id },
        include: {
          client: true,
          site: {
            select: {
              id: true,
              nom: true,
              adresse: true,
              tel: true,
              email: true,
              notes: true,
              contacts: {
                select: {
                  id: true,
                  nom: true,
                  prenom: true,
                  fonction: true,
                  tel: true,
                  telMobile: true,
                  email: true,
                  estPrincipal: true,
                },
              },
            },
          },
          contrat: {
            include: {
              responsablePlanning: {
                select: { id: true, nom: true, prenom: true },
              },
              contratSites: true,
              bonsCommandes: {
                select: { id: true, numero: true, date: true, sites: { select: { siteId: true } } },
                where: { actif: true },
                orderBy: { createdAt: 'desc' },
              },
            },
          },
          avenant: {
            select: {
              id: true, numero: true, nom: true, numeroBonCommande: true,
              frequenceOperationsJours: true, frequenceOperationsMois: true, periodesFrequence: true,
            },
          },
          bonCommande: { select: { id: true, numero: true, actif: true } },
          createdBy: {
            select: { id: true, nom: true, prenom: true },
          },
          updatedBy: {
            select: { id: true, nom: true, prenom: true },
          },
          interventionEmployes: {
            include: {
              employe: {
                include: { postes: true },
              },
              poste: true,
            },
          },
          fieldIntervention: {
            select: { id: true, statut: true, submittedAt: true, validatedAt: true },
          },
        },
      });

      if (!intervention) {
        return res.status(404).json({ error: 'Intervention non trouvée' });
      }

      // EQUIPE : peut uniquement consulter les interventions auxquelles elle est affectée.
      // Si elle n'a pas de fiche employé liée, elle ne peut rien voir.
      if (req.user?.role === 'EQUIPE') {
        const assigned = req.user.employeId &&
          intervention.interventionEmployes.some((ie) => ie.employeId === req.user!.employeId);
        if (!assigned) {
          return res.status(403).json({ error: 'Accès refusé' });
        }
      }

      let remainingOperations: number | null = null;
      let remainingControles: number | null = null;
      let freqOpsJours: number | null = null;
      let freqOpsMois: number | null = null;
      let freqOpsEnPeriode = false;
      let freqCtrlsJours: number | null = null;

      if (intervention.contrat) {
        const siteId = intervention.siteId || undefined;
        let maxOps: number | null = null;
        let maxCtrls: number | null = null;

        if (siteId && intervention.contrat.contratSites?.length) {
          const cs = intervention.contrat.contratSites.find((s) => s.siteId === siteId);
          if (cs) {
            maxOps = cs.nombreOperations ?? null;
            maxCtrls = cs.nombreVisitesControle ?? null;
            freqCtrlsJours = cs.frequenceControleJours ?? null;
          }
        }

        if (maxOps === null) {
          maxOps = intervention.contrat.nombreOperations ?? null;
        }
        if (maxCtrls === null) {
          maxCtrls = intervention.contrat.nombreVisitesControle ?? null;
        }
        // Fréquence applicable à cette intervention : avenant → site → contrat, période saisonnière comprise
        const freqOps = frequenceOperationsALaDate(intervention as any, intervention.dateRealisee ?? intervention.datePrevue);
        freqOpsJours = freqOps.jours;
        freqOpsMois = freqOps.mois;
        freqOpsEnPeriode = freqOps.enPeriode;
        if (freqCtrlsJours === null) {
          freqCtrlsJours = intervention.contrat.frequenceControleJours ?? null;
        }

        const doneOps = await prisma.intervention.count({
          where: {
            contratId: intervention.contratId!,
            siteId,
            type: 'OPERATION',
            statut: 'REALISEE',
          },
        });
        if (maxOps !== null) {
          remainingOperations = Math.max(maxOps - doneOps, 0);
        } else {
          remainingOperations = null;
        }

        const doneCtrls = await prisma.intervention.count({
          where: {
            contratId: intervention.contratId!,
            siteId,
            type: 'CONTROLE',
            statut: 'REALISEE',
          },
        });
        if (maxCtrls !== null) {
          remainingControles = Math.max(maxCtrls - doneCtrls, 0);
        } else {
          remainingControles = null;
        }
      }

      // Récupérer les notes de la dernière intervention réalisée pour ce site
      let previousIntervention: {
        id: string;
        type: string;
        dateRealisee: Date | null;
        notesTerrain: string;
      } | null = null;

      if (intervention.siteId) {
        const previous = await prisma.intervention.findFirst({
          where: {
            siteId: intervention.siteId,
            clientId: intervention.clientId,
            statut: 'REALISEE',
            notesTerrain: { not: null },
            id: { not: intervention.id }, // Exclure l'intervention actuelle
            dateRealisee: { not: null },
          },
          orderBy: { dateRealisee: 'desc' },
          select: {
            id: true,
            type: true,
            dateRealisee: true,
            notesTerrain: true,
          },
        });

        if (previous && previous.notesTerrain && previous.notesTerrain.trim() !== '') {
          previousIntervention = {
            id: previous.id,
            type: previous.type,
            dateRealisee: previous.dateRealisee,
            notesTerrain: previous.notesTerrain,
          };
        }
      }

      res.json({
        intervention: {
          ...intervention,
          remainingOperations,
          remainingControles,
          frequenceOperationsJours: freqOpsJours,
          frequenceOperationsMois: freqOpsMois,
          frequenceOperationsEnPeriode: freqOpsEnPeriode,
          frequenceControleJours: freqCtrlsJours,
          previousIntervention,
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'Get intervention error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * POST /api/interventions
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

      // Si contratId fourni, vérifier qu'il existe
      if (data.contratId) {
        const contrat = await prisma.contrat.findUnique({
          where: { id: data.contratId },
        });
        if (!contrat) {
          return res.status(400).json({ error: 'Contrat non trouvé' });
        }
        if (contrat.clientId !== data.clientId) {
          return res.status(400).json({ error: 'Le contrat n\'appartient pas à ce client' });
        }
      }

      // Le BC doit appartenir au client de l'intervention
      if (data.bonCommandeId) {
        const bc = await prisma.bonCommande.findUnique({ where: { id: data.bonCommandeId }, select: { clientId: true, actif: true } });
        if (!bc || !bc.actif || bc.clientId !== data.clientId) {
          return res.status(400).json({ error: 'Bon de commande introuvable pour ce client' });
        }
      }

      const intervention = await prisma.intervention.create({
        data: {
          contratId: data.contratId,
          clientId: data.clientId,
          siteId: data.siteId,
          type: data.type,
          prestation: data.prestation,
          datePrevue: data.datePrevue,
          heurePrevue: data.heurePrevue,
          duree: data.duree,
          statut: data.statut ?? 'A_PLANIFIER',
          notesTerrain: data.notesTerrain,
          responsable: data.responsable,
          bonCommandeId: data.bonCommandeId || null,
          createdById: req.user!.id,
          interventionEmployes: data.employes?.length
            ? {
                create: data.employes.map((emp: { employeId: string; posteId: string }) => ({
                  employeId: emp.employeId,
                  posteId: emp.posteId,
                })),
              }
            : undefined,
        },
        include: {
          client: {
            select: { id: true, nomEntreprise: true },
          },
          interventionEmployes: {
            include: {
              employe: {
                include: { postes: true },
              },
              poste: true,
            },
          },
        },
      });

      // Audit log
      await createAuditLog(req.user!.id, 'CREATE', 'Intervention', intervention.id, { after: intervention });

      res.status(201).json({ intervention });
    } catch (error) {
      logger.error({ err: error }, 'Create intervention error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * PUT /api/interventions/:id
   */
  async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const data = req.body;

      const existing = await prisma.intervention.findUnique({ where: { id } });

      if (!existing) {
        return res.status(404).json({ error: 'Intervention non trouvée' });
      }

      // Une intervention réalisée ne peut pas voir sa datePrevue modifiée
      if (existing.statut === 'REALISEE' && data.datePrevue && new Date(data.datePrevue).getTime() !== existing.datePrevue.getTime()) {
        return res.status(400).json({ error: 'Impossible de modifier la date prévue d\'une intervention déjà réalisée' });
      }

      const estOperation = existing.type !== 'CONTROLE';
      const corrigeStatut = data.statut && data.statut !== 'REALISEE' && existing.statut === 'REALISEE';
      const passeRealisee = data.statut === 'REALISEE' && existing.statut !== 'REALISEE';
      const bcChange = data.bonCommandeId !== undefined && data.bonCommandeId !== (existing as any).bonCommandeId;

      // Validation : si contratId change, il doit appartenir au même client
      if (data.contratId !== undefined && data.contratId !== existing.contratId && data.contratId !== null) {
        const targetContrat = await prisma.contrat.findUnique({ where: { id: data.contratId }, select: { clientId: true } });
        if (!targetContrat || targetContrat.clientId !== (data.clientId ?? existing.clientId)) {
          return res.status(400).json({ error: 'Le contrat n\'appartient pas à ce client' });
        }
      }

      if (bcChange && data.bonCommandeId) {
        const bc = await prisma.bonCommande.findUnique({ where: { id: data.bonCommandeId }, select: { clientId: true, actif: true } });
        if (!bc || !bc.actif || bc.clientId !== (data.clientId ?? existing.clientId)) {
          return res.status(400).json({ error: 'Bon de commande introuvable pour ce client' });
        }
      }

      // Tout dans une seule transaction : BC + employes + intervention.update sont atomiques
      const intervention = await prisma.$transaction(async (tx) => {
        // BC cohérence pour les opérations uniquement (pas les contrôles)
        if (estOperation && existing.statut === 'REALISEE') {
          // updateMany + passagesConsommes > 0 : jamais de compteur négatif (ex : réalisée alors que le BC était inactif)
          if (corrigeStatut) {
            if ((existing as any).bonCommandeId) {
              await tx.bonCommande.updateMany({
                where: { id: (existing as any).bonCommandeId, passagesConsommes: { gt: 0 } },
                data: { passagesConsommes: { decrement: 1 } },
              });
            }
          } else if (bcChange) {
            if ((existing as any).bonCommandeId) {
              await tx.bonCommande.updateMany({
                where: { id: (existing as any).bonCommandeId, passagesConsommes: { gt: 0 } },
                data: { passagesConsommes: { decrement: 1 } },
              });
            }
            if (data.bonCommandeId) {
              await tx.bonCommande.update({
                where: { id: data.bonCommandeId },
                data: { passagesConsommes: { increment: 1 } },
              });
            }
          }
        }

        // Si employes fourni, mettre à jour la liste
        if (data.employes !== undefined) {
          await tx.interventionEmploye.deleteMany({ where: { interventionId: id } });
          if (data.employes?.length) {
            await tx.interventionEmploye.createMany({
              data: data.employes.map((emp: { employeId: string; posteId: string }) => ({
                interventionId: id,
                employeId: emp.employeId,
                posteId: emp.posteId,
              })),
            });
          }
        }

        // Déterminer le statut final
        let finalStatut = data.statut ?? existing.statut;
        const finalHeurePrevue = data.heurePrevue !== undefined ? data.heurePrevue : existing.heurePrevue;
        const employesCount = data.employes !== undefined
          ? (data.employes?.length || 0)
          : await tx.interventionEmploye.count({ where: { interventionId: id } });

        if (finalHeurePrevue && employesCount > 0 && (finalStatut === 'A_PLANIFIER' || finalStatut === 'REPORTEE')) {
          finalStatut = 'PLANIFIEE';
        }

        const updated = await tx.intervention.update({
          where: { id },
          data: {
            contratId: data.contratId !== undefined ? data.contratId : existing.contratId,
            clientId: data.clientId ?? existing.clientId,
            siteId: data.siteId !== undefined ? data.siteId : existing.siteId,
            type: data.type ?? existing.type,
            prestation: data.prestation ?? existing.prestation,
            datePrevue: data.datePrevue ?? existing.datePrevue,
            heurePrevue: finalHeurePrevue,
            duree: data.duree !== undefined ? data.duree : existing.duree,
            statut: finalStatut,
            notesTerrain: data.notesTerrain ?? existing.notesTerrain,
            responsable: data.responsable !== undefined ? data.responsable : existing.responsable,
            bonCommandeId: data.bonCommandeId !== undefined ? data.bonCommandeId : (existing as any).bonCommandeId,
            ...(passeRealisee && !existing.dateRealisee ? { dateRealisee: data.datePrevue ? new Date(data.datePrevue) : existing.datePrevue } : {}),
            updatedById: req.user!.id,
          },
          include: {
            client: { select: { id: true, nomEntreprise: true } },
            interventionEmployes: {
              include: {
                employe: { include: { postes: { select: { id: true, nom: true } } } },
                poste: true,
              },
            },
          },
        });

        // Passage à REALISEE depuis le formulaire : même consommation de BC que « Marquer comme terminé »
        if (passeRealisee && updated.type !== 'CONTROLE') {
          if (updated.bonCommandeId) {
            await tx.bonCommande.updateMany({
              where: { id: updated.bonCommandeId, actif: true },
              data: { passagesConsommes: { increment: 1 } },
            });
          } else {
            const bc = await rattacherEtConsommerBC(tx, updated, updated.dateRealisee ?? updated.datePrevue);
            if (bc) return { ...updated, bonCommandeId: bc.id };
          }
        }
        return updated;
      });

      // Déplacement (glisser-déposer, modification de date) : décaler les suivantes de la série
      // et remettre les visites de contrôle en cohérence, comme pour un report.
      if (
        data.datePrevue &&
        new Date(data.datePrevue).getTime() !== existing.datePrevue.getTime() &&
        existing.statut !== 'REALISEE'
      ) {
        await planningService.decalerSerie(existing, new Date(data.datePrevue).getTime() - existing.datePrevue.getTime());
      }

      // Audit log
      await createAuditLog(req.user!.id, 'UPDATE', 'Intervention', intervention.id, {
        before: existing,
        after: intervention,
      });

      res.json({ intervention });
    } catch (error) {
      logger.error({ err: error }, 'Update intervention error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * PUT /api/interventions/:id/realiser
   * @body dateRealisee - Date effective de réalisation (optionnel, défaut: date prévue)
   *                      La prochaine intervention sera calculée à partir de cette date
   */
  async realiser(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { notesTerrain, creerProchaine, dateRealisee } = req.body;
      // Une intervention ne peut pas être déclarée réalisée à une date future
      if (dateRealisee && new Date(dateRealisee).getTime() > Date.now() + 24 * 3600 * 1000) {
        return res.status(400).json({ error: 'La date de réalisation ne peut pas être dans le futur' });
      }

      const result = await planningService.marquerRealisee(id, req.user!.id, {
        notesTerrain,
        creerProchaine,
        dateRealisee: dateRealisee ? new Date(dateRealisee) : undefined,
      });

      res.json({
        intervention: result.intervention,
        nextCreated: result.nextCreated,
        nextIntervention: result.nextIntervention,
        suggestedDate: result.suggestedDate,
      });
    } catch (error: any) {
      logger.error({ err: error }, 'Realiser error');
      res.status(400).json({ error: error.message || 'Erreur lors de la réalisation' });
    }
  },

  /**
   * POST /api/interventions/:id/field-report
   * Démarre (ou reprend) la fiche terrain structurée liée à cette visite planifiée,
   * dérivée automatiquement du zonage actif du site. C'est le point d'entrée unique
   * du formulaire terrain — pas de création libre côté field-interventions pour EQUIPE.
   */
  async startFieldReport(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const intervention = await prisma.intervention.findUnique({
        where: { id },
        include: { interventionEmployes: true },
      });
      if (!intervention) throw new AppError(404, 'Intervention introuvable');

      if (req.user!.role === 'EQUIPE') {
        const assigned = intervention.interventionEmployes.some((ie) => ie.employeId === req.user!.employeId);
        if (!assigned) throw new AppError(403, "Vous n'êtes pas affecté à cette intervention");
      }

      if (!intervention.siteId) {
        throw new AppError(400, "Cette visite n'est pas associée à un site");
      }

      const typeMap: Record<string, 'OPERATION' | 'VISITE'> = {
        OPERATION: 'OPERATION',
        CONTROLE: 'VISITE',
        PREMIERE_VISITE: 'VISITE',
      };
      const fiType = typeMap[intervention.type];
      if (!fiType) {
        throw new AppError(400, 'Ce type de visite ne dispose pas de fiche terrain structurée');
      }

      const existing = await prisma.fieldIntervention.findUnique({ where: { interventionId: id } });
      if (existing) {
        return res.json(existing);
      }

      const activeZoning = await prisma.zoningVersion.findFirst({
        where: { siteId: intervention.siteId, statut: 'ACTIVE' },
      });
      if (!activeZoning) {
        throw new AppError(400, 'Aucun zonage actif pour ce site — configurez le zonage depuis la fiche du site avant de démarrer une fiche terrain');
      }

      const employeIds = [...new Set(intervention.interventionEmployes.map((ie) => ie.employeId))];

      const fi = await prisma.fieldIntervention.create({
        data: {
          siteId: intervention.siteId,
          clientId: intervention.clientId,
          contratId: intervention.contratId,
          interventionId: intervention.id,
          zoningVersionId: activeZoning.id,
          type: fiType,
          dateIntervention: intervention.datePrevue,
          createdById: req.user!.id,
          applicateurs: employeIds.length
            ? { create: employeIds.map((employeId) => ({ employeId })) }
            : undefined,
        },
      });

      await createAuditLog(req.user!.id, 'CREATE', 'FieldIntervention', fi.id, { after: { interventionId: id, siteId: intervention.siteId } });
      res.status(201).json(fi);
    } catch (error: any) {
      next(error);
    }
  },

  /**
   * POST /api/interventions/:id/reporter
   */
  async reporter(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { nouvelleDatePrevue, raison } = req.body;

      if (!nouvelleDatePrevue) {
        return res.status(400).json({ error: 'Nouvelle date requise' });
      }

      if (!raison) {
        return res.status(400).json({ error: 'Raison du report requise' });
      }

      const intervention = await planningService.reporter(
        id,
        req.user!.id,
        new Date(nouvelleDatePrevue),
        raison
      );

      res.json({ intervention });
    } catch (error: any) {
      logger.error({ err: error }, 'Reporter error');
      res.status(400).json({ error: error.message || 'Erreur lors du report' });
    }
  },

  /**
   * POST /api/interventions/:id/annuler
   */
  async annuler(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { raison } = req.body;

      if (!raison) {
        return res.status(400).json({ error: 'Motif de la suppression requis' });
      }

      const existing = await prisma.intervention.findUnique({ where: { id } });

      if (!existing) {
        return res.status(404).json({ error: 'Intervention non trouvée' });
      }

      if (existing.statut === 'REALISEE') {
        return res.status(400).json({ error: 'Impossible de supprimer une intervention déjà réalisée' });
      }

      if (existing.statut === 'ANNULEE') {
        return res.status(400).json({ error: 'Cette intervention est déjà supprimée' });
      }

      // Ajouter la raison aux notes existantes
      const notesFinales = existing.notesTerrain
        ? `${existing.notesTerrain}\n\n[SUPPRIMÉE] ${raison}`
        : `[SUPPRIMÉE] ${raison}`;

      const intervention = await prisma.intervention.update({
        where: { id },
        data: {
          statut: 'ANNULEE',
          notesTerrain: notesFinales,
          updatedById: req.user!.id,
        },
        include: {
          client: {
            select: { id: true, nomEntreprise: true },
          },
          site: {
            select: { id: true, nom: true, adresse: true },
          },
          interventionEmployes: {
            include: {
              employe: {
                include: { postes: true },
              },
              poste: true,
            },
          },
        },
      });

      // Audit log
      await createAuditLog(req.user!.id, 'UPDATE', 'Intervention', intervention.id, {
        before: existing,
        after: intervention,
        action: 'ANNULEE',
        raison,
      } as any);

      res.json({ intervention });
    } catch (error: any) {
      logger.error({ err: error }, 'Annuler error');
      res.status(400).json({ error: error.message || 'Erreur lors de l\'annulation' });
    }
  },

  /**
   * DELETE /api/interventions/:id
   */
  async delete(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const existing = await prisma.intervention.findUnique({ where: { id } });

      if (!existing) {
        return res.status(404).json({ error: 'Intervention non trouvée' });
      }

      if (existing.statut === 'REALISEE') {
        return res.status(400).json({
          error: 'Impossible de supprimer une intervention réalisée',
        });
      }

      if (existing.statut === 'ANNULEE') {
        return res.status(400).json({
          error: 'Impossible de supprimer une intervention annulée — utilisez l\'historique pour consulter le motif',
        });
      }

      await prisma.intervention.delete({ where: { id } });

      // Audit log
      await createAuditLog(req.user!.id, 'DELETE', 'Intervention', id);

      res.json({ message: 'Intervention supprimée' });
    } catch (error) {
      logger.error({ err: error }, 'Delete intervention error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  /**
   * GET /api/interventions/:id/attestation-passage.pdf
   */
  async exportAttestationPassage(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { garantieMois, ville } = req.query;

      const data = await attestationService.buildAttestationData(id, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'passage',
      });

      const { generateAttestationPassagePDF } = await import('../services/pdf.service.js');
      const pdfBuffer = await generateAttestationPassagePDF(data.values);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${data.fileName}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.send(pdfBuffer);
    } catch (error: any) {
      logger.error({ err: error }, 'Export attestation passage error');

      const message = error?.message || 'Erreur lors de la génération de l\'attestation';
      const status = message.includes('non trouvée') ? 404 : message.includes('uniquement') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * GET /api/interventions/:id/attestation-passage/body
   */
  async getAttestationBody(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { garantieMois, ville } = req.query;
      const result = await attestationService.getBodyConfig(id, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'passage',
      });
      res.json(result);
    } catch (error: any) {
      logger.error({ err: error }, 'Get attestation body error');
      const message = error?.message || 'Erreur lors du chargement du message d’attestation';
      const status = message.includes('non trouvée') ? 404 : message.includes('uniquement') || message.includes('contrat') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * PUT /api/interventions/:id/attestation-passage/body
   */
  async updateAttestationBody(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { bodyText, garantieMois, ville } = req.body;

      if (!bodyText || typeof bodyText !== 'string') {
        return res.status(400).json({ error: 'Le corps du message est requis' });
      }

      const result = await attestationService.saveBodyTemplate(id, bodyText, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'passage',
      });
      res.json(result);
    } catch (error: any) {
      logger.error({ err: error }, 'Update attestation body error');
      const message = error?.message || 'Erreur lors de la sauvegarde du message d’attestation';
      const status = message.includes('non trouvée') ? 404 : message.includes('contrat') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * GET /api/interventions/:id/attestation-garantie.pdf
   */
  async exportAttestationGarantie(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { garantieMois, ville } = req.query;

      const data = await attestationService.buildAttestationData(id, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'garantie',
      });

      const { generateAttestationPassagePDF } = await import('../services/pdf.service.js');
      const pdfBuffer = await generateAttestationPassagePDF(data.values);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${data.fileName}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.send(pdfBuffer);
    } catch (error: any) {
      logger.error({ err: error }, 'Export attestation garantie error');
      const message = error?.message || 'Erreur lors de la génération de l\'attestation de garantie';
      const status = message.includes('non trouvée') ? 404 : message.includes('uniquement') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * GET /api/interventions/:id/attestation-garantie/body
   */
  async getAttestationGarantieBody(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { garantieMois, ville } = req.query;
      const result = await attestationService.getBodyConfig(id, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'garantie',
      });
      res.json(result);
    } catch (error: any) {
      logger.error({ err: error }, 'Get attestation garantie body error');
      const message = error?.message || 'Erreur lors du chargement du message d’attestation de garantie';
      const status = message.includes('non trouvée') ? 404 : message.includes('uniquement') || message.includes('contrat') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * PUT /api/interventions/:id/attestation-garantie/body
   */
  async updateAttestationGarantieBody(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { bodyText, garantieMois, ville } = req.body;

      if (!bodyText || typeof bodyText !== 'string') {
        return res.status(400).json({ error: 'Le corps du message est requis' });
      }

      const result = await attestationService.saveBodyTemplate(id, bodyText, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'garantie',
      });
      res.json(result);
    } catch (error: any) {
      logger.error({ err: error }, 'Update attestation garantie body error');
      const message = error?.message || 'Erreur lors de la sauvegarde du message d’attestation de garantie';
      const status = message.includes('non trouvée') ? 404 : message.includes('contrat') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * GET /api/interventions/:id/attestation-controle.pdf
   */
  async exportAttestationControle(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { garantieMois, ville } = req.query;

      const data = await attestationService.buildAttestationData(id, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'controle',
      });

      const { generateAttestationPassagePDF } = await import('../services/pdf.service.js');
      const pdfBuffer = await generateAttestationPassagePDF(data.values);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${data.fileName}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.send(pdfBuffer);
    } catch (error: any) {
      logger.error({ err: error }, 'Export attestation controle error');
      const message = error?.message || 'Erreur lors de la génération de l\'attestation de visite de contrôle';
      const status = message.includes('non trouvée') ? 404 : message.includes('uniquement') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * GET /api/interventions/:id/attestation-controle/body
   */
  async getAttestationControleBody(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { garantieMois, ville } = req.query;
      const result = await attestationService.getBodyConfig(id, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'controle',
      });
      res.json(result);
    } catch (error: any) {
      logger.error({ err: error }, 'Get attestation controle body error');
      const message = error?.message || 'Erreur lors du chargement du message d’attestation de visite de contrôle';
      const status = message.includes('non trouvée') ? 404 : message.includes('uniquement') || message.includes('contrat') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * PUT /api/interventions/:id/attestation-controle/body
   */
  async updateAttestationControleBody(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { bodyText, garantieMois, ville } = req.body;

      if (!bodyText || typeof bodyText !== 'string') {
        return res.status(400).json({ error: 'Le corps du message est requis' });
      }

      const result = await attestationService.saveBodyTemplate(id, bodyText, {
        garantieMois: garantieMois ? Number(garantieMois) : undefined,
        ville: typeof ville === 'string' ? ville : undefined,
        kind: 'controle',
      });
      res.json(result);
    } catch (error: any) {
      logger.error({ err: error }, 'Update attestation controle body error');
      const message = error?.message || 'Erreur lors de la sauvegarde du message d’attestation de visite de contrôle';
      const status = message.includes('non trouvée') ? 404 : message.includes('contrat') ? 400 : 500;
      res.status(status).json({ error: message });
    }
  },

  /**
   * GET /api/interventions/last-notes/:clientId
   * Récupère les notes terrain de la dernière intervention réalisée pour un client
   * @query siteId - Optionnel, pour filtrer par site
   */
  async getLastNotes(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { clientId } = req.params;
      const { siteId } = req.query;

      const where: any = {
        clientId,
        statut: 'REALISEE',
        notesTerrain: { not: null },
        dateRealisee: { not: null },
      };

      if (siteId) {
        where.siteId = siteId as string;
      }

      const lastIntervention = await prisma.intervention.findFirst({
        where,
        orderBy: { dateRealisee: 'desc' },
        select: {
          id: true,
          type: true,
          dateRealisee: true,
          notesTerrain: true,
          site: {
            select: { id: true, nom: true },
          },
        },
      });

      if (lastIntervention && lastIntervention.notesTerrain?.trim()) {
        res.json({
          previousIntervention: {
            id: lastIntervention.id,
            type: lastIntervention.type,
            dateRealisee: lastIntervention.dateRealisee,
            notesTerrain: lastIntervention.notesTerrain,
            site: lastIntervention.site,
          },
        });
      } else {
        res.json({ previousIntervention: null });
      }
    } catch (error) {
      logger.error({ err: error }, 'Get last notes error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },
};

export default interventionController;
