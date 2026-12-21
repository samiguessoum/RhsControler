/** Tri « humain » des numéros : "2" < "10", "01" = 1, puis ordre alphabétique pour le reste. */
export function compareNumeros(a: string | null | undefined, b: string | null | undefined): number {
  return String(a ?? '').localeCompare(String(b ?? ''), 'fr', { numeric: true, sensitivity: 'base' });
}
