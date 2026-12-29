/**
 * Droit de timbre de quittance sur les paiements en ESPÈCES (Code du timbre, art. 100-I, modifié LF 2025).
 * Les paiements par chèque, virement ou carte n'y sont pas soumis.
 *
 * Barème validé par le service finance (29/12/2026), sur le montant TTC payé :
 *   - jusqu'à 300 DA ............................. exonéré
 *   - jusqu'à 30 000 DA .......................... 1 %   (1 DA par tranche de 100 DA)
 *   - de 30 000,01 à 100 000 DA ................. 1,5 % (1,5 DA par tranche de 100 DA)
 *   - au-delà de 100 000 DA ..................... 2 %   (2 DA par tranche de 100 DA)
 * Toute tranche de 100 DA commencée compte.
 * Pour ajuster le barème, ne modifier que cette fonction (et sa copie dans backend/src/utils/droit-timbre.ts).
 */
export const DROIT_TIMBRE_PLAFOND: number | null = null; // ex. 2500 si le comptable confirme un plafond

export function calculerDroitTimbre(montant: number): number {
  if (!(montant > 300)) return 0;
  let droit: number;
  if (montant <= 30000) droit = Math.ceil(montant / 100) * 1;
  else if (montant <= 100000) droit = Math.ceil(montant / 100) * 1.5;
  else droit = Math.ceil(montant / 100) * 2;
  if (DROIT_TIMBRE_PLAFOND != null) droit = Math.min(droit, DROIT_TIMBRE_PLAFOND);
  return Math.round(droit * 100) / 100;
}

export const MODES_SOUMIS_TIMBRE = ['ESPECES'];
