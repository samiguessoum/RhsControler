/**
 * Rapport écrit d'opération (Word + PDF), sur le modèle utilisé par le bureau :
 * logo en en-tête, « Alger, le … », destinataire, OBJET, introduction, produits utilisés,
 * rubriques numérotées (1. Dératisation, 2. Désinsectisation…) avec sous-rubriques, listes,
 * tableaux et conclusions, et le siège social en pied de page.
 *
 * Le contenu est stocké en JSON (FieldReport.contenuJson) pour pouvoir être modifié ensuite,
 * puis rendu à l'identique en .docx (modifiable dans Word) et en .pdf (envoi au client).
 */
import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, Packer, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import { prisma } from '../config/database.js';
import { AppError } from '../lib/errors.js';
import { cheminLogoEntreprise } from '../utils/logo.js';
import { compareNumeros, comparateurDispositifs } from '../utils/natural-sort.js';
import { analyserFiche } from './analyse-tendances.service.js';
import logger from '../lib/logger.js';

// ─── Contenu ─────────────────────────────────────────────────────────────────

/** « piège mécanique » → « pièges mécaniques », « boîte à colle » → « boîtes à colle ». */
const pluriel = (libelle: string) => {
  const mots = libelle.split(' ');
  const de = mots.findIndex((m) => ['à', 'de', "d'", 'du', 'des', '('].includes(m) || m.startsWith('(') || m.startsWith("d'"));
  const fin = de === -1 ? mots.length : de;
  return mots.map((m, k) => (k < fin && !/[sxz]$/.test(m) ? `${m}s` : m)).join(' ');
};

export type BlocRapport =
  | { type: 'titre'; texte: string }          // 1. Dératisation :
  | { type: 'sousTitre'; texte: string }      // ➢ Pièges mécaniques :
  | { type: 'texte'; texte: string }
  | { type: 'liste'; items: string[] }
  | { type: 'tableau'; titre?: string; colonnes: string[]; lignes: string[][] }
  | { type: 'conclusion'; texte: string; items?: string[] };

export interface ProduitRapport { nom: string; lot: string; fabrication: string; peremption: string }

export interface ContenuRapport {
  lieuDate: string;
  destinataire: string;
  objet: string;
  introduction: string;
  produits: ProduitRapport[];
  blocs: BlocRapport[];
}

const txt = (v: unknown, max = 5000) => String(v ?? '').slice(0, max);

/** Nettoie le contenu reçu du navigateur (types, longueurs). */
export function normaliserContenu(brut: any): ContenuRapport {
  if (!brut || typeof brut !== 'object') throw new AppError(400, 'Contenu du rapport manquant');
  const blocs: BlocRapport[] = (Array.isArray(brut.blocs) ? brut.blocs : []).slice(0, 300).map((b: any): BlocRapport | null => {
    switch (b?.type) {
      case 'titre': case 'sousTitre': case 'texte':
        return { type: b.type, texte: txt(b.texte) };
      case 'liste':
        return { type: 'liste', items: (Array.isArray(b.items) ? b.items : []).slice(0, 200).map((i: any) => txt(i, 1000)) };
      case 'conclusion':
        return { type: 'conclusion', texte: txt(b.texte), items: (Array.isArray(b.items) ? b.items : []).slice(0, 200).map((i: any) => txt(i, 1000)) };
      case 'tableau': {
        const colonnes = (Array.isArray(b.colonnes) ? b.colonnes : []).slice(0, 12).map((c: any) => txt(c, 200));
        const lignes = (Array.isArray(b.lignes) ? b.lignes : []).slice(0, 500)
          .map((l: any) => colonnes.map((_: string, i: number) => txt(Array.isArray(l) ? l[i] : '', 500)));
        return colonnes.length ? { type: 'tableau', titre: txt(b.titre, 300), colonnes, lignes } : null;
      }
      default: return null;
    }
  }).filter(Boolean) as BlocRapport[];
  return {
    lieuDate: txt(brut.lieuDate, 200),
    destinataire: txt(brut.destinataire, 1000),
    objet: txt(brut.objet, 1000),
    introduction: txt(brut.introduction),
    produits: (Array.isArray(brut.produits) ? brut.produits : []).slice(0, 50).map((p: any) => ({
      nom: txt(p?.nom, 200), lot: txt(p?.lot, 100), fabrication: txt(p?.fabrication, 50), peremption: txt(p?.peremption, 50),
    })).filter((p: ProduitRapport) => p.nom.trim()),
    blocs,
  };
}

/** Titre court du rapport (liste des rapports, nom du document). */
export function titreRapport(c: ContenuRapport, siteNom: string): string {
  const objet = c.objet.trim().replace(/\.$/, '');
  return (objet || `Rapport — ${siteNom}`).slice(0, 250);
}

// ─── Brouillon à partir d'une fiche terrain ──────────────────────────────────

const fmt = (d?: Date | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '');
const fmtMoisAnnee = (d?: Date | null) =>
  d ? `${String(new Date(d).getUTCMonth() + 1).padStart(2, '0')}/${new Date(d).getUTCFullYear()}` : '';
const joindre = (l: string[]) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);

/**
 * Prépare un rapport complet à partir d'une fiche terrain (la dernière validée du site par défaut).
 * Tout reste modifiable ensuite dans l'éditeur.
 */
export async function brouillonRapport(siteId: string, fieldInterventionId?: string): Promise<{ contenu: ContenuRapport; fieldInterventionId: string | null }> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, include: { client: { select: { nomEntreprise: true } } } });
  if (!site) throw new AppError(404, 'Site introuvable');
  const settings = await prisma.companySettings.findFirst({ select: { nomEntreprise: true, villeDocuments: true } });
  const societe = (settings?.nomEntreprise || 'Rayan Hygiène Services').replace(/^SARL\s+/i, '').toUpperCase();
  // « Alger, le … » : ville des documents (Paramètres → Entreprise), pas la commune du siège
  const ville = settings?.villeDocuments?.trim() || 'Alger';

  const fi = await prisma.fieldIntervention.findFirst({
    where: fieldInterventionId ? { id: fieldInterventionId, siteId } : { siteId, statut: { in: ['VALIDATED', 'SUBMITTED', 'IN_PROGRESS'] } },
    orderBy: fieldInterventionId ? undefined : { dateIntervention: 'desc' },
    include: {
      controls: { include: { device: { include: { zone: true } }, insectCounts: true } },
      simpleChecks: true,
      products: true,
    },
  });

  // Ce que le bureau a déjà écrit pour ce site (destinataire, dates des lots) : repris d'un rapport à l'autre
  const precedents = await prisma.fieldReport.findMany({
    where: { siteId, docxPath: { not: null } },
    orderBy: { generatedAt: 'desc' },
    take: 5,
    select: { contenuJson: true },
  });
  const contenuPrecedent = (precedents.find((r) => r.contenuJson)?.contenuJson ?? null) as unknown as ContenuRapport | null;

  const nomSite = [site.client?.nomEntreprise, site.nom].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toUpperCase();
  const dateFi = fi?.dateIntervention ?? new Date();
  const lieuDate = `${ville}, le ${fmt(new Date())}`;
  const destinataire = contenuPrecedent?.destinataire
    || `A MONSIEUR LE RESPONSABLE HYGIENE SECURITE ENVIRONNEMENT\n${nomSite}`;

  const types = await prisma.deviceTypeConfig.findMany();
  const typeMap = new Map(types.map((t) => [t.code, t]));

  // Produits utilisés : ceux de la fiche ; dates reprises de la fiche, sinon du dernier rapport (même produit et même lot)
  const produits: ProduitRapport[] = (fi?.products ?? []).map((p) => {
    const ancien = contenuPrecedent?.produits?.find((a) => a.nom.trim().toLowerCase() === p.nom.trim().toLowerCase() && (a.lot || '') === (p.lot || ''));
    return {
      nom: p.nom.trim().toUpperCase(),
      lot: p.lot || '',
      fabrication: p.dateFabrication ? fmtMoisAnnee(p.dateFabrication) : ancien?.fabrication || '',
      peremption: p.datePeremption ? fmtMoisAnnee(p.datePeremption) : ancien?.peremption || '',
    };
  });

  const blocs: BlocRapport[] = [];
  const operations: string[] = [];
  const controls = (fi?.controls ?? []).filter((c) => c.device);
  const parMode = (modes: string[]) => controls.filter((c) => modes.includes(typeMap.get(c.device.type)?.mode ?? ''));
  const check = (cat: string, sub = '') => fi?.simpleChecks.find((s) => s.category === cat && (s.subType ?? '') === sub);

  // Liste « Zone : Piège N° 01-02-03 » par zone, numéros dans l'ordre
  const listeParZone = (liste: typeof controls, nomCourt: string, numerote: boolean) => {
    const zones = new Map<string, string[]>();
    for (const c of liste) {
      const z = c.device.zone?.nom?.trim() || 'Site';
      zones.set(z, [...(zones.get(z) ?? []), c.device.displayNumber]);
    }
    return [...zones.entries()].sort((a, b) => compareNumeros(a[0], b[0])).map(([z, nums]) =>
      numerote ? `${z} : ${nomCourt} N° ${[...new Set(nums)].sort(compareNumeros).join('-')}.` : z);
  };

  // 1. DÉRATISATION — pièges et boîtes
  const rongeurs = parMode(['PIEGE', 'APPATAGE']);
  if (rongeurs.length) {
    operations.push('dératisation');
    blocs.push({ type: 'titre', texte: 'Dératisation' });
    blocs.push({ type: 'texte', texte: 'Cette opération est réalisée dans les endroits comme suit :' });
    const typesPresents = [...new Set(rongeurs.map((c) => c.device.type))]
      .sort((a, b) => (typeMap.get(a)?.ordre ?? 0) - (typeMap.get(b)?.ordre ?? 0));
    for (const t of typesPresents) {
      const cfg = typeMap.get(t);
      const liste = rongeurs.filter((c) => c.device.type === t);
      const appatage = cfg?.mode === 'APPATAGE';
      const nomCourt = (cfg?.designationExcel || (appatage ? 'boîte' : 'piège')).toLowerCase();
      blocs.push({ type: 'sousTitre', texte: cfg?.label || t });
      blocs.push({ type: 'liste', items: listeParZone(liste, nomCourt, cfg?.numerote !== false) });
      blocs.push({
        type: 'texte',
        texte: appatage
          ? "L'équipe a retiré les anciens appâts pour les contrôler puis les remplacer par des nouveaux. Les résultats du contrôle sont indiqués sur le fichier Excel en annexe."
          : `L'équipe a procédé au contrôle des ${pluriel((cfg?.label || 'pièges').toLowerCase())}, les résultats sont indiqués sur le fichier Excel en annexe.`,
      });
    }
    const anomalies = rongeurs.filter((c) => (c.statusCode && c.statusCode !== 'RAS') || c.observation?.trim())
      .sort((a, b) => compareNumeros(a.device.zone?.nom, b.device.zone?.nom) || compareNumeros(a.device.displayNumber, b.device.displayNumber));
    if (anomalies.length) {
      blocs.push({
        type: 'tableau',
        titre: 'Anomalies relevées',
        colonnes: ['Zone', 'Dispositif', 'État', 'Observation'],
        lignes: anomalies.map((c) => [
          c.device.zone?.nom || '',
          `${typeMap.get(c.device.type)?.label || c.device.type} N° ${c.device.displayNumber}`,
          c.statusCode || '',
          c.observation || '',
        ]),
      });
    }
    const observations = [...new Set(anomalies.map((c) => c.observation?.trim()).filter(Boolean) as string[])];
    blocs.push({
      type: 'conclusion',
      texte: observations.length ? "Lors de cette opération l'équipe a constaté ce qui suit :" : "Lors de cette opération, l'équipe n'a relevé aucune anomalie particulière.",
      items: observations,
    });
  }

  // 2. DÉSINSECTISATION — blattes (Goliath), fourmis (Tornado), désinfection (regards), insectes volants (FK)
  const sous: BlocRapport[] = [];
  let lettre = 0;
  const sousTitre = (t: string) => sous.push({ type: 'sousTitre', texte: `${String.fromCharCode(97 + lettre++)}. ${t}` });
  const goliath = controls.filter((c) => /goliath/i.test(c.device.type) || /goliath/i.test(typeMap.get(c.device.type)?.label ?? ''));
  const checkGoliath = check('GOLIATH');
  if (goliath.length || checkGoliath) {
    sousTitre('Lutte anti blatte');
    sous.push({ type: 'texte', texte: "La lutte anti blatte est réalisée en déposant des petites gouttes de 0.03g de l'insecticide GOLIATH GEL :" });
    const zones = [...new Set(goliath.map((c) => c.device.zone?.nom?.trim()).filter(Boolean) as string[])];
    if (zones.length) sous.push({ type: 'liste', items: zones });
    const pb = checkGoliath?.statut === 'PAS_OK' || goliath.some((c) => c.statusCode === 'PAS_OK');
    sous.push({
      type: 'conclusion',
      texte: pb
        ? `Présence de blattes constatée${checkGoliath?.commentaire ? ` : ${checkGoliath.commentaire}` : '.'}`
        : "Aucune infestation de blattes n'a été remarquée dans les endroits cités au-dessus.",
    });
  }
  const tornado = controls.filter((c) => /tornado/i.test(c.device.type) || /tornado/i.test(typeMap.get(c.device.type)?.label ?? ''));
  if (tornado.length) {
    sousTitre('Lutte anti fourmis');
    const zones = [...new Set(tornado.map((c) => c.device.zone?.nom?.trim()).filter(Boolean) as string[])];
    sous.push({ type: 'texte', texte: `L'opération lutte anti fourmis est effectuée en pulvérisant l'insecticide en solution TORNADO au niveau ${zones.length ? `de : ${joindre(zones)}` : 'du site'}.` });
    const pb = tornado.some((c) => c.statusCode === 'PAS_OK');
    sous.push({ type: 'conclusion', texte: pb ? 'Présence de fourmis constatée.' : "L'équipe n'a constaté aucune infestation de fourmis." });
  }
  const regards = check('REGARDS');
  if (regards) {
    operations.push('désinfection');
    sousTitre('Désinfection');
    sous.push({ type: 'texte', texte: "Cette opération est réalisée à l'intérieur des regards et des avaloirs en pulvérisant à forte pression l'insecticide en solution à l'aide d'un pulvérisateur à moteur." });
    if (regards.statut === 'PAS_OK' || regards.commentaire) {
      sous.push({ type: 'conclusion', texte: regards.commentaire || 'Anomalie constatée au niveau des regards.' });
    }
  }
  const fk = parMode(['COMPTAGE']);
  if (fk.length) {
    sous.push({ type: 'sousTitre', texte: 'Bilan des insectes volants' });
    sous.push({ type: 'texte', texte: "L'équipe a procédé au nettoyage des destructeurs d'insectes et au comptage des cadavres d'insectes, le résultat est indiqué ci-dessous et sur le fichier Excel en annexe." });
    const especes = ['Mouches', 'Moustiques', 'Abeilles', 'Papillons', 'Autres'];
    const parDispositifFK = comparateurDispositifs(fk, (c) => c.device);
    const lignes = [...fk].sort(parDispositifFK).map((c) => {
      const n = (e: string) => c.insectCounts.filter((i) => i.espece.toLowerCase().startsWith(e.toLowerCase().slice(0, 5))).reduce((s, i) => s + i.count, 0);
      const vals = especes.map(n);
      return [c.device.displayNumber, c.device.zone?.nom || '', ...vals.map(String), String(vals.reduce((s, v) => s + v, 0))];
    });
    const totaux = especes.map((_, i) => lignes.reduce((s, l) => s + Number(l[2 + i]), 0));
    lignes.push(['Total', '', ...totaux.map(String), String(totaux.reduce((s, v) => s + v, 0))]);
    sous.push({ type: 'tableau', colonnes: ['N°', 'Zone', ...especes, 'Total'], lignes });
  }
  if (sous.length) {
    if (goliath.length || tornado.length || fk.length || checkGoliath) operations.push('désinsectisation');
    blocs.push({ type: 'titre', texte: goliath.length || tornado.length || fk.length || checkGoliath ? 'Désinsectisation' : 'Désinfection' });
    blocs.push(...sous);
  }

  // Autres contrôles (anti-serpents, etc.)
  const autres = (fi?.simpleChecks ?? []).filter((s) => s.category === 'AUTRE' && (s.statut || s.commentaire));
  if (autres.length) {
    blocs.push({ type: 'titre', texte: 'Autres interventions' });
    blocs.push({
      type: 'liste',
      items: autres.map((s) => `${s.subType.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())} : ${s.statut === 'OK' ? 'RAS' : s.statut === 'PAS_OK' ? 'anomalie' : ''}${s.commentaire ? ` — ${s.commentaire}` : ''}`),
    });
  }

  // Analyse des tendances : comparaison automatique avec les visites précédentes (modifiable ensuite)
  if (fi) {
    try {
      const analyse = await analyserFiche(fi.id);
      if (analyse) blocs.push(...analyse.blocs);
    } catch (err) {
      logger.warn({ err }, 'Analyse des tendances indisponible');
    }
  }

  if (fi?.commentaire?.trim()) {
    blocs.push({ type: 'titre', texte: 'Observations' });
    blocs.push({ type: 'texte', texte: fi.commentaire.trim() });
  }

  const ops = joindre([...new Set(operations)]) || 'traitement';
  return {
    fieldInterventionId: fi?.id ?? null,
    contenu: {
      lieuDate,
      destinataire,
      objet: fi?.type === 'VISITE'
        ? `Rapport de la visite de contrôle (${ops}) effectuée au niveau du site ${nomSite} le ${fmt(dateFi)}.`
        : `Rapport de l'opération de ${ops} effectuée au niveau du site ${nomSite} le ${fmt(dateFi)}.`,
      introduction: fi?.type === 'VISITE'
        ? `En date du ${fmt(dateFi)}, l'équipe technique de ${societe} a effectué au niveau du site ${nomSite} une visite de contrôle (${ops}) dont voici le détail :`
        : `En date du ${fmt(dateFi)}, l'équipe technique de ${societe} a réalisé au niveau du site ${nomSite} les opérations de ${ops} dont voici le détail :`,
      produits,
      blocs,
    },
  };
}

// ─── Coordonnées pour le pied de page ────────────────────────────────────────

async function coordonnees() {
  const s = await prisma.companySettings.findFirst();
  const adresse = [s?.adresse, [s?.codePostal, s?.ville].filter(Boolean).join(' ')].filter(Boolean).join(' - ');
  const tel = [s?.telephone && `Tél./Fax : ${s.telephone}`, s?.email && `Email : ${s.email}`].filter(Boolean).join('   ');
  return { nom: s?.nomEntreprise || 'Rayan Hygiène Services', adresse, tel };
}

const produitLigne = (p: ProduitRapport) =>
  [p.nom, p.lot && `lot N° ${p.lot}`, p.fabrication && `date de fabrication : ${p.fabrication}`, p.peremption && `date de péremption : ${p.peremption}`]
    .filter(Boolean).join(' / ') + '.';

// ─── PDF ─────────────────────────────────────────────────────────────────────

export async function genererPdfRapport(c: ContenuRapport, filePath: string) {
  const logo = await cheminLogoEntreprise();
  const coord = await coordonnees();
  const M = 60;
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 120, bottom: 80, left: M, right: M }, bufferPages: true });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    const W = doc.page.width - 2 * M;
    const SERIF = 'Times-Roman';
    const SERIF_B = 'Times-Bold';
    const NOIR = '#111111';

    const enTete = () => {
      if (logo) {
        try { doc.image(logo, M, 28, { fit: [W, 70], align: 'center' }); } catch { /* logo illisible */ }
      } else {
        doc.font(SERIF_B).fontSize(22).fillColor('#0f766e').text(coord.nom, M, 45, { width: W, align: 'center' });
      }
      doc.fillColor(NOIR);
    };
    enTete();
    doc.on('pageAdded', () => { enTete(); doc.x = M; doc.y = 120; });

    const para = (t: string, opts: PDFKit.Mixins.TextOptions = {}, font = SERIF, size = 12) => {
      doc.font(font).fontSize(size).fillColor(NOIR).text(t, { width: W, align: 'justify', lineGap: 2, ...opts });
    };
    const espace = (n = 0.6) => doc.moveDown(n);

    // Date, destinataire, objet
    para(c.lieuDate, { align: 'right' });
    espace(1);
    para(c.destinataire, { align: 'center' }, SERIF_B);
    espace(1);
    if (c.objet) {
      doc.font(SERIF_B).fontSize(12).text('OBJET:', { continued: true, underline: true }).text(`\u00a0${c.objet}`, { underline: false, width: W, align: 'justify' });
      espace(0.8);
    }
    if (c.introduction) { para(c.introduction); espace(0.8); }

    if (c.produits.length) {
      para('Les produits utilisés sont :', { underline: true }, SERIF_B);
      espace(0.4);
      for (const p of c.produits) {
        doc.font(SERIF).fontSize(12).text(`-   ${produitLigne(p)}`, M + 20, doc.y, { width: W - 20, lineGap: 2 });
      }
      doc.x = M;
      espace(0.8);
    }

    let num = 0;
    const tableau = (b: Extract<BlocRapport, { type: 'tableau' }>) => {
      if (b.titre) { para(b.titre, {}, SERIF_B, 11); espace(0.2); }
      const n = b.colonnes.length;
      const larg = W / n;
      const ligne = (cells: string[], entete: boolean) => {
        doc.font(entete ? SERIF_B : SERIF).fontSize(10);
        const h = Math.max(18, ...cells.map((t) => doc.heightOfString(t || ' ', { width: larg - 8 }) + 8));
        if (doc.y + h > doc.page.height - 80) doc.addPage();
        const y = doc.y;
        cells.forEach((t, i) => {
          const x = M + i * larg;
          if (entete) doc.rect(x, y, larg, h).fillAndStroke('#e8eef7', '#555555');
          else doc.rect(x, y, larg, h).stroke('#555555');
          doc.fillColor(NOIR).text(t || '', x + 4, y + 4, { width: larg - 8, align: entete ? 'center' : 'left' });
        });
        doc.x = M; doc.y = y + h;
      };
      doc.lineWidth(0.6);
      ligne(b.colonnes, true);
      for (const l of b.lignes) ligne(l, false);
      espace(0.8);
    };

    for (const b of c.blocs) {
      if (doc.y > doc.page.height - 130 && (b.type === 'titre' || b.type === 'sousTitre')) doc.addPage();
      switch (b.type) {
        case 'titre':
          num++;
          espace(0.4);
          doc.font(SERIF_B).fontSize(12).text(`${num}.  `, M + 15, doc.y, { continued: true }).text(`${b.texte.replace(/\s*:\s*$/, '')} :`, { underline: true });
          doc.x = M;
          espace(0.6);
          break;
        case 'sousTitre': {
          espace(0.3);
          const y = doc.y + 4;
          // Petite flèche (le caractère ➢ n'existe pas dans les polices PDF standard)
          doc.save().moveTo(M + 40, y).lineTo(M + 47, y + 4).lineTo(M + 40, y + 8).closePath().fill(NOIR).restore();
          doc.font(SERIF_B).fontSize(12).text(`${b.texte.replace(/\s*:\s*$/, '')}`, M + 55, doc.y, { underline: true, continued: true }).text(' :', { underline: false });
          doc.x = M;
          espace(0.5);
          break;
        }
        case 'texte':
          para(b.texte);
          espace(0.5);
          break;
        case 'liste':
          for (const it of b.items.filter((i) => i.trim())) {
            const [avant, ...apres] = it.split(' : ');
            const y = doc.y;
            doc.circle(M + 25, y + 6, 2).fill(NOIR);
            if (apres.length) {
              doc.font(SERIF_B).fontSize(12).text(`${avant} :`, M + 35, y, { width: W - 35, continued: true }).font(SERIF).text(` ${apres.join(' : ')}`);
            } else {
              doc.font(SERIF).fontSize(12).text(it, M + 35, y, { width: W - 35 });
            }
          }
          doc.x = M;
          espace(0.6);
          break;
        case 'conclusion':
          para('Conclusion :', { underline: true }, SERIF_B);
          if (b.texte) para(b.texte);
          for (const it of (b.items ?? []).filter((i) => i.trim())) {
            doc.font(SERIF).fontSize(12).text(`-   ${it}`, M + 20, doc.y, { width: W - 20, align: 'justify' });
          }
          doc.x = M;
          espace(0.8);
          break;
        case 'tableau':
          tableau(b);
          break;
      }
    }

    // Pied de page sur chaque page : siège social et téléphone
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const y = doc.page.height - 58;
      doc.save().moveTo(M, y - 6).lineTo(doc.page.width - M, y - 6).lineWidth(0.5).stroke('#333333').restore();
      doc.font(SERIF).fontSize(9).fillColor('#222222');
      doc.text(`Siège Social : ${coord.adresse}`, M, y, { width: W * 0.6, lineBreak: true, height: 30 });
      doc.text(coord.tel, M + W * 0.6, y, { width: W * 0.4, align: 'right', height: 30 });
      doc.text(`${i + 1} / ${range.count}`, M, y + 22, { width: W, align: 'center', height: 12 });
    }
    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

// ─── Word (.docx) ────────────────────────────────────────────────────────────

export async function genererDocxRapport(c: ContenuRapport, filePath: string) {
  const logo = await cheminLogoEntreprise();
  const coord = await coordonnees();
  const FONT = 'Times New Roman';
  const run = (text: string, o: { bold?: boolean; underline?: boolean; size?: number } = {}) =>
    new TextRun({ text, font: FONT, size: o.size ?? 24, bold: o.bold, underline: o.underline ? {} : undefined });
  const p = (children: TextRun[], o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; indent?: number; after?: number; keepNext?: boolean } = {}) =>
    new Paragraph({
      children, alignment: o.align ?? AlignmentType.JUSTIFIED, indent: o.indent ? { left: o.indent } : undefined,
      spacing: { after: o.after ?? 120 }, keepNext: o.keepNext,
    });

  const corps: (Paragraph | Table)[] = [];
  corps.push(p([run(c.lieuDate)], { align: AlignmentType.RIGHT, after: 240 }));
  for (const l of c.destinataire.split('\n')) corps.push(p([run(l, { bold: true })], { align: AlignmentType.CENTER, after: 0 }));
  corps.push(p([], { after: 240 }));
  if (c.objet) corps.push(p([run('OBJET:', { bold: true, underline: true }), run(` ${c.objet}`, { bold: true })], { after: 240 }));
  if (c.introduction) corps.push(p([run(c.introduction)], { after: 240 }));
  if (c.produits.length) {
    corps.push(p([run('Les produits utilisés sont :', { bold: true, underline: true })]));
    for (const pr of c.produits) corps.push(p([run(`-   ${produitLigne(pr)}`)], { indent: 400, align: AlignmentType.LEFT }));
    corps.push(p([], { after: 120 }));
  }

  const bord = { style: BorderStyle.SINGLE, size: 4, color: '555555' };
  let num = 0;
  for (const b of c.blocs) {
    switch (b.type) {
      case 'titre':
        num++;
        corps.push(p([run(`${num}.  `, { bold: true }), run(`${b.texte.replace(/\s*:\s*$/, '')} :`, { bold: true, underline: true })], { indent: 300, after: 160, keepNext: true }));
        break;
      case 'sousTitre':
        corps.push(p([run('➢  ', { bold: true }), run(b.texte.replace(/\s*:\s*$/, ''), { bold: true, underline: true }), run(' :', { bold: true })], { indent: 900, after: 140, keepNext: true }));
        break;
      case 'texte':
        for (const l of b.texte.split('\n')) corps.push(p([run(l)]));
        break;
      case 'liste':
        for (const it of b.items.filter((i) => i.trim())) {
          const [avant, ...apres] = it.split(' : ');
          corps.push(new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60 },
            children: apres.length ? [run(`${avant} :`, { bold: true }), run(` ${apres.join(' : ')}`)] : [run(it)],
          }));
        }
        corps.push(p([], { after: 60 }));
        break;
      case 'conclusion':
        corps.push(p([run('Conclusion :', { bold: true, underline: true })], { keepNext: true }));
        if (b.texte) corps.push(p([run(b.texte)]));
        for (const it of (b.items ?? []).filter((i) => i.trim())) corps.push(p([run(`-   ${it}`)], { indent: 400 }));
        corps.push(p([], { after: 120 }));
        break;
      case 'tableau': {
        if (b.titre) corps.push(p([run(b.titre, { bold: true, size: 22 })]));
        const cell = (t: string, entete: boolean) => new TableCell({
          children: [new Paragraph({ children: [run(t, { bold: entete, size: 20 })], alignment: entete ? AlignmentType.CENTER : AlignmentType.LEFT })],
          shading: entete ? { type: ShadingType.CLEAR, fill: 'E8EEF7', color: 'auto' } : undefined,
          borders: { top: bord, bottom: bord, left: bord, right: bord },
          margins: { top: 60, bottom: 60, left: 80, right: 80 },
        });
        corps.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: b.colonnes.map((t) => cell(t, true)) }),
            ...b.lignes.map((l) => new TableRow({ children: l.map((t) => cell(t, false)) })),
          ],
        }));
        corps.push(p([], { after: 200 }));
        break;
      }
    }
  }

  const headerChildren: Paragraph[] = [];
  if (logo && /\.(png|jpe?g|gif)$/i.test(logo)) {
    const ext = path.extname(logo).slice(1).toLowerCase();
    headerChildren.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({ data: fs.readFileSync(logo), transformation: { width: 420, height: 80 }, type: (ext === 'jpeg' ? 'jpg' : ext) as 'png' | 'jpg' | 'gif' })],
    }));
  } else {
    headerChildren.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [run(coord.nom, { bold: true, size: 40 })] }));
  }

  const document = new Document({
    styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    sections: [{
      properties: { page: { margin: { top: 1800, bottom: 1200, left: 1200, right: 1200 } } },
      headers: { default: new Header({ children: headerChildren }) },
      footers: {
        default: new Footer({
          children: [new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: '333333' },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            rows: [new TableRow({
              children: [
                new TableCell({ children: [new Paragraph({ children: [run(`Siège Social : ${coord.adresse}`, { size: 18 })] })] }),
                new TableCell({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(coord.tel, { size: 18 })] })] }),
              ],
            })],
          })],
        }),
      },
      children: corps,
    }],
  });
  fs.writeFileSync(filePath, await Packer.toBuffer(document));
}

// ─── Enregistrement (Word + PDF, fiche du rapport, documents du site) ───────

export async function enregistrerRapport(siteId: string, brut: unknown, userId: string, reportId?: string, fieldInterventionId?: string | null) {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, nom: true } });
  if (!site) throw new AppError(404, 'Site introuvable');
  const contenu = normaliserContenu(brut);
  if (!contenu.blocs.length && !contenu.introduction.trim()) throw new AppError(400, 'Le rapport est vide');

  const dossier = path.join(process.cwd(), 'uploads', 'field-reports', siteId);
  fs.mkdirSync(dossier, { recursive: true });
  const base = `rapport-ecrit-${Date.now()}`;
  const pdfRel = `uploads/field-reports/${siteId}/${base}.pdf`;
  const docxRel = `uploads/field-reports/${siteId}/${base}.docx`;
  await genererPdfRapport(contenu, path.join(process.cwd(), pdfRel));
  await genererDocxRapport(contenu, path.join(process.cwd(), docxRel));

  const titre = titreRapport(contenu, site.nom);
  const annee = new Date().getFullYear();
  const include = {
    generatedBy: { select: { id: true, prenom: true, nom: true } },
    misAJourPar: { select: { id: true, prenom: true, nom: true } },
  };

  if (reportId) {
    const existant = await prisma.fieldReport.findUnique({ where: { id: reportId } });
    if (!existant || existant.siteId !== siteId) throw new AppError(404, 'Rapport introuvable');
    const report = await prisma.fieldReport.update({
      where: { id: reportId },
      data: { titre, contenuJson: contenu as any, pdfPath: pdfRel, docxPath: docxRel, misAJourParId: userId, misAJourLe: new Date() },
      include,
    });
    for (const [ancien, nouveau, ext] of [[existant.pdfPath, pdfRel, 'pdf'], [existant.docxPath, docxRel, 'docx']] as const) {
      const doc = ancien ? await prisma.siteDocument.findFirst({ where: { siteId, path: ancien } }) : null;
      if (doc) await prisma.siteDocument.update({ where: { id: doc.id }, data: { titre, filename: `${base}.${ext}`, path: nouveau } });
      else await prisma.siteDocument.create({ data: { siteId, titre, type: 'rapport', filename: `${base}.${ext}`, path: nouveau, annee, uploadedById: userId } });
      if (ancien) { try { fs.unlinkSync(path.join(process.cwd(), ancien)); } catch { /* déjà absent */ } }
    }
    return report;
  }

  const report = await prisma.fieldReport.create({
    data: {
      siteId, fieldInterventionId: fieldInterventionId || null, version: 1, statut: 'FINAL', titre,
      contenuJson: contenu as any, pdfPath: pdfRel, docxPath: docxRel, generatedById: userId,
    },
    include,
  });
  await prisma.siteDocument.createMany({
    data: [
      { siteId, titre, type: 'rapport', filename: `${base}.pdf`, path: pdfRel, annee, uploadedById: userId },
      { siteId, titre, type: 'rapport', filename: `${base}.docx`, path: docxRel, annee, uploadedById: userId },
    ],
  });
  return report;
}
