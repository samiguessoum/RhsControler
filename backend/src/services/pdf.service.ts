import PDFDocument from 'pdfkit';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import fs from 'node:fs';
import path from 'node:path';
import logger from '../lib/logger.js';
import { prisma } from '../config/database.js';
import { calculerDroitTimbre } from '../utils/droit-timbre.js';

// Types pour les documents
interface DocumentLigne {
  libelle: string;
  description?: string | null;
  quantite: number;
  unite?: string | null;
  prixUnitaireHT: number;
  tauxTVA: number;
  remisePct?: number | null;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  fichesTechniques?: { nom: string; url: string }[];
}

interface DocumentBase {
  ref: string;
  client: {
    nomEntreprise: string;
    code?: string | null;
    siegeNom?: string | null;
    siegeAdresse?: string | null;
    siegeVille?: string | null;
    siegePays?: string | null;
    siegeRC?: string | null;
    siegeNIF?: string | null;
    siegeAI?: string | null;
    siegeNIS?: string | null;
    siegeNIN?: string | null;
    siegeBP?: string | null;
  };
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  remiseGlobalPct?: number | null;
  remiseGlobalMontant?: number | null;
  devise?: string | null;
  notes?: string | null;
  conditions?: string | null;
  lignes: DocumentLigne[];
}

interface DevisDocument extends DocumentBase {
  dateDevis: Date;
  dateValidite?: Date | null;
  statut: string;
  typeDocument?: string | null;
  site?: {
    nom: string;
    ville?: string | null;
    adresse?: string | null;
  } | null;
}

interface CommandeDocument extends DocumentBase {
  dateCommande: Date;
  dateLivraisonSouhaitee?: Date | null;
  refBonCommandeClient?: string | null;
  statut: string;
  typeDocument?: string | null;
  site?: {
    nom: string;
    ville?: string | null;
    adresse?: string | null;
  } | null;
}

interface FactureDocument extends DocumentBase {
  dateFacture: Date;
  dateEcheance?: Date | null;
  statut: string;
  totalPaye: number;
  type?: string | null;
  typeDocument?: string | null;
  /** Lignes d'en-tête sous le site : convention, bon de commande, mention libre (vides = omises) */
  enTete?: { convention: string | null; bonCommande: string | null; mention: string | null };
  dateOperation?: Date | null;
  /** Avoir : facture d'origine, affichée sous le numéro */
  factureOrigine?: { ref: string } | null;
  /** Copie « DUPLICATA » (mention sous le titre) */
  duplicata?: boolean;
  site?: {
    nom: string;
    ville?: string | null;
    adresse?: string | null;
  } | null;
}

interface FournisseurInfo {
  nomEntreprise: string;
  code?: string | null;
  siegeAdresse?: string | null;
  siegeVille?: string | null;
  siegePays?: string | null;
  siegeRC?: string | null;
  siegeNIF?: string | null;
  siegeAI?: string | null;
  siegeNIS?: string | null;
  siegeNIN?: string | null;
  siegeTel?: string | null;
  siegeEmail?: string | null;
}

interface FactureFournisseurDocument {
  ref: string;
  fournisseur: FournisseurInfo;
  refFournisseur?: string | null;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  remiseGlobalPct?: number | null;
  remiseGlobalMontant?: number | null;
  devise?: string | null;
  notes?: string | null;
  conditions?: string | null;
  lignes: DocumentLigne[];
  dateFacture: Date;
  dateEcheance?: Date | null;
  dateReception?: Date | null;
  statut: string;
  totalPaye: number;
}

interface CommandeFournisseurDocument extends DocumentBase {
  fournisseur: FournisseurInfo;
  dateCommande: Date;
  dateLivraisonSouhaitee?: Date | null;
  statut: string;
}

interface AttestationPassageDocument {
  ville: string;
  dateReferenceFr: string;
  operationsLabel: string;
  clientNom: string;
  clientDisplayName: string;
  prestataireNom: string;
  garantieMois: number;
  garantieMoisLabel: string;
  garantieDureeLabel: string;
  garantieJours: number;
  garantieJoursLabel: string;
  dateProchaineOperationFr: string;
  bodyText: string;
  title: string;
  showSignatures: boolean;
  showGuaranteeSection: boolean;
  siteNom?: string | null;
  siteAdresse?: string | null;
}

// Configuration de l'entreprise (fallback si pas en DB)
const COMPANY_INFO_DEFAULT = {
  name: process.env.PDF_COMPANY_NAME || 'Rayan Hygiene Services',
  address: process.env.PDF_COMPANY_ADDRESS || '',
  city: process.env.PDF_COMPANY_CITY || '',
  pays: process.env.PDF_COMPANY_PAYS || 'Algérie',
  phone: process.env.PDF_COMPANY_PHONE || '',
  email: process.env.PDF_COMPANY_EMAIL || '',
  website: process.env.PDF_COMPANY_WEBSITE || '',
  nif: process.env.PDF_COMPANY_NIF || '',
  nis: process.env.PDF_COMPANY_NIS || '',
  rc: process.env.PDF_COMPANY_RC || '',
  ai: process.env.PDF_COMPANY_AI || '',
  nin: process.env.PDF_COMPANY_NIN || '',
  bp: process.env.PDF_COMPANY_BP || '',
  rib: process.env.PDF_COMPANY_RIB || '',
  compte: process.env.PDF_COMPANY_COMPTE || '',
  banque: process.env.PDF_COMPANY_BANQUE || '',
  capitalSocial: process.env.PDF_COMPANY_CAPITAL_SOCIAL || '',
  logoPath: process.env.PDF_COMPANY_LOGO_PATH || process.env.COMPANY_LOGO_PATH || '',
};

// Variable mutable pour stocker les infos entreprise (mise à jour depuis la DB)
let COMPANY_INFO = { ...COMPANY_INFO_DEFAULT };

// Fonction pour récupérer les paramètres de l'entreprise depuis la DB
export async function getCompanySettings() {
  try {
    const settings = await prisma.companySettings.findFirst();
    if (settings) {
      return {
        name: settings.nomEntreprise || COMPANY_INFO_DEFAULT.name,
        address: settings.adresse || COMPANY_INFO_DEFAULT.address,
        city: [settings.codePostal, settings.ville].filter(Boolean).join(' ') || COMPANY_INFO_DEFAULT.city,
        pays: settings.pays || COMPANY_INFO_DEFAULT.pays,
        phone: settings.telephone || COMPANY_INFO_DEFAULT.phone,
        email: settings.email || COMPANY_INFO_DEFAULT.email,
        website: settings.siteWeb || COMPANY_INFO_DEFAULT.website,
        nif: settings.nif || COMPANY_INFO_DEFAULT.nif,
        nis: settings.nis || COMPANY_INFO_DEFAULT.nis,
        rc: settings.rc || COMPANY_INFO_DEFAULT.rc,
        ai: settings.ai || COMPANY_INFO_DEFAULT.ai,
        nin: settings.nin || COMPANY_INFO_DEFAULT.nin,
        bp: settings.bp || COMPANY_INFO_DEFAULT.bp,
        rib: settings.rib || COMPANY_INFO_DEFAULT.rib,
        compte: settings.compteBancaire || COMPANY_INFO_DEFAULT.compte,
        logoPath: settings.logoPath || COMPANY_INFO_DEFAULT.logoPath,
        banque: settings.banque || '',
        capitalSocial: settings.capitalSocial || '',
      };
    }
    return COMPANY_INFO_DEFAULT;
  } catch (error) {
    logger.error({ err: error }, 'Erreur lors de la récupération des paramètres entreprise');
    return COMPANY_INFO_DEFAULT;
  }
}

// Fonction pour mettre à jour COMPANY_INFO avec les données de la DB
export async function refreshCompanyInfo() {
  const settings = await getCompanySettings();
  COMPANY_INFO = { ...settings };
  return COMPANY_INFO;
}

// Couleurs
const COLORS = {
  primary: '#1e40af',
  secondary: '#64748b',
  border: '#e2e8f0',
  headerBg: '#f8fafc',
  text: '#1e293b',
  lightText: '#64748b',
};

function resolveAttestationLogoPath(): string | null {
  const candidates = [
    COMPANY_INFO.logoPath,
    path.resolve(process.cwd(), 'logo-RHS.png'),
    path.resolve(process.cwd(), '../logo-RHS.png'),
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function parseSimpleRichText(input: string): Array<{ text: string; bold: boolean; underline: boolean }> {
  const segments: Array<{ text: string; bold: boolean; underline: boolean }> = [];
  let bold = false;
  let underline = false;
  let buffer = '';

  const pushBuffer = () => {
    if (!buffer) return;
    segments.push({ text: buffer, bold, underline });
    buffer = '';
  };

  for (let i = 0; i < input.length; i += 1) {
    const next2 = input.slice(i, i + 2);
    if (next2 === '**') {
      pushBuffer();
      bold = !bold;
      i += 1;
      continue;
    }
    if (next2 === '__') {
      pushBuffer();
      underline = !underline;
      i += 1;
      continue;
    }
    buffer += input[i];
  }
  pushBuffer();
  return segments;
}

function drawRichParagraph(
  doc: PDFKit.PDFDocument,
  text: string,
  xStart: number,
  yStart: number,
  maxWidth: number,
  fontSize: number
): number {
  const segments = parseSimpleRichText(text);
  const styledWords: Array<{ text: string; bold: boolean; underline: boolean }> = [];

  for (const seg of segments) {
    const words = seg.text.split(/\s+/).filter(Boolean);
    for (const word of words) {
      styledWords.push({ text: word, bold: seg.bold, underline: seg.underline });
    }
  }

  let x = xStart;
  let y = yStart;
  const lineHeight = fontSize + 5;
  const maxX = xStart + maxWidth;

  for (let i = 0; i < styledWords.length; i += 1) {
    const part = styledWords[i];
    const token = i < styledWords.length - 1 ? `${part.text} ` : part.text;
    doc.font(part.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
    const tokenWidth = doc.widthOfString(token);

    if (x + tokenWidth > maxX && x > xStart) {
      x = xStart;
      y += lineHeight;
    }

    doc.text(token, x, y, {
      lineBreak: false,
      underline: part.underline,
    });
    x += tokenWidth;
  }

  return y + lineHeight;
}

function formatDate(date: Date | null | undefined): string {
  if (!date) return '-';
  return format(new Date(date), 'dd/MM/yyyy', { locale: fr });
}

function formatCurrency(amount: number, devise?: string | null): string {
  const currency = devise || 'DZD';
  const formatted = new Intl.NumberFormat('fr-FR', {
    style: 'decimal',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  // Remplacer les espaces insécables (U+202F, U+00A0) par des espaces normaux pour PDFKit
  return formatted.replace(/[\u202F\u00A0]/g, ' ') + ' ' + currency;
}

// Format montant sans devise (pour devis où on indique déjà "Montants exprimés en Dinar Algérien")
function formatMontant(amount: number): string {
  const formatted = new Intl.NumberFormat('fr-FR', {
    style: 'decimal',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  // Remplacer les espaces insécables (U+202F, U+00A0) par des espaces normaux pour PDFKit
  return formatted.replace(/[\u202F\u00A0]/g, ' ');
}

function getStatusLabel(statut: string, type: 'devis' | 'commande' | 'facture' | 'commande_fournisseur' | 'facture_fournisseur'): string {
  const labels: Record<string, Record<string, string>> = {
    devis: {
      BROUILLON: 'Brouillon',
      VALIDE: 'Validé',
      SIGNE: 'Signé',
      REFUSE: 'Refusé',
      EXPIRE: 'Expiré',
      ANNULE: 'Annulé',
    },
    commande: {
      BROUILLON: 'Brouillon',
      VALIDEE: 'Validée',
      EN_PREPARATION: 'En préparation',
      EXPEDIEE: 'Expédiée',
      LIVREE: 'Livrée',
      ANNULEE: 'Annulée',
    },
    facture: {
      BROUILLON: 'Brouillon',
      VALIDEE: 'Validée',
      EN_RETARD: 'En retard',
      PARTIELLEMENT_PAYEE: 'Partiellement payée',
      PAYEE: 'Payée',
      ANNULEE: 'Annulée',
    },
    facture_fournisseur: {
      BROUILLON: 'Brouillon',
      VALIDEE: 'Validée',
      EN_RETARD: 'En retard',
      PARTIELLEMENT_PAYEE: 'Partiellement payée',
      PAYEE: 'Payée',
      ANNULEE: 'Annulée',
    },
    commande_fournisseur: {
      BROUILLON: 'Brouillon',
      ENVOYEE: 'Envoyée',
      CONFIRMEE: 'Confirmée',
      EN_RECEPTION: 'En réception',
      RECUE: 'Reçue',
      ANNULEE: 'Annulée',
    },
  };
  return labels[type]?.[statut] || statut;
}


function n(v: unknown): number {
  const num = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(num) ? num : 0;
}

function convertUnderHundredFr(num: number): string {
  const units = ['zero', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
  const teens = ['dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const tens = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

  if (num < 10) return units[num];
  if (num < 20) return teens[num - 10];
  if (num < 70) {
    const t = Math.floor(num / 10);
    const u = num % 10;
    if (u === 0) return tens[t];
    if (u === 1) return `${tens[t]} et un`;
    return `${tens[t]}-${units[u]}`;
  }
  if (num < 80) {
    if (num === 71) return 'soixante et onze';
    return `soixante-${teens[num - 70]}`;
  }
  if (num === 80) return 'quatre-vingts';
  if (num < 90) return `quatre-vingt-${units[num - 80]}`;
  return `quatre-vingt-${teens[num - 90]}`;
}

function convertUnderThousandFr(num: number): string {
  if (num < 100) return convertUnderHundredFr(num);
  const hundreds = Math.floor(num / 100);
  const rest = num % 100;
  const hundredPart = hundreds === 1 ? 'cent' : `${convertUnderHundredFr(hundreds)} cent`;
  if (rest === 0) return hundreds > 1 ? `${hundredPart}s` : hundredPart;
  return `${hundredPart} ${convertUnderHundredFr(rest)}`;
}

function numberToWordsFr(num: number): string {
  if (num === 0) return 'zero';
  const millions = Math.floor(num / 1_000_000);
  const thousands = Math.floor((num % 1_000_000) / 1_000);
  const rest = num % 1_000;
  const parts: string[] = [];

  if (millions > 0) {
    parts.push(millions === 1 ? 'un million' : `${convertUnderThousandFr(millions)} millions`);
  }
  if (thousands > 0) {
    parts.push(thousands === 1 ? 'mille' : `${convertUnderThousandFr(thousands)} mille`);
  }
  if (rest > 0) {
    parts.push(convertUnderThousandFr(rest));
  }
  return parts.join(' ');
}

function amountToWordsDZD(amount: number): string {
  // Toujours sur la valeur absolue : un avoir (négatif) s'écrit comme son montant
  const value = Math.round(Math.abs(n(amount)) * 100) / 100;
  const intPart = Math.floor(value);
  const cents = Math.round((value - intPart) * 100);
  const intText = numberToWordsFr(Math.abs(intPart));
  if (cents > 0) {
    return `${intText} dinars et ${numberToWordsFr(cents)} centimes`;
  }
  return `${intText} dinars`;
}

// Mention historique « Avoir sur facture <ref> » saisie dans les notes (avant le lien factureOrigine)
const AVOIR_NOTE_RE = /^Avoir sur facture ([^\n]+)\n?/;

function avoirFactureOrigineRef(facture: FactureDocument): string | null {
  if (facture.factureOrigine?.ref) return facture.factureOrigine.ref;
  const m = (facture.notes ?? '').match(AVOIR_NOTE_RE);
  return m ? m[1].trim() : null;
}

function drawInvoiceHeader(doc: PDFKit.PDFDocument, facture: FactureDocument, title: string): number {
  const pageWidth = doc.page.width;
  const margin = 28;
  const logoBoxWidth = 260;
  const rightBoxX = pageWidth - margin - 190;

  if (COMPANY_INFO.logoPath && fs.existsSync(COMPANY_INFO.logoPath)) {
    doc.image(COMPANY_INFO.logoPath, margin, 22, { fit: [logoBoxWidth, 58] });
  } else {
    doc.font('Helvetica-Bold').fontSize(24).fillColor('#0f766e').text(COMPANY_INFO.name, margin, 30, { width: logoBoxWidth });
  }

  doc.font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#0b1b55')
    .text(`${title}`, rightBoxX, 28, { width: 190, align: 'right' });

  let refY = 50;
  if (facture.duplicata) {
    doc.font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#b91c1c')
      .text('DUPLICATA', rightBoxX, 50, { width: 190, align: 'right' });
    refY += 15;
  }

  doc.font('Helvetica-Bold')
    .fontSize(14)
    .fillColor('#0b1b55')
    .text(facture.ref, rightBoxX, refY, { width: 190, align: 'right' });

  let dateY = refY + 20;
  const origineRef = facture.type === 'AVOIR' ? avoirFactureOrigineRef(facture) : null;
  if (origineRef) {
    doc.font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#0b1b55')
      .text(`Sur facture : ${origineRef}`, rightBoxX, dateY - 3, { width: 190, align: 'right' });
    dateY += 13;
  }
  if (facture.typeDocument) {
    const typeLabel = facture.typeDocument === 'SERVICE' ? 'Prestation de service' : 'Vente de produits';
    doc.font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#0b1b55')
      .text(`Type : ${typeLabel}`, rightBoxX, dateY, { width: 190, align: 'right' });
    dateY += 14;
  }

  doc.font('Helvetica')
    .fontSize(9)
    .fillColor('#111827')
    .text(`Date facturation : ${formatDate(facture.dateFacture)}`, rightBoxX, dateY, { width: 190, align: 'right' });

  dateY += 13;
  if (facture.dateEcheance) {
    doc.text(`Date echeance : ${formatDate(facture.dateEcheance)}`, rightBoxX, dateY, { width: 190, align: 'right' });
    dateY += 13;
  }

  return dateY;
}

// Affiche une liste de champs "Label : valeur" avec le label en gras et la valeur en police normale,
// pour une lecture plus rapide des identifiants légaux dans les rectangles Émetteur / Adressé à.
function drawLabeledFields(
  doc: PDFKit.PDFDocument,
  fields: Array<{ label: string; value?: string | null }>,
  x: number,
  startY: number,
  width: number,
  fontSize = 8,
  lineHeight = 11
): number {
  let curY = startY;
  for (const f of fields) {
    if (!f.value) continue;
    doc.font('Helvetica').fontSize(fontSize);
    const textHeight = doc.heightOfString(`${f.label} : ${f.value}`, { width, lineGap: 1 });
    doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#111827')
      .text(`${f.label} : `, x, curY, { continued: true, width, lineGap: 1 });
    doc.font('Helvetica').fontSize(fontSize).fillColor('#111827')
      .text(f.value, { width, lineGap: 1 });
    curY += Math.max(lineHeight, textHeight + 2);
  }
  return curY;
}

/** Hauteur occupée par drawLabeledFields, sans rien dessiner (même calcul). */
function measureLabeledFields(
  doc: PDFKit.PDFDocument,
  fields: Array<{ label: string; value?: string | null }>,
  width: number,
  fontSize = 8,
  lineHeight = 11
): number {
  let h = 0;
  doc.font('Helvetica').fontSize(fontSize);
  for (const f of fields) {
    if (!f.value) continue;
    h += Math.max(lineHeight, doc.heightOfString(`${f.label} : ${f.value}`, { width, lineGap: 1 }) + 2);
  }
  return h;
}

/**
 * Hauteur des cadres Émetteur / Adressé à : s'adapte au nombre de champs renseignés
 * (BP, capital, téléphone, compte sur deux lignes…) pour que rien ne déborde du cadre.
 * Les champs de l'émetteur commencent 53 pt sous le haut du cadre ; 10 pt de marge en bas.
 */
function partiesBoxHeight(doc: PDFKit.PDFDocument, emitterWidth: number): number {
  return Math.max(165, Math.ceil(53 + measureLabeledFields(doc, emitterFields(), emitterWidth) + 10));
}

function buildCompteLabel(): string {
  return COMPANY_INFO.banque ? `Compte ${COMPANY_INFO.banque}` : 'Compte';
}

// Champs du bloc « Émetteur » (identique sur devis, BC, BL, factures et documents fournisseurs)
function emitterFields(): Array<{ label: string; value?: string | null }> {
  return [
    { label: 'RC', value: COMPANY_INFO.rc },
    { label: 'NIF', value: COMPANY_INFO.nif },
    { label: 'AI', value: COMPANY_INFO.ai },
    { label: 'NIS', value: COMPANY_INFO.nis },
    { label: 'NIN', value: COMPANY_INFO.nin },
    { label: 'BP', value: COMPANY_INFO.bp },
    { label: 'Capital social', value: COMPANY_INFO.capitalSocial },
    { label: 'Tél', value: COMPANY_INFO.phone },
    { label: buildCompteLabel(), value: COMPANY_INFO.compte },
    { label: 'RIB', value: COMPANY_INFO.rib },
  ];
}

// Pied de page commun : coordonnées + mentions légales (RC, NIF, AI, NIS, capital)
function drawLegalFooter(doc: PDFKit.PDFDocument) {
  const margin = 28;
  const pageY = doc.page.height - 44;
  const width = doc.page.width - margin * 2 - 50;
  const contactLine = [
    COMPANY_INFO.name,
    COMPANY_INFO.phone ? `Tél : ${COMPANY_INFO.phone}` : '',
    COMPANY_INFO.email ? `Email : ${COMPANY_INFO.email}` : '',
    COMPANY_INFO.website ? `Web : ${COMPANY_INFO.website}` : '',
  ].filter(Boolean).join('  |  ');
  const legalLine = [
    COMPANY_INFO.rc ? `RC : ${COMPANY_INFO.rc}` : '',
    COMPANY_INFO.nif ? `NIF : ${COMPANY_INFO.nif}` : '',
    COMPANY_INFO.ai ? `AI : ${COMPANY_INFO.ai}` : '',
    COMPANY_INFO.nis ? `NIS : ${COMPANY_INFO.nis}` : '',
    COMPANY_INFO.capitalSocial ? `Capital social : ${COMPANY_INFO.capitalSocial}` : '',
  ].filter(Boolean).join('  |  ');

  doc.moveTo(margin, pageY - 14).lineTo(doc.page.width - margin, pageY - 14).lineWidth(0.7).strokeColor('#d1d5db').stroke();
  doc.font('Helvetica').fontSize(7).fillColor('#374151').text(contactLine, margin, pageY - 8, { width, align: 'center', lineBreak: false });
  if (legalLine) {
    doc.font('Helvetica').fontSize(6.5).fillColor('#6b7280').text(legalLine, margin, pageY + 4, { width, align: 'center', lineBreak: false });
  }
  doc.font('Helvetica').fontSize(7).fillColor('#374151').text('1/1', doc.page.width - margin - 24, pageY - 8, { width: 24, align: 'right', lineBreak: false });
}

function drawInvoiceParties(doc: PDFKit.PDFDocument, facture: FactureDocument, startY: number): number {
  const margin = 28;
  const y = Math.max(104, startY + 10);
  const leftW = 230;
  const rightW = doc.page.width - margin * 2 - leftW - 20;
  const rightX = margin + leftW + 20;
  const boxH = partiesBoxHeight(doc, leftW - 16); // s'adapte aux champs renseignés

  doc.rect(margin, y, leftW, boxH).fillColor('#e5e7eb').fill();
  doc.rect(rightX, y, rightW, boxH).lineWidth(1).strokeColor('#6b7280').stroke();

  doc.font('Helvetica').fontSize(8).fillColor('#374151').text('Émetteur', margin + 8, y - 12);
  doc.font('Helvetica').fontSize(8).fillColor('#374151').text('Adressé à', rightX + 8, y - 12);

  doc.font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0b1b55')
    .text(COMPANY_INFO.name, margin + 8, y + 10, { width: leftW - 16 });

  doc.font('Helvetica')
    .fontSize(8)
    .fillColor('#111827')
    .text([COMPANY_INFO.address, [COMPANY_INFO.city, COMPANY_INFO.pays].filter(Boolean).join(', ')].filter(Boolean).join('\n'), margin + 8, y + 25, { width: leftW - 16, lineGap: 1 });

  drawLabeledFields(doc, emitterFields(), margin + 8, y + 53, leftW - 16);

  const client = facture.client;
  doc.font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#111827')
    .text(client.nomEntreprise || '-', rightX + 8, y + 10, { width: rightW - 16 });

  doc.font('Helvetica')
    .fontSize(9)
    .fillColor('#111827')
    .text([client.siegeAdresse, client.siegeVille, client.siegePays].filter(Boolean).join(' - '), rightX + 8, y + 30, { width: rightW - 16, lineGap: 1 });

  drawLabeledFields(doc, [
    { label: 'RC', value: client.siegeRC },
    { label: 'NIF', value: client.siegeNIF },
    { label: 'AI', value: client.siegeAI },
    { label: 'NIS', value: client.siegeNIS },
    { label: 'NIN', value: client.siegeNIN },
    { label: 'BP', value: client.siegeBP },
  ], rightX + 8, y + 55, rightW - 16, 9, 13);

  return y + boxH + 16;
}

function drawInvoiceLinesTable(doc: PDFKit.PDFDocument, facture: FactureDocument, startY: number): number {
  const margin = 28;
  const tableW = doc.page.width - margin * 2;
  const cols = {
    designation: 285,
    tva: 40,
    pu: 70,
    qte: 40,
    total: 60,
  };

  const x = {
    designation: margin,
    tva: margin + cols.designation,
    pu: margin + cols.designation + cols.tva,
    qte: margin + cols.designation + cols.tva + cols.pu,
    total: margin + cols.designation + cols.tva + cols.pu + cols.qte,
  };

  let y = startY;

  // "Montants exprimés en Dinar Algérien" au-dessus du tableau, aligné à droite
  doc.font('Helvetica')
    .fontSize(8)
    .fillColor('#6b7280')
    .text('Montants exprimés en Dinar Algérien', margin, y, { width: tableW, align: 'right' });
  y += 14;

  doc.rect(margin, y, tableW, 22).fillColor('#e5e7eb').fill();
  doc.lineWidth(1).strokeColor('#6b7280').rect(margin, y, tableW, 22).stroke();
  doc.moveTo(x.tva, y).lineTo(x.tva, y + 22).stroke();
  doc.moveTo(x.pu, y).lineTo(x.pu, y + 22).stroke();
  doc.moveTo(x.qte, y).lineTo(x.qte, y + 22).stroke();
  doc.moveTo(x.total, y).lineTo(x.total, y + 22).stroke();

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827');
  doc.text('Designation', x.designation + 5, y + 7, { width: cols.designation - 10 });
  doc.text('TVA', x.tva + 5, y + 7, { width: cols.tva - 10, align: 'center' });
  doc.text('P.U HT', x.pu + 5, y + 7, { width: cols.pu - 10, align: 'center' });
  doc.text('Qte', x.qte + 5, y + 7, { width: cols.qte - 10, align: 'center' });
  doc.text('Total HT', x.total + 5, y + 7, { width: cols.total - 10, align: 'right' });

  y += 22;
  const minHeight = 230;
  const tableBodyStart = y;

  for (const ligne of facture.lignes) {
    doc.font('Helvetica-Bold').fontSize(9);
    const libelleHeight = doc.heightOfString(ligne.libelle, { width: cols.designation - 10, lineGap: 1 });
    let descHeight = 0;
    if (ligne.description) {
      doc.font('Helvetica-Bold').fontSize(8);
      descHeight = doc.heightOfString(ligne.description, { width: cols.designation - 10, lineGap: 1 });
    }
    const rowHeight = Math.max(28, libelleHeight + descHeight + 22);

    doc.rect(margin, y, tableW, rowHeight).lineWidth(0.8).strokeColor('#9ca3af').stroke();
    doc.moveTo(x.tva, y).lineTo(x.tva, y + rowHeight).stroke();
    doc.moveTo(x.pu, y).lineTo(x.pu, y + rowHeight).stroke();
    doc.moveTo(x.qte, y).lineTo(x.qte, y + rowHeight).stroke();
    doc.moveTo(x.total, y).lineTo(x.total, y + rowHeight).stroke();

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827').text(ligne.libelle, x.designation + 5, y + 7, {
      width: cols.designation - 10,
    });
    if (ligne.description) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#111827').text(ligne.description, x.designation + 5, y + 7 + libelleHeight + 2, {
        width: cols.designation - 10,
        lineGap: 1,
      });
    }

    doc.font('Helvetica').fontSize(9).fillColor('#111827');
    doc.text(`${n(ligne.tauxTVA)}%`, x.tva + 5, y + 7, { width: cols.tva - 10, align: 'center' });
    doc.text(formatMontant(n(ligne.prixUnitaireHT)), x.pu + 4, y + 7, { width: cols.pu - 8, align: 'right' });
    doc.text(String(n(ligne.quantite)), x.qte + 5, y + 7, { width: cols.qte - 10, align: 'center' });
    doc.text(formatMontant(n(ligne.totalHT)), x.total + 4, y + 7, { width: cols.total - 8, align: 'right' });

    y += rowHeight;
  }

  if (y < tableBodyStart + minHeight) {
    const remaining = tableBodyStart + minHeight - y;
    doc.rect(margin, y, tableW, remaining).lineWidth(0.8).strokeColor('#9ca3af').stroke();
    doc.moveTo(x.tva, y).lineTo(x.tva, y + remaining).stroke();
    doc.moveTo(x.pu, y).lineTo(x.pu, y + remaining).stroke();
    doc.moveTo(x.qte, y).lineTo(x.qte, y + remaining).stroke();
    doc.moveTo(x.total, y).lineTo(x.total, y + remaining).stroke();
    y += remaining;
  }

  return y;
}

/** Droit de timbre affiché sur devis et facture (demande du service finance) : calculé sur le TTC. */
function timbreDocument(document: DocumentBase): number {
  const ttc = n(document.totalTTC);
  return ttc > 0 ? calculerDroitTimbre(ttc) : 0;
}

/** Montant arrêté en lettres : net à payer (TTC + timbre) quand le timbre est affiché, sinon TTC. */
function montantArrete(document: DocumentBase, avecTimbre: boolean): number {
  return n(document.totalTTC) + (avecTimbre ? timbreDocument(document) : 0);
}

/** Lignes du bloc des totaux : remise éventuelle, HT, TVA, TTC, puis timbre et net à payer. */
function lignesTotaux(document: DocumentBase, avecTimbre: boolean) {
  const tvaRate = n(document.totalHT) !== 0 ? Math.round((n(document.totalTVA) / n(document.totalHT)) * 100) : 19;
  // Remise globale : on affiche le HT avant remise et le montant déduit
  const htBrut = (document.lignes ?? []).reduce((t, l) => t + n(l.totalHT), 0);
  const remise = Math.abs(htBrut) - Math.abs(n(document.totalHT));
  const aRemise = (n(document.remiseGlobalPct) > 0 || n(document.remiseGlobalMontant) > 0) && Math.abs(remise) >= 0.005;
  const labelRemise = n(document.remiseGlobalPct) > 0 && !(n(document.remiseGlobalMontant) > 0)
    ? `Remise ${n(document.remiseGlobalPct).toLocaleString('fr-FR')}%`
    : 'Remise';
  const timbre = avecTimbre ? timbreDocument(document) : 0;

  return [
    ...(aRemise ? [
      { label: 'Total HT avant remise', value: formatMontant(htBrut), bold: false },
      // Signé comme le document : -1 000 sur une facture, +130 sur un avoir
      { label: labelRemise, value: formatMontant(n(document.totalHT) - htBrut), bold: false },
    ] : []),
    { label: aRemise ? 'Total HT après remise' : 'Total HT', value: formatMontant(n(document.totalHT)), bold: false },
    { label: `Total TVA ${tvaRate}%`, value: formatMontant(n(document.totalTVA)), bold: false },
    { label: 'Total TTC', value: formatMontant(n(document.totalTTC)), bold: !avecTimbre },
    ...(avecTimbre ? [
      { label: 'Droit de timbre', value: formatMontant(timbre), bold: false },
      { label: 'Net à payer', value: formatMontant(n(document.totalTTC) + timbre), bold: true },
    ] : []),
  ];
}

function drawInvoiceTotals(doc: PDFKit.PDFDocument, facture: FactureDocument, y: number): number {
  const margin = 28;
  const rightW = 220;
  const x = doc.page.width - margin - rightW;
  let curY = y + 4;

  // Pas de timbre sur un avoir
  const rows = lignesTotaux(facture, facture.type !== 'AVOIR');

  for (const row of rows) {
    doc.rect(x, curY, rightW, 16).fillColor(row.bold ? '#dbeafe' : '#e5e7eb').fill();
    doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9)
      .fillColor('#111827')
      .text(row.label, x + 6, curY + 4, { width: 120 });
    doc.text(row.value, x + 126, curY + 4, { width: rightW - 132, align: 'right' });
    curY += 16;
  }

  return curY;
}

function drawInvoiceFooter(doc: PDFKit.PDFDocument) {
  drawLegalFooter(doc);
}

// ============ Fonctions publiques ============

// ============ Nouveau template professionnel pour Devis ============

function drawDevisHeader(doc: PDFKit.PDFDocument, title: string, ref: string, date: Date, extraLine?: string, typeLabel?: string): number {
  const pageWidth = doc.page.width;
  const margin = 28;
  const logoBoxWidth = 260;
  const rightBoxX = pageWidth - margin - 190;

  // Logo - chercher le logo à la racine ou dans le chemin configuré
  const logoPath = resolveAttestationLogoPath();
  if (logoPath) {
    doc.image(logoPath, margin, 22, { fit: [logoBoxWidth, 58] });
  }

  // Titre et référence
  doc.font('Helvetica-Bold')
    .fontSize(20)
    .fillColor('#0b1b55')
    .text(title, rightBoxX, 28, { width: 190, align: 'right' });

  doc.font('Helvetica-Bold')
    .fontSize(12)
    .fillColor('#0b1b55')
    .text(`Réf. : ${ref}`, rightBoxX, 52, { width: 190, align: 'right' });

  let dateY = 70;
  if (typeLabel) {
    doc.font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#0b1b55')
      .text(`Type : ${typeLabel}`, rightBoxX, dateY, { width: 190, align: 'right' });
    dateY += 14;
  }

  doc.font('Helvetica')
    .fontSize(9)
    .fillColor('#111827')
    .text(`Date : ${formatDate(date)}`, rightBoxX, dateY, { width: 190, align: 'right' });

  dateY += 13;
  if (extraLine) {
    doc.text(extraLine, rightBoxX, dateY, { width: 190, align: 'right' });
    dateY += 13;
  }

  return dateY;
}

function drawDevisParties(doc: PDFKit.PDFDocument, devis: DocumentBase, startY: number): number {
  const margin = 28;
  const y = Math.max(104, startY + 10);
  const leftW = 230;
  const rightW = doc.page.width - margin * 2 - leftW - 20;
  const rightX = margin + leftW + 20;
  const boxH = partiesBoxHeight(doc, leftW - 16); // s'adapte aux champs renseignés

  // Box Émetteur (fond gris)
  doc.rect(margin, y, leftW, boxH).fillColor('#e5e7eb').fill();
  // Box Client (bordure)
  doc.rect(rightX, y, rightW, boxH).lineWidth(1).strokeColor('#6b7280').stroke();

  // Labels
  doc.font('Helvetica').fontSize(8).fillColor('#374151').text('Émetteur', margin + 8, y - 12);
  doc.font('Helvetica').fontSize(8).fillColor('#374151').text('Adressé à', rightX + 8, y - 12);

  // Infos émetteur
  doc.font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0b1b55')
    .text(COMPANY_INFO.name, margin + 8, y + 10, { width: leftW - 16 });

  doc.font('Helvetica')
    .fontSize(8)
    .fillColor('#111827')
    .text([COMPANY_INFO.address, [COMPANY_INFO.city, COMPANY_INFO.pays].filter(Boolean).join(', ')].filter(Boolean).join('\n'), margin + 8, y + 25, { width: leftW - 16, lineGap: 1 });

  drawLabeledFields(doc, emitterFields(), margin + 8, y + 53, leftW - 16);

  // Infos client
  const client = devis.client;
  doc.font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#111827')
    .text(client.nomEntreprise || '-', rightX + 8, y + 10, { width: rightW - 16 });

  doc.font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#111827')
    .text([client.siegeAdresse, client.siegeVille, client.siegePays].filter(Boolean).join(' - '), rightX + 8, y + 30, { width: rightW - 16, lineGap: 1 });

  drawLabeledFields(doc, [
    { label: 'RC', value: client.siegeRC },
    { label: 'NIF', value: client.siegeNIF },
    { label: 'AI', value: client.siegeAI },
    { label: 'NIS', value: client.siegeNIS },
    { label: 'NIN', value: client.siegeNIN },
    { label: 'BP', value: client.siegeBP },
  ], rightX + 8, y + 55, rightW - 16, 9, 13);

  return y + boxH + 16;
}

function drawFournisseurParties(doc: PDFKit.PDFDocument, fournisseur: FournisseurInfo, startY: number): number {
  const margin = 28;
  const y = Math.max(104, startY + 10);
  const leftW = 230;
  const rightW = doc.page.width - margin * 2 - leftW - 20;
  const rightX = margin + leftW + 20;
  const boxH = partiesBoxHeight(doc, leftW - 16); // s'adapte aux champs renseignés

  // Box Émetteur (fond gris)
  doc.rect(margin, y, leftW, boxH).fillColor('#e5e7eb').fill();
  // Box Fournisseur (bordure)
  doc.rect(rightX, y, rightW, boxH).lineWidth(1).strokeColor('#6b7280').stroke();

  // Labels
  doc.font('Helvetica').fontSize(8).fillColor('#374151').text('Émetteur', margin + 8, y - 12);
  doc.font('Helvetica').fontSize(8).fillColor('#374151').text('Fournisseur', rightX + 8, y - 12);

  // Infos émetteur (notre entreprise)
  doc.font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0b1b55')
    .text(COMPANY_INFO.name, margin + 8, y + 10, { width: leftW - 16 });

  doc.font('Helvetica')
    .fontSize(8)
    .fillColor('#111827')
    .text([COMPANY_INFO.address, [COMPANY_INFO.city, COMPANY_INFO.pays].filter(Boolean).join(', ')].filter(Boolean).join('\n'), margin + 8, y + 25, { width: leftW - 16, lineGap: 1 });

  drawLabeledFields(doc, emitterFields(), margin + 8, y + 53, leftW - 16);

  // Infos fournisseur
  doc.font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#111827')
    .text(fournisseur.nomEntreprise || '-', rightX + 8, y + 10, { width: rightW - 16 });

  const adresseLine = [fournisseur.siegeAdresse, fournisseur.siegeVille, fournisseur.siegePays].filter(Boolean).join(' - ');
  if (adresseLine) {
    doc.font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#111827')
      .text(adresseLine, rightX + 8, y + 30, { width: rightW - 16, lineGap: 1 });
  }

  drawLabeledFields(doc, [
    { label: 'RC', value: fournisseur.siegeRC },
    { label: 'NIF', value: fournisseur.siegeNIF },
    { label: 'AI', value: fournisseur.siegeAI },
    { label: 'NIS', value: fournisseur.siegeNIS },
    { label: 'NIN', value: fournisseur.siegeNIN },
  ], rightX + 8, y + 55, rightW - 16, 9, 13);

  return y + boxH + 16;
}

function renderFournisseurDocumentPDF(opts: {
  title: string;
  ref: string;
  date: Date;
  extraHeaderLine?: string;
  fournisseur: FournisseurInfo;
  document: {
    totalHT: number;
    totalTVA: number;
    totalTTC: number;
    remiseGlobalPct?: number | null;
    remiseGlobalMontant?: number | null;
    notes?: string | null;
    conditions?: string | null;
    lignes: DocumentLigne[];
  };
  amountLeadText: string;
}): Promise<Buffer> {
  const { title, ref, date, extraHeaderLine, fournisseur, document, amountLeadText } = opts;

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 28 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const headerEndY = drawDevisHeader(doc, title, ref, date, extraHeaderLine);
      const afterPartiesY = drawFournisseurParties(doc, fournisseur, headerEndY);
      const tableEndY = drawDevisLinesTable(doc, document.lignes, afterPartiesY);
      const totalsEndY = drawDevisTotals(doc, document as any, tableEndY);

      const amountWords = amountToWordsDZD(n(document.totalTTC));
      doc.font('Helvetica')
        .fontSize(9)
        .fillColor('#111827')
        .text(amountLeadText, 28, totalsEndY + 12, { width: 480 });
      doc.font('Helvetica-Bold')
        .fontSize(9)
        .text(`${amountWords.charAt(0).toUpperCase() + amountWords.slice(1)} en toutes taxes comprises.`, 28, totalsEndY + 26, { width: 520 });

      let notesY = totalsEndY + 50;
      if (document.notes) {
        doc.font('Helvetica')
          .fontSize(8)
          .fillColor('#374151')
          .text(`Notes : ${document.notes}`, 28, notesY, { width: 520 });
        notesY = doc.y + 10;
      }
      if (document.conditions) {
        doc.font('Helvetica')
          .fontSize(8)
          .fillColor('#374151')
          .text(`Conditions : ${document.conditions}`, 28, notesY, { width: 520 });
      }

      drawDevisFooter(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function drawDevisLinesTable(doc: PDFKit.PDFDocument, lignes: DocumentLigne[], startY: number): number {
  const margin = 28;
  const tableW = doc.page.width - margin * 2;
  const cols = {
    designation: 280,
    tva: 35,
    pu: 75,
    qte: 40,
    total: 85,
  };

  const x = {
    designation: margin,
    tva: margin + cols.designation,
    pu: margin + cols.designation + cols.tva,
    qte: margin + cols.designation + cols.tva + cols.pu,
    total: margin + cols.designation + cols.tva + cols.pu + cols.qte,
  };

  let y = startY;

  // "Montants exprimés en Dinar Algérien" au-dessus du tableau, aligné à droite
  doc.font('Helvetica')
    .fontSize(8)
    .fillColor('#111827')
    .text('Montants exprimés en Dinar Algérien', margin, y, { width: tableW, align: 'right' });
  y += 14;

  // En-tête du tableau
  doc.rect(margin, y, tableW, 22).fillColor('#e5e7eb').fill();
  doc.lineWidth(1).strokeColor('#6b7280').rect(margin, y, tableW, 22).stroke();
  doc.moveTo(x.tva, y).lineTo(x.tva, y + 22).stroke();
  doc.moveTo(x.pu, y).lineTo(x.pu, y + 22).stroke();
  doc.moveTo(x.qte, y).lineTo(x.qte, y + 22).stroke();
  doc.moveTo(x.total, y).lineTo(x.total, y + 22).stroke();

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827');
  doc.text('Désignation', x.designation + 5, y + 7, { width: cols.designation - 10 });
  doc.text('TVA', x.tva + 5, y + 7, { width: cols.tva - 10, align: 'center' });
  doc.text('P.U. HT', x.pu + 5, y + 7, { width: cols.pu - 10, align: 'center' });
  doc.text('Qté', x.qte + 5, y + 7, { width: cols.qte - 10, align: 'center' });
  doc.text('Total HT', x.total + 5, y + 7, { width: cols.total - 10, align: 'right' });

  y += 22;
  const minHeight = 200;
  const tableBodyStart = y;

  // Lignes du tableau
  for (const ligne of lignes) {
    // Calculer la hauteur nécessaire pour le libellé (gras) et la description (petit/gris)
    doc.font('Helvetica-Bold').fontSize(9);
    const libelleHeight = doc.heightOfString(ligne.libelle, { width: cols.designation - 10 });
    let descHeight = 0;
    if (ligne.description) {
      doc.font('Helvetica-Bold').fontSize(8);
      descHeight = doc.heightOfString(ligne.description, { width: cols.designation - 10, lineGap: 1 });
    }
    const fichesH = (ligne.fichesTechniques?.length ?? 0) * 11;
    const rowHeight = Math.max(24, libelleHeight + descHeight + fichesH + 10);

    doc.rect(margin, y, tableW, rowHeight).lineWidth(0.8).strokeColor('#9ca3af').stroke();
    doc.moveTo(x.tva, y).lineTo(x.tva, y + rowHeight).stroke();
    doc.moveTo(x.pu, y).lineTo(x.pu, y + rowHeight).stroke();
    doc.moveTo(x.qte, y).lineTo(x.qte, y + rowHeight).stroke();
    doc.moveTo(x.total, y).lineTo(x.total, y + rowHeight).stroke();

    // Libellé en gras
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827').text(ligne.libelle, x.designation + 5, y + 4, {
      width: cols.designation - 10,
    });
    // Description en plus petit et gris (si présente)
    if (ligne.description) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#111827').text(ligne.description, x.designation + 5, y + 4 + libelleHeight + 2, {
        width: cols.designation - 10,
        lineGap: 1,
      });
    }
    // Liens fiches techniques cliquables
    if (ligne.fichesTechniques && ligne.fichesTechniques.length > 0) {
      let ftY = y + 4 + libelleHeight + (descHeight > 0 ? descHeight + 4 : 0);
      for (const fiche of ligne.fichesTechniques) {
        doc.font('Helvetica').fontSize(7).fillColor('#2563eb')
          .text(`> ${fiche.nom}`, x.designation + 5, ftY, {
            width: cols.designation - 10,
            link: fiche.url,
            underline: true,
          });
        ftY += 11;
      }
    }

    doc.font('Helvetica').fontSize(9).fillColor('#111827');
    doc.text(`${n(ligne.tauxTVA)}%`, x.tva + 5, y + 4, { width: cols.tva - 10, align: 'center' });
    doc.text(formatMontant(n(ligne.prixUnitaireHT)), x.pu + 5, y + 4, { width: cols.pu - 10, align: 'right' });
    doc.text(String(n(ligne.quantite)), x.qte + 5, y + 4, { width: cols.qte - 10, align: 'center' });
    doc.text(formatMontant(n(ligne.totalHT)), x.total + 5, y + 4, { width: cols.total - 10, align: 'right' });

    y += rowHeight;

    // Nouvelle page si nécessaire
    if (y > doc.page.height - 180) {
      doc.addPage();
      y = 50;
    }
  }

  // Remplir l'espace minimum
  if (y < tableBodyStart + minHeight) {
    const remaining = tableBodyStart + minHeight - y;
    doc.rect(margin, y, tableW, remaining).lineWidth(0.8).strokeColor('#9ca3af').stroke();
    doc.moveTo(x.tva, y).lineTo(x.tva, y + remaining).stroke();
    doc.moveTo(x.pu, y).lineTo(x.pu, y + remaining).stroke();
    doc.moveTo(x.qte, y).lineTo(x.qte, y + remaining).stroke();
    doc.moveTo(x.total, y).lineTo(x.total, y + remaining).stroke();
    y += remaining;
  }

  return y;
}

function drawDevisTotals(doc: PDFKit.PDFDocument, document: DocumentBase, y: number, avecTimbre = false): number {
  const margin = 28;
  const rightW = 220;
  const x = doc.page.width - margin - rightW;
  let curY = y + 4;
  const rows = lignesTotaux(document, avecTimbre);

  for (const row of rows) {
    doc.rect(x, curY, rightW, 16).fillColor(row.bold ? '#dbeafe' : '#e5e7eb').fill();
    doc.font(row.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9)
      .fillColor('#111827')
      .text(row.label, x + 6, curY + 4, { width: 120 });
    doc.text(row.value, x + 126, curY + 4, { width: rightW - 132, align: 'right' });
    curY += 16;
  }

  return curY;
}

function drawDevisFooter(doc: PDFKit.PDFDocument) {
  drawLegalFooter(doc);
}

function renderStandardDocumentPDF(opts: {
  title: string;
  ref: string;
  date: Date;
  extraHeaderLine?: string;
  document: DocumentBase & { site?: DevisDocument['site']; typeDocument?: string | null; refBonCommandeClient?: string | null };
  amountLeadText: string;
  /** Affiche le droit de timbre et le net à payer (devis) */
  avecTimbre?: boolean;
}): Promise<Buffer> {
  const { title, ref, date, extraHeaderLine, document, amountLeadText, avecTimbre = false } = opts;

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 28 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // En-tête avec logo et référence
      const typeLabel = document.typeDocument ? (document.typeDocument === 'SERVICE' ? 'Prestation de service' : 'Vente de produits') : undefined;
      const headerEndY = drawDevisHeader(doc, title, ref, date, extraHeaderLine, typeLabel);

      // Blocs Émetteur / Client
      const afterPartiesY = drawDevisParties(doc, document, headerEndY);

      // Info sur le site si disponible
      let tableStartY = afterPartiesY;
      if (document.site) {
        // Site seul (sans adresse), comme sur la facture
        doc.font('Helvetica-Bold')
          .fontSize(10)
          .fillColor('#111827')
          .text(`Site d'intervention : ${document.site.nom}${document.site.ville ? ` — ${document.site.ville}` : ''}`, 28, afterPartiesY);
        tableStartY = afterPartiesY + 20;
      }

      // Mention du bon de commande client
      if (document.refBonCommandeClient) {
        doc.font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#111827')
          .text(`Selon le bon de commande "${document.refBonCommandeClient}"`, 28, tableStartY);
        tableStartY += 18;
      }

      // Tableau des lignes
      const tableEndY = drawDevisLinesTable(doc, document.lignes, tableStartY);

      // Totaux
      const totalsEndY = drawDevisTotals(doc, document, tableEndY, avecTimbre);

      // Montant en lettres
      const amountWords = amountToWordsDZD(montantArrete(document, avecTimbre));
      doc.font('Helvetica')
        .fontSize(9)
        .fillColor('#111827')
        .text(amountLeadText, 28, totalsEndY + 12, { width: 480 });
      doc.font('Helvetica-Bold')
        .fontSize(9)
        .text(`${amountWords.charAt(0).toUpperCase() + amountWords.slice(1)} en toutes taxes comprises${avecTimbre ? ', droit de timbre inclus' : ''}.`, 28, totalsEndY + 26, { width: 520 });

      // Notes et conditions
      let notesY = totalsEndY + 50;
      if (document.notes) {
        doc.font('Helvetica')
          .fontSize(8)
          .fillColor('#374151')
          .text(`Notes : ${document.notes}`, 28, notesY, { width: 520 });
        notesY = doc.y + 10;
      }

      if (document.conditions) {
        doc.font('Helvetica')
          .fontSize(8)
          .fillColor('#374151')
          .text(`Conditions : ${document.conditions}`, 28, notesY, { width: 520 });
      }

      // Pied de page
      drawDevisFooter(doc);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export async function generateDevisPDF(devis: DevisDocument): Promise<Buffer> {
  // Rafraîchir les infos entreprise depuis la DB
  await refreshCompanyInfo();

  return renderStandardDocumentPDF({
    title: 'Devis',
    ref: devis.ref,
    date: devis.dateDevis,
    extraHeaderLine: devis.dateValidite ? `Date de fin de validité : ${formatDate(devis.dateValidite)}` : undefined,
    document: devis,
    amountLeadText: 'Arrêté le présent devis à la somme de :',
    avecTimbre: true,
  });
}

export async function generateCommandePDF(commande: CommandeDocument): Promise<Buffer> {
  // Rafraîchir les infos entreprise depuis la DB
  await refreshCompanyInfo();

  return renderStandardDocumentPDF({
    title: 'Bon de commande',
    ref: commande.ref,
    date: commande.dateCommande,
    extraHeaderLine: commande.dateLivraisonSouhaitee ? `Livraison souhaitée : ${formatDate(commande.dateLivraisonSouhaitee)}` : undefined,
    document: commande,
    amountLeadText: 'Arrêté le présent bon de commande à la somme de :',
  });
}

export async function generateFacturePDF(facture: FactureDocument): Promise<Buffer> {
  // Rafraîchir les infos entreprise depuis la DB
  await refreshCompanyInfo();

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 28 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const title = facture.type === 'AVOIR' ? 'AVOIR' : 'FACTURE';
      const headerEndY = drawInvoiceHeader(doc, facture, title);
      const afterPartiesY = drawInvoiceParties(doc, facture, headerEndY);

      // Vente de produits : ni site ni date d'opération, seulement le BC client (dans l'en-tête)
      const estProduit = facture.typeDocument === 'PRODUIT';
      const site = estProduit ? null : facture.site;
      if (site) {
        doc.font('Helvetica-Bold')
          .fontSize(11)
          .fillColor('#111827')
          .text(`Site : ${site.nom}${site.ville ? ` — ${site.ville}` : ''}`, 28, afterPartiesY, { width: 420 });
      }
      let mentionY = afterPartiesY + (site ? 16 : 0);
      // Convention, bon de commande, puis précisions libres — chaque ligne absente est sautée
      const lignesEnTete = [facture.enTete?.convention, facture.enTete?.bonCommande, facture.enTete?.mention]
        .filter((l): l is string => !!l?.trim());
      for (const ligne of lignesEnTete) {
        doc.font('Helvetica-Bold')
          .fontSize(10)
          .fillColor('#111827')
          .text(ligne, 28, mentionY, { width: 420 });
        mentionY += doc.heightOfString(ligne, { width: 420 }) + 2;
      }

      // Dernière ligne pour les prestations : date réelle de l'opération (renseignée depuis le Planning),
      // sinon extraite de la description de la 1ère ligne, sinon la date de facture.
      if (!estProduit) {
        let dateOperationStr: string;
        if (facture.dateOperation) {
          dateOperationStr = formatDate(facture.dateOperation);
        } else {
          const dateMatch = (facture.lignes?.[0]?.description ?? '').match(/(\d{2}\/\d{2}\/\d{4})/);
          dateOperationStr = dateMatch ? dateMatch[1] : formatDate(facture.dateFacture);
        }
        doc.font('Helvetica-Bold')
          .fontSize(10)
          .fillColor('#111827')
          .text(`Opération du : ${dateOperationStr}`, 28, mentionY, { width: 420 });
        mentionY += 16;
      }

      const factureTableStartY = mentionY + 6;
      const tableEndY = drawInvoiceLinesTable(doc, facture, factureTableStartY);
      const totalsEndY = drawInvoiceTotals(doc, facture, tableEndY);

      const timbreFacture = facture.type !== 'AVOIR';
      const amountWords = amountToWordsDZD(montantArrete(facture, timbreFacture));
      doc.font('Helvetica')
        .fontSize(9)
        .fillColor('#111827')
        .text(facture.type === 'AVOIR' ? 'Arrêté le présent avoir à la somme de :' : 'Arrêtée la présente facture à la somme de :', 28, totalsEndY + 12, { width: 480 });
      doc.font('Helvetica-Bold')
        .fontSize(9)
        .text(`${amountWords} en toutes taxes comprises${timbreFacture ? ', droit de timbre inclus' : ''}.`, 28, totalsEndY + 26, { width: 520 });

      // Sur un avoir, la facture d'origine est déjà affichée sous le numéro : on ne la répète pas en note
      const notes = facture.type === 'AVOIR' ? (facture.notes ?? '').replace(AVOIR_NOTE_RE, '').trim() : facture.notes;
      if (notes) {
        doc.font('Helvetica')
          .fontSize(8)
          .fillColor('#374151')
          .text(`Notes: ${notes}`, 28, totalsEndY + 46, { width: 520 });
      }

      drawInvoiceFooter(doc);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export async function generateCommandeFournisseurPDF(commande: CommandeFournisseurDocument): Promise<Buffer> {
  await refreshCompanyInfo();

  const extraLine = commande.dateLivraisonSouhaitee
    ? `Livraison souhaitée : ${formatDate(commande.dateLivraisonSouhaitee)}`
    : undefined;

  return renderFournisseurDocumentPDF({
    title: 'Commande Fournisseur',
    ref: commande.ref,
    date: commande.dateCommande,
    extraHeaderLine: extraLine,
    fournisseur: commande.fournisseur,
    document: commande,
    amountLeadText: 'Arrêté la présente commande fournisseur à la somme de :',
  });
}

export async function generateFactureFournisseurPDF(facture: FactureFournisseurDocument): Promise<Buffer> {
  await refreshCompanyInfo();

  const extraLines: string[] = [];
  if (facture.refFournisseur) extraLines.push(`Réf. fournisseur : ${facture.refFournisseur}`);
  if (facture.dateEcheance) extraLines.push(`Échéance : ${formatDate(facture.dateEcheance)}`);

  return renderFournisseurDocumentPDF({
    title: 'Facture Fournisseur',
    ref: facture.ref,
    date: facture.dateFacture,
    extraHeaderLine: extraLines.join('  |  ') || undefined,
    fournisseur: facture.fournisseur,
    document: facture,
    amountLeadText: 'Arrêtée la présente facture fournisseur à la somme de :',
  });
}

export async function generateAttestationPassagePDF(attestation: AttestationPassageDocument): Promise<Buffer> {
  // Rafraîchir les infos entreprise depuis la DB
  await refreshCompanyInfo();

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 36 });
      const chunks: Buffer[] = [];
      const margin = 36;
      const contentWidth = doc.page.width - margin * 2;

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      let y = 24;
      const logoPath = resolveAttestationLogoPath();
      if (logoPath) {
        try {
          doc.image(logoPath, margin, y, { fit: [contentWidth, 120], align: 'center' });
          y += 120 + 14;
        } catch {
          doc.font('Helvetica-Bold')
            .fontSize(24)
            .fillColor('#0b1b55')
            .text(attestation.prestataireNom, margin, y, { width: contentWidth, align: 'center' });
          y += 44;
        }
      } else {
        doc.font('Helvetica-Bold')
          .fontSize(24)
          .fillColor('#0b1b55')
          .text(attestation.prestataireNom, margin, y, { width: contentWidth, align: 'center' });
        y += 44;
      }

      doc.font('Helvetica')
        .fontSize(12)
        .fillColor('#111827')
        .text(`${attestation.ville}, le ${attestation.dateReferenceFr}`, margin, y, {
          width: contentWidth,
          align: 'right',
        });
      y += 48;

      doc.font('Helvetica-Bold')
        .fontSize(20)
        .fillColor('#111827')
        .text(attestation.title || 'ATTESTATION DE PASSAGE', margin, y, {
          width: contentWidth,
          align: 'center',
        });
      y += 44;

      // Site concerne — affiché en première ligne, avant le corps du texte
      if (attestation.siteNom) {
        const siteLabel = attestation.siteAdresse
          ? ('Site traité : ' + attestation.siteNom + ' — ' + attestation.siteAdresse)
          : ('Site traité : ' + attestation.siteNom);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
          .text(siteLabel, margin, y, { width: contentWidth, align: 'left' });
        y = doc.y + 14;
      }

      doc.fontSize(13).fillColor('#111827');

      const body = attestation.bodyText?.trim() || '';
      if (!body) {
        doc.font('Helvetica').text('-', margin, y, { width: contentWidth, align: 'left', lineGap: 3 });
      } else {
        const lines = body.split('\n');
        for (const line of lines) {
          if (!line.trim()) {
            y += 14;
            continue;
          }
          y = drawRichParagraph(doc, line, margin, y, contentWidth, 13);
        }
      }
      y += 12;

      if (attestation.showGuaranteeSection) {
        const dureeLabel = attestation.garantieDureeLabel || (attestation.garantieJoursLabel + ' jours');
        doc.text(
          'Les opérations citées ci-dessus sont garanties pour une période de ' + dureeLabel + " à compter de la date d'exécution des opérations.",
          margin,
          y,
          { width: contentWidth, align: 'justify', lineGap: 3 }
        );
        y = doc.y + 20;

        doc.text(
          'La prochaine opération est recommandée pour le ' + attestation.dateProchaineOperationFr + '.',
          margin,
          y,
          { width: contentWidth, align: 'justify' }
        );
      }

      if (attestation.showSignatures) {
        const signatureTopGap = 36;
        let signatureY = doc.y + signatureTopGap;
        const signatureBlockHeight = 40;
        const maxSignatureY = doc.page.height - 80 - signatureBlockHeight;

        // Keep signatures visually close to text while avoiding overflow at page bottom.
        if (signatureY > maxSignatureY) {
          doc.addPage();
          signatureY = 90;
        }

        const gap = 28;
        const signWidth = (contentWidth - gap) / 2;

        doc.font('Helvetica-Bold')
          .fontSize(12)
          .fillColor('#111827')
          .text(attestation.prestataireNom, margin, signatureY, { width: signWidth, align: 'left' })
          .text(attestation.clientDisplayName, margin + signWidth + gap, signatureY, { width: signWidth, align: 'right' });
      }

      // Pied de page — infos fiscales entreprise
      const footerY = doc.page.height - margin - 30;
      const companyAdresseLine = [COMPANY_INFO.address, COMPANY_INFO.city].filter(Boolean).join(', ');
      const fiscalParts: string[] = [];
      if (COMPANY_INFO.rc) fiscalParts.push(`RC : ${COMPANY_INFO.rc}`);
      if (COMPANY_INFO.nif) fiscalParts.push(`NIF : ${COMPANY_INFO.nif}`);
      if (COMPANY_INFO.ai) fiscalParts.push(`AI : ${COMPANY_INFO.ai}`);
      if (COMPANY_INFO.nis) fiscalParts.push(`NIS : ${COMPANY_INFO.nis}`);
      doc.moveTo(margin, footerY - 6).lineTo(margin + contentWidth, footerY - 6)
        .lineWidth(0.5).strokeColor('#d1d5db').stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor('#374151');
      if (companyAdresseLine) {
        doc.text(companyAdresseLine, margin, footerY, { width: contentWidth, align: 'center' });
      }
      if (fiscalParts.length > 0) {
        doc.text(fiscalParts.join('  |  '), margin, footerY + 12, { width: contentWidth, align: 'center' });
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// ── Bon de Livraison PDF ──────────────────────────────────────────────────────

interface BonLivraisonClientDoc {
  nomEntreprise: string;
  code?: string | null;
  siegeAdresse?: string | null;
  siegeVille?: string | null;
  siegePays?: string | null;
  siegeRC?: string | null;
  siegeNIF?: string | null;
  siegeAI?: string | null;
  siegeNIS?: string | null;
  siegeNIN?: string | null;
  siegeBP?: string | null;
}

interface BonLivraisonLigneDoc {
  libelle: string;
  description?: string | null;
  quantiteCommandee?: number;
  quantiteLivree: number;
  /** Livré par les BL précédents de la même commande */
  quantiteDejaLivree?: number;
  unite?: string | null;
  prixUnitaireHT: number;
  tauxTVA: number;
}

interface BonLivraisonDoc {
  ref: string;
  client: BonLivraisonClientDoc;
  commande?: { ref: string; refBonCommandeClient?: string | null; typeDocument?: string | null } | null;
  site?: { nom: string; ville?: string | null; adresse?: string | null } | null;
  dateBonLivraison: Date;
  dateLivraisonEffective?: Date | null;
  statut: string;
  notes?: string | null;
  lignes: BonLivraisonLigneDoc[];
  adresseLivraison?: { adresse?: string; ville?: string; codePostal?: string } | null;
}

function getStatutBLLabel(statut: string): string {
  const labels: Record<string, string> = {
    BROUILLON: 'Brouillon',
    CONFIRME: 'Confirmé',
    LIVRE: 'Livré',
    ANNULE: 'Annulé',
  };
  return labels[statut] || statut;
}

export async function generateBonLivraisonPDF(bl: BonLivraisonDoc): Promise<Buffer> {
  await refreshCompanyInfo();

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 28 });
      const chunks: Buffer[] = [];
      const margin = 28;
      const pageW = doc.page.width;
      const tableW = pageW - margin * 2;

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // ── En-tête ──────────────────────────────────────────────────────────────
      const logoPath = resolveAttestationLogoPath();
      const logoBoxW = 260;
      const rightBoxX = pageW - margin - 190;

      if (logoPath) {
        doc.image(logoPath, margin, 22, { fit: [logoBoxW, 58] });
      } else {
        doc.font('Helvetica-Bold').fontSize(18).fillColor('#0b1b55')
          .text(COMPANY_INFO.name, margin, 30, { width: logoBoxW });
      }

      doc.font('Helvetica-Bold').fontSize(18).fillColor('#0b1b55')
        .text('BON DE LIVRAISON', rightBoxX, 28, { width: 190, align: 'right' });
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#374151')
        .text(`Réf. : ${bl.ref}`, rightBoxX, 54, { width: 190, align: 'right' });

      let blHeaderY = 74;
      if (bl.commande?.typeDocument) {
        const typeLabel = bl.commande.typeDocument === 'SERVICE' ? 'Prestation de service' : 'Vente de produits';
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0b1b55')
          .text(`Type : ${typeLabel}`, rightBoxX, blHeaderY, { width: 190, align: 'right' });
        blHeaderY += 14;
      }

      doc.font('Helvetica').fontSize(9).fillColor('#111827')
        .text(`Date BL : ${formatDate(bl.dateBonLivraison)}`, rightBoxX, blHeaderY, { width: 190, align: 'right' });
      blHeaderY += 13;

      if (bl.commande) {
        doc.text(`Commande : ${bl.commande.ref}`, rightBoxX, blHeaderY, { width: 190, align: 'right' });
        blHeaderY += 13;
      }
      if (bl.dateLivraisonEffective) {
        doc.text(`Livraison : ${formatDate(bl.dateLivraisonEffective)}`, rightBoxX, blHeaderY, { width: 190, align: 'right' });
        blHeaderY += 13;
      }

      // ── Blocs Émetteur / Client ──────────────────────────────────────────────
      const y = Math.max(118, blHeaderY + 16);
      const leftW = 230;
      const rightW = tableW - leftW - 20;
      const rightX = margin + leftW + 20;
      const boxH = partiesBoxHeight(doc, leftW - 16); // s'adapte aux champs renseignés

      doc.rect(margin, y, leftW, boxH).fillColor('#e5e7eb').fill();
      doc.rect(rightX, y, rightW, boxH).lineWidth(1).strokeColor('#6b7280').stroke();

      doc.font('Helvetica').fontSize(8).fillColor('#374151')
        .text('Émetteur', margin + 8, y - 12)
        .text('Adressé à', rightX + 8, y - 12);

      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0b1b55')
        .text(COMPANY_INFO.name, margin + 8, y + 10, { width: leftW - 16 });
      doc.font('Helvetica').fontSize(8).fillColor('#111827')
        .text([COMPANY_INFO.address, [COMPANY_INFO.city, COMPANY_INFO.pays].filter(Boolean).join(', ')].filter(Boolean).join('\n'), margin + 8, y + 25, { width: leftW - 16, lineGap: 1 });

      drawLabeledFields(doc, emitterFields(), margin + 8, y + 53, leftW - 16);

      const client = bl.client;
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827')
        .text(client.nomEntreprise || '-', rightX + 8, y + 10, { width: rightW - 16 });
      doc.font('Helvetica').fontSize(9).fillColor('#111827')
        .text([client.siegeAdresse, client.siegeVille, client.siegePays].filter(Boolean).join(' - '), rightX + 8, y + 30, { width: rightW - 16, lineGap: 1 });

      drawLabeledFields(doc, [
        { label: 'RC', value: client.siegeRC },
        { label: 'NIF', value: client.siegeNIF },
        { label: 'AI', value: client.siegeAI },
        { label: 'NIS', value: client.siegeNIS },
        { label: 'NIN', value: client.siegeNIN },
        { label: 'BP', value: client.siegeBP },
      ], rightX + 8, y + 55, rightW - 16, 9, 13);

      let afterPartiesY = y + boxH + 8;

      // ── Site / Adresse de livraison ──────────────────────────────────────────
      if (bl.site || bl.adresseLivraison) {
        const infoLigne = bl.site
          ? `Site : ${bl.site.nom}${bl.site.ville ? ` — ${bl.site.ville}` : ''}`
          : `Adresse de livraison : ${[bl.adresseLivraison?.adresse, bl.adresseLivraison?.codePostal, bl.adresseLivraison?.ville].filter(Boolean).join(', ')}`;
        doc.font('Helvetica').fontSize(9).fillColor('#374151')
          .text(infoLigne, margin, afterPartiesY, { width: tableW });
        afterPartiesY = doc.y + 6;
      }

      if (bl.commande?.refBonCommandeClient) {
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827')
          .text(`Selon le bon de commande "${bl.commande.refBonCommandeClient}"`, margin, afterPartiesY, { width: tableW });
        afterPartiesY = doc.y + 6;
      }

      // ── Tableau des lignes ───────────────────────────────────────────────────
      // Colonnes : Désignation | Qté commandée | Déjà livré | Qté ce BL | Restant | Unité
      const cols = { designation: 215, qteCmd: 62, qteDeja: 62, qteLiv: 62, qteRest: 62, unite: tableW - 215 - 62 * 4 };
      const xCols = {
        designation: margin,
        qteCmd: margin + cols.designation,
        qteDeja: margin + cols.designation + cols.qteCmd,
        qteLiv: margin + cols.designation + cols.qteCmd + cols.qteDeja,
        qteRest: margin + cols.designation + cols.qteCmd + cols.qteDeja + cols.qteLiv,
        unite: margin + cols.designation + cols.qteCmd + cols.qteDeja + cols.qteLiv + cols.qteRest,
      };

      let tableY = afterPartiesY + 10;

      doc.font('Helvetica').fontSize(8).fillColor('#6b7280')
        .text('Quantités exprimées en unités contractuelles', margin, tableY, { width: tableW, align: 'right' });
      tableY += 14;

      // En-tête tableau
      doc.rect(margin, tableY, tableW, 22).fillColor('#e5e7eb').fill();
      doc.lineWidth(1).strokeColor('#6b7280').rect(margin, tableY, tableW, 22).stroke();
      doc.moveTo(xCols.qteCmd, tableY).lineTo(xCols.qteCmd, tableY + 22).stroke();
      doc.moveTo(xCols.qteDeja, tableY).lineTo(xCols.qteDeja, tableY + 22).stroke();
      doc.moveTo(xCols.qteLiv, tableY).lineTo(xCols.qteLiv, tableY + 22).stroke();
      doc.moveTo(xCols.qteRest, tableY).lineTo(xCols.qteRest, tableY + 22).stroke();
      doc.moveTo(xCols.unite, tableY).lineTo(xCols.unite, tableY + 22).stroke();

      doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827');
      doc.text('Désignation', xCols.designation + 5, tableY + 7, { width: cols.designation - 10 });
      doc.text('Qté cmd.', xCols.qteCmd + 5, tableY + 7, { width: cols.qteCmd - 10, align: 'center' });
      doc.text('Déjà livré', xCols.qteDeja + 3, tableY + 7, { width: cols.qteDeja - 6, align: 'center' });
      doc.text('Ce BL', xCols.qteLiv + 5, tableY + 7, { width: cols.qteLiv - 10, align: 'center' });
      doc.text('Restant', xCols.qteRest + 5, tableY + 7, { width: cols.qteRest - 10, align: 'center' });
      doc.text('Unité', xCols.unite + 5, tableY + 7, { width: cols.unite - 10, align: 'center' });

      tableY += 22;
      const minTableH = 180;
      const tableBodyStart = tableY;

      for (const ligne of bl.lignes) {
        doc.font('Helvetica-Bold').fontSize(9);
        const libelleH = doc.heightOfString(ligne.libelle, { width: cols.designation - 10, lineGap: 1 });
        let descH = 0;
        if (ligne.description) {
          doc.font('Helvetica-Bold').fontSize(8);
          descH = doc.heightOfString(ligne.description, { width: cols.designation - 10, lineGap: 1 });
        }
        const rowH = Math.max(28, libelleH + descH + 16);

        doc.rect(margin, tableY, tableW, rowH).lineWidth(0.8).strokeColor('#9ca3af').stroke();
        doc.moveTo(xCols.qteCmd, tableY).lineTo(xCols.qteCmd, tableY + rowH).stroke();
        doc.moveTo(xCols.qteDeja, tableY).lineTo(xCols.qteDeja, tableY + rowH).stroke();
        doc.moveTo(xCols.qteLiv, tableY).lineTo(xCols.qteLiv, tableY + rowH).stroke();
        doc.moveTo(xCols.qteRest, tableY).lineTo(xCols.qteRest, tableY + rowH).stroke();
        doc.moveTo(xCols.unite, tableY).lineTo(xCols.unite, tableY + rowH).stroke();

        doc.font('Helvetica-Bold').fontSize(9).fillColor('#111827')
          .text(ligne.libelle, xCols.designation + 5, tableY + 7, { width: cols.designation - 10 });
        if (ligne.description) {
          doc.font('Helvetica-Bold').fontSize(8).fillColor('#111827')
            .text(ligne.description, xCols.designation + 5, tableY + 7 + libelleH + 2, { width: cols.designation - 10 });
        }

        const qteCmd = ligne.quantiteCommandee ?? ligne.quantiteLivree;
        const qteDeja = n(ligne.quantiteDejaLivree);
        const qteRestante = Math.max(0, qteCmd - qteDeja - n(ligne.quantiteLivree));

        doc.font('Helvetica').fontSize(9).fillColor('#111827');
        doc.text(qteCmd != null ? String(n(qteCmd)) : '—', xCols.qteCmd + 5, tableY + 7, { width: cols.qteCmd - 10, align: 'center' });
        doc.text(String(qteDeja), xCols.qteDeja + 5, tableY + 7, { width: cols.qteDeja - 10, align: 'center' });
        doc.font('Helvetica-Bold').fillColor('#0b1b55')
          .text(String(n(ligne.quantiteLivree)), xCols.qteLiv + 5, tableY + 7, { width: cols.qteLiv - 10, align: 'center' });
        doc.font('Helvetica').fillColor(qteRestante === 0 ? '#16a34a' : '#6b7280')
          .text(String(qteRestante), xCols.qteRest + 5, tableY + 7, { width: cols.qteRest - 10, align: 'center' });
        doc.fillColor('#111827')
          .text(ligne.unite || '—', xCols.unite + 5, tableY + 7, { width: cols.unite - 10, align: 'center' });

        tableY += rowH;

        if (tableY > doc.page.height - 160) {
          doc.addPage();
          tableY = 50;
        }
      }

      // Remplir hauteur minimale
      if (tableY < tableBodyStart + minTableH) {
        const remaining = tableBodyStart + minTableH - tableY;
        doc.rect(margin, tableY, tableW, remaining).lineWidth(0.8).strokeColor('#9ca3af').stroke();
        doc.moveTo(xCols.qteCmd, tableY).lineTo(xCols.qteCmd, tableY + remaining).stroke();
        doc.moveTo(xCols.qteDeja, tableY).lineTo(xCols.qteDeja, tableY + remaining).stroke();
        doc.moveTo(xCols.qteLiv, tableY).lineTo(xCols.qteLiv, tableY + remaining).stroke();
        doc.moveTo(xCols.qteRest, tableY).lineTo(xCols.qteRest, tableY + remaining).stroke();
        doc.moveTo(xCols.unite, tableY).lineTo(xCols.unite, tableY + remaining).stroke();
        tableY += remaining;
      }

      // ── Notes ────────────────────────────────────────────────────────────────
      if (bl.notes) {
        tableY += 10;
        doc.font('Helvetica').fontSize(8).fillColor('#374151')
          .text(`Notes : ${bl.notes}`, margin, tableY, { width: tableW });
        tableY = doc.y + 12;
      } else {
        tableY += 16;
      }

      // ── Zones de signature ───────────────────────────────────────────────────
      const signH = 70;
      const signGap = 20;
      const signW = (tableW - signGap) / 2;
      const maxSignY = doc.page.height - signH - 66; // laisse la place au pied de page légal

      if (tableY + signH > maxSignY) {
        doc.addPage();
        tableY = 50;
      }

      const signY = Math.min(tableY + 10, maxSignY);

      // Boîte Émetteur
      doc.rect(margin, signY, signW, signH).lineWidth(0.8).strokeColor('#9ca3af').stroke();
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#374151')
        .text('Signature Émetteur', margin + 8, signY + 6, { width: signW - 16 });
      doc.font('Helvetica').fontSize(8).fillColor('#6b7280')
        .text(COMPANY_INFO.name, margin + 8, signY + 20, { width: signW - 16 });
      doc.text('Date : _______________', margin + 8, signY + signH - 18, { width: signW - 16 });

      // Boîte Récepteur
      const signRX = margin + signW + signGap;
      doc.rect(signRX, signY, signW, signH).lineWidth(0.8).strokeColor('#9ca3af').stroke();
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#374151')
        .text('Signature Récepteur', signRX + 8, signY + 6, { width: signW - 16 });
      doc.font('Helvetica').fontSize(8).fillColor('#6b7280')
        .text(bl.client.nomEntreprise, signRX + 8, signY + 20, { width: signW - 16 });
      doc.text('Date : _______________', signRX + 8, signY + signH - 18, { width: signW - 16 });

      // ── Pied de page ─────────────────────────────────────────────────────────
      drawLegalFooter(doc);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// ============ Fiche prévisionnelle (planning des passages d'un contrat) ============
// Mise en page sobre : noir sur blanc, tableau quadrillé, en-têtes grisés.

const FP = {
  marge: 36,
  texte: '#000000',
  secondaire: '#404040',
  trait: '#7f7f7f',
  fondEntete: '#e6e6e6',
  fondGroupe: '#f2f2f2',
};

function drawFicheFooter(doc: PDFKit.PDFDocument, page: number, total: number) {
  const m = FP.marge;
  const y = doc.page.height - 44;
  const contact = [
    COMPANY_INFO.name,
    COMPANY_INFO.address ? [COMPANY_INFO.address, COMPANY_INFO.city].filter(Boolean).join(', ') : '',
    COMPANY_INFO.phone ? `Tél : ${COMPANY_INFO.phone}` : '',
    COMPANY_INFO.email ? `Email : ${COMPANY_INFO.email}` : '',
    COMPANY_INFO.website ? `Web : ${COMPANY_INFO.website}` : '',
  ].filter(Boolean).join('  |  ');
  const legal = [
    COMPANY_INFO.rc ? `RC : ${COMPANY_INFO.rc}` : '',
    COMPANY_INFO.nif ? `NIF : ${COMPANY_INFO.nif}` : '',
    COMPANY_INFO.ai ? `AI : ${COMPANY_INFO.ai}` : '',
    COMPANY_INFO.nis ? `NIS : ${COMPANY_INFO.nis}` : '',
    COMPANY_INFO.capitalSocial ? `Capital social : ${COMPANY_INFO.capitalSocial}` : '',
  ].filter(Boolean).join('  |  ');
  const w = doc.page.width - m * 2 - 60;

  doc.moveTo(m, y - 6).lineTo(doc.page.width - m, y - 6).lineWidth(0.5).strokeColor(FP.trait).stroke();
  doc.font('Helvetica').fontSize(7).fillColor(FP.secondaire).text(contact, m, y, { width: w, lineBreak: false, ellipsis: true });
  if (legal) doc.text(legal, m, y + 10, { width: w, lineBreak: false, ellipsis: true });
  doc.text(`Page ${page}/${total}`, doc.page.width - m - 60, y, { width: 60, align: 'right', lineBreak: false });
}

function libellePeriodeFiche(p: { debut: string | null; fin: string | null }): string {
  const f = (j: string) => format(new Date(`${j}T12:00:00Z`), 'dd/MM/yyyy');
  if (p.debut && p.fin) return `Période du ${f(p.debut)} au ${f(p.fin)}`;
  if (p.debut) return `À partir du ${f(p.debut)}`;
  if (p.fin) return `Jusqu'au ${f(p.fin)}`;
  return 'Ensemble des passages planifiés';
}

export async function generateFichePrevisionnellePDF(
  data: import('./fiche-previsionnelle.service.js').FichePrevisionnelleData
): Promise<Buffer> {
  await refreshCompanyInfo();
  // « Alger, le … » : ville des documents (Paramètres → Entreprise), pas la commune du siège
  const reglage = await prisma.companySettings.findFirst({ select: { villeDocuments: true } }).catch(() => null);
  const villeDocuments = reglage?.villeDocuments?.trim() || 'Alger';

  return new Promise((resolve, reject) => {
    try {
      const m = FP.marge;
      const doc = new PDFDocument({ size: 'A4', margins: { top: m, left: m, right: m, bottom: 20 }, bufferPages: true });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const W = doc.page.width - m * 2;
      const bas = doc.page.height - 60; // au-delà : pied de page
      const pad = 4;
      let y = 28;

      const trait = () => doc.lineWidth(0.5).strokeColor(FP.trait);
      const cadre = (x: number, yy: number, w: number, h: number, fond?: string) => {
        if (fond) doc.rect(x, yy, w, h).fillColor(fond).fill();
        trait(); doc.rect(x, yy, w, h).stroke();
      };

      // ── En-tête : logo + référence ─────────────────────────────────────────
      const logoPath = resolveAttestationLogoPath();
      if (logoPath) {
        try { doc.image(logoPath, m, y, { fit: [210, 56] }); } catch { /* logo illisible : on continue sans */ }
      } else {
        doc.font('Helvetica-Bold').fontSize(14).fillColor(FP.texte).text(COMPANY_INFO.name, m, y + 18, { width: 260 });
      }
      const rx = m + W - 200;
      const ville = villeDocuments;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(FP.texte).text(`Réf. : ${data.ref}`, rx, y + 14, { width: 200, align: 'right' });
      doc.font('Helvetica').fontSize(9).text(`${ville ? `${ville}, le` : 'Le'} ${formatDate(data.dateEmission)}`, rx, y + 27, { width: 200, align: 'right' });
      y += 66;
      doc.moveTo(m, y).lineTo(m + W, y).lineWidth(0.8).strokeColor(FP.texte).stroke();
      y += 12;

      // ── Titre ──────────────────────────────────────────────────────────────
      doc.font('Helvetica-Bold').fontSize(14).fillColor(FP.texte).text(data.titre.toUpperCase(), m, y, { width: W, align: 'center' });
      y = doc.y + 2;
      doc.font('Helvetica').fontSize(9.5).fillColor(FP.secondaire).text(libellePeriodeFiche(data.periode), m, y, { width: W, align: 'center' });
      y = doc.y + 12;

      // ── Bloc Client / Contrat ──────────────────────────────────────────────
      const colW = W / 2;
      const labelW = 82;
      const lignesClient: Array<[string, string]> = [['Client', data.client.nomEntreprise]];
      if (data.client.adresse) lignesClient.push(['Adresse', data.client.adresse]);
      if (data.client.contact) lignesClient.push(['Contact', data.client.contact]);
      if (data.sites.length) lignesClient.push([data.sites.length > 1 ? `Sites (${data.sites.length})` : 'Site', data.sites.map((s) => s.nom).join(', ')]);

      const lignesContrat: Array<[string, string]> = [];
      const convention = [data.contrat.ref, data.contrat.nom].filter(Boolean).join(' - ');
      if (convention) lignesContrat.push(['Convention', convention]);
      lignesContrat.push(['Type', data.contrat.type]);
      if (data.contrat.conventionDebut || data.contrat.conventionFin) {
        lignesContrat.push(['Durée', [data.contrat.conventionDebut ? `du ${formatDate(data.contrat.conventionDebut)}` : '', data.contrat.conventionFin ? `au ${formatDate(data.contrat.conventionFin)}` : ''].filter(Boolean).join(' ')]);
      }
      if (data.contrat.prestations.length) lignesContrat.push(['Prestations', data.contrat.prestations.join(', ')]);
      if (data.colonnes.bc && data.contrat.bonsCommande.length) {
        lignesContrat.push(['N° BC', data.contrat.bonsCommande.join(', ')]);
      }

      const hauteurChamps = (lignes: Array<[string, string]>) => {
        doc.font('Helvetica').fontSize(8.5);
        return lignes.reduce((h, [, v]) => h + Math.max(12, doc.heightOfString(v, { width: colW - labelW - pad * 3 }) + 2), 0);
      };
      const champs = (lignes: Array<[string, string]>, x: number, yy: number) => {
        for (const [label, valeur] of lignes) {
          doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FP.texte).text(`${label} :`, x + pad * 2, yy, { width: labelW });
          doc.font('Helvetica').fontSize(8.5).text(valeur, x + pad * 2 + labelW, yy, { width: colW - labelW - pad * 3 });
          yy += Math.max(12, doc.heightOfString(valeur, { width: colW - labelW - pad * 3 }) + 2);
        }
      };
      const hTitreBloc = 15;
      const hBloc = Math.max(hauteurChamps(lignesClient), hauteurChamps(lignesContrat)) + 10;
      cadre(m, y, colW, hTitreBloc, FP.fondEntete);
      cadre(m + colW, y, colW, hTitreBloc, FP.fondEntete);
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FP.texte)
        .text('CLIENT', m + pad * 2, y + 4, { width: colW - pad * 4 })
        .text('CONTRAT', m + colW + pad * 2, y + 4, { width: colW - pad * 4 });
      y += hTitreBloc;
      cadre(m, y, colW, hBloc);
      cadre(m + colW, y, colW, hBloc);
      champs(lignesClient, m, y + 5);
      champs(lignesContrat, m + colW, y + 5);
      y += hBloc + 10;

      // ── Récapitulatif (une ligne) ──────────────────────────────────────────
      const nb = (n: number, sing: string, plur: string) => `${n} ${(n > 1 ? plur : sing).toLowerCase()}`;
      const recap = [
        nb(data.totaux.operations, data.libelles.operation, data.libelles.operations),
        data.avecControles ? nb(data.totaux.controles, data.libelles.controle, data.libelles.controles) : '',
        data.colonnes.prix && data.totaux.montantHT > 0 ? `montant prévisionnel ${formatMontant(data.totaux.montantHT)} DA HT` : '',
      ].filter(Boolean).join(', ');
      doc.font('Helvetica-Bold').fontSize(9).fillColor(FP.texte).text('Récapitulatif : ', m, y, { continued: true });
      doc.font('Helvetica').text(`${recap}.`);
      y = doc.y + 8;

      // ── Tableau des passages (un seul tableau, sites/mois en lignes de séparation)
      type Col = { titre: string; largeur: number | 'flex'; align?: 'left' | 'right' | 'center' };
      const cols: Record<string, Col> = { num: { titre: 'N°', largeur: 24, align: 'center' } };
      if (data.colonnes.date) cols.date = { titre: 'Date prévue', largeur: 92 };
      cols.nature = { titre: 'Nature', largeur: data.colonnes.prestations ? 92 : 'flex' };
      if (data.colonnes.site) cols.site = { titre: 'Site', largeur: 96 };
      if (data.colonnes.prestations) cols.prestations = { titre: 'Prestations', largeur: 'flex' };
      if (data.colonnes.bc) cols.bc = { titre: 'N° BC', largeur: 72 };
      if (data.colonnes.statut) cols.statut = { titre: 'Statut', largeur: 48, align: 'center' };
      if (data.colonnes.prix) cols.prix = { titre: 'Montant HT', largeur: 68, align: 'right' };
      const fixe = Object.values(cols).reduce((s, c) => s + (c.largeur === 'flex' ? 0 : c.largeur), 0);
      const nbFlex = Object.values(cols).filter((c) => c.largeur === 'flex').length || 1;
      const pos: Record<string, { x: number; w: number }> = {};
      let cx = m;
      for (const [cle, c] of Object.entries(cols)) {
        const w = c.largeur === 'flex' ? (W - fixe) / nbFlex : c.largeur;
        pos[cle] = { x: cx, w };
        cx += w;
      }

      const grille = (yy: number, h: number, fond?: string) => {
        cadre(m, yy, W, h, fond);
        trait();
        for (const p of Object.values(pos).slice(1)) doc.moveTo(p.x, yy).lineTo(p.x, yy + h).stroke();
      };
      const cellule = (cle: string, texte: string, yy: number, opts: { gras?: boolean; italique?: boolean } = {}) => {
        doc.font(opts.gras ? 'Helvetica-Bold' : opts.italique ? 'Helvetica-Oblique' : 'Helvetica').fontSize(8.5).fillColor(FP.texte)
          .text(texte, pos[cle].x + pad, yy, { width: pos[cle].w - pad * 2, align: cols[cle].align ?? 'left' });
      };

      const enTeteTableau = () => {
        grille(y, 16, FP.fondEntete);
        for (const cle of Object.keys(cols)) cellule(cle, cols[cle].titre, y + 4.5, { gras: true });
        y += 16;
      };
      const ligneGroupe = (g: (typeof data.groupes)[number], suite = false) => {
        cadre(m, y, W, 15, FP.fondGroupe);
        const titre = `${g.titre}${g.sousTitre ? ` - ${g.sousTitre}` : ''}${suite ? ' (suite)' : ''}`;
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FP.texte).text(titre, m + pad, y + 4, { width: W * 0.68, lineBreak: false, ellipsis: true });
        const compte = [
          g.nbOperations ? nb(g.nbOperations, data.libelles.operation, data.libelles.operations) : '',
          g.nbControles ? nb(g.nbControles, data.libelles.controle, data.libelles.controles) : '',
        ].filter(Boolean).join(', ');
        doc.font('Helvetica').fontSize(8).text(compte, m + W * 0.68, y + 4, { width: W * 0.32 - pad, align: 'right', lineBreak: false });
        y += 15;
      };
      const ligneTotal = (libelle: string, montant: number, gras: boolean) => {
        cadre(m, y, W, 15, gras ? FP.fondEntete : undefined);
        trait(); doc.moveTo(pos.prix.x, y).lineTo(pos.prix.x, y + 15).stroke();
        doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(FP.texte)
          .text(libelle, m + pad, y + 4, { width: pos.prix.x - m - pad * 2, align: 'right' })
          .text(formatMontant(montant), pos.prix.x + pad, y + 4, { width: pos.prix.w - pad * 2, align: 'right' });
        y += 15;
      };

      if (!data.groupes.length) {
        cadre(m, y, W, 30);
        doc.font('Helvetica-Oblique').fontSize(9).fillColor(FP.secondaire)
          .text('Aucun passage prévu sur la période et les critères sélectionnés.', m, y + 10, { width: W, align: 'center' });
        y += 40;
      } else {
        if (y + 16 + 15 + 15 > bas) { doc.addPage(); y = m; }
        enTeteTableau();
        let numero = 0;
        for (const g of data.groupes) {
          if (y + 15 + 15 > bas) { doc.addPage(); y = m; enTeteTableau(); }
          ligneGroupe(g);
          for (const l of g.lignes) {
            const prestations = l.prestations.join(', ') || '-';
            doc.font('Helvetica').fontSize(8.5);
            const hauteurs = [
              doc.heightOfString(l.typeLibelle, { width: pos.nature.w - pad * 2 }) + (l.avenant ? 10 : 0),
              cols.prestations ? doc.heightOfString(prestations, { width: pos.prestations.w - pad * 2 }) : 0,
              cols.site ? doc.heightOfString(l.siteNom, { width: pos.site.w - pad * 2 }) : 0,
              cols.bc ? doc.heightOfString(l.bonsCommande.join(', ') || '-', { width: pos.bc.w - pad * 2 }) : 0,
            ];
            const h = Math.max(15, ...hauteurs.map((x) => x + 6));
            if (y + h > bas) { doc.addPage(); y = m; enTeteTableau(); ligneGroupe(g, true); }

            grille(y, h);
            const ty = y + 4;
            cellule('num', String(++numero), ty);
            if (cols.date) cellule('date', l.dateLibelle, ty);
            cellule('nature', l.typeLibelle, ty, { gras: l.type === 'OPERATION' });
            if (l.avenant) {
              doc.font('Helvetica').fontSize(7.5).fillColor(FP.secondaire)
                .text(l.avenant, pos.nature.x + pad, doc.y, { width: pos.nature.w - pad * 2 });
            }
            if (cols.site) cellule('site', l.siteNom, ty);
            if (cols.prestations) cellule('prestations', prestations, ty);
            if (cols.bc) cellule('bc', l.bonsCommande.join(', ') || '-', ty);
            if (cols.statut) cellule('statut', l.realise ? 'Réalisé' : 'Prévu', ty);
            if (cols.prix) {
              cellule('prix', l.type === 'CONTROLE' ? 'Inclus' : l.montantHT != null ? formatMontant(l.montantHT) : '-', ty, { italique: l.type === 'CONTROLE' });
            }
            y += h;
          }
          if (cols.prix && g.montantHT > 0 && data.groupes.length > 1) {
            if (y + 15 > bas) { doc.addPage(); y = m; enTeteTableau(); }
            ligneTotal(`Sous-total ${g.titre}`, g.montantHT, false);
          }
        }
        if (cols.prix && data.totaux.montantHT > 0) {
          if (y + 15 > bas) { doc.addPage(); y = m; enTeteTableau(); }
          ligneTotal('Total prévisionnel HT (DA)', data.totaux.montantHT, true);
        }
        y += 12;
      }

      // ── Observations ───────────────────────────────────────────────────────
      if (data.observations.trim()) {
        doc.font('Helvetica').fontSize(8.5);
        const hObs = doc.heightOfString(data.observations, { width: W - pad * 4 }) + 24;
        if (y + hObs > bas) { doc.addPage(); y = m; }
        cadre(m, y, W, hObs);
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FP.texte).text('Observations :', m + pad * 2, y + 6);
        doc.font('Helvetica').fontSize(8.5).text(data.observations, m + pad * 2, y + 18, { width: W - pad * 4 });
        y += hObs + 12;
      }

      // ── Signatures ─────────────────────────────────────────────────────────
      if (data.bonPourAccord) {
        const hSig = 80;
        if (y + hSig > bas) { doc.addPage(); y = m; }
        const sw = (W - 20) / 2;
        const signature = (x: number, titre: string, sousTitre: string) => {
          cadre(x, y, sw, hSig);
          doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FP.texte).text(titre, x + pad * 2, y + 6, { width: sw - pad * 4 });
          doc.font('Helvetica').fontSize(8).fillColor(FP.secondaire).text(sousTitre, x + pad * 2, y + 18, { width: sw - pad * 4 });
          doc.text('Date :', x + pad * 2, y + hSig - 16);
        };
        signature(m, `Pour ${COMPANY_INFO.name}`, 'Cachet et signature');
        signature(m + sw + 20, `Bon pour accord - ${data.client.nomEntreprise}`, 'Nom, qualité, cachet et signature');
        y += hSig + 10;
      }

      // ── Pied de page sur chaque page ───────────────────────────────────────
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i);
        drawFicheFooter(doc, i + 1, range.count);
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
