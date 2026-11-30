import { intl } from './i18n'

// Parse user input, accepting Italian decimal commas. Empty or invalid → null.
export function parseDecimal(v: string) {
  const n = Number(v.replace(',', '.'))
  return v.trim() === '' || !Number.isFinite(n) ? null : n
}

// A number as the user types it: the locale's decimal separator (12,5 in Italian), no thousands grouping.
export const numText = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString(intl, { maximumFractionDigits: 2, useGrouping: false }))
