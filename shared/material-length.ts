/** ISO quantities stay in the entered unit. Procurement and inventory use the catalog unit. */
export function lengthQuantity(value: unknown, from: unknown, to: unknown) {
  const source = String(from).trim().toUpperCase(), target = String(to).trim().toUpperCase();
  const n = Number(value);
  if (source === 'MM' && target === 'M') return Math.round(n * 1000) / 1e6;
  if (source === 'M' && target === 'MM') return Math.round(n * 1e9) / 1e6;
  return n;
}

export function displayLength(value: unknown, unit: unknown, fallback: string) {
  if (!/^mm?$/i.test(String(unit).trim())) return fallback;
  const n = Math.round(Number(value) * 1e6) / 1e6;
  if (!Number.isFinite(n)) return fallback;
  const [whole, fraction] = String(n).split('.');
  if (!fraction) return whole;
  return whole + ',' + (String(unit).toUpperCase() === 'M' ? fraction.padEnd(2, '0') : fraction);
}

export function parseMaterialQuantity(value: unknown) {
  if (value === '' || value === undefined) return '';
  const input = String(value).trim();
  return /^\d+(?:[.,]\d+)?$/.test(input) ? Number(input.replace(',', '.')) : NaN;
}
