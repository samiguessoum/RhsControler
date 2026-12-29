import { Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { prisma } from '../config/database.js';
import { AuthRequest } from '../middleware/auth.middleware.js';
import { AppError } from '../lib/errors.js';
import { createAuditLog } from './audit.controller.js';
import { CODES_DOCUMENT_EMPLOYE, CODES_ESSENTIELS, TYPES_DOCUMENT_EMPLOYE } from '../constants/documents-employe.js';

/** Dossier racine des documents RH — jamais exposé en statique : téléchargement via l'API uniquement. */
export const DOSSIER_EMPLOYES = path.join(process.cwd(), 'uploads', 'employes');

const labelType = (code: string) => TYPES_DOCUMENT_EMPLOYE.find((t) => t.code === code)?.label ?? code;

const dateOuNull = (v: unknown) => {
  if (typeof v !== 'string' || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const cheminAbsolu = (relatif: string) => {
  const abs = path.resolve(DOSSIER_EMPLOYES, relatif);
  // Sécurité : le fichier doit rester sous uploads/employes
  if (!abs.startsWith(path.resolve(DOSSIER_EMPLOYES) + path.sep)) throw new AppError(400, 'Chemin de fichier invalide');
  return abs;
};

const supprimerFichier = (relatif: string) => {
  try { fs.unlinkSync(cheminAbsolu(relatif)); } catch { /* fichier déjà absent */ }
};

export default {
  // GET /api/rh/dossiers — vue d'ensemble : nombre de documents et pièces essentielles manquantes par employé
  async resume(_req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const [employes, groupes] = await Promise.all([
        prisma.employe.findMany({
          select: { id: true, prenom: true, nom: true, dateEntree: true, postes: { select: { nom: true } }, user: { select: { actif: true } } },
          orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
        }),
        prisma.employeDocument.groupBy({ by: ['employeId', 'type'], _count: { _all: true } }),
      ]);
      const parEmploye = new Map<string, Map<string, number>>();
      for (const g of groupes) {
        if (!parEmploye.has(g.employeId)) parEmploye.set(g.employeId, new Map());
        parEmploye.get(g.employeId)!.set(g.type, g._count._all);
      }
      const maintenant = new Date();
      const expires = await prisma.employeDocument.groupBy({
        by: ['employeId'],
        where: { dateExpiration: { lt: maintenant } },
        _count: { _all: true },
      });
      const expiresMap = new Map(expires.map((e) => [e.employeId, e._count._all]));

      res.json({
        employes: employes.map((e) => {
          const types = parEmploye.get(e.id) ?? new Map<string, number>();
          let total = 0;
          types.forEach((n) => { total += n; });
          return {
            id: e.id,
            prenom: e.prenom,
            nom: e.nom,
            dateEntree: e.dateEntree,
            postes: e.postes.map((p) => p.nom),
            actif: e.user ? e.user.actif : true,
            nbDocuments: total,
            manquants: CODES_ESSENTIELS.filter((c) => !types.has(c)).map(labelType),
            expires: expiresMap.get(e.id) ?? 0,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/employes/:id/documents
  async list(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const documents = await prisma.employeDocument.findMany({
        where: { employeId: req.params.id },
        include: { uploadedBy: { select: { nom: true, prenom: true } } },
        orderBy: [{ dateDocument: 'desc' }, { createdAt: 'desc' }],
      });
      res.json({ documents });
    } catch (err) {
      next(err);
    }
  },

  // POST /api/employes/:id/documents (multipart : fichier + type, titre, dateDocument, dateExpiration, commentaire)
  async create(req: AuthRequest, res: Response, next: NextFunction) {
    const fichier = (req as any).file as Express.Multer.File | undefined;
    try {
      const employeId = req.params.id;
      if (!fichier) throw new AppError(400, 'Aucun fichier reçu');
      const employe = await prisma.employe.findUnique({ where: { id: employeId }, select: { id: true } });
      if (!employe) throw new AppError(404, 'Employé introuvable');

      const type = String(req.body.type ?? '');
      if (!CODES_DOCUMENT_EMPLOYE.includes(type)) throw new AppError(400, 'Type de document inconnu');
      const titre = String(req.body.titre ?? '').trim().slice(0, 200) || labelType(type);

      const doc = await prisma.employeDocument.create({
        data: {
          employeId,
          type,
          titre,
          // multer encode le nom en latin1 : on le remet en UTF-8 pour garder les accents
          filename: Buffer.from(fichier.originalname, 'latin1').toString('utf8').slice(0, 250),
          path: path.relative(DOSSIER_EMPLOYES, fichier.path),
          size: fichier.size,
          mimeType: fichier.mimetype,
          dateDocument: dateOuNull(req.body.dateDocument),
          dateExpiration: dateOuNull(req.body.dateExpiration),
          commentaire: typeof req.body.commentaire === 'string' && req.body.commentaire.trim() ? req.body.commentaire.trim().slice(0, 2000) : null,
          uploadedById: req.user!.id,
        },
        include: { uploadedBy: { select: { nom: true, prenom: true } } },
      });
      await createAuditLog(req.user!.id, 'CREATE', 'EmployeDocument', doc.id, { after: { employeId, type, titre } });
      res.status(201).json({ document: doc });
    } catch (err) {
      if (fichier?.path) { try { fs.unlinkSync(fichier.path); } catch { /* rien */ } }
      next(err);
    }
  },

  // PUT /api/employe-documents/:id — modifier les informations (pas le fichier)
  async update(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const avant = await prisma.employeDocument.findUnique({ where: { id: req.params.id } });
      if (!avant) throw new AppError(404, 'Document introuvable');
      const data: any = {};
      if (req.body.type !== undefined) {
        if (!CODES_DOCUMENT_EMPLOYE.includes(String(req.body.type))) throw new AppError(400, 'Type de document inconnu');
        data.type = String(req.body.type);
      }
      if (req.body.titre !== undefined) data.titre = String(req.body.titre).trim().slice(0, 200) || labelType(data.type ?? avant.type);
      if (req.body.dateDocument !== undefined) data.dateDocument = dateOuNull(req.body.dateDocument);
      if (req.body.dateExpiration !== undefined) data.dateExpiration = dateOuNull(req.body.dateExpiration);
      if (req.body.commentaire !== undefined) data.commentaire = String(req.body.commentaire ?? '').trim().slice(0, 2000) || null;
      const doc = await prisma.employeDocument.update({
        where: { id: avant.id },
        data,
        include: { uploadedBy: { select: { nom: true, prenom: true } } },
      });
      await createAuditLog(req.user!.id, 'UPDATE', 'EmployeDocument', doc.id, { before: { type: avant.type, titre: avant.titre }, after: data });
      res.json({ document: doc });
    } catch (err) {
      next(err);
    }
  },

  // GET /api/employe-documents/:id/download
  async download(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const doc = await prisma.employeDocument.findUnique({ where: { id: req.params.id } });
      if (!doc) throw new AppError(404, 'Document introuvable');
      const abs = cheminAbsolu(doc.path);
      if (!fs.existsSync(abs)) throw new AppError(404, 'Fichier introuvable sur le serveur');
      if (doc.mimeType) res.setHeader('Content-Type', doc.mimeType);
      const inline = req.query.inline === '1' && /^(application\/pdf|image\/)/.test(doc.mimeType ?? '');
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(doc.filename)}`);
      res.setHeader('Cache-Control', 'private, no-store');
      fs.createReadStream(abs).pipe(res);
    } catch (err) {
      next(err);
    }
  },

  // DELETE /api/employe-documents/:id
  async remove(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const doc = await prisma.employeDocument.findUnique({ where: { id: req.params.id } });
      if (!doc) throw new AppError(404, 'Document introuvable');
      await prisma.employeDocument.delete({ where: { id: doc.id } });
      supprimerFichier(doc.path);
      await createAuditLog(req.user!.id, 'DELETE', 'EmployeDocument', doc.id, { before: { employeId: doc.employeId, type: doc.type, titre: doc.titre, filename: doc.filename } });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
};
