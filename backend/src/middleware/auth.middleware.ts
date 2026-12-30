import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { Role } from '@prisma/client';
import logger from '../lib/logger.js';


export interface AuthUser {
  id: string;
  email: string;
  nom: string;
  prenom: string;
  role: Role;
  employeId?: string | null;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

const _jwtRaw = process.env.JWT_SECRET;
if (!_jwtRaw || _jwtRaw === 'dev-secret-change-in-production') {
  throw new Error('FATAL: JWT_SECRET must be set to a strong, unique secret in environment variables');
}
const JWT_SECRET: string = _jwtRaw;

export function generateToken(user: AuthUser): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn }
  );
}

export function verifyToken(token: string): (AuthUser & { iat?: number }) | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthUser & { iat?: number };
  } catch {
    return null;
  }
}

/**
 * Garde-fous par rôle appliqués côté serveur (l'interface masque déjà ces menus, mais l'API
 * doit refuser elle-même) :
 * - équipes terrain (EQUIPE, SUPER_CHEF_EQUIPE) : pas d'accès aux ventes, achats, finance,
 *   messagerie et envoi d'e-mails ;
 * - LECTURE : consultation uniquement, aucune modification.
 */
const ROLES_TERRAIN: Role[] = ['EQUIPE', 'SUPER_CHEF_EQUIPE'];
const PREFIXES_INTERDITS_TERRAIN = [
  '/commerce/devis', '/commerce/factures', '/commerce/bons-livraison', '/commerce/pipeline', '/commerce/paiements',
  '/commandes-fournisseurs', '/factures-fournisseurs', '/charges', '/paiements-divers', '/facturation',
  '/email', '/messagerie/threads', '/messagerie/sync', '/prix-fournisseurs', '/prix-clients', '/tiers/stats',
  '/dashboard/stats-extended', '/audit',
];
const ECRITURES_PERMISES_LECTURE = ['/auth/', '/notifications'];

export function refusParRole(role: Role, method: string, url: string): string | null {
  const chemin = url.split('?')[0].replace(/^\/api(?=\/)/, '');
  if (ROLES_TERRAIN.includes(role) && PREFIXES_INTERDITS_TERRAIN.some((p) => chemin === p || chemin.startsWith(p + '/'))) {
    return 'Accès refusé pour votre rôle';
  }
  if (role === 'LECTURE' && method !== 'GET' && method !== 'HEAD' && !ECRITURES_PERMISES_LECTURE.some((p) => chemin.startsWith(p))) {
    return 'Compte en lecture seule : modification impossible';
  }
  return null;
}

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token d\'authentification manquant', timestamp: new Date().toISOString() });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);

    if (!decoded) {
      res.status(401).json({ error: 'Token invalide ou expiré', timestamp: new Date().toISOString() });
      return;
    }

    // Verify user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, nom: true, prenom: true, role: true, actif: true, employeId: true, passwordChangedAt: true }
    });

    if (!user || !user.actif) {
      res.status(401).json({ error: 'Utilisateur non trouvé ou désactivé', timestamp: new Date().toISOString() });
      return;
    }

    // Session ouverte avant le dernier changement de mot de passe (iat en secondes)
    if (user.passwordChangedAt && decoded.iat && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      res.status(401).json({ error: 'Mot de passe modifié, veuillez vous reconnecter', timestamp: new Date().toISOString() });
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      nom: user.nom,
      prenom: user.prenom,
      role: user.role,
      employeId: user.employeId,
    };

    const refus = refusParRole(user.role, req.method, req.originalUrl);
    if (refus) {
      res.status(403).json({ error: refus, timestamp: new Date().toISOString() });
      return;
    }

    next();
  } catch (error) {
    logger.error({ err: error }, 'Auth middleware error');
    res.status(500).json({ error: 'Erreur d\'authentification', timestamp: new Date().toISOString() });
  }
}

export default authMiddleware;
