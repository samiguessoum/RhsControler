/**
 * Analyse des tendances automatique d'un site.
 *
 * Compare une visite (fiche terrain) aux visites précédentes du même site et rédige une analyse
 * à partir de règles simples sur les chiffres : évolution de l'activité des rongeurs (boîtes,
 * pièges), insectes volants (FK), zones à activité répétée (« points chauds »), anomalies du
 * matériel qui persistent, blattes et fourmis, puis une conclusion avec des recommandations.
 *
 * Aucune intelligence artificielle : chaque phrase s'appuie sur un chiffre vérifiable, et les
 * mêmes chiffres donnent toujours le même texte. Les seuils se règlent dans les Paramètres.
 */
import { prisma } from '../config/database.js';
import { compareNumeros } from '../utils/natural-sort.js';
import type { BlocRapport } from './rapport-ecrit.service.js';

// ─── Réglages ────────────────────────────────────────────────────────────────

export interface ReglagesAnalyse {
  /** États de contrôle qui signalent une activité de nuisibles (appât consommé, souris…) */
  codesActivite: string[];
  /** États qui signalent un problème de matériel (abîmé, cassé, non trouvé…) */
  codesAnomalie: string[];
  /** Écart, en points de pourcentage, à partir duquel l'activité est « en hausse » ou « en baisse » */
  seuilVariationPoints: number;
  /** Écart relatif (%) pour les insectes volants */
  seuilVariationFK: number;
  /** Nombre de visites de suite avec activité pour qu'une zone soit un « point chaud » */
  visitesPointChaud: number;
  /** Taux d'activité (%) à partir duquel la situation est jugée préoccupante */
  seuilAlerteTaux: number;
  /** Nombre de visites précédentes comparées */
  nbVisitesComparees: number;
}

export const REGLAGES_DEFAUT: ReglagesAnalyse = {
  codesActivite: ['CON', 'SOU'],
  codesAnomalie: ['EBR', 'CAS', 'NT'],
  seuilVariationPoints: 10,
  seuilVariationFK: 20,
  visitesPointChaud: 2,
  seuilAlerteTaux: 30,
  nbVisitesComparees: 3,
};

const borne = (v: unknown, min: number, max: number, defaut: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut;
};

export function normaliserReglages(brut: unknown): ReglagesAnalyse {
  const r = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
  const codes = (v: unknown, d: string[]) =>
    Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().toUpperCase()).filter(Boolean))].slice(0, 30) : d;
  return {
    codesActivite: codes(r.codesActivite, REGLAGES_DEFAUT.codesActivite),
    codesAnomalie: codes(r.codesAnomalie, REGLAGES_DEFAUT.codesAnomalie),
    seuilVariationPoints: borne(r.seuilVariationPoints, 1, 100, REGLAGES_DEFAUT.seuilVariationPoints),
    seuilVariationFK: borne(r.seuilVariationFK, 1, 500, REGLAGES_DEFAUT.seuilVariationFK),
    visitesPointChaud: Math.round(borne(r.visitesPointChaud, 2, 6, REGLAGES_DEFAUT.visitesPointChaud)),
    seuilAlerteTaux: borne(r.seuilAlerteTaux, 1, 100, REGLAGES_DEFAUT.seuilAlerteTaux),
    nbVisitesComparees: Math.round(borne(r.nbVisitesComparees, 1, 12, REGLAGES_DEFAUT.nbVisitesComparees)),
  };
}

export async function lireReglages(): Promise<ReglagesAnalyse> {
  const s = await prisma.companySettings.findFirst({ select: { analyseTendances: true } });
  return normaliserReglages(s?.analyseTendances);
}

// ─── Données d'une visite ────────────────────────────────────────────────────

/** Forme minimale d'une fiche terrain utilisée par l'analyse (testable sans base). */
export interface FicheAnalyse {
  id: string;
  date: Date;
  type: string; // OPERATION | VISITE
  controls: {
    deviceId: string;
    statusCode: string | null;
    device: { type: string; displayNumber: string; zone: { nom: string } | null };
    insectCounts: { espece: string; count: number }[];
  }[];
  simpleChecks: { category: string; subType: string | null; statut: string | null }[];
}

export type ModeType = 'APPATAGE' | 'PIEGE' | 'COMPTAGE' | 'GOLIATH' | string;
export interface TypeInfo { mode: ModeType; label: string; numerote: boolean }

interface Famille { controles: number; activite: number; anomalies: number }
interface Mesures {
  fiche: FicheAnalyse;
  boites: Famille;
  pieges: Famille;
  /** zone → nombre de dispositifs avec activité (boîtes + pièges) */
  activiteParZone: Map<string, number>;
  /** dispositifs avec activité → libellé */
  actifs: Map<string, string>;
  /** dispositifs en anomalie → { libellé, code } */
  anomalies: Map<string, { libelle: string; code: string }>;
  fkTotal: number;
  fkParEspece: Map<string, number>;
  fkParDispositif: Map<string, { libelle: string; total: number }>;
  aFK: boolean;
  blattes: boolean;
  fourmis: boolean;
  aGoliath: boolean;
  aTornado: boolean;
  souris: boolean;
}

const ESPECES = ['Mouches', 'Moustiques', 'Abeilles', 'Papillons', 'Autres'];
const especeDe = (e: string) => ESPECES.find((x) => x.toLowerCase().slice(0, 5) === e.toLowerCase().slice(0, 5)) ?? 'Autres';

function mesurer(fiche: FicheAnalyse, types: Map<string, TypeInfo>, reglages: ReglagesAnalyse): Mesures {
  const m: Mesures = {
    fiche,
    boites: { controles: 0, activite: 0, anomalies: 0 },
    pieges: { controles: 0, activite: 0, anomalies: 0 },
    activiteParZone: new Map(), actifs: new Map(), anomalies: new Map(),
    fkTotal: 0, fkParEspece: new Map(), fkParDispositif: new Map(), aFK: false,
    blattes: false, fourmis: false, aGoliath: false, aTornado: false, souris: false,
  };
  const activite = new Set(reglages.codesActivite);
  const anomalie = new Set(reglages.codesAnomalie);

  for (const c of fiche.controls) {
    const t = types.get(c.device.type);
    const mode = t?.mode ?? 'PIEGE';
    const zone = c.device.zone?.nom?.trim() || 'Site';
    const libelle = `${t?.label ?? c.device.type}${t?.numerote === false ? '' : ` N° ${c.device.displayNumber}`} (${zone})`;
    const code = (c.statusCode ?? '').toUpperCase();

    if (mode === 'APPATAGE' || mode === 'PIEGE') {
      if (!code || code === 'INAC') continue; // non contrôlé ou désactivé : hors calcul
      const f = mode === 'APPATAGE' ? m.boites : m.pieges;
      f.controles++;
      if (activite.has(code)) {
        f.activite++;
        m.actifs.set(c.deviceId, libelle);
        m.activiteParZone.set(zone, (m.activiteParZone.get(zone) ?? 0) + 1);
        if (code === 'SOU') m.souris = true;
      }
      if (anomalie.has(code)) {
        f.anomalies++;
        m.anomalies.set(c.deviceId, { libelle, code });
      }
    } else if (mode === 'COMPTAGE') {
      m.aFK = true;
      let total = 0;
      for (const ic of c.insectCounts) {
        const e = especeDe(ic.espece);
        m.fkParEspece.set(e, (m.fkParEspece.get(e) ?? 0) + ic.count);
        total += ic.count;
      }
      m.fkTotal += total;
      m.fkParDispositif.set(c.deviceId, { libelle, total });
      if (anomalie.has(code)) m.anomalies.set(c.deviceId, { libelle, code });
    } else if (mode === 'GOLIATH') {
      const tornado = /tornado/i.test(c.device.type) || /tornado/i.test(t?.label ?? '');
      if (tornado) { m.aTornado = true; if (code === 'PAS_OK') m.fourmis = true; }
      else { m.aGoliath = true; if (code === 'PAS_OK') m.blattes = true; }
    }
  }
  for (const s of fiche.simpleChecks) {
    if (s.category === 'GOLIATH') { m.aGoliath = true; if (s.statut === 'PAS_OK') m.blattes = true; }
  }
  return m;
}

// ─── Rédaction ───────────────────────────────────────────────────────────────

const fmt = (d: Date) => {
  const x = new Date(d);
  return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`;
};
const pct = (n: number, sur: number) => (sur > 0 ? Math.round((n / sur) * 100) : 0);
const pl = (n: number, un: string, plusieurs?: string) => `${n} ${n > 1 ? (plusieurs ?? `${un}s`) : un}`;
const joindre = (l: string[]) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);
const nomVisite = (f: FicheAnalyse) => (f.type === 'OPERATION' ? 'Opération' : 'Visite de contrôle');

export type Tendance = 'hausse' | 'baisse' | 'stable';
export type Niveau = 'MAITRISEE' | 'A_SURVEILLER' | 'PREOCCUPANTE';

export const LIBELLE_NIVEAU: Record<Niveau, string> = {
  MAITRISEE: 'Situation maîtrisée',
  A_SURVEILLER: 'Situation à surveiller',
  PREOCCUPANTE: 'Situation préoccupante',
};

function tendanceTaux(actuel: number, precedent: number, seuil: number): Tendance {
  const d = actuel - precedent;
  return d >= seuil ? 'hausse' : d <= -seuil ? 'baisse' : 'stable';
}
function tendanceFK(actuel: number, precedent: number, seuil: number): Tendance {
  if (precedent === 0) return actuel > 0 ? 'hausse' : 'stable';
  const d = ((actuel - precedent) / precedent) * 100;
  return d >= seuil ? 'hausse' : d <= -seuil ? 'baisse' : 'stable';
}
const texteTendance: Record<Tendance, string> = { hausse: 'activité en hausse', baisse: 'activité en baisse', stable: 'activité stable' };

const CODES_LIBELLES: Record<string, string> = { EBR: 'abîmé', CAS: 'cassé', NT: 'non trouvé' };

export interface ResultatAnalyse {
  niveau: Niveau;
  /** Blocs prêts à insérer dans le rapport d'opération (titre « Analyse des tendances » compris) */
  blocs: BlocRapport[];
  /** Une phrase de synthèse (reprise dans l'Excel) */
  resume: string;
  /** Une ligne par visite, de la plus ancienne à l'actuelle */
  evolution: { date: Date; visite: string; boites: string; pieges: string; fk: number | null; anomalies: number }[];
  pointsChauds: string[];
  recommandations: string[];
  nbVisitesComparees: number;
}

/**
 * Analyse la dernière fiche de la liste (visite analysée) par rapport aux précédentes.
 * `fiches` : de la plus ancienne à la plus récente.
 */
export function analyser(fiches: FicheAnalyse[], types: Map<string, TypeInfo>, reglages: ReglagesAnalyse): ResultatAnalyse {
  const mesures = fiches.map((f) => mesurer(f, types, reglages));
  const cur = mesures[mesures.length - 1];
  const prev = mesures.length > 1 ? mesures[mesures.length - 2] : null;
  const anciennes = mesures.slice(0, -1);

  const blocs: BlocRapport[] = [{ type: 'titre', texte: 'Analyse des tendances' }];
  const recommandations: string[] = [];
  let alerte = false; // situation préoccupante
  let vigilance = false; // situation à surveiller

  if (!prev) {
    blocs.push({
      type: 'texte',
      texte: "Première visite enregistrée pour ce site : les résultats ci-dessus servent de référence pour l'analyse des prochaines visites.",
    });
  } else {
    blocs.push({
      type: 'texte',
      texte: `Les résultats de cette ${nomVisite(cur.fiche).toLowerCase()} sont comparés ${anciennes.length > 1 ? `aux ${anciennes.length} visites précédentes (du ${fmt(anciennes[0].fiche.date)} au ${fmt(prev.fiche.date)})` : `à la visite du ${fmt(prev.fiche.date)}`}.`,
    });
  }

  // Tableau d'évolution
  const familleTxt = (f: Famille) => (f.controles ? `${f.activite} / ${f.controles} (${pct(f.activite, f.controles)} %)` : '—');
  const evolution = mesures.map((x) => ({
    date: x.fiche.date,
    visite: nomVisite(x.fiche),
    boites: familleTxt(x.boites),
    pieges: familleTxt(x.pieges),
    fk: x.aFK ? x.fkTotal : null,
    anomalies: x.anomalies.size,
  }));
  if (prev) {
    const avecBoites = mesures.some((x) => x.boites.controles);
    const avecPieges = mesures.some((x) => x.pieges.controles);
    const avecFK = mesures.some((x) => x.aFK);
    const colonnes = ['Date', 'Visite', ...(avecBoites ? ['Boîtes consommées'] : []), ...(avecPieges ? ['Pièges avec capture'] : []), ...(avecFK ? ['Insectes volants'] : []), 'Anomalies matériel'];
    blocs.push({
      type: 'tableau',
      titre: 'Évolution sur les dernières visites',
      colonnes,
      lignes: evolution.map((e) => [
        fmt(e.date), e.visite,
        ...(avecBoites ? [e.boites] : []), ...(avecPieges ? [e.pieges] : []), ...(avecFK ? [e.fk === null ? '—' : String(e.fk)] : []),
        String(e.anomalies),
      ]),
    });
  }

  // ── Rongeurs : boîtes et pièges ──
  const phrasesRongeurs: string[] = [];
  const familles: [string, string, Famille, Famille | null][] = [
    ['boîte', 'consommée', cur.boites, prev?.boites ?? null],
    ['piège', 'avec capture', cur.pieges, prev?.pieges ?? null],
  ];
  let tendanceRongeurs: Tendance = 'stable';
  for (const [nom, etat, f, p] of familles) {
    if (!f.controles) continue;
    const taux = pct(f.activite, f.controles);
    const etatAccorde = nom === 'boîte' && f.activite > 1 ? `${etat}s` : etat;
    const controle = `contrôlé${nom === 'boîte' ? 'e' : ''}${f.controles > 1 ? 's' : ''}`;
    let phrase = `${pl(f.activite, nom)} ${etatAccorde} sur ${f.controles} ${controle} (${taux} %)`;
    if (p && p.controles) {
      const tp = pct(p.activite, p.controles);
      const t = tendanceTaux(taux, tp, reglages.seuilVariationPoints);
      phrase += `, contre ${tp} % lors de la visite précédente : ${texteTendance[t]}`;
      if (t === 'hausse') tendanceRongeurs = 'hausse';
      else if (t === 'baisse' && tendanceRongeurs !== 'hausse') tendanceRongeurs = 'baisse';
    }
    phrasesRongeurs.push(`${phrase}.`);
    if (taux >= reglages.seuilAlerteTaux) alerte = true;
    else if (f.activite > 0) vigilance = true;
  }
  if (tendanceRongeurs === 'hausse') alerte = true;
  if (cur.souris) phrasesRongeurs.push('Présence de souris constatée lors de cette visite.');
  if (phrasesRongeurs.length) {
    blocs.push({ type: 'sousTitre', texte: 'Rongeurs' });
    blocs.push({ type: 'liste', items: phrasesRongeurs });
  }

  // ── Points chauds : zones avec activité à plusieurs visites de suite (visite actuelle comprise) ──
  const pointsChauds: string[] = [];
  const zonesActives = [...cur.activiteParZone.keys()].sort(compareNumeros);
  for (const zone of zonesActives) {
    let suite = 0;
    for (let i = mesures.length - 1; i >= 0 && (mesures[i].activiteParZone.get(zone) ?? 0) > 0; i--) suite++;
    if (suite >= reglages.visitesPointChaud) pointsChauds.push(`${zone} : activité relevée lors des ${suite} dernières visites`);
  }
  const ponctuelles = zonesActives.filter((z) => !pointsChauds.some((p) => p.startsWith(`${z} :`)));
  // Dispositifs actifs plusieurs visites de suite
  const repetes = [...cur.actifs.entries()]
    .filter(([id]) => prev?.actifs.has(id))
    .map(([, lib]) => lib)
    .sort(compareNumeros);
  if (pointsChauds.length || ponctuelles.length || repetes.length) {
    blocs.push({ type: 'sousTitre', texte: 'Zones à surveiller' });
    const items = [
      ...pointsChauds.map((p) => `Point chaud — ${p}.`),
      ...(ponctuelles.length ? [`Activité ponctuelle : ${joindre(ponctuelles)}.`] : []),
      ...(repetes.length ? [`Activité sur ${repetes.length > 1 ? 'les mêmes dispositifs' : 'le même dispositif'} qu'à la visite précédente : ${joindre(repetes)}.`] : []),
    ];
    blocs.push({ type: 'liste', items });
  }
  if (pointsChauds.length) alerte = true;

  // ── Insectes volants ──
  if (cur.aFK) {
    const items: string[] = [];
    const detail = ESPECES.map((e) => [e, cur.fkParEspece.get(e) ?? 0] as const).filter(([, n]) => n > 0)
      .map(([e, n]) => `${e.toLowerCase()} ${n}`);
    let phrase = `${pl(cur.fkTotal, 'insecte compté', 'insectes comptés')} dans les destructeurs${detail.length ? ` (${detail.join(', ')})` : ''}`;
    let t: Tendance = 'stable';
    if (prev?.aFK) {
      t = tendanceFK(cur.fkTotal, prev.fkTotal, reglages.seuilVariationFK);
      const ecart = prev.fkTotal ? Math.round(((cur.fkTotal - prev.fkTotal) / prev.fkTotal) * 100) : null;
      phrase += `, contre ${prev.fkTotal} lors de la visite précédente : ${t === 'stable' ? 'niveau stable' : `${t}${ecart !== null ? ` de ${Math.abs(ecart)} %` : ''}`}`;
    }
    items.push(`${phrase}.`);
    const top = [...cur.fkParDispositif.values()].sort((a, b) => b.total - a.total)[0];
    if (top && cur.fkTotal > 0 && cur.fkParDispositif.size > 1 && top.total / cur.fkTotal >= 0.4) {
      items.push(`Le ${top.libelle} concentre ${pct(top.total, cur.fkTotal)} % des captures.`);
    }
    blocs.push({ type: 'sousTitre', texte: 'Insectes volants' });
    blocs.push({ type: 'liste', items });
    if (t === 'hausse') {
      vigilance = true;
      recommandations.push("Vérifier le fonctionnement des destructeurs d'insectes (tubes UV, plaques de glu) et l'étanchéité des ouvertures (moustiquaires, rideaux à lanières).");
    }
  }

  // ── Blattes et fourmis ──
  const insectes: string[] = [];
  if (cur.aGoliath) {
    insectes.push(cur.blattes
      ? `Présence de blattes constatée${prev?.blattes ? ', comme lors de la visite précédente' : ''}.`
      : `Aucune présence de blattes${prev?.blattes ? ', alors qu\'elle avait été constatée lors de la visite précédente' : ''}.`);
  }
  if (cur.aTornado) {
    insectes.push(cur.fourmis
      ? `Présence de fourmis constatée${prev?.fourmis ? ', comme lors de la visite précédente' : ''}.`
      : 'Aucune présence de fourmis.');
  }
  if (insectes.length) {
    blocs.push({ type: 'sousTitre', texte: 'Blattes et fourmis' });
    blocs.push({ type: 'liste', items: insectes });
  }
  if (cur.blattes || cur.fourmis) {
    if ((cur.blattes && prev?.blattes) || (cur.fourmis && prev?.fourmis)) alerte = true;
    else vigilance = true;
  }

  // ── État du matériel ──
  if (cur.anomalies.size) {
    const parCode = new Map<string, string[]>();
    for (const a of cur.anomalies.values()) parCode.set(a.code, [...(parCode.get(a.code) ?? []), a.libelle]);
    const items = [...parCode.entries()].map(([code, libs]) =>
      `${pl(libs.length, 'dispositif')} ${CODES_LIBELLES[code] ? `${CODES_LIBELLES[code]}${libs.length > 1 ? 's' : ''}` : `en état « ${code} »`} : ${joindre(libs.sort(compareNumeros))}.`);
    const persistantes = [...cur.anomalies.entries()].filter(([id]) => prev?.anomalies.has(id)).map(([, a]) => a.libelle).sort(compareNumeros);
    if (persistantes.length) items.push(`Anomalie${persistantes.length > 1 ? 's' : ''} déjà relevée${persistantes.length > 1 ? 's' : ''} à la visite précédente : ${joindre(persistantes)}.`);
    blocs.push({ type: 'sousTitre', texte: 'État du matériel' });
    blocs.push({ type: 'liste', items });
    vigilance = true;
    const abimes = [...cur.anomalies.values()].filter((a) => a.code === 'EBR' || a.code === 'CAS').map((a) => a.libelle);
    const perdus = [...cur.anomalies.values()].filter((a) => a.code === 'NT').map((a) => a.libelle);
    if (abimes.length) recommandations.push(`Remplacer ${abimes.length > 1 ? 'les dispositifs endommagés' : 'le dispositif endommagé'} : ${joindre(abimes.sort(compareNumeros))}.`);
    if (perdus.length) recommandations.push(`Reposer ${perdus.length > 1 ? 'les dispositifs non trouvés' : 'le dispositif non trouvé'} et vérifier ${perdus.length > 1 ? 'leur emplacement' : 'son emplacement'} sur le plan de zonage.`);
    if (persistantes.length) recommandations.push("Traiter en priorité les anomalies qui persistent d'une visite à l'autre.");
  }

  // ── Recommandations liées à l'activité ──
  const zonesReco = pointsChauds.length ? pointsChauds.map((p) => p.split(' :')[0]) : zonesActives;
  if (tendanceRongeurs === 'hausse' || (zonesActives.length && (alerte || pointsChauds.length))) {
    recommandations.unshift(`Renforcer l'appâtage et rapprocher les contrôles dans ${zonesReco.length > 1 ? 'les zones' : 'la zone'} ${joindre(zonesReco)}.`);
  }
  if (pointsChauds.length) {
    recommandations.splice(1, 0, `Rechercher les points d'entrée et les sources de nourriture dans ${joindre(pointsChauds.map((p) => p.split(' :')[0]))} ; vérifier l'étanchéité des accès (portes, siphons, passages de gaines).`);
  }
  if (cur.blattes) recommandations.push('Poursuivre le traitement anti-blattes au gel et renforcer le nettoyage des zones concernées.');
  if (cur.fourmis) recommandations.push('Poursuivre le traitement anti-fourmis et supprimer les sources de sucre accessibles.');

  const niveau: Niveau = alerte ? 'PREOCCUPANTE' : vigilance ? 'A_SURVEILLER' : 'MAITRISEE';
  if (niveau === 'MAITRISEE') recommandations.push('Maintenir le programme de contrôle actuel.');

  const phraseNiveau: Record<Niveau, string> = {
    MAITRISEE: "La situation est maîtrisée : aucune activité notable n'a été relevée.",
    A_SURVEILLER: 'La situation est à surveiller : une activité ou des anomalies ont été relevées sans tendance inquiétante.',
    PREOCCUPANTE: "La situation est préoccupante : l'activité est élevée, en hausse ou se répète dans les mêmes zones.",
  };
  blocs.push({ type: 'conclusion', texte: `${phraseNiveau[niveau]} Nous recommandons :`, items: [...new Set(recommandations)] });

  const resume = [
    LIBELLE_NIVEAU[niveau],
    cur.boites.controles ? `boîtes consommées ${pct(cur.boites.activite, cur.boites.controles)} %` : '',
    cur.aFK ? `${cur.fkTotal} insectes volants` : '',
    pointsChauds.length ? `${pl(pointsChauds.length, 'point chaud', 'points chauds')}` : '',
  ].filter(Boolean).join(' · ');

  return { niveau, blocs, resume, evolution, pointsChauds, recommandations: [...new Set(recommandations)], nbVisitesComparees: anciennes.length };
}

// ─── Chargement depuis la base ───────────────────────────────────────────────

const includeFiche = {
  controls: {
    select: {
      deviceId: true, statusCode: true,
      device: { select: { type: true, displayNumber: true, zone: { select: { nom: true } } } },
      insectCounts: { select: { espece: true, count: true } },
    },
  },
  simpleChecks: { select: { category: true, subType: true, statut: true } },
} as const;

const versFiche = (f: any): FicheAnalyse => ({
  id: f.id, date: f.dateIntervention, type: f.type,
  controls: f.controls.map((c: any) => ({ ...c, device: { ...c.device, zone: c.device.zone ?? null } })),
  simpleChecks: f.simpleChecks,
});

async function typesDispositifs(): Promise<Map<string, TypeInfo>> {
  const types = await prisma.deviceTypeConfig.findMany({ select: { code: true, mode: true, label: true, numerote: true, designationExcel: true } });
  // Désignation courte réglée dans les Paramètres (« Boite appât ») de préférence au libellé long
  return new Map(types.map((t) => [t.code, { mode: t.mode, label: t.designationExcel?.trim() || t.label, numerote: t.numerote }]));
}

/** Analyse d'une fiche terrain par rapport aux visites précédentes du même site. */
export async function analyserFiche(fieldInterventionId: string): Promise<ResultatAnalyse | null> {
  const fi = await prisma.fieldIntervention.findUnique({ where: { id: fieldInterventionId }, include: includeFiche });
  if (!fi) return null;
  const reglages = await lireReglages();
  const precedentes = await prisma.fieldIntervention.findMany({
    where: {
      siteId: fi.siteId,
      id: { not: fi.id },
      statut: { in: ['VALIDATED', 'SUBMITTED'] },
      dateIntervention: { lte: fi.dateIntervention },
    },
    orderBy: [{ dateIntervention: 'desc' }, { createdAt: 'desc' }],
    take: reglages.nbVisitesComparees,
    include: includeFiche,
  });
  const fiches = [...precedentes.reverse().map(versFiche), versFiche(fi)];
  return analyser(fiches, await typesDispositifs(), reglages);
}

/** Analyse de la dernière visite d'une période, comparée aux visites précédentes de la même période. */
export async function analyserPeriode(siteId: string, du: Date, au: Date): Promise<ResultatAnalyse | null> {
  const reglages = await lireReglages();
  const fiches = await prisma.fieldIntervention.findMany({
    where: { siteId, statut: { in: ['VALIDATED', 'SUBMITTED'] }, dateIntervention: { gte: du, lte: au } },
    orderBy: [{ dateIntervention: 'asc' }, { createdAt: 'asc' }],
    include: includeFiche,
  });
  if (!fiches.length) return null;
  // Toute la période dans le tableau d'évolution, la dernière visite analysée
  const r = analyser(fiches.map(versFiche), await typesDispositifs(), { ...reglages, nbVisitesComparees: fiches.length });
  return r;
}
