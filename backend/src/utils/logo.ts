import fs from 'fs';
import path from 'path';
import { prisma } from '../config/database.js';

/**
 * Chemin du logo de l'entreprise (Paramètres → Entreprise), qu'il soit enregistré en chemin absolu
 * ou relatif au dossier du serveur ; à défaut, le logo-RHS.png livré avec l'application.
 */
export async function cheminLogoEntreprise(): Promise<string | null> {
  const settings = await prisma.companySettings.findFirst({ select: { logoPath: true } }).catch(() => null);
  const brut = settings?.logoPath || process.env.PDF_COMPANY_LOGO_PATH || process.env.COMPANY_LOGO_PATH || '';
  const candidats = [
    brut,
    brut ? path.join(process.cwd(), brut) : '',
    brut ? path.join(process.cwd(), brut.replace(/^\/+/, '')) : '',
    path.resolve(process.cwd(), 'logo-RHS.png'),
    path.resolve(process.cwd(), '../logo-RHS.png'),
  ].filter(Boolean);
  for (const c of candidats) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch { /* chemin invalide */ }
  }
  return null;
}
