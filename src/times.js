// The same rules drive the checkout controls and the authoritative server check.
// Instants are UTC. Calendar dates and weekday indices always refer to Seevetal.
const MINUTE = 60_000
const DAY = 1440 * MINUTE
const weekdays = ['Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.', 'So.']
const berlin = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const invalid = (message) => {
  throw new Error(message)
}
const isoDay = (day) => new Date(day).toISOString().slice(0, 10)
const dayOf = (local) => Math.floor(local / DAY) * DAY
const weekIndex = (day) => (new Date(day).getUTCDay() + 6) % 7
const two = (n) => String(n).padStart(2, '0')

// Synthetic UTC milliseconds represent Berlin's wall clock, at minute precision.
// This lets us add calendar days without assuming every day lasts 24 hours.
function localClock(instant) {
  const part = {}
  for (const { type, value } of berlin.formatToParts(instant)) part[type] = Number(value)
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute)
}

function label(local) {
  const d = new Date(local)
  const date = [two(d.getUTCDate()), two(d.getUTCMonth() + 1), d.getUTCFullYear()].join('.')
  return `${weekdays[weekIndex(local)]}, ${date} · ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} Uhr`
}

export function formatBerlin(dateOrISO) {
  return label(localClock(new Date(dateOrISO)))
}

function parseRanges(text) {
  if (typeof text !== 'string' || text.length > 200) invalid('Ungültige Zeitspanne.')
  if (!text.trim()) return []
  let previousEnd = 0
  return text.split(',').map((span) => {
    const match = /^(\d\d):([0-5]\d)\s*[-–]\s*(\d\d):([0-5]\d)$/.exec(span.trim())
    if (!match) invalid('Bitte Zeitspannen wie 12:00-14:30,17:00-21:00 angeben.')
    const [, h1, m1, h2, m2] = match.map(Number)
    const start = h1 * 60 + m1
    const end = h2 * 60 + m2
    if (start >= end || end > 1440 || start < previousEnd) {
      invalid('Zeitspannen müssen aufsteigend sein und dürfen sich nicht überschneiden.')
    }
    previousEnd = end
    return [start, end]
  })
}

// Empty means the existing service rules decide, including the lunch closing minute.
function cutoffs(text, ranges) {
  if (text === undefined || (typeof text === 'string' && !text.trim())) return null
  if (typeof text !== 'string' || text.length > 200)
    invalid('Bitte die letzte Bestellannahme im Format HH:MM eingeben.')
  const values = text.split(',')
  if (values.length !== ranges.length)
    invalid('Bitte genau eine Bestellschlusszeit pro Lieferzeit angeben oder das Feld leer lassen.')
  return values.map((value, i) => {
    const match = /^(\d\d):([0-5]\d)$/.exec(value.trim())
    if (!match) invalid('Bitte die letzte Bestellannahme im Format HH:MM eingeben.')
    const minute = Number(match[1]) * 60 + Number(match[2])
    if (minute < ranges[i][0] || minute > ranges[i][1])
      invalid('Der Bestellschluss muss innerhalb der jeweiligen Lieferzeit liegen.')
    return minute
  })
}

// Populate only once. If existing shifts differ, never change the delivery schedule
// or impose an incompatible cutoff. A special date has its own independent rule.
export function initialCutoffs(delivery, defaults) {
  return delivery.map((text, i) => {
    const ranges = parseRanges(text)
    try {
      return cutoffs(defaults[i], ranges) ? defaults[i] : ''
    } catch {
      return ''
    }
  })
}

export const cutoffMessage =
  'Die Bestellannahme für sofortige Lieferungen ist für diese Schicht beendet. Bitte wähle einen verfügbaren Liefertermin.'

export function deliveryCutoffPassed(s, now) {
  const local = localClock(now)
  const day = dayOf(local)
  const minute = (local - day) / MINUTE
  const date = isoDay(day)
  if (s.paused || s.closures.includes(date)) return false
  const special = s.special?.find((rule) => rule.date === date)
  const i = weekIndex(day)
  const text = special ? special.deliveryCutoffs : s.deliveryCutoffs?.[i]
  if (!text) return false
  const ranges = parseRanges(special ? special.delivery : s.delivery[i])
  const limits = cutoffs(text, ranges)
  // Prefer the later shift at a shared boundary. Service hours still decide
  // whether the closing minute itself is eligible for a particular cart.
  const shift = ranges.findLastIndex(([a, b]) => a <= minute && minute <= b)
  return shift >= 0 && limits !== null && minute > limits[shift]
}

export function validateSchedule(s) {
  if (!s || typeof s.paused !== 'boolean' || typeof s.autoHolidays !== 'boolean') {
    invalid('Bitte Bestellpause und Feiertagseinstellungen prüfen.')
  }
  for (const field of ['opening', 'delivery', 'lunch']) {
    if (!Array.isArray(s[field]) || s[field].length !== 7)
      invalid('Bitte alle sieben Wochentage angeben.')
    for (const span of s[field]) parseRanges(span)
  }
  if (s.deliveryCutoffs !== undefined) {
    if (!Array.isArray(s.deliveryCutoffs) || s.deliveryCutoffs.length !== 7)
      invalid('Bitte alle sieben Wochentage angeben.')
    s.delivery.forEach((text, i) => cutoffs(s.deliveryCutoffs[i], parseRanges(text)))
  }
  const exceptions = s.special ?? []
  if (!Array.isArray(exceptions) || exceptions.length > 365)
    invalid('Bitte die Sonderöffnungszeiten prüfen.')
  const days = new Set()
  for (const rule of exceptions) {
    if (
      !rule ||
      !/^\d{4}-\d{2}-\d{2}$/.test(rule.date) ||
      !Number.isFinite(Date.parse(rule.date)) ||
      isoDay(rule.date) !== rule.date ||
      days.has(rule.date) ||
      s.closures?.includes(rule.date)
    )
      invalid('Datum fehlt, ist doppelt oder bereits ein Ruhetag.')
    days.add(rule.date)
    for (const field of ['opening', 'delivery', 'lunch']) parseRanges(rule[field])
    cutoffs(rule.deliveryCutoffs, parseRanges(rule.delivery))
  }
  for (const field of ['holidays', 'closures']) {
    if (!Array.isArray(s[field]) || s[field].length > 1000)
      invalid('Bitte Feiertage und Ruhetage prüfen.')
    for (const day of s[field]) {
      if (
        typeof day !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(day)) ||
        isoDay(day) !== day
      ) {
        invalid('Bitte gültige Feiertage und Ruhetage im Format JJJJ-MM-TT angeben.')
      }
    }
  }
  for (const name of ['pickup', 'delivery']) {
    const min = s[name + 'Min']
    const step = s[name + 'Step']
    if (!Number.isInteger(min) || min < 1 || min > 480)
      invalid('Vorlaufzeit bitte in ganzen Minuten von 1 bis 480 angeben.')
    if (!Number.isInteger(step) || step < 5 || step > 120)
      invalid('Zeitabstand bitte in ganzen Minuten von 5 bis 120 angeben.')
  }
  if (!Number.isInteger(s.days) || s.days < 1 || s.days > 30)
    invalid('Vorbestellungen sind für 1 bis 30 Tage einstellbar.')
}

// Gregorian computus (Meeus/Jones/Butcher). Movable public holidays in
// Niedersachsen are counted in local calendar days relative to Easter Sunday.
function easterSunday(y) {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100
  const d = Math.floor(b / 4),
    e = b % 4
  const f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4),
    k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1)
}

export const isHoliday = (date) => publicHoliday(Date.parse(date), date)
function publicHoliday(day, date) {
  if (['01-01', '05-01', '10-03', '10-31', '12-25', '12-26'].includes(date.slice(5))) return true
  const easter = easterSunday(new Date(day).getUTCFullYear())
  return [-2, 1, 39, 50].includes((day - easter) / DAY)
}

function intersect(ranges, limits) {
  const overlaps = []
  for (const [a, b] of ranges) {
    for (const [c, d] of limits) {
      if (a < d && c < b) overlaps.push([Math.max(a, c), Math.min(b, d)])
    }
  }
  return overlaps
}

// A mixed cart must still satisfy the ordinary service cutoff.
export function lunchRule(items) {
  return items.some((item) => item.lunch) && (items.every((item) => item.lunch) || 'mixed')
}

function windows(s, mode, lunch, day, instant = false) {
  const date = isoDay(day)
  if (s.paused || s.closures.includes(date)) return []
  const i = weekIndex(day)
  const special = s.special?.find((d) => d.date === date)
  // Only immediate lunch includes both closing minutes. Intersect after extending
  // so even ranges that touch for a single valid minute are represented.
  function read(field) {
    const ranges = parseRanges(special ? special[field] : s[field][i])
    return instant && lunch && (lunch !== 'mixed' || field === 'lunch')
      ? ranges.map(([a, b]) => [a, Math.min(1440, b + 1)])
      : ranges
  }
  let ranges = read(mode === 'delivery' ? 'delivery' : 'opening')
  if (lunch) {
    if (s.holidays.includes(date) || (s.autoHolidays && publicHoliday(day, date))) return []
    ranges = intersect(ranges, read('lunch'))
  }
  return ranges
}

function serviceWindow(s, mode, lunch, local, instant = false) {
  const day = dayOf(local)
  const minute = (local - day) / MINUTE
  return windows(s, mode, lunch, day, instant).find(([start, end]) => minute >= start && minute < end)
}

export function openStatus(s, now = new Date()) {
  const local = localClock(now)
  return {
    open: Boolean(serviceWindow(s, 'pickup', false, local)),
    delivery: Boolean(serviceWindow(s, 'delivery', false, local)),
    lunch: Boolean(serviceWindow(s, 'pickup', true, local, true)),
  }
}

function checkMode(mode) {
  if (mode !== 'delivery' && mode !== 'pickup') invalid('Bitte Lieferung oder Abholung auswählen.')
}

const relativeMinutes = (s, mode) =>
  Array.from({ length: 8 }, (_, n) => s[mode + 'Min'] + n * s[mode + 'Step'])

export function resolveTime(s, mode, timing, hasLunch, now = new Date()) {
  checkMode(mode)
  validateSchedule(s)
  if (s.paused) invalid('Wir nehmen gerade keine Bestellungen an.')
  if (timing?.type === 'now' && s.immediate === false)
    invalid('Ab sofort ist gerade nicht möglich. Bitte wählen Sie eine Vorbestellung.')
  if (mode === 'delivery' && timing?.type === 'now' && deliveryCutoffPassed(s, now))
    invalid(cutoffMessage)
  const submitted = now.getTime()
  let due = submitted
  if (timing?.type === 'relative') {
    if (!relativeMinutes(s, mode).includes(timing.minutes))
      invalid('Bitte einen gültigen Zeitabstand wählen.')
    due += timing.minutes * MINUTE
    if (dayOf(localClock(due)) > dayOf(localClock(submitted)) + s.days * DAY)
      invalid('Bitte einen gültigen Zeitabstand wählen.')
  } else if (timing?.type === 'fixed') {
    if (typeof timing.at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00(?:\.000)?Z$/.test(timing.at)) {
      invalid('Bitte einen gültigen Termin wählen.')
    }
    due = Date.parse(timing.at)
    if (
      !Number.isFinite(due) ||
      new Date(due).toISOString() !== timing.at.replace(/:00Z$/, ':00.000Z')
    ) {
      invalid('Bitte einen gültigen Termin wählen.')
    }
    if (due < submitted + s[mode + 'Min'] * MINUTE)
      invalid('Dieser Termin ist zu früh. Bitte einen späteren Termin wählen.')
    if (dayOf(localClock(due)) > dayOf(localClock(submitted)) + s.days * DAY) {
      invalid(`Vorbestellungen sind bis zu ${s.days} Tage im Voraus möglich.`)
    }
  } else if (timing?.type !== 'now') {
    invalid('Bitte einen Zeitpunkt wählen.')
  }

  const local = localClock(due)
  const instant = timing.type === 'now'
  const span = serviceWindow(s, mode, hasLunch, local, instant)
  if (!span && !serviceWindow(s, mode, false, local))
    invalid(
      mode === 'delivery'
        ? 'Unser Lieferservice ist zu dieser Zeit geschlossen. Wir liefern gerne zu einem anderen Zeitpunkt.'
        : 'Wir haben zu diesem Zeitpunkt geschlossen. Bitte eine andere Zeit wählen.',
    )
  if (!span)
    invalid(
      'Der Mittagstisch ist zu diesem Zeitpunkt nicht verfügbar. Bitte die Zeit ändern oder die Mittagsgerichte entfernen.',
    )
  // The pickup/delivery grid does not restart when a lunch window begins.
  if (
    timing.type === 'fixed' &&
    ((local - dayOf(local)) / MINUTE - serviceWindow(s, mode, false, local)[0]) % s[mode + 'Step'] !== 0
  ) {
    invalid('Dieser Termin ist nicht mehr verfügbar. Bitte die Zeit neu wählen.')
  }
  return new Date(due).toISOString()
}

export function timeOptions(s, mode, hasLunch, now = new Date()) {
  checkMode(mode)
  const options = []
  if (s.paused) return options
  for (const minutes of [0, ...relativeMinutes(s, mode)]) {
    const local = localClock(now.getTime() + minutes * MINUTE)
    if (
      minutes === 0 &&
      (s.immediate === false || (mode === 'delivery' && deliveryCutoffPassed(s, now)))
    )
      continue
    if (dayOf(local) > dayOf(localClock(now)) + s.days * DAY) continue
    if (!serviceWindow(s, mode, hasLunch, local, minutes === 0)) continue
    options.push(
      minutes === 0
        ? { label: mode === 'delivery' ? 'Sofort' : 'Ab sofort', timing: { type: 'now' } }
        : {
            label: `In ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}`,
            timing: { type: 'relative', minutes },
          },
    )
  }
  return options
}

// On clock-change dates a wall time can correspond to zero or two instants.
// Derive offsets from the timezone database and verify each such candidate.
export function slots(s, mode, hasLunch, now = new Date()) {
  checkMode(mode)
  validateSchedule(s)
  if (s.paused) return []
  const step = s[mode + 'Step']
  const first = dayOf(localClock(now))
  const earliest = now.getTime() + s[mode + 'Min'] * MINUTE
  const options = []
  for (let day = first; day <= first + s.days * DAY; day += DAY) {
    const ranges = windows(s, mode, hasLunch, day)
    if (!ranges.length) continue
    const offsets = [...new Set([day - DAY / 2, day + DAY].map((t) => localClock(t) - t))]
    for (const [start, end] of ranges) {
      const origin = hasLunch ? serviceWindow(s, mode, false, day + start * MINUTE)[0] : start
      const firstSlot = origin + Math.ceil((start - origin) / step) * step
      for (let minute = firstSlot; minute < end; minute += step) {
        const local = day + minute * MINUTE
        const candidates = offsets
          .map((offset) => local - offset)
          .filter((t) => offsets.length === 1 || localClock(t) === local)
        for (const at of candidates) {
          if (at < earliest) continue
          const zone = candidates.length > 1 ? ` (UTC+${(local - at) / (60 * MINUTE)})` : ''
          options.push({
            label: label(local) + zone,
            timing: { type: 'fixed', at: new Date(at).toISOString() },
          })
        }
      }
    }
  }
  return options.sort((a, b) => a.timing.at.localeCompare(b.timing.at))
}
