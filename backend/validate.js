import { codes, unknownCode, imprintKeys } from '../src/disclosures.js'
import { z } from 'zod'
import { defaultVerticalMargin, maxReceiptMargin } from '../src/receipt.js'
import { validateSchedule } from '../src/times.js'
export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(condition, message, status) {
  if (!condition) throw new Problem(message, status)
}
const flag = z.boolean()
const label = (max = 120) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\x00-\x1f]+$/u)
const cents = z.number().int().min(0).max(1000000)
const fee = { pickup: cents, delivery: cents }
const image = z.string().regex(/^\/(?:logo|media\/[a-f0-9]{64})\.webp$/)
const group = z.object({
  name: label(),
  required: flag,
  options: z
    .array(z.object({ name: label(), ...fee }))
    .min(1)
    .max(60),
})
const item = z.object({
  id: label(30),
  name: label(160),
  description: z.string().max(1500),
  ...fee,
  groups: z.array(group).max(15),
  lunch: flag,
  active: flag,
  vegan: flag,
  spicy: flag,
  allergens: z.string().max(2000),
  legacyAllergens: z.string().max(2000).optional(),
  image: image.nullable(),
})
const zip = z.string().regex(/^\d{5}$/)
const days = z.array(z.string().max(200)).length(7)
const dates = z.array(z.string()).max(1000)
const legal = z.string().max(60000)
const margin = z.number().min(0).max(maxReceiptMargin)
const schema = z.object({
  menu: z.array(z.object({ id: label(), name: label(), items: z.array(item).max(600) })).max(150),
  zones: z
    .array(
      z.object({
        zip,
        active: flag,
        areas: z.array(z.object({ name: label(), min: cents.nullable(), active: flag })).max(300),
      }),
    )
    .max(300),
  schedule: z.object({
    opening: days,
    delivery: days,
    deliveryCutoffs: days,
    lunch: days,
    special: z
      .array(
        z.object({
          date: z.string(),
          opening: z.string(),
          delivery: z.string(),
          deliveryCutoffs: z.string().max(200).optional(),
          lunch: z.string(),
        }),
      )
      .max(365)
      .default([]),
    holidays: dates,
    closures: dates,
    autoHolidays: flag,
    paused: flag,
    pickupMin: cents,
    deliveryMin: cents,
    pickupStep: cents,
    deliveryStep: cents,
    days: cents,
  }),
  site: z.object({
    picks: z.array(z.string().max(30)).length(4).default(['13', '6', '66', '41a']),
    logo: image,
    substances: z
      .array(
        z.object({
          code: z.string().regex(/^[1-9]\d{0,5}$/),
          name: label(200),
          uid: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
        }),
      )
      .max(500),
    imprint: z.object(
      Object.fromEntries(
        imprintKeys.map((key) => [
          key,
          key === 'email'
            ? z.union([z.literal(''), z.email().max(254)])
            : z
                .string()
                .trim()
                .max(key === 'extra' ? 60000 : 3000),
        ]),
      ),
    ),
    restaurant: z.object({ name: label(), address: label(400), phone: label() }),
    banners: z
      .array(z.object({ title: label(150), subtitle: z.string().max(300), image: image.nullable() }))
      .length(3),
    legal: z.object({ impressum: legal, privacy: legal, terms: legal, allergens: legal }),
  }),
  autoAccept: flag,
  threshold: cents,
  timeoutSeconds: z.number().int().min(30).max(900).default(120),
  mailEnabled: flag,
  alerts: z.object({
    recipient: z.union([z.literal(''), z.email().max(254)]),
    offline: flag,
    reminders: flag,
    minutes: z.number().int().min(1).max(1440),
  }),
  printStation: z.string().trim().min(1).max(80),
  printer: z.object({
    name: z.string().max(300),
    width: z.union([z.literal(58), z.literal(80)]),
    font: z.enum(['Arial', 'Verdana', 'Tahoma', 'Courier New']),
    size: z.number().min(8).max(12),
    copies: z.number().int().min(1).max(3),
    compact: flag,
    left: margin,
    right: margin,
    top: margin,
    bottom: margin,
  }),
})
function unique(rows, key) {
  const names = rows.map((r) => r[key].toLowerCase())
  check(
    new Set(names).size === names.length,
    'Doppelte Nummer oder doppelter Name. Bitte Eingaben prüfen.',
  )
}
export function parseConfig(raw, previous) {
  const result = schema.safeParse({
    ...raw,
    printer: {
      top: previous?.printer.top ?? defaultVerticalMargin,
      bottom: previous?.printer.bottom ?? defaultVerticalMargin,
      ...raw?.printer,
    },
    alerts: raw?.alerts ??
      previous?.alerts ?? {
        recipient: process.env.SMTP_FROM || '',
        offline: true,
        reminders: true,
        minutes: 30,
      },
    printStation: raw?.printStation ?? previous?.printStation ?? 'ASIA MAI Print',
    schedule: {
      deliveryCutoffs: previous?.schedule.deliveryCutoffs ?? Array(7).fill(''),
      ...raw?.schedule,
      special: raw?.schedule?.special ?? previous?.schedule.special ?? [],
    },
  })
  check(
    result.success,
    'Eingabe ungültig. Bitte prüfen Sie das Feld ' + result.error?.issues[0]?.path.join(' → ') + '.',
  )
  const data = result.data
  if (
    previous &&
    (data.alerts.offline || data.alerts.reminders) &&
    !data.alerts.recipient &&
    (previous.alerts?.recipient || !previous.alerts?.offline || !previous.alerts?.reminders)
  )
    check(false, 'Bitte eine gültige Empfängeradresse für Benachrichtigungen eintragen.')
  const { left, right, width } = data.printer
  check(width - left - right >= 32, 'Mindestens 32 mm Druckbreite erforderlich.')
  unique(data.site.substances, 'code')
  unique(data.site.substances, 'uid')
  if (previous) {
    const used = new Set(previous.menu.flatMap((c) => c.items.flatMap((i) => codes(i.allergens))))
    for (const old of previous.site.substances)
      if (used.has(old.code))
        check(
          data.site.substances.some((row) => row.uid === old.uid && row.code === old.code),
          'Nummer in Verwendung. Zuerst die Artikel bearbeiten.',
        )
  }
  unique(data.menu, 'id')
  unique(data.zones, 'zip')
  for (const zone of data.zones) {
    unique(zone.areas, 'name')
    for (const area of zone.areas)
      check(!area.active || area.min > 0, 'Für aktive Liefergebiete fehlt der Mindestbestellwert.')
  }
  const dishes = data.menu.flatMap((c) => c.items)
  unique(dishes, 'id')
  for (const d of dishes) {
    check(
      !d.active || (d.pickup > 0 && d.delivery > 0),
      'Für aktive Artikel müssen beide Preise größer als null sein.',
    )
    check(!unknownCode(d.allergens, data.site.substances), 'Unbekannte Nummer. Bitte die Liste prüfen.')
    d.allergens = codes(d.allergens).join(' ')
    if (d.legacyAllergens)
      check(
        previous?.menu.some((c) => c.items.some((i) => i.legacyAllergens === d.legacyAllergens)) ||
          !previous,
        'Alte Angaben dürfen nicht geändert werden.',
      )
    if (d.allergens) delete d.legacyAllergens
    for (const g of d.groups) unique(g.options, 'name')
  }
  try {
    validateSchedule(data.schedule)
  } catch (error) {
    throw new Problem(error.message)
  }
  return data
}
const customer = z.object({
  name: label(),
  phone: label()
    .regex(/^\+?[\d ()\/.\-]+$/)
    .refine((v) => v.replace(/\D/g, '').length >= 4),
  email: z.string().trim().max(254).email(),
})
const delivery = customer.extend({ street: label(160), house: label(30), zip, area: label() })
const selection = z.object({
  id: label(30),
  quantity: z.number().int().min(1).max(50),
  note: z.string().trim().max(300).default(''),
  options: z.array(z.string().max(120)).max(15).default([]),
})
const timing = z.discriminatedUnion('type', [
  z.object({ type: z.literal('now') }),
  z.object({ type: z.literal('relative'), minutes: cents }),
  z.object({ type: z.literal('fixed'), at: z.string().datetime() }),
])
const body = z.object({
  version: z.number().int().positive(),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{20,100}$/),
  mode: z.enum(['pickup', 'delivery']),
  timing,
  items: z.array(selection).min(1).max(60),
  total: z.number().int().positive(),
})
export function parseOrder(raw) {
  const order = body.safeParse(raw)
  check(order.success, 'Bitte Warenkorb, Bestellart und Zeitpunkt prüfen.')
  const client = (raw.mode === 'delivery' ? delivery : customer).safeParse(raw.customer)
  check(client.success, 'Bitte Name, Telefonnummer, E-Mail und ggf. Lieferanschrift prüfen.')
  return { ...order.data, customer: client.data }
}
