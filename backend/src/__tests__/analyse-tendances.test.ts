import { describe, it, expect, vi } from 'vitest';
vi.mock('../config/database.js', () => ({ prisma: {} }));
const { analyser, REGLAGES_DEFAUT } = await import('../services/analyse-tendances.service.js');
type F = Parameters<typeof analyser>[0][number];

const types = new Map([
  ['BAIT_STATION', { mode: 'APPATAGE', label: "Poste d'appâtage", numerote: true }],
  ['FLYING_INSECT_KILLER', { mode: 'COMPTAGE', label: 'Destructeur FK', numerote: true }],
  ['GOLIATH_GEL', { mode: 'GOLIATH', label: 'Goliath Gel', numerote: false }],
]);
const boite = (zone: string, num: string, code: string) => ({ deviceId: `${zone}-${num}`, statusCode: code, device: { type: 'BAIT_STATION', displayNumber: num, zone: { nom: zone } }, insectCounts: [] });
const fk = (num: string, mouches: number) => ({ deviceId: `FK-${num}`, statusCode: 'RAS', device: { type: 'FLYING_INSECT_KILLER', displayNumber: num, zone: { nom: 'Cuisine' } }, insectCounts: [{ espece: 'Mouches', count: mouches }] });
const fiche = (date: string, controls: F['controls'], blattes = false): F => ({ id: date, date: new Date(date), type: 'VISITE', controls, simpleChecks: [{ category: 'GOLIATH', subType: null, statut: blattes ? 'PAS_OK' : 'OK' }] });

const zone = (z: string, codes: string[]) => codes.map((c, i) => boite(z, String(i + 1).padStart(2, '0'), c));

describe('analyse des tendances', () => {
  it('première visite : texte de référence, situation maîtrisée', () => {
    const r = analyser([fiche('2026-10-01', zone('Dépôt 01', ['RAS', 'RAS', 'RAS']))], types, REGLAGES_DEFAUT);
    expect(r.niveau).toBe('MAITRISEE');
    expect(JSON.stringify(r.blocs)).toContain('Première visite');
  });

  it('hausse et point chaud : situation préoccupante et recommandations', () => {
    const fiches = [
      fiche('2026-10-01', [...zone('Dépôt 01', ['RAS', 'RAS', 'RAS', 'RAS']), ...zone('Dépôt 02', ['RAS', 'RAS']), fk('01', 10), fk('02', 2)]),
      fiche('2026-11-01', [...zone('Dépôt 01', ['CON', 'RAS', 'RAS', 'RAS']), ...zone('Dépôt 02', ['RAS', 'NT']), fk('01', 12), fk('02', 3)]),
      fiche('2026-12-01', [...zone('Dépôt 01', ['CON', 'SOU', 'RAS', 'EBR']), ...zone('Dépôt 02', ['RAS', 'NT']), fk('01', 30), fk('02', 4)], true),
    ];
    const r = analyser(fiches, types, REGLAGES_DEFAUT);
    console.log(JSON.stringify(r.blocs, null, 1));
    expect(r.niveau).toBe('PREOCCUPANTE');
    expect(r.pointsChauds[0]).toContain('Dépôt 01');
    expect(r.recommandations.join(' ')).toContain('Dépôt 01');
    expect(r.evolution).toHaveLength(3);
  });
});
