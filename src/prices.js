export const defaults = (item) =>
  item.groups.map((group) => (group.required ? group.options[0].name : ''))
export const priceName = (kind) => (kind === 'pickup' ? 'Abholpreis' : 'Lieferpreis')
export function unitPrice(item, options, mode) {
  return item.groups.reduce(
    (sum, group, index) => sum + (group.options.find((o) => o.name === options[index])?.[mode] || 0),
    item[mode],
  )
}
