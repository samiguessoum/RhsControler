import { Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthRequest } from '../middleware/auth.middleware.js';
import { cacheService, CACHE_KEYS, CACHE_TTL } from '../services/cache.service.js';
import logger from '../lib/logger.js';
import { AppError } from '../lib/errors.js';



const MOIS_NOMS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

/**
 * G50 d'une année, mois par mois, AVANT report de crédit :
 * - ventes de produits : TVA exigible à la facturation (art. 14 CTCA, livraison juridique = facture) ;
 * - prestations de services : TVA exigible à l'encaissement, au prorata de chaque paiement encaissé ;
 * - TVA déductible : factures fournisseurs et charges du mois.
 */
async function calculerG50Brut(year: number) {
  const startDate = new Date(year, 0, 1);
  const endDate = new Date(year, 11, 31, 23, 59, 59);

  // 1. TVA collectée produits — exigible à la date de facturation
  const facturesProduits = await prisma.facture.findMany({
    where: {
      dateFacture: { gte: startDate, lte: endDate },
      // PRODUIT ou non renseigné → TVA à la facturation.
      // (« not: 'SERVICE' » seul exclut aussi les valeurs vides en SQL, d'où le OR explicite)
      OR: [{ typeDocument: { not: 'SERVICE' } }, { typeDocument: null }],
      statut: { notIn: ['BROUILLON', 'ANNULEE'] },
      type: { not: 'ACOMPTE' },
    },
    select: {
      id: true, ref: true, type: true,
      client: { select: { nomEntreprise: true } },
      dateFacture: true, totalHT: true, totalTVA: true, totalTTC: true, statut: true,
    },
    orderBy: { dateFacture: 'asc' },
  });

  // 2. TVA collectée services — exigible à l'encaissement
  const paiementsServices = await prisma.paiement.findMany({
    where: {
      statut: 'ENCAISSE',
      OR: [
        { dateEncaissement: { gte: startDate, lte: endDate } },
        { dateEncaissement: null, datePaiement: { gte: startDate, lte: endDate } },
      ],
      facture: {
        typeDocument: 'SERVICE',
        statut: { notIn: ['BROUILLON', 'ANNULEE'] },
      },
    },
    include: {
      facture: {
        select: {
          id: true, ref: true, type: true,
          client: { select: { nomEntreprise: true } },
          totalHT: true, totalTVA: true, totalTTC: true,
        },
      },
    },
    orderBy: { datePaiement: 'asc' },
  });

  // 2ter. Encaissements de factures des années précédentes (hors logiciel) : prestations → TVA à l'encaissement
  const encaissementsAnterieurs = await prisma.encaissementAnterieur.findMany({
    where: { dateEncaissement: { gte: startDate, lte: endDate } },
    include: { client: { select: { nomEntreprise: true } } },
    orderBy: { dateEncaissement: 'asc' },
  });

  // 2bis. Droit de timbre perçu sur les paiements en espèces (reversé avec la G50 du mois de perception)
  const paiementsTimbre = await prisma.paiement.findMany({
    where: {
      droitTimbre: { gt: 0 },
      statut: { notIn: ['ANNULE', 'REJETE'] },
      datePaiement: { gte: startDate, lte: endDate },
    },
    select: { datePaiement: true, droitTimbre: true },
  });

  // 3. TVA déductible — achats fournisseurs
  const facturesFournisseurs = await prisma.factureFournisseur.findMany({
    where: {
      dateFacture: { gte: startDate, lte: endDate },
      statut: { notIn: ['BROUILLON', 'ANNULEE'] }, // une facture fournisseur annulée ne donne pas droit à déduction
    },
    select: {
      id: true, ref: true,
      fournisseur: { select: { nomEntreprise: true } },
      dateFacture: true, totalHT: true, totalTVA: true, totalTTC: true,
    },
    orderBy: { dateFacture: 'asc' },
  });

  // 4. TVA déductible — charges
  const charges = await prisma.charge.findMany({
    where: {
      dateCharge: { gte: startDate, lte: endDate },
      statut: { not: 'ANNULEE' },
    },
    select: {
      id: true, libelle: true,
      fournisseur: { select: { nomEntreprise: true } },
      dateCharge: true, montantHT: true, montantTVA: true, montantTTC: true,
    },
    orderBy: { dateCharge: 'asc' },
  });

  const moisDetails = Array.from({ length: 12 }, (_, i) => {
    const mois = i + 1;

    // Factures produits du mois (AVOIR = signe négatif)
    const factProduitsMois = facturesProduits.filter(f => new Date(f.dateFacture).getMonth() === i);
    // Avoirs : toujours en déduction, que leur total soit stocké négatif (cas normal) ou positif
    const tvaCollecteeProduits = factProduitsMois.reduce((sum, f) => sum + (f.type === 'AVOIR' ? -Math.abs(f.totalTVA) : f.totalTVA), 0);
    const htCollecteeProduits = factProduitsMois.reduce((sum, f) => sum + (f.type === 'AVOIR' ? -Math.abs(f.totalHT) : f.totalHT), 0);

    // Paiements services du mois
    const paiServMois = paiementsServices.filter(p => {
      const d = new Date((p.dateEncaissement ?? p.datePaiement) as Date);
      return d.getMonth() === i;
    });
    const paiementsServicesDetail = paiServMois.map(p => {
      const tvaRate = p.facture.totalTTC > 0 ? p.facture.totalTVA / p.facture.totalTTC : 0;
      const sign = p.facture.type === 'AVOIR' ? -1 : 1;
      const tvaProportionnelle = p.montant * tvaRate * sign;
      const htProportionnel = (p.montant - p.montant * tvaRate) * sign;
      return {
        id: p.id,
        factureId: p.factureId,
        factureRef: p.facture.ref,
        factureType: p.facture.type,
        client: p.facture.client,
        datePaiement: p.datePaiement,
        dateEncaissement: p.dateEncaissement,
        montantEncaisse: p.montant,
        htProportionnel,
        tvaProportionnelle,
      };
    });
    // Factures des années précédentes encaissées ce mois (prestations uniquement : TVA due à l'encaissement)
    const anterieursMois = encaissementsAnterieurs.filter((e) => new Date(e.dateEncaissement).getMonth() === i);
    for (const e of anterieursMois.filter((e) => e.nature === 'PRESTATION')) {
      paiementsServicesDetail.push({
        id: e.id,
        factureId: null as any,
        factureRef: `${e.referenceFacture} (antérieure)`,
        factureType: 'FACTURE' as any,
        client: { nomEntreprise: e.client?.nomEntreprise ?? e.clientNom ?? '—' },
        datePaiement: e.dateEncaissement,
        dateEncaissement: e.dateEncaissement,
        montantEncaisse: e.montantTTC,
        htProportionnel: e.montantHT,
        tvaProportionnelle: e.montantTVA,
      } as any);
    }
    const tvaCollecteeServices = paiementsServicesDetail.reduce((s, p) => s + p.tvaProportionnelle, 0);
    const htCollecteeServices = paiementsServicesDetail.reduce((s, p) => s + p.htProportionnel, 0);

    // Fournisseurs du mois
    const fournMois = facturesFournisseurs.filter(f => new Date(f.dateFacture).getMonth() === i);
    const tvaDeductibleAchats = fournMois.reduce((s, f) => s + f.totalTVA, 0);

    // Charges du mois
    const chargesMois = charges.filter(c => new Date(c.dateCharge).getMonth() === i);
    const tvaDeductibleCharges = chargesMois.reduce((s, c) => s + c.montantTVA, 0);

    const tvaCollecteeTotale = tvaCollecteeProduits + tvaCollecteeServices;
    const tvaDeductibleTotale = tvaDeductibleAchats + tvaDeductibleCharges;
    const tvaNette = tvaCollecteeTotale - tvaDeductibleTotale;

    return {
      mois,
      nomMois: MOIS_NOMS[i],
      tvaCollectee: {
        produits: {
          montantHT: htCollecteeProduits,
          montantTVA: tvaCollecteeProduits,
          factures: factProduitsMois,
        },
        services: {
          montantHT: htCollecteeServices,
          montantTVA: tvaCollecteeServices,
          paiements: paiementsServicesDetail,
        },
        total: {
          montantHT: htCollecteeProduits + htCollecteeServices,
          montantTVA: tvaCollecteeTotale,
        },
      },
      tvaDeductible: {
        achats: {
          montantHT: fournMois.reduce((s, f) => s + f.totalHT, 0),
          montantTVA: tvaDeductibleAchats,
          factures: fournMois,
        },
        charges: {
          montantHT: chargesMois.reduce((s, c) => s + c.montantHT, 0),
          montantTVA: tvaDeductibleCharges,
          charges: chargesMois,
        },
        total: {
          montantHT: fournMois.reduce((s, f) => s + f.totalHT, 0) + chargesMois.reduce((s, c) => s + c.montantHT, 0),
          montantTVA: tvaDeductibleTotale,
        },
      },
      tvaNette,
      aPayer: tvaNette > 0 ? tvaNette : 0,
      credit: tvaNette < 0 ? Math.abs(tvaNette) : 0,
      droitTimbre: paiementsTimbre
        .filter((p) => new Date(p.datePaiement).getMonth() === i)
        .reduce((s, p) => s + p.droitTimbre, 0)
        + anterieursMois.reduce((s, e) => s + e.droitTimbre, 0),
      encaissementsAnterieurs: anterieursMois.map((e) => ({
        id: e.id, referenceFacture: e.referenceFacture, client: e.client?.nomEntreprise ?? e.clientNom,
        dateEncaissement: e.dateEncaissement, nature: e.nature, montantTTC: e.montantTTC, montantTVA: e.montantTVA,
      })),
    };
  });

  return moisDetails;
}

/** Première année contenant des opérations soumises à TVA (point de départ du report de crédit). */
async function premiereAnneeTVA(): Promise<number | null> {
  const [f, ff, c] = await Promise.all([
    prisma.facture.findFirst({ where: { statut: { notIn: ['BROUILLON', 'ANNULEE'] } }, orderBy: { dateFacture: 'asc' }, select: { dateFacture: true } }),
    prisma.factureFournisseur.findFirst({ where: { statut: { notIn: ['BROUILLON', 'ANNULEE'] } }, orderBy: { dateFacture: 'asc' }, select: { dateFacture: true } }),
    prisma.charge.findFirst({ where: { statut: { not: 'ANNULEE' } }, orderBy: { dateCharge: 'asc' }, select: { dateCharge: true } }),
  ]);
  const annees = [f?.dateFacture, ff?.dateFacture, c?.dateCharge].filter(Boolean).map((d) => new Date(d as Date).getFullYear());
  return annees.length ? Math.min(...annees) : null;
}

/**
 * G50 avec report du crédit de TVA : un crédit (déductible > collectée) vient en déduction
 * de la TVA due les mois suivants, y compris d'une année sur l'autre.
 * Par mois : tvaNetteMois = collectée − déductible ; creditReporte = crédit venant du mois précédent ;
 * tvaNette = tvaNetteMois − creditReporte (> 0 : à verser ; < 0 : crédit à reporter).
 */
export async function calculerG50(year: number) {
  const debut = (await premiereAnneeTVA()) ?? year;
  let credit = 0;
  for (let y = Math.min(debut, year); y < year; y++) {
    for (const m of await calculerG50Brut(y)) {
      const net = m.tvaNette - credit;
      credit = net < 0 ? -net : 0;
    }
  }
  const creditDebutAnnee = credit;
  const moisDetails = (await calculerG50Brut(year)).map((m) => {
    const tvaNetteMois = m.tvaNette;
    const creditReporte = credit;
    const tvaNette = tvaNetteMois - creditReporte;
    credit = tvaNette < 0 ? -tvaNette : 0;
    return {
      ...m,
      tvaNetteMois,
      creditReporte,
      tvaNette,
      aPayer: tvaNette > 0 ? tvaNette : 0,
      credit: tvaNette < 0 ? -tvaNette : 0,
      // Le droit de timbre ne s'impute pas sur un crédit de TVA : il s'ajoute au montant à verser
      totalAVerser: (tvaNette > 0 ? tvaNette : 0) + m.droitTimbre,
    };
  });
  const totalAnnuel = moisDetails.reduce((acc, m) => ({
    tvaCollectee: acc.tvaCollectee + m.tvaCollectee.total.montantTVA,
    tvaDeductible: acc.tvaDeductible + m.tvaDeductible.total.montantTVA,
    aPayer: acc.aPayer + m.aPayer,
    droitTimbre: acc.droitTimbre + m.droitTimbre,
    totalAVerser: acc.totalAVerser + m.totalAVerser,
  }), { tvaCollectee: 0, tvaDeductible: 0, aPayer: 0, droitTimbre: 0, totalAVerser: 0 });
  const creditFinAnnee = moisDetails[11].credit;
  return {
    moisDetails,
    creditDebutAnnee,
    totalAnnuel: {
      ...totalAnnuel,
      credit: creditFinAnnee, // crédit restant à reporter sur l'année suivante
      tvaNette: totalAnnuel.aPayer - creditFinAnnee,
    },
  };
}


/** Paiement client réellement arrivé en banque sur la période (chèque encaissé, virement, espèces). */
function encaisseEntre(debut: Date, fin: Date) {
  return {
    statut: 'ENCAISSE' as const,
    OR: [
      { dateEncaissement: { gte: debut, lte: fin } },
      { dateEncaissement: null, datePaiement: { gte: debut, lte: fin } },
    ],
  };
}

/** Paiement sortant effectif sur la période (hors paiements annulés ou rejetés). */
function decaisseEntre(debut: Date, fin: Date) {
  return { datePaiement: { gte: debut, lte: fin }, statut: { notIn: ['ANNULE', 'REJETE'] as any } };
}

/** Paiement divers non annulé sur la période. */
function diversEntre(debut: Date, fin: Date) {
  return { datePaiement: { gte: debut, lte: fin }, statut: { not: 'ANNULE' } };
}

export const facturationStatsController = {
  // Statistiques globales de facturation
  async getGlobalStats(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee, noCache } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();

      // Vérifier le cache sauf si noCache est spécifié
      if (noCache !== 'true') {
        const cached = cacheService.get(CACHE_KEYS.STATS_GLOBAL(year));
        if (cached) {
          return res.json({ ...cached, fromCache: true });
        }
      }

      const startDate = new Date(year, 0, 1);
      const endDate = new Date(year, 11, 31, 23, 59, 59);

      // Factures clients
      // CA : factures et avoirs émis (les avoirs sont négatifs), hors brouillons et factures annulées
      const facturesClientsStats = await prisma.facture.aggregate({
        where: {
          dateFacture: { gte: startDate, lte: endDate },
          statut: { notIn: ['BROUILLON', 'ANNULEE'] },
        },
        _sum: {
          totalHT: true,
          totalTVA: true,
          totalTTC: true,
          totalPaye: true,
        },
        _count: true,
      });

      // Factures fournisseurs
      const facturesFournisseursStats = await prisma.factureFournisseur.aggregate({
        where: {
          dateFacture: { gte: startDate, lte: endDate },
          statut: { notIn: ['BROUILLON', 'ANNULEE'] },
        },
        _sum: {
          totalHT: true,
          totalTVA: true,
          totalTTC: true,
          totalPaye: true,
        },
        _count: true,
      });

      // Charges
      const chargesStats = await prisma.charge.aggregate({
        where: {
          dateCharge: { gte: startDate, lte: endDate },
          statut: { not: 'ANNULEE' },
        },
        _sum: {
          montantHT: true,
          montantTVA: true,
          montantTTC: true,
          montantPaye: true,
        },
        _count: true,
      });

      // Paiements divers
      const paiementsDiversStats = await prisma.paiementDivers.groupBy({
        by: ['typeOperation'],
        where: diversEntre(startDate, endDate),
        _sum: { montant: true },
        _count: true,
      });

      const encaissementsDivers = paiementsDiversStats.find((p) => p.typeOperation === 'ENCAISSEMENT')?._sum.montant || 0;
      const decaissementsDivers = paiementsDiversStats.find((p) => p.typeOperation === 'DECAISSEMENT')?._sum.montant || 0;

      const result = {
        annee: year,
        facturesClients: {
          count: facturesClientsStats._count,
          totalHT: facturesClientsStats._sum?.totalHT || 0,
          totalTVA: facturesClientsStats._sum?.totalTVA || 0,
          totalTTC: facturesClientsStats._sum?.totalTTC || 0,
          totalPaye: facturesClientsStats._sum?.totalPaye || 0,
          resteAPayer: (facturesClientsStats._sum?.totalTTC || 0) - (facturesClientsStats._sum?.totalPaye || 0),
        },
        facturesFournisseurs: {
          count: facturesFournisseursStats._count,
          totalHT: facturesFournisseursStats._sum?.totalHT || 0,
          totalTVA: facturesFournisseursStats._sum?.totalTVA || 0,
          totalTTC: facturesFournisseursStats._sum?.totalTTC || 0,
          totalPaye: facturesFournisseursStats._sum?.totalPaye || 0,
          resteAPayer: (facturesFournisseursStats._sum?.totalTTC || 0) - (facturesFournisseursStats._sum?.totalPaye || 0),
        },
        charges: {
          count: chargesStats._count,
          montantHT: chargesStats._sum?.montantHT || 0,
          montantTVA: chargesStats._sum?.montantTVA || 0,
          montantTTC: chargesStats._sum?.montantTTC || 0,
          montantPaye: chargesStats._sum?.montantPaye || 0,
          resteAPayer: (chargesStats._sum?.montantTTC || 0) - (chargesStats._sum?.montantPaye || 0),
        },
        paiementsDivers: {
          encaissements: encaissementsDivers,
          decaissements: decaissementsDivers,
          solde: encaissementsDivers - decaissementsDivers,
        },
        // En HT : la TVA collectée est reversée à l'État, ce n'est ni un produit ni une charge
        resume: {
          totalVentes: facturesClientsStats._sum?.totalHT || 0,
          totalAchats: (facturesFournisseursStats._sum?.totalHT || 0) + (chargesStats._sum?.montantHT || 0),
          resultatBrut: (facturesClientsStats._sum?.totalHT || 0) - (facturesFournisseursStats._sum?.totalHT || 0) - (chargesStats._sum?.montantHT || 0),
        },
      };

      // Mettre en cache pour 5 minutes
      cacheService.set(CACHE_KEYS.STATS_GLOBAL(year), result, CACHE_TTL.MEDIUM);

      res.json(result);
    } catch (error) {
      logger.error({ err: error }, 'Get global stats error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Résumé TVA : mêmes règles que la G50 (produits à la facture, services à l'encaissement,
  // report du crédit), sur l'année, un trimestre ou un mois
  async getTVASummary(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee, trimestre, mois } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();
      const { moisDetails } = await calculerG50(year);

      let moisPeriode: number[];
      if (mois) moisPeriode = [parseInt(mois as string)];
      else if (trimestre) {
        const q = parseInt(trimestre as string);
        moisPeriode = [q * 3 - 2, q * 3 - 1, q * 3];
      } else moisPeriode = Array.from({ length: 12 }, (_, i) => i + 1);

      const periode = moisDetails.filter((m) => moisPeriode.includes(m.mois));
      const somme = (f: (m: typeof periode[number]) => number) => periode.reduce((s, m) => s + f(m), 0);
      const tvaCollecteeMontant = somme((m) => m.tvaCollectee.total.montantTVA);
      const tvaDeductibleMontant = somme((m) => m.tvaDeductible.total.montantTVA);
      const aPayer = somme((m) => m.aPayer);
      const credit = periode.length ? periode[periode.length - 1].credit : 0;

      res.json({
        periode: {
          annee: year,
          trimestre: trimestre ? parseInt(trimestre as string) : undefined,
          mois: mois ? parseInt(mois as string) : undefined,
          debut: new Date(year, moisPeriode[0] - 1, 1),
          fin: new Date(year, moisPeriode[moisPeriode.length - 1], 0, 23, 59, 59),
        },
        tvaCollectee: {
          montant: tvaCollecteeMontant,
          produits: somme((m) => m.tvaCollectee.produits.montantTVA),
          services: somme((m) => m.tvaCollectee.services.montantTVA),
        },
        tvaDeductible: {
          montant: tvaDeductibleMontant,
          achats: somme((m) => m.tvaDeductible.achats.montantTVA),
          charges: somme((m) => m.tvaDeductible.charges.montantTVA),
        },
        // À verser sur la période (après report des crédits) ; crédit restant en fin de période
        tvaNette: aPayer - credit,
        aPayer,
        credit,
      });
    } catch (error) {
      logger.error({ err: error }, 'Get TVA summary error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Analyse des marges par produit
  async getMarges(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee, produitId } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();

      const startDate = new Date(year, 0, 1);
      const endDate = new Date(year, 11, 31, 23, 59, 59);

      const whereVentes: any = {
        facture: {
          dateFacture: { gte: startDate, lte: endDate },
          statut: { notIn: ['BROUILLON', 'ANNULEE'] },
        },
      };
      const whereAchats: any = {
        factureFournisseur: {
          dateFacture: { gte: startDate, lte: endDate },
          statut: { notIn: ['BROUILLON', 'ANNULEE'] },
        },
      };

      if (produitId) {
        whereVentes.produitServiceId = produitId;
        whereAchats.produitServiceId = produitId;
      }

      // Ventes par produit
      const ventes = await prisma.factureLigne.groupBy({
        by: ['produitServiceId'],
        where: whereVentes,
        _sum: {
          quantite: true,
          totalHT: true,
        },
      });

      // Achats par produit
      const achats = await prisma.factureFournisseurLigne.groupBy({
        by: ['produitServiceId'],
        where: whereAchats,
        _sum: {
          quantite: true,
          totalHT: true,
        },
      });

      // Récupérer les infos produits
      const produitIds = [
        ...new Set([
          ...ventes.map((v) => v.produitServiceId).filter(Boolean),
          ...achats.map((a) => a.produitServiceId).filter(Boolean),
        ]),
      ] as string[];

      const produits = await prisma.produitService.findMany({
        where: { id: { in: produitIds } },
        select: { id: true, nom: true, reference: true },
      });

      const produitMap = new Map(produits.map((p) => [p.id, p]));

      // Calculer les marges
      const marges = produitIds.map((id) => {
        const vente = ventes.find((v) => v.produitServiceId === id);
        const achat = achats.find((a) => a.produitServiceId === id);
        const produit = produitMap.get(id);

        const totalVentes = vente?._sum.totalHT || 0;
        const totalAchats = achat?._sum.totalHT || 0;
        const marge = totalVentes - totalAchats;
        const tauxMarge = totalVentes > 0 ? (marge / totalVentes) * 100 : 0;

        return {
          produitId: id,
          produit: produit || { nom: 'Produit inconnu', reference: null },
          quantiteVendue: vente?._sum.quantite || 0,
          quantiteAchetee: achat?._sum.quantite || 0,
          totalVentes,
          totalAchats,
          marge,
          tauxMarge,
        };
      });

      // Trier par marge décroissante
      marges.sort((a, b) => b.marge - a.marge);

      // Totaux
      const totaux = marges.reduce(
        (acc, m) => ({
          totalVentes: acc.totalVentes + m.totalVentes,
          totalAchats: acc.totalAchats + m.totalAchats,
          marge: acc.marge + m.marge,
        }),
        { totalVentes: 0, totalAchats: 0, marge: 0 }
      );

      res.json({
        annee: year,
        marges,
        totaux: {
          ...totaux,
          tauxMarge: totaux.totalVentes > 0 ? (totaux.marge / totaux.totalVentes) * 100 : 0,
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'Get marges error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Commandes facturables (commandes clients confirmées sans facture)
  async getCommandesFacturables(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const commandesClients = await prisma.commande.findMany({
        where: {
          statut: { in: ['VALIDEE', 'EN_PREPARATION', 'EXPEDIEE', 'LIVREE'] },
          factures: { none: {} },
        },
        include: {
          client: { select: { id: true, nomEntreprise: true, code: true } },
        },
        orderBy: { dateCommande: 'desc' },
        take: 100,
      });

      const commandesFournisseurs = await prisma.commandeFournisseur.findMany({
        where: {
          statut: { in: ['CONFIRMEE', 'EN_RECEPTION', 'RECUE'] },
          facturesFournisseur: { none: {} },
        },
        include: {
          fournisseur: { select: { id: true, nomEntreprise: true, code: true } },
        },
        orderBy: { dateCommande: 'desc' },
        take: 100,
      });

      res.json({
        commandesClients,
        commandesFournisseurs,
      });
    } catch (error) {
      logger.error({ err: error }, 'Get commandes facturables error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Flux de trésorerie
  async getTresorerie(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();

      const startDate = new Date(year, 0, 1);
      const endDate = new Date(year, 11, 31, 23, 59, 59);

      // Paiements reçus (factures clients)
      // Seul l'argent réellement encaissé compte (un chèque reçu mais pas encore encaissé n'est pas en banque)
      const paiementsRecus = await prisma.paiement.aggregate({
        where: encaisseEntre(startDate, endDate),
        _sum: { montant: true },
      });

      // Paiements effectués (factures fournisseurs)
      const paiementsFournisseurs = await prisma.paiementFournisseur.aggregate({
        where: decaisseEntre(startDate, endDate),
        _sum: { montant: true },
      });

      // Paiements charges
      const paiementsCharges = await prisma.paiementCharge.aggregate({
        where: decaisseEntre(startDate, endDate),
        _sum: { montant: true },
      });

      // Paiements divers
      const paiementsDivers = await prisma.paiementDivers.groupBy({
        by: ['typeOperation'],
        where: diversEntre(startDate, endDate),
        _sum: { montant: true },
      });

      const encaissementsDivers = paiementsDivers.find((p) => p.typeOperation === 'ENCAISSEMENT')?._sum.montant || 0;
      const decaissementsDivers = paiementsDivers.find((p) => p.typeOperation === 'DECAISSEMENT')?._sum.montant || 0;

      // Factures des années précédentes encaissées cette année (hors logiciel)
      const anterieurs = await prisma.encaissementAnterieur.findMany({
        where: { dateEncaissement: { gte: startDate, lte: endDate } },
        select: { dateEncaissement: true, montantTTC: true },
      });
      const totalAnterieurs = anterieurs.reduce((s, e) => s + e.montantTTC, 0);

      // Évolution mensuelle
      const evolutionMensuelle = [];
      for (let month = 0; month < 12; month++) {
        const monthStart = new Date(year, month, 1);
        const monthEnd = new Date(year, month + 1, 0, 23, 59, 59);

        const [recus, fournis, charges, divers] = await Promise.all([
          prisma.paiement.aggregate({
            where: encaisseEntre(monthStart, monthEnd),
            _sum: { montant: true },
          }),
          prisma.paiementFournisseur.aggregate({
            where: decaisseEntre(monthStart, monthEnd),
            _sum: { montant: true },
          }),
          prisma.paiementCharge.aggregate({
            where: decaisseEntre(monthStart, monthEnd),
            _sum: { montant: true },
          }),
          prisma.paiementDivers.groupBy({
            by: ['typeOperation'],
            where: diversEntre(monthStart, monthEnd),
            _sum: { montant: true },
          }),
        ]);

        const encaissements = (recus._sum.montant || 0) + (divers.find((d) => d.typeOperation === 'ENCAISSEMENT')?._sum.montant || 0)
          + anterieurs.filter((e) => new Date(e.dateEncaissement).getMonth() === month).reduce((s, e) => s + e.montantTTC, 0);
        const decaissements =
          (fournis._sum.montant || 0) +
          (charges._sum.montant || 0) +
          (divers.find((d) => d.typeOperation === 'DECAISSEMENT')?._sum.montant || 0);

        evolutionMensuelle.push({
          mois: month + 1,
          nomMois: new Date(year, month, 1).toLocaleDateString('fr-FR', { month: 'long' }),
          encaissements,
          decaissements,
          solde: encaissements - decaissements,
        });
      }

      const totalEncaissements = (paiementsRecus._sum.montant || 0) + encaissementsDivers + totalAnterieurs;
      const totalDecaissements =
        (paiementsFournisseurs._sum.montant || 0) + (paiementsCharges._sum.montant || 0) + decaissementsDivers;

      res.json({
        annee: year,
        encaissements: {
          facturesClients: paiementsRecus._sum.montant || 0,
          facturesAnterieures: totalAnterieurs,
          paiementsDivers: encaissementsDivers,
          total: totalEncaissements,
        },
        decaissements: {
          facturesFournisseurs: paiementsFournisseurs._sum.montant || 0,
          charges: paiementsCharges._sum.montant || 0,
          paiementsDivers: decaissementsDivers,
          total: totalDecaissements,
        },
        solde: totalEncaissements - totalDecaissements,
        evolutionMensuelle,
      });
    } catch (error) {
      logger.error({ err: error }, 'Get tresorerie error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Factures en retard
  async getFacturesEnRetard(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const today = new Date();

      // Factures clients en retard
      const facturesClientsEnRetard = (await prisma.facture.findMany({
        where: {
          dateEcheance: { lt: today },
          type: { not: 'AVOIR' }, // un avoir ne se paie pas
          statut: { in: ['VALIDEE', 'EN_RETARD', 'PARTIELLEMENT_PAYEE'] },
        },
        include: {
          client: { select: { id: true, nomEntreprise: true, code: true } },
        },
        orderBy: { dateEcheance: 'asc' },
      })).filter((f) => f.totalTTC - (f.totalAvoirs ?? 0) - f.totalPaye > 0.005); // soldées par avoir : pas en retard

      // Factures fournisseurs en retard
      const facturesFournisseursEnRetard = await prisma.factureFournisseur.findMany({
        where: {
          dateEcheance: { lt: today },
          statut: { in: ['VALIDEE', 'PARTIELLEMENT_PAYEE'] },
        },
        include: {
          fournisseur: { select: { id: true, nomEntreprise: true, code: true } },
        },
        orderBy: { dateEcheance: 'asc' },
      });

      // Charges en retard
      const chargesEnRetard = await prisma.charge.findMany({
        where: {
          dateEcheance: { lt: today },
          statut: { in: ['A_PAYER', 'PARTIELLEMENT_PAYEE'] },
        },
        include: {
          fournisseur: { select: { id: true, nomEntreprise: true, code: true } },
        },
        orderBy: { dateEcheance: 'asc' },
      });

      res.json({
        facturesClients: facturesClientsEnRetard.map((f) => ({
          ...f,
          joursRetard: Math.floor((today.getTime() - f.dateEcheance!.getTime()) / (1000 * 60 * 60 * 24)),
          resteAPayer: f.totalTTC - (f.totalAvoirs ?? 0) - f.totalPaye,
        })),
        facturesFournisseurs: facturesFournisseursEnRetard.map((f) => ({
          ...f,
          joursRetard: Math.floor((today.getTime() - f.dateEcheance!.getTime()) / (1000 * 60 * 60 * 24)),
          resteAPayer: f.totalTTC - f.totalPaye,
        })),
        charges: chargesEnRetard.map((c) => ({
          ...c,
          joursRetard: Math.floor((today.getTime() - c.dateEcheance!.getTime()) / (1000 * 60 * 60 * 24)),
          resteAPayer: c.montantTTC - c.montantPaye,
        })),
      });
    } catch (error) {
      logger.error({ err: error }, 'Get factures en retard error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // CA mensuel + encaissements mensuels (léger, pour le dashboard)
  async getMensuel(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();
      const MOIS = ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];

      const mois = await Promise.all(
        Array.from({ length: 12 }, async (_, m) => {
          const start = new Date(year, m, 1);
          const end = new Date(year, m + 1, 0, 23, 59, 59);
          const [ca, enc, ant] = await Promise.all([
            prisma.facture.aggregate({
              where: { dateFacture: { gte: start, lte: end }, statut: { notIn: ['BROUILLON', 'ANNULEE'] } },
              _sum: { totalHT: true, totalTTC: true },
            }),
            prisma.paiement.aggregate({
              where: encaisseEntre(start, end),
              _sum: { montant: true },
            }),
            prisma.encaissementAnterieur.aggregate({
              where: { dateEncaissement: { gte: start, lte: end } },
              _sum: { montantTTC: true },
            }),
          ]);
          return {
            mois: m + 1,
            label: MOIS[m],
            caHT: ca._sum.totalHT || 0,
            caTTC: ca._sum.totalTTC || 0,
            encaissements: (enc._sum.montant || 0) + (ant._sum.montantTTC || 0),
          };
        })
      );
      res.json({ annee: year, mois });
    } catch (error) {
      logger.error({ err: error }, 'Get mensuel error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Top clients par CA sur l'année
  async getTopClients(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee, limit: lim } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();
      const start = new Date(year, 0, 1);
      const end = new Date(year, 11, 31, 23, 59, 59);

      const grouped = await prisma.facture.groupBy({
        by: ['clientId'],
        where: { dateFacture: { gte: start, lte: end }, statut: { notIn: ['BROUILLON', 'ANNULEE'] } },
        _sum: { totalHT: true, totalTTC: true, totalPaye: true, totalAvoirs: true },
        _count: true,
        orderBy: { _sum: { totalHT: 'desc' } }, // classement sur le CA hors taxes
        take: parseInt(lim as string) || 8,
      });

      const clientIds = grouped.map((g) => g.clientId);
      const clients = await prisma.client.findMany({
        where: { id: { in: clientIds } },
        select: { id: true, nomEntreprise: true, code: true },
      });
      const clientMap = new Map(clients.map((c) => [c.id, c]));

      const topClients = grouped.map((g) => ({
        client: clientMap.get(g.clientId) || { id: g.clientId, nomEntreprise: 'Inconnu', code: null },
        totalHT: g._sum.totalHT || 0,
        totalTTC: g._sum.totalTTC || 0,
        totalPaye: g._sum.totalPaye || 0,
        nbFactures: g._count,
        // Encaissé / dû (le TTC inclut déjà les avoirs négatifs du client)
        tauxRecouvrement: (g._sum.totalTTC || 0) > 0
          ? Math.min(100, Math.round(((g._sum.totalPaye || 0) / (g._sum.totalTTC || 0)) * 100))
          : 0,
      }));

      const totalCA = topClients.reduce((s, c) => s + c.totalHT, 0); // CA HT
      res.json({ annee: year, topClients, totalCA });
    } catch (error) {
      logger.error({ err: error }, 'Get top clients error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Années ayant des données TVA (factures non brouillon/annulées)
  async getAnneesDisponibles(_req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const factures = await prisma.facture.findMany({
        where: { statut: { notIn: ['BROUILLON', 'ANNULEE'] } },
        select: { dateFacture: true },
      });
      const years = [...new Set(factures.map(f => new Date(f.dateFacture).getFullYear()))]
        .sort((a, b) => b - a);
      res.json(years);
    } catch (error) {
      logger.error({ err: error }, 'Get annees disponibles error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },

  // Déclaration G50 — TVA mensuelle (produits sur date facture, services sur encaissement)
  async getG50(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { annee } = req.query;
      const year = annee ? parseInt(annee as string) : new Date().getFullYear();
      const { moisDetails, totalAnnuel, creditDebutAnnee } = await calculerG50(year);
      res.json({ annee: year, moisDetails, totalAnnuel, creditDebutAnnee });
    } catch (error) {
      logger.error({ err: error }, 'Get G50 error');
      return next(new AppError(500, 'Erreur serveur'));
    }
  },
};

export default facturationStatsController;
