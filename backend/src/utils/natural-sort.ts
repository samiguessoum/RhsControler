/** Tri « humain » des numéros : "2" < "10", "01" = 1, puis ordre alphabétique pour le reste. */
export function compareNumeros(a: string | null | undefined, b: string | null | undefined): number {
  return String(a ?? '').localeCompare(String(b ?? ''), 'fr', { numeric: true, sensitivity: 'base' });
}

type DispositifTriable = { type: string; displayNumber?: string | null; zone?: { ordre?: number | null; nom?: string | null } | null };

/**
 * Comparateur de dispositifs d'un même type : par numéro, ou — si un même numéro existe
 * dans plusieurs zones (site numéroté par zone) — par zone d'abord (ordre, puis nom), puis numéro.
 * Dépôt 01 : 01, 02… puis Dépôt 02 : 01, 02… au lieu de 01, 01, 02, 02.
 */
export function comparateurDispositifs<T>(liste: T[], dev: (x: T) => DispositifTriable | null | undefined) {
  const vus = new Set<string>();
  let parZone = false;
  for (const x of liste) {
    const d = dev(x);
    if (!d) continue;
    const k = `${d.type}|${d.displayNumber ?? ''}`;
    if (vus.has(k)) { parZone = true; break; }
    vus.add(k);
  }
  return (a: T, b: T) => {
    const da = dev(a), db = dev(b);
    if (parZone) {
      const oz = (da?.zone?.ordre ?? 0) - (db?.zone?.ordre ?? 0);
      if (oz) return oz;
      const nz = compareNumeros(da?.zone?.nom, db?.zone?.nom);
      if (nz) return nz;
    }
    return compareNumeros(da?.displayNumber, db?.displayNumber);
  };
}
