import ExcelJS from 'exceljs';
import path from 'path';
import fs from 'fs';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { prisma } from '../config/database.js';
import { AppError } from '../lib/errors.js';
import { formatDateFr as formatDate } from '../utils/date.utils.js';
import { compareNumeros, comparateurDispositifs } from '../utils/natural-sort.js';
import { analyserPeriode, LIBELLE_NIVEAU } from './analyse-tendances.service.js';
import logger from '../lib/logger.js';
import { cheminLogoEntreprise } from '../utils/logo.js';

// ── Polices ───────────────────────────────────────────────────────────────────
// Chargement des polices Liberation (installées via apt fonts-liberation)
const FONT_PATHS = [
  ['/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', 'Liberation'],
  ['/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', 'LiberationBold'],
  // macOS fallback (dev)
  ['/System/Library/Fonts/Helvetica.ttc', 'Liberation'],
  ['/Library/Fonts/Arial.ttf', 'Liberation'],
];
for (const [fp, name] of FONT_PATHS) {
  try { if (fs.existsSync(fp)) GlobalFonts.registerFromPath(fp, name); } catch (_) { /* optionnel */ }
}
const FONT = 'Liberation, Arial, sans-serif';

// ── Couleurs ──────────────────────────────────────────────────────────────────
const COLORS: Record<string, string> = {
  Mouches:    '#4472C4',
  Moustiques: '#ED7D31',
  Abeilles:   '#70AD47',
  Papillon:   '#FFC000',
  Autres:     '#7030A0',
  RAS:        '#70AD47',
  CAS:        '#FF4444',
  CON:        '#4472C4',
  EBR:        '#ED7D31',
  INAC:       '#767676',
  RT:         '#A9D18E',
  NT:         '#FFC000',
  SOU:        '#C9C9C9',
};
const FALLBACK = ['#4472C4', '#ED7D31', '#70AD47', '#FFC000', '#7030A0', '#FF4444', '#A9D18E'];
const getColor = (key: string, i: number) => COLORS[key] ?? FALLBACK[i % FALLBACK.length];

const ESPECES = ['Mouches', 'Moustiques', 'Abeilles', 'Papillon', 'Autres'] as const;

// ── Légende abréviations ──────────────────────────────────────────────────────
const LEGENDE_ETATS = [
  { code: 'RAS',  label: 'Rien à signaler',  description: 'Dispositif en bon état, aucune anomalie' },
  { code: 'CON',  label: 'Consommé',         description: 'Appât consommé totalement' },
  { code: 'EBR',  label: 'Ébréché / Abîmé',  description: 'Dispositif endommagé, nécessite vérification' },
  { code: 'CAS',  label: 'Cassé',            description: 'Dispositif cassé, remplacement nécessaire' },
  { code: 'NT',   label: 'Non trouvé',       description: 'Dispositif introuvable sur site' },
  { code: 'RT',   label: 'Remplacé',         description: 'Dispositif remplacé lors de la visite' },
  { code: 'INAC', label: 'Inactif',          description: 'Dispositif temporairement désactivé' },
  { code: 'SOU',  label: 'Souris',           description: 'Présence de souris détectée dans la boîte' },
];
const LEGENDE_INSECTES = [
  { code: 'Mouches',    label: 'Mouches',    description: 'Mouches domestiques' },
  { code: 'Moustiques', label: 'Moustiques', description: 'Moustiques (toutes espèces)' },
  { code: 'Abeilles',   label: 'Abeilles',   description: 'Abeilles et espèces apparentées' },
  { code: 'Papillon',   label: 'Papillons',  description: 'Papillons / lépidoptères' },
  { code: 'Autres',     label: 'Autres',     description: 'Autres insectes volants non classifiés' },
];
const LEGENDE_TYPES = [
  { code: 'FK',    label: 'Fly Killer',      description: 'Destructeur d\'insectes volants (lampe UV)' },
  { code: 'Boite', label: 'Boîte appât',     description: 'Station d\'appâtage rodenticide' },
  { code: 'Piège', label: 'Piège mécanique', description: 'Piège mécanique (feuilles « Pièges »)' },
  { code: 'Colle', label: 'Plaque de colle', description: 'Piège à glu / plaque de colle (feuilles « Colles »)' },
];

// ── Styles ExcelJS ────────────────────────────────────────────────────────────
const HDR_FILL: ExcelJS.FillPattern  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
const TOT_FILL: ExcelJS.FillPattern  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDAE3F3' } };
const LEG_FILL: ExcelJS.FillPattern  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
const BORDER: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFB8CCE4' } };
const ALL_BORDERS = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  row.fill = HDR_FILL;
  row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  row.height = 22;
  row.eachCell((c) => { c.border = ALL_BORDERS; });
}

function styleTotal(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FF1F3864' } };
  row.fill = TOT_FILL;
  row.eachCell((c) => { c.border = ALL_BORDERS; });
}

// Logo de l'entreprise en haut de chaque feuille (comme les rapports faits à la main)
let logoFeuille: { workbook: ExcelJS.Workbook; imageId: number } | null = null;

function addTitle(sheet: ExcelJS.Worksheet, title: string, nbCols: number) {
  if (logoFeuille && sheet.rowCount === 0) {
    sheet.addImage(logoFeuille.imageId, { tl: { col: 0, row: 0 }, ext: { width: 240, height: 64 }, editAs: 'oneCell' } as any);
    for (let i = 0; i < 4; i++) sheet.addRow([]).height = 17;
  }
  const row = sheet.addRow([title]);
  row.font = { bold: true, size: 12, color: { argb: 'FF1F3864' } };
  row.height = 20;
  if (nbCols > 1) sheet.mergeCells(row.number, 1, row.number, nbCols);
  sheet.addRow([]);
}

function autosize(sheet: ExcelJS.Worksheet) {
  sheet.columns.forEach((col) => {
    let max = 10;
    col.eachCell?.({ includeEmpty: false }, (c) => {
      const len = String(c.value ?? '').length;
      if (len > max) max = len;
    });
    col.width = Math.min(max + 2, 50);
  });
}

// ── Pivot ─────────────────────────────────────────────────────────────────────
function pivotCount(rows: { zone: string; key: string }[]): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const { zone, key } of rows) {
    if (!m.has(zone)) m.set(zone, new Map());
    m.get(zone)!.set(key, (m.get(zone)!.get(key) ?? 0) + 1);
  }
  return m;
}

function pivotSum(rows: { zone: string; key: string; value: number }[]): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const { zone, key, value } of rows) {
    if (!m.has(zone)) m.set(zone, new Map());
    m.get(zone)!.set(key, (m.get(zone)!.get(key) ?? 0) + value);
  }
  return m;
}

// ── Arrondi max vers un "beau" chiffre pour l'axe ───────────────────────────
function niceMax(v: number): number {
  if (v <= 0) return 10;
  const exp   = Math.pow(10, Math.floor(Math.log10(v)));
  const coeff = v / exp;
  const nice  = coeff <= 1 ? 1 : coeff <= 2 ? 2 : coeff <= 5 ? 5 : 10;
  return nice * exp;
}

// ── Rendu graphique — barres groupées, adaptatif ──────────────────────────────
// ≤ 8 zones → barres verticales  |  > 8 zones → barres horizontales
// Retourne [buffer, hauteurPixels] pour calibrer l'embed Excel
async function renderBarChart(
  zones: string[],
  series: { label: string; data: number[] }[],
  title: string,
): Promise<[Buffer, number] | null> {
  const activeSeries = series.filter((s) => s.data.some((v) => v > 0));
  if (zones.length === 0 || activeSeries.length === 0) return null;

  const n   = zones.length;
  const m   = activeSeries.length;
  const axM = niceMax(Math.max(...activeSeries.flatMap((s) => s.data), 1));

  if (n <= 8) {
    // ── VERTICAL ────────────────────────────────────────────────────────────
    const PAD_TOP    = 54;
    const PAD_LEFT   = 50;
    const PAD_RIGHT  = 28;
    const CHART_H    = 260;
    const labelAngle = n > 5 ? -50 : -38;
    const labelFontSz = n > 5 ? 9 : 10;
    const labelMaxPx  = n > 5 ? 78 : 90;
    const PAD_LABELS  = n > 5 ? 82 : 68;
    const PAD_LEGEND  = 32;
    const CANVAS_H    = PAD_TOP + CHART_H + PAD_LABELS + PAD_LEGEND;

    const MIN_BAR_W = 10;
    const BAR_GAP   = 2;
    const CANVAS_W  = Math.max(820, Math.ceil(PAD_LEFT + PAD_RIGHT + n * ((m * MIN_BAR_W + (m - 1) * BAR_GAP) / 0.65)));
    const chartW    = CANVAS_W - PAD_LEFT - PAD_RIGHT;
    const groupStep = chartW / n;
    const groupW    = groupStep * 0.65;
    const groupOff  = (groupStep - groupW) / 2;
    const barW      = Math.max(MIN_BAR_W, (groupW - BAR_GAP * (m - 1)) / m);

    const canvas = createCanvas(CANVAS_W, CANVAS_H);
    const ctx    = canvas.getContext('2d');

    ctx.fillStyle = '#F7F9FC'; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(PAD_LEFT - 4, PAD_TOP - 4, chartW + 8, CHART_H + 8);

    ctx.fillStyle = '#1E3A5F'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(title, PAD_LEFT + chartW / 2, 27);

    for (let t = 0; t <= 5; t++) {
      const val = Math.round((axM * t) / 5);
      const y   = PAD_TOP + CHART_H - (t / 5) * CHART_H;
      if (t > 0) { ctx.setLineDash([4, 5]); ctx.strokeStyle = '#DDE3EC'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(PAD_LEFT, y); ctx.lineTo(PAD_LEFT + chartW, y); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = '#8896A8'; ctx.font = `9px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(String(val), PAD_LEFT - 7, y);
    }
    ctx.strokeStyle = '#BDC7D8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PAD_LEFT, PAD_TOP + CHART_H); ctx.lineTo(PAD_LEFT + chartW, PAD_TOP + CHART_H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(PAD_LEFT, PAD_TOP); ctx.lineTo(PAD_LEFT, PAD_TOP + CHART_H); ctx.stroke();

    const BASE_Y = PAD_TOP + CHART_H;
    for (let zi = 0; zi < n; zi++) {
      const gLeft = PAD_LEFT + groupStep * zi + groupOff;
      const gCX   = PAD_LEFT + groupStep * zi + groupStep / 2;
      for (let si = 0; si < m; si++) {
        const val = activeSeries[si].data[zi] ?? 0;
        if (!val) continue;
        const h = Math.max((val / axM) * CHART_H, 3);
        const x = gLeft + si * (barW + BAR_GAP);
        const r = Math.min(3, barW / 3, h / 3);
        ctx.fillStyle = getColor(activeSeries[si].label, si);
        ctx.beginPath(); ctx.moveTo(x, BASE_Y); ctx.lineTo(x, BASE_Y - h + r);
        ctx.quadraticCurveTo(x, BASE_Y - h, x + r, BASE_Y - h);
        ctx.lineTo(x + barW - r, BASE_Y - h);
        ctx.quadraticCurveTo(x + barW, BASE_Y - h, x + barW, BASE_Y - h + r);
        ctx.lineTo(x + barW, BASE_Y); ctx.closePath(); ctx.fill();
        if (barW >= 14) { ctx.fillStyle = '#3D4B5C'; ctx.font = `bold ${Math.min(9, barW - 2)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(String(val), x + barW / 2, BASE_Y - h - 2); }
      }
      ctx.save(); ctx.translate(gCX, BASE_Y + 6); ctx.rotate((labelAngle * Math.PI) / 180);
      ctx.fillStyle = '#556070'; ctx.font = `${labelFontSz}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      let lbl = zones[zi];
      while (lbl.length > 1 && ctx.measureText(lbl + '…').width > labelMaxPx) lbl = lbl.slice(0, -1);
      if (lbl !== zones[zi]) lbl += '…';
      ctx.fillText(lbl, 0, 0); ctx.restore();
    }

    ctx.font = `10px ${FONT}`;
    const items = activeSeries.map((s, i) => ({ label: s.label, color: getColor(s.label, i), w: 13 + 5 + ctx.measureText(s.label).width + 14 }));
    const totalW = items.reduce((a, b) => a + b.w, 0);
    let lx = PAD_LEFT + Math.max(0, (chartW - totalW) / 2);
    const LEG_Y = PAD_TOP + CHART_H + PAD_LABELS + 6;
    for (const item of items) {
      ctx.fillStyle = item.color; ctx.beginPath(); ctx.roundRect(lx, LEG_Y, 11, 11, 2); ctx.fill();
      ctx.fillStyle = '#445060'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(item.label, lx + 15, LEG_Y + 5);
      lx += item.w; if (lx > PAD_LEFT + chartW - 30) lx = PAD_LEFT;
    }

    return [Buffer.from(canvas.toBuffer('image/png')), CANVAS_H];

  } else {
    // ── HORIZONTAL (> 8 zones) ───────────────────────────────────────────────
    const PAD_TOP    = 50;
    const PAD_LEFT   = 172; // espace pour les noms de zones
    const PAD_RIGHT  = 24;
    const PAD_BOTTOM = 32; // axe X valeurs
    const PAD_LEGEND = 28;
    const BAR_H      = 9;
    const BAR_GAP    = 2;
    const GROUP_GAP  = 10;
    const CHART_W    = 640;
    const groupH     = m * BAR_H + (m - 1) * BAR_GAP;
    const groupStep  = groupH + GROUP_GAP;
    const CANVAS_W   = PAD_LEFT + CHART_W + PAD_RIGHT;
    const CANVAS_H   = PAD_TOP + n * groupStep + GROUP_GAP + PAD_BOTTOM + PAD_LEGEND;

    const canvas = createCanvas(CANVAS_W, CANVAS_H);
    const ctx    = canvas.getContext('2d');

    ctx.fillStyle = '#F7F9FC'; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(PAD_LEFT - 4, PAD_TOP - 4, CHART_W + 8, n * groupStep + GROUP_GAP + 8);

    ctx.fillStyle = '#1E3A5F'; ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(title, PAD_LEFT + CHART_W / 2, 26);

    // Grille verticale + axe X
    for (let t = 0; t <= 5; t++) {
      const val = Math.round((axM * t) / 5);
      const x   = PAD_LEFT + (t / 5) * CHART_W;
      if (t > 0) { ctx.setLineDash([4, 5]); ctx.strokeStyle = '#DDE3EC'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, PAD_TOP); ctx.lineTo(x, PAD_TOP + n * groupStep + GROUP_GAP); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = '#8896A8'; ctx.font = `8px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(String(val), x, PAD_TOP + n * groupStep + GROUP_GAP + 5);
    }
    ctx.strokeStyle = '#BDC7D8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PAD_LEFT, PAD_TOP); ctx.lineTo(PAD_LEFT, PAD_TOP + n * groupStep + GROUP_GAP); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(PAD_LEFT, PAD_TOP + n * groupStep + GROUP_GAP); ctx.lineTo(PAD_LEFT + CHART_W, PAD_TOP + n * groupStep + GROUP_GAP); ctx.stroke();

    // Barres + labels zones
    for (let zi = 0; zi < n; zi++) {
      const gTop = PAD_TOP + GROUP_GAP / 2 + zi * groupStep;
      const gMid = gTop + groupH / 2;

      ctx.fillStyle = '#445060'; ctx.font = `9px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      let lbl = zones[zi];
      while (lbl.length > 1 && ctx.measureText(lbl + '…').width > PAD_LEFT - 12) lbl = lbl.slice(0, -1);
      if (lbl !== zones[zi]) lbl += '…';
      ctx.fillText(lbl, PAD_LEFT - 8, gMid);

      for (let si = 0; si < m; si++) {
        const val = activeSeries[si].data[zi] ?? 0;
        if (!val) continue;
        const w = Math.max((val / axM) * CHART_W, 2);
        const y = gTop + si * (BAR_H + BAR_GAP);
        const r = Math.min(2, BAR_H / 3);
        ctx.fillStyle = getColor(activeSeries[si].label, si);
        ctx.beginPath(); ctx.moveTo(PAD_LEFT, y + BAR_H); ctx.lineTo(PAD_LEFT, y + r);
        ctx.quadraticCurveTo(PAD_LEFT, y, PAD_LEFT + r, y);
        ctx.lineTo(PAD_LEFT + w - r, y); ctx.quadraticCurveTo(PAD_LEFT + w, y, PAD_LEFT + w, y + r);
        ctx.lineTo(PAD_LEFT + w, y + BAR_H); ctx.closePath(); ctx.fill();
        if (w > 22) { ctx.fillStyle = '#FFFFFF'; ctx.font = `bold 7px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(val), PAD_LEFT + w / 2, y + BAR_H / 2); }
      }
    }

    // Légende
    const LEG_Y = CANVAS_H - PAD_LEGEND + 4;
    ctx.font = `10px ${FONT}`;
    const items = activeSeries.map((s, i) => ({ label: s.label, color: getColor(s.label, i), w: 13 + 4 + ctx.measureText(s.label).width + 14 }));
    const totalW = items.reduce((a, b) => a + b.w, 0);
    let lx = PAD_LEFT + Math.max(0, (CHART_W - totalW) / 2);
    for (const item of items) {
      ctx.fillStyle = item.color; ctx.beginPath(); ctx.roundRect(lx, LEG_Y, 11, 11, 2); ctx.fill();
      ctx.fillStyle = '#445060'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(item.label, lx + 14, LEG_Y + 5);
      lx += item.w; if (lx > PAD_LEFT + CHART_W - 30) lx = PAD_LEFT;
    }

    return [Buffer.from(canvas.toBuffer('image/png')), CANVAS_H];
  }
}

async function embedChart(
  workbook: ExcelJS.Workbook,
  sheet: ExcelJS.Worksheet,
  result: [Buffer, number] | null,
  afterRow: number,
) {
  if (!result) return;
  const [buf, imgH] = result;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const imgId = workbook.addImage({ buffer: buf as any, extension: 'png' });
  sheet.addImage(imgId, {
    tl: { col: 0, row: afterRow },
    ext: { width: 860, height: imgH },
    editAs: 'oneCell',
  });
  // Réserver des lignes proportionnelles à la hauteur (≈ 18px par ligne)
  const rowsToReserve = Math.ceil(imgH / 18) + 2;
  for (let i = 0; i < rowsToReserve; i++) sheet.addRow([]);
}

// ── Service principal ─────────────────────────────────────────────────────────
export const fieldReportService = {
  async generateSiteHistoryReport(siteId: string, dateFrom: Date, dateTo: Date, generatedById: string) {
    const site = await prisma.site.findUnique({
      where: { id: siteId },
      include: { client: { select: { nomEntreprise: true } } },
    });
    if (!site) throw new AppError(404, 'Site introuvable');

    const interventions = await prisma.fieldIntervention.findMany({
      where: {
        siteId,
        statut: { in: ['SUBMITTED', 'VALIDATED'] },
        dateIntervention: { gte: dateFrom, lte: dateTo },
      },
      include: {
        controls: {
          include: {
            device: {
              select: {
                id: true, type: true, displayNumber: true, nom: true,
                zone: { select: { nom: true, ordre: true } },
              },
            },
            insectCounts: true,
          },
        },
      },
      orderBy: { dateIntervention: 'asc' },
    });

    if (interventions.length === 0) throw new AppError(400, 'Aucune donnée sur cette période');

    // Types de dispositifs : le mode détermine la feuille du rapport
    const deviceTypes = await prisma.deviceTypeConfig.findMany();
    const typeConfig = new Map(deviceTypes.map((t) => [t.code, t]));
    const SHORT_LABELS: Record<string, string> = { BAIT_STATION: 'Boite', MECHANICAL_TRAP: 'Piège', GLUE_TRAP: 'Colle', FLYING_INSECT_KILLER: 'FK' };
    // Nom d'un type dans l'Excel : « Désignation Excel » des Paramètres, sinon nom court historique, sinon libellé
    const nomExcel = (type: string) => typeConfig.get(type)?.designationExcel?.trim() || SHORT_LABELS[type] || typeConfig.get(type)?.label || type;
    // Nom d'une famille de feuilles (boîtes, FK…) : la désignation du type s'il est seul, sinon celle du type principal
    const nomFamille = (types: string[], principal: string, defaut: string) => {
      const uniques = [...new Set(types)];
      const ref = uniques.length === 1 ? uniques[0] : (typeConfig.has(principal) ? principal : uniques[0]);
      return (ref && typeConfig.get(ref)?.designationExcel?.trim()) || defaut;
    };
    const typesDeMode = (...modes: string[]) => deviceTypes.filter((t) => modes.includes(t.mode)).map((t) => t.code);

    // ── Collecte brute ────────────────────────────────────────────────────────
    // inclus : compté dans les synthèses / graphes (case « Compter dans les rapports de tendances »)
    type RawFK   = { visite: string; date: string; zone: string; typeLabel: string; num: string; counts: Record<string, number>; obs: string; inclus: boolean };
    type RawCtrl = { visite: string; date: string; zone: string; typeLabel: string; num: string; etat: string; obs: string; inclus: boolean };

    const fkRows:    RawFK[]   = [];
    const boiteRows: RawCtrl[] = [];
    const typesFK = new Set<string>();
    const typesBoite = new Set<string>();
    // Pièges regroupés par type de dispositif : pièges mécaniques et colles ont chacun leurs feuilles
    const piegeRowsByType = new Map<string, RawCtrl[]>();

    for (const fi of interventions) {
      const dateStr = formatDate(fi.dateIntervention);
      const visite  = fi.type === 'OPERATION' ? 'Opération de traitement' : 'Visite de contrôle';

      // Dans chaque visite : par type (ordre des paramètres) puis par numéro croissant (2 avant 10)
      // (site numéroté par zone : zone puis numéro)
      const parDispositif = comparateurDispositifs(fi.controls, (c) => c.device);
      const controlsTries = [...fi.controls].sort((a, b) =>
        (typeConfig.get(a.device.type)?.ordre ?? 999) - (typeConfig.get(b.device.type)?.ordre ?? 999)
        || parDispositif(a, b));

      for (const ctrl of controlsTries) {
        const zone      = ctrl.device.zone?.nom ?? '—';
        const num       = String(ctrl.device.displayNumber ?? '');
        const obs       = ctrl.observation ?? '';
        const type      = ctrl.device.type;
        const config    = typeConfig.get(type);
        const mode      = config?.mode ?? 'PIEGE';
        // Désignation Excel (Paramètres → Dispositifs), sinon nom court historique, sinon libellé
        const typeLabel = nomExcel(type);
        const inclus    = config?.inclureTendances ?? true;

        if (mode === 'COMPTAGE') {
          const counts: Record<string, number> = { Mouches: 0, Moustiques: 0, Abeilles: 0, Papillon: 0, Autres: 0 };
          for (const ic of ctrl.insectCounts) {
            if (ic.espece in counts) counts[ic.espece] = ic.count;
            else counts['Autres'] += ic.count;
          }
          fkRows.push({ visite, date: dateStr, zone, typeLabel, num, counts, obs, inclus });
          typesFK.add(type);
        } else if (mode === 'GOLIATH') {
          // Goliath : renseigné par l'applicateur sur la fiche terrain, mais absent du rapport de tendance
          continue;
        } else if (mode === 'APPATAGE') {
          boiteRows.push({ visite, date: dateStr, zone, typeLabel, num, etat: ctrl.statusCode ?? '', obs, inclus });
          typesBoite.add(type);
        } else {
          const list = piegeRowsByType.get(type) ?? [];
          list.push({ visite, date: dateStr, zone, typeLabel, num, etat: ctrl.statusCode ?? '', obs, inclus });
          piegeRowsByType.set(type, list);
        }
      }
    }

    const workbook = new ExcelJS.Workbook();
    // Nom de feuille Excel valide et unique (31 caractères max, sans [ ] : * ? / \)
    const nomsPris = new Set<string>();
    const nomFeuille = (brut: string) => {
      const base = brut.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Feuille';
      let nom = base;
      for (let i = 2; nomsPris.has(nom.toLowerCase()); i++) nom = `${base.slice(0, 28)} ${i}`;
      nomsPris.add(nom.toLowerCase());
      return nom;
    };
    workbook.creator = 'RhsControler';
    const logo = await cheminLogoEntreprise();
    logoFeuille = null;
    if (logo) {
      const ext = path.extname(logo).slice(1).toLowerCase();
      if (['png', 'jpeg', 'jpg', 'gif'].includes(ext)) {
        logoFeuille = { workbook, imageId: workbook.addImage({ filename: logo, extension: (ext === 'jpg' ? 'jpeg' : ext) as 'png' | 'jpeg' | 'gif' }) };
      }
    }
    workbook.created = new Date();

    // ── 0. SYNTHÈSE — analyse des tendances de la période (règles, voir analyse-tendances.service) ──
    try {
      const analyse = await analyserPeriode(siteId, dateFrom, dateTo);
      if (analyse) {
        const shSyn = workbook.addWorksheet(nomFeuille('Synthèse'));
        shSyn.properties.tabColor = { argb: 'FF16A34A' };
        shSyn.getColumn(1).width = 16;
        shSyn.getColumn(2).width = 22;
        for (let c = 3; c <= 6; c++) shSyn.getColumn(c).width = 20;
        addTitle(shSyn, `SYNTHÈSE — ${site.nom} — du ${formatDate(dateFrom)} au ${formatDate(dateTo)}`, 6);
        const niv = shSyn.addRow([`Niveau : ${LIBELLE_NIVEAU[analyse.niveau]}`]);
        niv.font = { bold: true, size: 12, color: { argb: analyse.niveau === 'PREOCCUPANTE' ? 'FFB91C1C' : analyse.niveau === 'A_SURVEILLER' ? 'FFB45309' : 'FF15803D' } };
        shSyn.mergeCells(niv.number, 1, niv.number, 6);
        shSyn.addRow([]);

        // Évolution visite par visite sur la période
        const avecBoites = analyse.evolution.some((e) => e.boites !== '—');
        const avecPieges = analyse.evolution.some((e) => e.pieges !== '—');
        const avecFK = analyse.evolution.some((e) => e.fk !== null);
        styleHeader(shSyn.addRow(['Date', 'Opération / visite', ...(avecBoites ? ['Boîtes consommées'] : []), ...(avecPieges ? ['Pièges avec capture'] : []), ...(avecFK ? ['Insectes volants'] : []), 'Anomalies matériel']));
        for (const e of analyse.evolution) {
          const r = shSyn.addRow([formatDate(e.date), e.visite, ...(avecBoites ? [e.boites] : []), ...(avecPieges ? [e.pieges] : []), ...(avecFK ? [e.fk ?? ''] : []), e.anomalies]);
          r.eachCell((c) => { c.border = ALL_BORDERS; });
        }
        shSyn.addRow([]);

        // Texte de l'analyse (dernière visite de la période comparée aux précédentes)
        const ligneTexte = (t: string, opts: { gras?: boolean; couleur?: string; retrait?: boolean } = {}) => {
          const r = shSyn.addRow([opts.retrait ? `   • ${t}` : t]);
          r.font = { bold: !!opts.gras, color: opts.couleur ? { argb: opts.couleur } : undefined };
          r.alignment = { wrapText: true, vertical: 'top' };
          shSyn.mergeCells(r.number, 1, r.number, 6);
          r.height = Math.max(16, Math.ceil(t.length / 110) * 15);
        };
        for (const b of analyse.blocs) {
          if (b.type === 'titre') ligneTexte(`ANALYSE DE LA DERNIÈRE VISITE (${formatDate(analyse.evolution[analyse.evolution.length - 1].date)})`, { gras: true, couleur: 'FF1F3864' });
          else if (b.type === 'sousTitre') { shSyn.addRow([]); ligneTexte(b.texte, { gras: true }); }
          else if (b.type === 'texte') ligneTexte(b.texte);
          else if (b.type === 'liste') b.items.forEach((it) => ligneTexte(it, { retrait: true }));
          else if (b.type === 'conclusion') { shSyn.addRow([]); ligneTexte(b.texte, { gras: true }); (b.items ?? []).forEach((it) => ligneTexte(it, { retrait: true })); }
          // le tableau d'évolution est déjà en tête de feuille
        }
      }
    } catch (err) {
      logger.warn({ err }, 'Synthèse Excel indisponible');
    }

    // ── 1. LÉGENDE ────────────────────────────────────────────────────────────
    const shLeg = workbook.addWorksheet(nomFeuille('Légende'));
    shLeg.properties.tabColor = { argb: 'FF1F3864' };

    addTitle(shLeg, 'LÉGENDE — ÉTATS DES DISPOSITIFS', 3);
    styleHeader(shLeg.addRow(['Code', 'Libellé', 'Description']));
    for (const e of LEGENDE_ETATS) {
      const r = shLeg.addRow([e.code, e.label, e.description]);
      r.getCell(1).font = { bold: true, color: { argb: 'FF1F3864' } };
      r.fill = LEG_FILL; r.eachCell((c) => { c.border = ALL_BORDERS; });
    }
    shLeg.addRow([]);
    addTitle(shLeg, 'ESPÈCES D\'INSECTES (Fly Killers)', 3);
    styleHeader(shLeg.addRow(['Espèce', 'Libellé', 'Description']));
    for (const e of LEGENDE_INSECTES) {
      const r = shLeg.addRow([e.code, e.label, e.description]);
      r.getCell(1).font = { bold: true, color: { argb: 'FF1F3864' } };
      r.fill = LEG_FILL; r.eachCell((c) => { c.border = ALL_BORDERS; });
    }
    shLeg.addRow([]);
    addTitle(shLeg, 'TYPES DE DISPOSITIFS', 3);
    styleHeader(shLeg.addRow(['Code', 'Libellé', 'Description']));
    // Types réellement configurés (Paramètres → Dispositifs), avec leur désignation Excel
    const legendeTypes = deviceTypes.filter((t) => t.actif && t.mode !== 'GOLIATH').length
      ? deviceTypes.filter((t) => t.actif && t.mode !== 'GOLIATH')
          .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
          .map((t) => ({ code: nomExcel(t.code), label: t.label, description: { APPATAGE: 'Station d\'appâtage (feuilles boîtes)', PIEGE: 'Piège (feuilles pièges / colles)', COMPTAGE: 'Destructeur d\'insectes (feuilles FK)' }[t.mode as string] ?? '' }))
      : LEGENDE_TYPES;
    for (const e of legendeTypes) {
      const r = shLeg.addRow([e.code, e.label, e.description]);
      r.getCell(1).font = { bold: true, color: { argb: 'FF1F3864' } };
      r.fill = LEG_FILL; r.eachCell((c) => { c.border = ALL_BORDERS; });
    }
    autosize(shLeg);

    // ── 2. FK — données brutes ────────────────────────────────────────────────
    const nomFK = nomFamille([...typesFK], 'FLYING_INSECT_KILLER', 'FK');
    const titreFK = nomFK === 'FK' ? 'destructeurs d\'insectes' : nomFK;
    const shFK = workbook.addWorksheet(nomFeuille(nomFK));
    shFK.properties.tabColor = { argb: 'FF4472C4' };
    addTitle(shFK, `Contrôle ${titreFK}`, ESPECES.length + 6);
    styleHeader(shFK.addRow(['Opération / visite', 'Date', 'ZONE', 'Type', 'N°', ...ESPECES, 'Observation']));
    for (const r of fkRows) {
      const row = shFK.addRow([r.visite, r.date, r.zone, r.typeLabel, r.num, ...ESPECES.map((e) => r.counts[e] > 0 ? r.counts[e] : 0), r.obs]);
      row.eachCell((c) => { c.border = ALL_BORDERS; c.alignment = { vertical: 'middle' }; });
    }
    if (fkRows.length === 0) shFK.addRow(['— Aucun destructeur d\'insectes sur cette période —']);
    autosize(shFK);

    // ── 3. FK — synthèse + graphique ─────────────────────────────────────────
    const shGFK = workbook.addWorksheet(nomFeuille(`Graph dynamique ${nomFK}`));
    shGFK.properties.tabColor = { argb: 'FF4472C4' };
    addTitle(shGFK, `Synthèse par zone — ${titreFK}`, ESPECES.length + 2);

    const fkPRows: { zone: string; key: string; value: number }[] = [];
    for (const r of fkRows.filter((r) => r.inclus)) for (const e of ESPECES) fkPRows.push({ zone: r.zone, key: e, value: r.counts[e] ?? 0 });
    const fkPivot     = pivotSum(fkPRows);
    const fkZones     = [...fkPivot.keys()].sort(compareNumeros);
    const fkColTotals: Record<string, number> = {};
    let fkGrandTotal  = 0;

    styleHeader(shGFK.addRow(['Zone', ...ESPECES, 'Total']));
    for (const zone of fkZones) {
      const zm   = fkPivot.get(zone)!;
      const vals = ESPECES.map((e) => zm.get(e) ?? 0);
      const tot  = vals.reduce((a, b) => a + b, 0);
      const row  = shGFK.addRow([zone, ...vals, tot]);
      row.eachCell((c) => { c.border = ALL_BORDERS; c.alignment = { vertical: 'middle' }; });
      ESPECES.forEach((e, i) => { fkColTotals[e] = (fkColTotals[e] ?? 0) + vals[i]; });
      fkGrandTotal += tot;
    }
    if (fkZones.length === 0) shGFK.addRow(['— Aucune donnée FK —']);
    styleTotal(shGFK.addRow(['TOTAL', ...ESPECES.map((e) => fkColTotals[e] ?? 0), fkGrandTotal]));
    autosize(shGFK);

    const fkChart = await renderBarChart(
      fkZones,
      ESPECES.map((e) => ({ label: e, data: fkZones.map((z) => fkPivot.get(z)?.get(e) ?? 0) })),
      'Destructeurs d\'insectes — captures par zone',
    );
    await embedChart(workbook, shGFK, fkChart, shGFK.rowCount + 1);

    // ── Feuilles « état » (données brutes + synthèse/graphique par zone) ─────
    const addEtatSheets = async (opts: {
      rows: RawCtrl[]; rawName: string; graphName: string; tabColor: string;
      rawTitle: string; graphTitle: string; chartTitle: string; emptyLabel: string;
    }) => {
      const { rows, tabColor } = opts;

      const shRaw = workbook.addWorksheet(nomFeuille(opts.rawName));
      shRaw.properties.tabColor = { argb: tabColor };
      addTitle(shRaw, opts.rawTitle, 7);
      styleHeader(shRaw.addRow(['Opération / visite', 'Date', 'ZONE', 'Type', 'N°', 'État', 'Observation']));
      for (const r of rows) {
        const row = shRaw.addRow([r.visite, r.date, r.zone, r.typeLabel, r.num, r.etat, r.obs]);
        row.eachCell((c) => { c.border = ALL_BORDERS; c.alignment = { vertical: 'middle' }; });
      }
      if (rows.length === 0) shRaw.addRow([`— ${opts.emptyLabel} sur cette période —`]);
      autosize(shRaw);

      const etats  = [...new Set(rows.filter((r) => r.inclus).map((r) => r.etat).filter(Boolean))].sort();
      const shG    = workbook.addWorksheet(nomFeuille(opts.graphName));
      shG.properties.tabColor = { argb: tabColor };
      addTitle(shG, opts.graphTitle, etats.length + 2);

      const pivot  = pivotCount(rows.filter((r) => r.inclus && r.etat).map((r) => ({ zone: r.zone, key: r.etat })));
      const zones  = [...pivot.keys()].sort(compareNumeros);
      const colTotals: Record<string, number> = {};
      let grandTotal = 0;

      styleHeader(shG.addRow(['Zone', ...etats, 'Total']));
      for (const zone of zones) {
        const zm   = pivot.get(zone)!;
        const vals = etats.map((e) => zm.get(e) ?? 0);
        const tot  = vals.reduce((a, b) => a + b, 0);
        const row  = shG.addRow([zone, ...vals, tot]);
        row.eachCell((c) => { c.border = ALL_BORDERS; });
        etats.forEach((e, i) => { colTotals[e] = (colTotals[e] ?? 0) + vals[i]; });
        grandTotal += tot;
      }
      if (zones.length === 0) shG.addRow(['— Aucune donnée —']);
      styleTotal(shG.addRow(['TOTAL', ...etats.map((e) => colTotals[e] ?? 0), grandTotal]));
      autosize(shG);

      const chart = await renderBarChart(
        zones,
        etats.map((e) => ({ label: e, data: zones.map((z) => pivot.get(z)?.get(e) ?? 0) })),
        opts.chartTitle,
      );
      await embedChart(workbook, shG, chart, shG.rowCount + 1);
    };

    // ── 4. PIÈGES — une paire de feuilles par type (pièges mécaniques, colles…) ──
    const PIEGE_SHEETS: Record<string, { nom: string; titre: string; tab: string }> = {
      MECHANICAL_TRAP: { nom: 'Pièges',  titre: 'pièges mécaniques', tab: 'FFED7D31' },
      GLUE_TRAP:       { nom: 'Colles',  titre: 'plaques de colle',  tab: 'FFFFC000' },
    };
    const piegeTypes = [...piegeRowsByType.keys()].sort((a, b) =>
      (typeConfig.get(a)?.ordre ?? 0) - (typeConfig.get(b)?.ordre ?? 0) || a.localeCompare(b));
    if (piegeTypes.length === 0) piegeTypes.push('MECHANICAL_TRAP');
    for (const type of piegeTypes) {
      const meta  = PIEGE_SHEETS[type];
      const label = typeConfig.get(type)?.designationExcel?.trim() || meta?.nom || typeConfig.get(type)?.label || type;
      const titre = typeConfig.get(type)?.designationExcel?.trim() || meta?.titre || label.toLowerCase();
      await addEtatSheets({
        rows: piegeRowsByType.get(type) ?? [],
        rawName: label.slice(0, 31),
        graphName: `Graph dynamique ${label.toLowerCase()}`.slice(0, 31),
        tabColor: meta?.tab ?? 'FFED7D31',
        rawTitle: typeConfig.get(type)?.designationExcel?.trim() ? `Contrôle — ${titre}` : `Contrôle des ${titre}`,
        graphTitle: `Synthèse par zone — ${label}`,
        chartTitle: `${label} — états par zone`,
        emptyLabel: `Aucun(e) ${titre}`,
      });
    }

    // ── 5. BOITES ─────────────────────────────────────────────────────────────
    const nomBoite = nomFamille([...typesBoite].length ? [...typesBoite] : typesDeMode('APPATAGE'), 'BAIT_STATION', '');
    await addEtatSheets({
      rows: boiteRows,
      rawName: (nomBoite || 'Boites').slice(0, 31),
      graphName: `Graph dynamique ${nomBoite || 'boite'}`.slice(0, 31),
      tabColor: 'FF70AD47',
      rawTitle: nomBoite ? `Contrôle — ${nomBoite}` : 'Contrôle des boîtes appât',
      graphTitle: `Synthèse par zone — ${nomBoite || 'Boîtes appât'}`,
      chartTitle: `${nomBoite || 'Boîtes appât'} — états par zone`,
      emptyLabel: nomBoite ? `Aucun(e) ${nomBoite}` : 'Aucune boîte',
    });

    // ── Sauvegarde ────────────────────────────────────────────────────────────
    const uploadDir    = path.join(process.cwd(), 'uploads', 'field-reports', siteId);
    fs.mkdirSync(uploadDir, { recursive: true });
    const filename     = `rapport-${dateFrom.toISOString().slice(0, 10)}_${dateTo.toISOString().slice(0, 10)}-${Date.now()}.xlsx`;
    const filePath     = path.join(uploadDir, filename);
    await workbook.xlsx.writeFile(filePath);

    const titre         = `Rapport tendance — ${site.nom} — ${formatDate(dateFrom)} au ${formatDate(dateTo)}`;
    const relativePath  = `uploads/field-reports/${siteId}/${filename}`;

    // Plus de « versions » : regénérer la même période remplace le rapport existant (date et auteur mis à jour)
    const existant = await prisma.fieldReport.findFirst({
      where: { siteId, xlsxPath: { not: null }, dateDebut: dateFrom, dateFin: dateTo },
      orderBy: { generatedAt: 'desc' },
    });
    if (existant) {
      const ancienChemin = existant.xlsxPath!;
      const report = await prisma.fieldReport.update({
        where: { id: existant.id },
        data: { titre, xlsxPath: relativePath, misAJourParId: generatedById, misAJourLe: new Date() },
      });
      const doc = await prisma.siteDocument.findFirst({ where: { siteId, path: ancienChemin } });
      if (doc) await prisma.siteDocument.update({ where: { id: doc.id }, data: { titre, filename, path: relativePath } });
      else await prisma.siteDocument.create({ data: { siteId, titre, type: 'rapport', filename, path: relativePath, annee: dateFrom.getFullYear(), uploadedById: generatedById } });
      try { fs.unlinkSync(path.join(process.cwd(), ancienChemin)); } catch { /* fichier déjà absent */ }
      return report;
    }

    const report = await prisma.fieldReport.create({
      data: {
        siteId,
        dateDebut: dateFrom,
        dateFin: dateTo,
        version: 1,
        statut: 'FINAL',
        titre,
        xlsxPath: relativePath,
        generatedById,
      },
    });

    await prisma.siteDocument.create({
      data: {
        siteId,
        titre,
        type: 'rapport',
        filename,
        path: relativePath,
        annee: dateFrom.getFullYear(),
        uploadedById: generatedById,
      },
    });

    return report;
  },
};

export default fieldReportService;
