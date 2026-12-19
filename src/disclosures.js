export const codes = (value) => [...new Set(value.trim().split(/\s+/).filter(Boolean))]
export const validCode = (value) => /^[1-9]\d{0,5}$/.test(value)
export const unknownCode = (value, rows) =>
  codes(value).find((code) => !validCode(code) || !rows.some((row) => row.code === code))
export const noInfo =
  'Noch nicht bestätigt. Bitte vor der Bestellung im Restaurant nachfragen. Fehlende Angaben bedeuten nicht, dass dieses Gericht allergenfrei ist.'
export function describe(item, rows) {
  if (item.allergens.trim()) {
    const names = codes(item.allergens).map((code) => rows.find((row) => row.code === code)?.name)
    return names.every(Boolean) ? names.join(', ') : noInfo
  }
  return item.legacyAllergens && /\p{L}/u.test(item.legacyAllergens) ? item.legacyAllergens : noInfo
}
export const imprintKeys = [
  'email',
  'owner',
  'company',
  'entity',
  'representative',
  'vat',
  'wid',
  'register',
  'number',
  'authority',
  'dispute',
  'extra',
]
