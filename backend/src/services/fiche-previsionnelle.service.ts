import { z } from 'zod';
import { format, startOfWeek, addDays, addMonths } from 'date-fns';
import { fr } from 'date-fns/locale';
import { prisma } from '../config/database.js';
import { AppError } from '../lib/errors.js';

// ─── Réglages de la fiche (mémorisés sur le contrat) ──────────────────────────

export const fichePrevisionnelleOptionsSchema = z.object({
  contenu: z.enum(['OPERATIONS', 'OPERATIONS_CONTROLES']).default('OPERATIONS_CONTROLES'),
  periode: z.enum(['A_VENIR', 'CONVENTION', 'PERSONNALISEE', 'ANNEE_SUIVANTE']).default('A_VENIR'),
  // Année N+1 : planning calculé (dernière opération réalisée + fréquence saisie), sans recopier l'année N
  anneeCible: z.number().int().min(2000).max(2100).nullish(),
  freqOpValeur: z.number().int().min(1).max(365).default(1),
  freqOpUnite: z.enum(['JOURS', 'SEMAINES', 'MOIS']).default('MOIS'),
  freqCtrlValeur: z.number().int().min(0).max(365).default(0), // 0 = pas de visites de contrôle
  freqCtrlUnite: z.enum(['JOURS', 'SEMAINES', 'MOIS']).default('MOIS'),
  dateDebut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  dateFin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  precision: z.enum(['JOUR', 'SEMAINE', 'MOIS']).default('JOUR'),
  siteIds: z.array(z.string()).default([]), // vide = tous les sites
  presentation: z.enum(['SITE', 'CHRONO']).default('SITE'),
  afficherPrestations: z.boolean().default(true),
  afficherBC: z.boolean().default(false),
  inclureAvenants: z.boolean().default(true),
  afficherRealises: z.boolean().default(false),
  afficherPrix: z.boolean().default(false),
  bonPourAccord: z.boolean().default(false),
  titre: z.string().max(120).default(''),
  libelleOperation: z.string().max(60).default(''),
  libelleControle: z.string().max(60).default(''),
  observations: z.string().max(2000).nullish(),
});

export type FichePrevisionnelleOptions = z.infer<typeof fichePrevisionnelleOptionsSchema>;

export const TITRE_DEFAUT = 'Planning prévisionnel des interventions';
export const OBSERVATIONS_DEFAUT =
  'Les dates indiquées sont communiquées à titre prévisionnel et peuvent être ajustées en fonction des contraintes '
  + 'd\'exploitation et des conditions d\'intervention. Le client sera informé avant chaque passage.';

/** Réglages complets : ceux transmis, à défaut ceux mémorisés sur le contrat, à défaut les valeurs par défaut. */
export function resoudreOptions(transmis: unknown, memorises: unknown): FichePrevisionnelleOptions {
  const base = memorises && typeof memorises === 'object' ? memorises : {};
  const surcharge = transmis && typeof transmis === 'object' ? transmis : {};
  return fichePrevisionnelleOptionsSchema.parse({ ...base, ...surcharge });
}

// ─── Données de la fiche ──────────────────────────────────────────────────────

type TypePassage = 'OPERATION' | 'CONTROLE';

export interface LigneFiche {
  jour: string; // AAAA-MM-JJ
  dateLibelle: string;
  type: TypePassage;
  typeLibelle: string;
  siteId: string | null;
  siteNom: string;
  prestations: string[];
  bonsCommande: string[];
  avenant: string | null;
  realise: boolean;
  montantHT: number | null;
}

export interface GroupeFiche {
  titre: string;
  sousTitre?: string;
  lignes: LigneFiche[];
  nbOperations: number;
  nbControles: number;
  montantHT: number;
}

export interface FichePrevisionnelleData {
  ref: string;
  dateEmission: Date;
  titre: string;
  client: {
    nomEntreprise: string;
    adresse: string;
    contact?: string | null;
  };
  contrat: {
    ref: string | null;
    nom: string | null;
    type: string;
    conventionDebut: Date | null;
    conventionFin: Date | null;
    prestations: string[];
    bonsCommande: string[];
  };
  periode: { debut: string | null; fin: string | null };
  sites: Array<{ nom: string; adresse: string }>;
  avecControles: boolean;
  libelles: { operation: string; operations: string; controle: string; controles: string };
  colonnes: { date: boolean; site: boolean; prestations: boolean; bc: boolean; statut: boolean; prix: boolean };
  groupes: GroupeFiche[];
  totaux: { operations: number; controles: number; montantHT: number };
  observations: string;
  bonPourAccord: boolean;
}

const jourISO = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
// Midi UTC : le jour reste le même quel que soit le fuseau du serveur
const dateDuJour = (jour: string) => new Date(`${jour}T12:00:00Z`);
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Pluriel simple d'un libellé ("Visite de contrôle" → "Visites de contrôle", "Traitement" → "Traitements"). */
export function pluriel(libelle: string): string {
  const [premier, ...reste] = libelle.split(' ');
  const p = /[sxz]$/i.test(premier) ? premier : `${premier}s`;
  return [p, ...reste].join(' ');
}

export function libelleDate(jour: string, precision: FichePrevisionnelleOptions['precision']): string {
  const d = dateDuJour(jour);
  if (precision === 'MOIS') return majuscule(format(d, 'MMMM yyyy', { locale: fr }));
  if (precision === 'SEMAINE') return `Semaine du ${format(startOfWeek(d, { weekStartsOn: 1 }), 'dd/MM/yyyy')}`;
  return format(d, 'EEE dd/MM/yyyy', { locale: fr });
}

/** Bornes de la période couverte (jours AAAA-MM-JJ, null = non bornée). */
export function bornesPeriode(contrat: any, options: FichePrevisionnelleOptions, aujourdhui: Date) {
  const debutConvention = jourISO(contrat.dateDebutConvention) ?? jourISO(contrat.dateDebut);
  const finConvention = jourISO(contrat.dateFinConvention) ?? jourISO(contrat.dateFin);
  if (options.periode === 'PERSONNALISEE') {
    return { debut: options.dateDebut ?? null, fin: options.dateFin ?? null };
  }
  if (options.periode === 'CONVENTION') return { debut: debutConvention, fin: finConvention };
  if (options.periode === 'ANNEE_SUIVANTE') {
    const annee = options.anneeCible ?? aujourdhui.getFullYear() + 1;
    return { debut: `${annee}-01-01`, fin: `${annee}-12-31` };
  }
  return { debut: jourISO(aujourdhui), fin: finConvention };
}

const adresseSite = (site: any) =>
  [site?.adresse, [site?.codePostal, site?.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');

/**
 * Construit la fiche à partir du contrat et de ses interventions (logique pure).
 * Une ligne = un passage (même jour, même site, même nature, même avenant) : les interventions
 * créées par prestation sont regroupées. Exclus : réclamations, visites commerciales, passages
 * annulés et visites couvertes par une opération.
 */
export function construireFichePrevisionnelle(
  contrat: any,
  interventions: any[],
  options: FichePrevisionnelleOptions,
  aujourdhui: Date = new Date(),
): FichePrevisionnelleData {
  const periode = bornesPeriode(contrat, options, aujourdhui);
  const libelleOp = options.libelleOperation.trim() || 'Opération';
  const libelleCtrl = options.libelleControle.trim() || 'Visite de contrôle';
  const types: TypePassage[] = options.contenu === 'OPERATIONS' ? ['OPERATION'] : ['OPERATION', 'CONTROLE'];
  const contratSites: any[] = contrat.contratSites || [];
  const csParSite = new Map(contratSites.map((cs) => [cs.siteId, cs]));
  const sitesRetenus = (siteId: string | null) => !options.siteIds.length || (siteId != null && options.siteIds.includes(siteId));

  // ── Sélection
  const retenues = interventions.filter((iv) => {
    if (!types.includes(iv.type)) return false;
    if (iv.statut === 'ANNULEE' || iv.remplaceeParOperation) return false;
    if (iv.statut === 'REALISEE' && !options.afficherRealises) return false;
    if (iv.avenantId && !options.inclureAvenants) return false;
    if (!sitesRetenus(iv.siteId ?? null)) return false;
    const jour = jourISO(iv.statut === 'REALISEE' ? iv.dateRealisee ?? iv.datePrevue : iv.datePrevue)!;
    if (periode.debut && jour < periode.debut) return false;
    if (periode.fin && jour > periode.fin) return false;
    return true;
  });

  // ── Regroupement en passages
  const passages = new Map<string, LigneFiche>();
  for (const iv of retenues) {
    const jour = jourISO(iv.statut === 'REALISEE' ? iv.dateRealisee ?? iv.datePrevue : iv.datePrevue)!;
    const siteId: string | null = iv.siteId ?? null;
    const cle = [jour, siteId, iv.type, iv.avenantId ?? ''].join('|');
    let ligne = passages.get(cle);
    if (!ligne) {
      const avenant = iv.avenant ? (iv.avenant.nom || `Avenant n°${iv.avenant.numero}`) : null;
      ligne = {
        jour,
        dateLibelle: libelleDate(jour, options.precision),
        type: iv.type,
        typeLibelle: iv.type === 'OPERATION' ? libelleOp : libelleCtrl,
        siteId,
        siteNom: iv.site?.nom || csParSite.get(siteId)?.site?.nom || 'Site principal',
        prestations: [],
        bonsCommande: [],
        avenant,
        realise: iv.statut === 'REALISEE',
        montantHT: null,
      };
      passages.set(cle, ligne);
    }
    if (iv.prestation && !ligne.prestations.includes(iv.prestation)) ligne.prestations.push(iv.prestation);
    const bc = iv.bonCommande?.numero;
    if (bc && !ligne.bonsCommande.includes(bc)) ligne.bonsCommande.push(bc);
    if (iv.statut !== 'REALISEE') ligne.realise = false;
    // Prix : opérations au tarif de la prestation sur le site ; visites de contrôle incluses
    if (iv.type === 'OPERATION' && iv.prestation) {
      const prix = Number((csParSite.get(siteId)?.prixPrestations as any)?.[iv.prestation]);
      if (Number.isFinite(prix) && prix > 0) ligne.montantHT = (ligne.montantHT ?? 0) + prix;
    }
  }

  const lignes = [...passages.values()].sort((a, b) =>
    a.jour.localeCompare(b.jour) || a.siteNom.localeCompare(b.siteNom) || a.type.localeCompare(b.type));

  // ── Groupes : par site ou par mois
  const groupesMap = new Map<string, GroupeFiche>();
  for (const l of lignes) {
    const cle = options.presentation === 'SITE' ? (l.siteId ?? '') : l.jour.slice(0, 7);
    let g = groupesMap.get(cle);
    if (!g) {
      const site = csParSite.get(l.siteId)?.site;
      g = options.presentation === 'SITE'
        ? { titre: l.siteNom, sousTitre: adresseSite(site) || undefined, lignes: [], nbOperations: 0, nbControles: 0, montantHT: 0 }
        : { titre: majuscule(format(dateDuJour(l.jour), 'MMMM yyyy', { locale: fr })), lignes: [], nbOperations: 0, nbControles: 0, montantHT: 0 };
      groupesMap.set(cle, g);
    }
    g.lignes.push(l);
    if (l.type === 'OPERATION') g.nbOperations++; else g.nbControles++;
    g.montantHT += l.montantHT ?? 0;
  }
  const groupes = [...groupesMap.values()];
  if (options.presentation === 'SITE') groupes.sort((a, b) => a.titre.localeCompare(b.titre));

  // ── Sites et BC concernés
  const sitesSelection = contratSites.filter((cs) => sitesRetenus(cs.siteId));
  const bonsCommande = [
    ...new Set([
      ...(contrat.numeroBonCommande ? [contrat.numeroBonCommande] : []),
      ...lignes.flatMap((l) => l.bonsCommande),
    ]),
  ];
  const prestations = [...new Set([
    ...(sitesSelection.length ? sitesSelection.flatMap((cs) => cs.prestations?.length ? cs.prestations : contrat.prestations || []) : contrat.prestations || []),
  ])];

  const client = contrat.client || {};
  const refContrat = contrat.refExterne || null;

  return {
    ref: `FP-${refContrat || String(contrat.id).slice(0, 8).toUpperCase()}-${format(aujourdhui, 'yyyyMMdd')}`,
    dateEmission: aujourdhui,
    titre: options.titre.trim() || TITRE_DEFAUT,
    client: {
      nomEntreprise: client.nomEntreprise || '-',
      adresse: [client.siegeAdresse, [client.siegeCodePostal, client.siegeVille].filter(Boolean).join(' '), client.siegePays].filter(Boolean).join(', '),
      contact: [client.siegeTel, client.siegeEmail].filter(Boolean).join(' · ') || null,
    },
    contrat: {
      ref: refContrat,
      nom: contrat.nom || null,
      type: contrat.type === 'PONCTUEL' ? 'Ponctuel' : 'Annuel',
      conventionDebut: contrat.dateDebutConvention ?? contrat.dateDebut ?? null,
      conventionFin: contrat.dateFinConvention ?? contrat.dateFin ?? null,
      prestations,
      bonsCommande,
    },
    periode,
    sites: sitesSelection.map((cs) => ({ nom: cs.site?.nom || '-', adresse: adresseSite(cs.site) })),
    avecControles: types.includes('CONTROLE'),
    libelles: { operation: libelleOp, operations: pluriel(libelleOp), controle: libelleCtrl, controles: pluriel(libelleCtrl) },
    colonnes: {
      // Groupé par mois avec des dates au mois : la colonne répéterait le titre du groupe
      date: !(options.presentation === 'CHRONO' && options.precision === 'MOIS'),
      site: options.presentation === 'CHRONO' && new Set(lignes.map((l) => l.siteId)).size > 1,
      prestations: options.afficherPrestations,
      bc: options.afficherBC,
      statut: options.afficherRealises,
      prix: options.afficherPrix,
    },
    groupes,
    totaux: {
      operations: lignes.filter((l) => l.type === 'OPERATION').length,
      controles: lignes.filter((l) => l.type === 'CONTROLE').length,
      montantHT: lignes.reduce((s, l) => s + (l.montantHT ?? 0), 0),
    },
    observations: options.observations ?? OBSERVATIONS_DEFAUT,
    bonPourAccord: options.bonPourAccord,
  };
}

// ─── Année N+1 : planning calculé ─────────────────────────────────────────────

type Unite = 'JOURS' | 'SEMAINES' | 'MOIS';
const ajouter = (d: Date, n: number, unite: Unite) =>
  unite === 'MOIS' ? addMonths(d, n) : addDays(d, unite === 'SEMAINES' ? n * 7 : n);

/**
 * Dates d'une année : on part de la dernière intervention réalisée et on avance au rythme demandé.
 * Le rythme continue au-delà du 1er janvier (les dates avant l'année sont ignorées).
 * Sans intervention réalisée : 1er passage au 1er janvier.
 */
export function datesAnnee(derniere: Date | null, annee: number, valeur: number, unite: Unite): string[] {
  if (!valeur || valeur < 1) return [];
  const debut = `${annee}-01-01`;
  const fin = `${annee}-12-31`;
  const dates: string[] = [];
  let d = derniere ? ajouter(dateDuJour(jourISO(derniere)!), valeur, unite) : dateDuJour(debut);
  for (let k = 1, garde = 0; garde < 2000; garde++) {
    const j = jourISO(d)!;
    if (j > fin) break;
    if (j >= debut) dates.push(j);
    // Toujours recalculé depuis le point de départ : pas de dérive (31 janv. + 1 mois…)
    d = derniere ? ajouter(dateDuJour(jourISO(derniere)!), valeur * (k + 1), unite) : ajouter(dateDuJour(debut), valeur * k, unite);
    k++;
  }
  return dates;
}

export interface HistoriqueSite {
  siteId: string | null;
  siteNom: string;
  operations: { nombre: number; derniere: string | null; intervalleMoyenJours: number | null };
  controles: { nombre: number; derniere: string | null; intervalleMoyenJours: number | null };
}

/** Résumé de l'année N (réalisé) par site — affiché à titre indicatif. */
export function historiqueAnnee(contrat: any, realisees: any[], annee: number): HistoriqueSite[] {
  const sites: Array<{ id: string | null; nom: string }> = (contrat.contratSites || []).length
    ? contrat.contratSites.map((cs: any) => ({ id: cs.siteId, nom: cs.site?.nom || 'Site' }))
    : [{ id: null, nom: 'Site principal' }];
  const resume = (liste: any[]) => {
    const jours = [...new Set(liste.map((iv) => jourISO(iv.dateRealisee ?? iv.datePrevue)!))].sort();
    const dansAnnee = jours.filter((j) => j.startsWith(String(annee)));
    const ecarts = dansAnnee.slice(1).map((j, i) => (dateDuJour(j).getTime() - dateDuJour(dansAnnee[i]).getTime()) / 86_400_000);
    return {
      nombre: dansAnnee.length,
      derniere: jours.length ? jours[jours.length - 1] : null,
      intervalleMoyenJours: ecarts.length ? Math.round(ecarts.reduce((a, b) => a + b, 0) / ecarts.length) : null,
    };
  };
  return sites.map((s) => {
    const duSite = realisees.filter((iv) => (sites.length === 1 && s.id === null) || (iv.siteId ?? null) === s.id);
    return {
      siteId: s.id,
      siteNom: s.nom,
      operations: resume(duSite.filter((iv) => iv.type === 'OPERATION')),
      controles: resume(duSite.filter((iv) => iv.type === 'CONTROLE')),
    };
  });
}

/** Passages prévus de l'année N+1 (interventions « virtuelles », rien n'est créé dans le planning). */
export function projeterAnneeSuivante(contrat: any, realisees: any[], options: FichePrevisionnelleOptions, aujourdhui: Date): any[] {
  const annee = options.anneeCible ?? aujourdhui.getFullYear() + 1;
  const contratSites: any[] = contrat.contratSites || [];
  const sites = contratSites.length ? contratSites : [{ siteId: null, site: null, prestations: contrat.prestations || [] }];
  const virtuelles: any[] = [];
  for (const cs of sites) {
    const duSite = realisees.filter((iv) => !contratSites.length || (iv.siteId ?? null) === cs.siteId);
    const derniere = (type: TypePassage) => {
      const jours = duSite.filter((iv) => iv.type === type).map((iv) => jourISO(iv.dateRealisee ?? iv.datePrevue)!).sort();
      return jours.length ? dateDuJour(jours[jours.length - 1]) : null;
    };
    const prestations: string[] = cs.prestations?.length ? cs.prestations : contrat.prestations || [];
    const ajouterPassages = (type: TypePassage, jours: string[]) => {
      for (const jour of jours) {
        const base = { type, statut: 'PLANIFIEE', datePrevue: dateDuJour(jour), siteId: cs.siteId ?? null, site: cs.site ?? null };
        if (type === 'OPERATION' && prestations.length) prestations.forEach((p) => virtuelles.push({ ...base, prestation: p }));
        else virtuelles.push(base);
      }
    };
    ajouterPassages('OPERATION', datesAnnee(derniere('OPERATION'), annee, options.freqOpValeur, options.freqOpUnite));
    if (options.contenu !== 'OPERATIONS' && options.freqCtrlValeur > 0) {
      ajouterPassages('CONTROLE', datesAnnee(derniere('CONTROLE') ?? derniere('OPERATION'), annee, options.freqCtrlValeur, options.freqCtrlUnite));
    }
  }
  return virtuelles;
}

async function chargerRealisees(contrat: { id: string; clientId: string; contratSites: { siteId: string }[] }) {
  // Réalisé sur le contrat, et à défaut sur les mêmes sites du client (ancien contrat de l'année N)
  const siteIds = contrat.contratSites.map((cs) => cs.siteId);
  return prisma.intervention.findMany({
    where: {
      type: { in: ['OPERATION', 'CONTROLE'] },
      statut: 'REALISEE',
      OR: [
        { contratId: contrat.id },
        ...(siteIds.length ? [{ clientId: contrat.clientId, siteId: { in: siteIds } }] : []),
      ],
    },
    select: { type: true, siteId: true, datePrevue: true, dateRealisee: true },
    orderBy: { dateRealisee: 'asc' },
  });
}

/** Historique de l'année N pour la fiche N+1 (affiché dans la fenêtre à titre indicatif). */
export async function chargerHistoriqueAnnee(contratId: string, annee: number) {
  const contrat = await prisma.contrat.findUnique({ where: { id: contratId }, include: { contratSites: { include: { site: true } } } });
  if (!contrat) throw new AppError(404, 'Contrat non trouvé');
  const realisees = await chargerRealisees(contrat);
  const cs0: any = contrat.contratSites[0];
  return {
    annee,
    sites: historiqueAnnee(contrat, realisees, annee),
    // Fréquence du contrat, proposée par défaut
    frequenceContrat: {
      jours: cs0?.frequenceOperationsJours ?? contrat.frequenceOperationsJours ?? null,
      mois: cs0?.frequenceOperationsMois ?? contrat.frequenceOperationsMois ?? null,
    },
  };
}

/** Charge le contrat et ses interventions, puis construit la fiche. */
export async function chargerFichePrevisionnelle(contratId: string, options: FichePrevisionnelleOptions) {
  const contrat = await prisma.contrat.findUnique({
    where: { id: contratId },
    include: {
      client: true,
      contratSites: { include: { site: true } },
    },
  });
  if (!contrat) throw new AppError(404, 'Contrat non trouvé');

  if (options.periode === 'ANNEE_SUIVANTE') {
    const aujourdhui = new Date();
    const realisees = await chargerRealisees(contrat);
    const virtuelles = projeterAnneeSuivante(contrat, realisees, options, aujourdhui);
    const fiche = construireFichePrevisionnelle(contrat, virtuelles, { ...options, afficherRealises: false, afficherBC: false }, aujourdhui);
    const annee = options.anneeCible ?? aujourdhui.getFullYear() + 1;
    // Rappel de l'année N, à titre indicatif
    const histo = historiqueAnnee(contrat, realisees, annee - 1);
    const rappel = histo.map((h) => {
      const nb = (n: number, un: string, plusieurs: string) => `${n} ${(n > 1 ? plusieurs : un).toLowerCase()}`;
      const op = nb(h.operations.nombre, fiche.libelles.operation, fiche.libelles.operations);
      const ctrl = fiche.avecControles ? `, ${nb(h.controles.nombre, fiche.libelles.controle, fiche.libelles.controles)}` : '';
      const der = h.operations.derniere ? ` (dernière ${fiche.libelles.operation.toLowerCase()} le ${format(dateDuJour(h.operations.derniere), 'dd/MM/yyyy')})` : '';
      return `${histo.length > 1 ? `${h.siteNom} : ` : ''}${op}${ctrl}${der}`;
    }).join(' · ');
    fiche.observations = [`Pour information, réalisé en ${annee - 1} : ${rappel}.`, fiche.observations].filter(Boolean).join('\n\n');
    return fiche;
  }

  const interventions = await prisma.intervention.findMany({
    where: { contratId, type: { in: ['OPERATION', 'CONTROLE'] } },
    orderBy: { datePrevue: 'asc' },
    include: {
      site: { select: { id: true, nom: true } },
      bonCommande: { select: { numero: true } },
      avenant: { select: { numero: true, nom: true } },
    },
  });

  return construireFichePrevisionnelle(contrat, interventions, options);
}
