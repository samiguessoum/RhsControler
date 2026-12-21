import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthRequest } from '../middleware/auth.middleware.js';
import { createAuditLog } from './audit.controller.js';
import { AppError } from '../lib/errors.js';
import { calculerDroitTimbre, MODES_SOUMIS_TIMBRE } from '../utils/droit-timbre.js';

/**
 * Encaissements de factures des années précédentes (factures faites hors du logiciel).
 * Une PRESTATION encaissée donne lieu à TVA le mois de l'encaissement → comptée dans la G50 de ce mois.
 * Un PRODUIT a déjà eu sa TVA déclarée à la facturation → compté seulement en trésorerie.
 */
const NATURES = ['PRESTATION', 'PRODUIT'];
const MODES = ['ESPECES', 'CHEQUE', 'VIREMENT', 'CARTE', 'EFFET'];
const arrondi = (n: number) => Math.round(n * 100) / 100;

function lireDonnees(body: any) {
  const referenceFacture = String(body?.referenceFacture ?? '').trim();
  if (!referenceFacture) throw new AppError(400, 'La référence de la facture est requise');
  const clientId = body?.clientId ? String(body.clientId) : null;
  const clientNom = String(body?.clientNom ?? '').trim() || null;
  if (!clientId && !clientNom) throw new AppError(400, 'Le client est requis');
  const dateEncaissement = body?.dateEncaissement ? new Date(body.dateEncaissement) : null;
  if (!dateEncaissement || isNaN(dateEncaissement.getTime())) throw new AppError(400, "La date d'encaissement est requise");
  const dateFacture = body?.dateFacture ? new Date(body.dateFacture) : null;
  if (dateFacture && isNaN(dateFacture.getTime())) throw new AppError(400, 'Date de facture invalide');
  const montantTTC = Number(body?.montantTTC);
  if (!(montantTTC > 0)) throw new AppError(400, 'Le montant encaissé doit être positif');
  const tauxTVA = body?.tauxTVA == null || body.tauxTVA === '' ? 19 : Number(body.tauxTVA);
  if (![0, 9, 19].includes(tauxTVA)) throw new AppError(400, 'Taux de TVA invalide (0, 9 ou 19 %)');
  const nature = NATURES.includes(body?.nature) ? body.nature : 'PRESTATION';
  const mode = MODES.includes(body?.mode) ? body.mode : null;
  // Montant TTC encaissé → part HT et TVA au taux de la facture
  const montantHT = arrondi(montantTTC / (1 + tauxTVA / 100));
  const montantTVA = arrondi(montantTTC - montantHT);
  const droitTimbre = mode && MODES_SOUMIS_TIMBRE.includes(mode) ? calculerDroitTimbre(montantTTC) : 0;
  return {
    referenceFacture, clientId, clientNom: clientId ? null : clientNom, dateEncaissement, dateFacture,
    montantTTC: arrondi(montantTTC), tauxTVA, montantHT, montantTVA, nature, mode, droitTimbre,
    notes: String(body?.notes ?? '').trim() || null,
  };
}

const inclure = { client: { select: { id: true, nomEntreprise: true } }, createdBy: { select: { id: true, prenom: true, nom: true } } };

export const encaissementAnterieurController = {
  // GET /api/facturation/encaissements-anterieurs?annee=2026
  async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const annee = parseInt(String(req.query.annee ?? ''), 10);
      const where = Number.isFinite(annee)
        ? { dateEncaissement: { gte: new Date(annee, 0, 1), lte: new Date(annee, 11, 31, 23, 59, 59) } }
        : {};
      const encaissements = await prisma.encaissementAnterieur.findMany({ where, include: inclure, orderBy: { dateEncaissement: 'desc' } });
      res.json({ encaissements });
    } catch (err) {
      next(err);
    }
  },

  async create(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const data = lireDonnees(req.body);
      const enc = await prisma.encaissementAnterieur.create({ data: { ...data, createdById: req.user!.id }, include: inclure });
      await createAuditLog(req.user!.id, 'CREATE', 'EncaissementAnterieur', enc.id, { after: enc });
      res.status(201).json({ encaissement: enc });
    } catch (err) {
      next(err);
    }
  },

  async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const before = await prisma.encaissementAnterieur.findUnique({ where: { id: req.params.id } });
      if (!before) throw new AppError(404, 'Encaissement introuvable');
      const data = lireDonnees(req.body);
      const enc = await prisma.encaissementAnterieur.update({ where: { id: req.params.id }, data, include: inclure });
      await createAuditLog(req.user!.id, 'UPDATE', 'EncaissementAnterieur', enc.id, { before, after: enc });
      res.json({ encaissement: enc });
    } catch (err) {
      next(err);
    }
  },

  async delete(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const before = await prisma.encaissementAnterieur.findUnique({ where: { id: req.params.id } });
      if (!before) throw new AppError(404, 'Encaissement introuvable');
      await prisma.encaissementAnterieur.delete({ where: { id: req.params.id } });
      await createAuditLog(req.user!.id, 'DELETE', 'EncaissementAnterieur', before.id, { before });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
};
