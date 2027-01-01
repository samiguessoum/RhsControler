import { describe, it, expect } from 'vitest';
import { comparateurDispositifs } from '../utils/natural-sort.js';

const d = (zone: string, ordre: number, num: string) => ({ type: 'BAIT_STATION', displayNumber: num, zone: { nom: zone, ordre } });

describe('tri des dispositifs', () => {
  it('numérotation sur tout le site : ordre des numéros', () => {
    const l = [d('B', 1, '03'), d('A', 0, '10'), d('A', 0, '02')];
    const r = [...l].sort(comparateurDispositifs(l, (x) => x)).map((x) => x.displayNumber);
    expect(r).toEqual(['02', '03', '10']);
  });
  it('numérotation par zone : zone puis numéro', () => {
    const l = [d('DÉPÔT 02', 1, '01'), d('DÉPÔT 01', 0, '02'), d('DÉPÔT 02', 1, '02'), d('DÉPÔT 01', 0, '01')];
    const r = [...l].sort(comparateurDispositifs(l, (x) => x)).map((x) => `${x.zone.nom}-${x.displayNumber}`);
    expect(r).toEqual(['DÉPÔT 01-01', 'DÉPÔT 01-02', 'DÉPÔT 02-01', 'DÉPÔT 02-02']);
  });
});
