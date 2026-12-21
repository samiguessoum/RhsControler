import { describe, it, expect, vi } from 'vitest';

vi.mock('../config/database.js', () => ({ prisma: {} }));

const {
  construireFichePrevisionnelle, resoudreOptions, libelleDate, pluriel, OBSERVATIONS_DEFAUT, TITRE_DEFAUT,
  datesAnnee, projeterAnneeSuivante, historiqueAnnee,
} = await import('../services/fiche-previsionnelle.service.js');

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const aujourdhui = d('2026-10-08');

const contrat = {
  id: 'abcdef12-0000',
  refExterne: 'CONV-7',
  nom: 'Dératisation 2026',
  type: 'ANNUEL',
  dateDebut: d('2026-01-01'),
  dateDebutConvention: d('2026-01-01'),
  dateFinConvention: d('2026-12-31'),
  prestations: ['Dératisation'],
  numeroBonCommande: null,
  client: { nomEntreprise: 'ACME', siegeAdresse: '1 rue A', siegeVille: 'Alger' },
  contratSites: [
    { siteId: 's1', site: { nom: 'Usine', ville: 'Alger' }, prestations: ['Dératisation', 'Désinsectisation'], prixPrestations: { 'Dératisation': 1000, 'Désinsectisation': 500 } },
    { siteId: 's2', site: { nom: 'Entrepôt' }, prestations: ['Dératisation'], prixPrestations: {} },
  ],
};

const iv = (o: Record<string, any>) => ({
  type: 'OPERATION', statut: 'A_PLANIFIER', siteId: 's1', prestation: 'Dératisation',
  remplaceeParOperation: false, avenantId: null, avenant: null, bonCommande: null, ...o,
});

const interventions = [
  iv({ datePrevue: d('2026-03-01'), statut: 'REALISEE', dateRealisee: d('2026-03-02') }),
  iv({ datePrevue: d('2026-11-02') }),
  iv({ datePrevue: d('2026-11-02'), prestation: 'Désinsectisation', bonCommande: { numero: 'BC-1' } }),
  iv({ datePrevue: d('2026-11-16'), type: 'CONTROLE', prestation: null }),
  iv({ datePrevue: d('2026-11-20'), type: 'CONTROLE', prestation: null, statut: 'ANNULEE' }),
  iv({ datePrevue: d('2026-11-21'), type: 'CONTROLE', prestation: null, remplaceeParOperation: true }),
  iv({ datePrevue: d('2026-12-01'), siteId: 's2' }),
  iv({ datePrevue: d('2026-12-05'), avenantId: 'av1', avenant: { numero: 1, nom: null } }),
];

const fiche = (opts: Record<string, any> = {}) =>
  construireFichePrevisionnelle(contrat, interventions, resoudreOptions(opts, null), aujourdhui);

describe('fiche prévisionnelle', () => {
  it('par défaut : passages à venir, opérations + contrôles, regroupés par site', () => {
    const f = fiche();
    expect(f.periode).toEqual({ debut: '2026-10-08', fin: '2026-12-31' });
    expect(f.groupes.map((g) => g.titre)).toEqual(['Entrepôt', 'Usine']);
    const usine = f.groupes[1];
    // les deux prestations du 02/11 forment un seul passage ; annulé et contrôle couvert exclus
    expect(usine.lignes.map((l) => [l.jour, l.type])).toEqual([
      ['2026-11-02', 'OPERATION'], ['2026-11-16', 'CONTROLE'], ['2026-12-05', 'OPERATION'],
    ]);
    expect(usine.lignes[0].prestations).toEqual(['Dératisation', 'Désinsectisation']);
    expect(usine.lignes[0].bonsCommande).toEqual(['BC-1']);
    expect(usine.lignes[2].avenant).toBe('Avenant n°1');
    expect(f.totaux).toMatchObject({ operations: 3, controles: 1 });
    expect(f.titre).toBe(TITRE_DEFAUT);
    expect(f.observations).toBe(OBSERVATIONS_DEFAUT);
    expect(f.ref).toBe('FP-CONV-7-20261008');
  });

  it('opérations seules, sans avenants, un seul site', () => {
    const f = fiche({ contenu: 'OPERATIONS', inclureAvenants: false, siteIds: ['s1'] });
    expect(f.groupes).toHaveLength(1);
    expect(f.groupes[0].lignes.map((l) => l.jour)).toEqual(['2026-11-02']);
    expect(f.avecControles).toBe(false);
    expect(f.sites.map((s) => s.nom)).toEqual(['Usine']);
  });

  it('convention entière avec passages réalisés (date de réalisation)', () => {
    const f = fiche({ periode: 'CONVENTION', afficherRealises: true, presentation: 'CHRONO' });
    expect(f.groupes[0].titre).toBe('Mars 2026');
    expect(f.groupes[0].lignes[0]).toMatchObject({ jour: '2026-03-02', realise: true });
    expect(f.colonnes.site).toBe(true);
    expect(f.colonnes.statut).toBe(true);
  });

  it('période personnalisée', () => {
    const f = fiche({ periode: 'PERSONNALISEE', dateDebut: '2026-11-10', dateFin: '2026-12-01' });
    expect(f.groupes.flatMap((g) => g.lignes.map((l) => l.jour)).sort()).toEqual(['2026-11-16', '2026-12-01']);
  });

  it('prix : somme des prestations du passage, contrôles non chiffrés', () => {
    const f = fiche({ afficherPrix: true });
    const usine = f.groupes.find((g) => g.titre === 'Usine')!;
    expect(usine.lignes[0].montantHT).toBe(1500);
    expect(usine.lignes[1].montantHT).toBeNull();
    expect(f.groupes.find((g) => g.titre === 'Entrepôt')!.lignes[0].montantHT).toBeNull();
    expect(f.totaux.montantHT).toBe(2500);
  });

  it('libellés personnalisés', () => {
    const f = fiche({ libelleOperation: 'Traitement', libelleControle: 'Passage de suivi', titre: 'Calendrier 2026' });
    expect(f.libelles).toEqual({ operation: 'Traitement', operations: 'Traitements', controle: 'Passage de suivi', controles: 'Passages de suivi' });
    expect(f.titre).toBe('Calendrier 2026');
  });

  it('réglages : ceux transmis priment sur ceux mémorisés', () => {
    expect(resoudreOptions({ precision: 'MOIS' }, { precision: 'SEMAINE', afficherBC: true })).toMatchObject({ precision: 'MOIS', afficherBC: true });
    expect(() => resoudreOptions({ periode: 'N_IMPORTE' }, null)).toThrow();
  });

  it('précision des dates', () => {
    expect(libelleDate('2026-10-08', 'JOUR')).toBe('jeu. 08/10/2026');
    expect(libelleDate('2026-10-08', 'SEMAINE')).toBe('Semaine du 05/10/2026');
    expect(libelleDate('2026-10-08', 'MOIS')).toBe('Octobre 2026');
    expect(pluriel('Visite de contrôle')).toBe('Visites de contrôle');
  });
});

describe('Année N+1 : planning calculé', () => {
  it('part de la dernière opération réalisée et suit la fréquence, sans recopier l\'année N', () => {
    // Dernière opération le 15/11/2026, tous les 2 mois → 15/01, 15/03… 15/11/2027
    expect(datesAnnee(new Date('2026-11-15T12:00:00Z'), 2027, 2, 'MOIS')).toEqual([
      '2027-01-15', '2027-03-15', '2027-05-15', '2027-07-15', '2027-09-15', '2027-11-15',
    ]);
  });

  it('continue le rythme quand la dernière opération est ancienne', () => {
    expect(datesAnnee(new Date('2026-06-10T12:00:00Z'), 2027, 3, 'MOIS')).toEqual(['2027-03-10', '2027-06-10', '2027-09-10', '2027-12-10']);
  });

  it('sans opération réalisée : 1er passage au 1er janvier', () => {
    expect(datesAnnee(null, 2027, 6, 'MOIS')).toEqual(['2027-01-01', '2027-07-01']);
  });

  it('pas de dérive en fin de mois et fréquence en semaines', () => {
    expect(datesAnnee(new Date('2026-12-31T12:00:00Z'), 2027, 1, 'MOIS').slice(0, 3)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(datesAnnee(new Date('2026-12-25T12:00:00Z'), 2027, 2, 'SEMAINES').slice(0, 2)).toEqual(['2027-01-08', '2027-01-22']);
  });

  it('projette OP et VC par site et résume l\'année N', () => {
    const contrat = {
      prestations: ['Dératisation'],
      contratSites: [
        { siteId: 's1', site: { nom: 'Usine' }, prestations: ['Dératisation'] },
        { siteId: 's2', site: { nom: 'Dépôt' }, prestations: [] },
      ],
    };
    const realisees = [
      { type: 'OPERATION', siteId: 's1', dateRealisee: new Date('2026-10-01T12:00:00Z') },
      { type: 'OPERATION', siteId: 's1', dateRealisee: new Date('2026-12-01T12:00:00Z') },
      { type: 'CONTROLE', siteId: 's1', dateRealisee: new Date('2026-12-15T12:00:00Z') },
    ];
    const options = resoudreOptions({ periode: 'ANNEE_SUIVANTE', anneeCible: 2027, freqOpValeur: 6, freqOpUnite: 'MOIS', freqCtrlValeur: 3, freqCtrlUnite: 'MOIS' }, null);
    const v = projeterAnneeSuivante(contrat, realisees, options, new Date('2026-12-21T12:00:00Z'));
    const jours = (site: string, type: string) => v.filter((x) => x.siteId === site && x.type === type).map((x) => x.datePrevue.toISOString().slice(0, 10));
    expect(jours('s1', 'OPERATION')).toEqual(['2027-06-01', '2027-12-01']);
    expect(jours('s1', 'CONTROLE')).toEqual(['2027-03-15', '2027-06-15', '2027-09-15', '2027-12-15']);
    expect(jours('s2', 'OPERATION')).toEqual(['2027-01-01', '2027-07-01']); // aucun réalisé sur ce site
    const h = historiqueAnnee(contrat, realisees, 2026);
    expect(h[0].operations).toEqual({ nombre: 2, derniere: '2026-12-01', intervalleMoyenJours: 61 });
    expect(h[1].operations.nombre).toBe(0);
  });
});
