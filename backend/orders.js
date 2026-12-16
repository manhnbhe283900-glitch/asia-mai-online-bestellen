import { config, transaction } from './db.js'
import { parseOrder, check, Problem } from './validate.js'
import { digest } from './auth.js'
import { resolveTime } from '../src/times.js'
const money = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })

function quote(cfg, { mode, items, customer, total }) {
  let minimum = 0
  if (mode === 'delivery') {
    const zone = cfg.zones.find((z) => z.active && z.zip === customer.zip)
    const area = zone?.areas.find((a) => a.active && a.name === customer.area)
    check(area?.min > 0, 'An diese Adresse können wir nicht liefern. Bitte Liefergebiet prüfen.')
    minimum = area.min
  }
  const catalog = new Map(cfg.menu.flatMap((c) => c.items.map((i) => [i.id, i])))
  const lines = items.map((line) => {
    const dish = catalog.get(line.id)
    check(dish?.active, 'Artikel nicht mehr verfügbar. Bitte Speisekarte neu laden.')
    check(dish.groups.length === line.options.length, 'Bitte Varianten prüfen.')
    const extras = dish.groups.flatMap((group, i) => {
      const value = line.options[i]
      if (!value && !group.required) return []
      const option = group.options.find((o) => o.name === value)
      check(option, 'Bitte eine gültige Auswahl treffen: ' + group.name)
      return [{ group: group.name, name: option.name, price: option[mode] }]
    })
    const unit = dish[mode] + extras.reduce((v, o) => v + o.price, 0)
    return {
      id: dish.id,
      name: dish.name,
      quantity: line.quantity,
      note: line.note,
      options: extras.map((e) => e.name),
      extras,
      base: dish[mode],
      unit,
      total: unit * line.quantity,
      lunch: dish.lunch,
    }
  })
  const amount = lines.reduce((s, i) => s + i.total, 0)
  check(
    amount >= minimum,
    'Bis zum Mindestbestellwert fehlen noch ' + money.format((minimum - amount) / 100) + '.',
  )
  check(
    amount === total,
    'Der Preis hat sich geändert. Bitte Speisekarte neu laden und Bestellung prüfen.',
    409,
  )
  return { items: lines, total: amount }
}
export function job(db, id, now, original = false) {
  db.prepare("INSERT INTO print_jobs(order_id,status,created,original) VALUES(?,'queued',?,?)").run(
    id,
    now.toISOString(),
    Number(original),
  )
}
export function placeOrder(db, raw, now, sendMail) {
  const order = parseOrder(raw)
  const hash = digest(JSON.stringify(order))
  return transaction(db, () => {
    const prior = db
      .prepare('SELECT digest,response FROM sales WHERE request_key=?')
      .get(order.idempotencyKey)
    if (prior) {
      check(
        hash === prior.digest,
        'Die Anfrage wurde bereits für einen anderen Warenkorb verwendet.',
        409,
      )
      return JSON.parse(prior.response)
    }
    const cfg = config(db)
    check(
      order.version === cfg.version,
      'Die Speisekarte wurde aktualisiert. Bitte Seite neu laden und Bestellung prüfen.',
      409,
    )
    const { items, total } = quote(cfg, order)
    const { mode, customer, timing } = order
    let dueAt
    try {
      dueAt = resolveTime(
        cfg.schedule,
        mode,
        timing,
        items.some((l) => l.lunch),
        now,
      )
    } catch (e) {
      throw new Problem(e.message)
    }
    const status = cfg.autoAccept && total <= cfg.threshold ? 'accepted' : 'pending'
    const response = { status, total }
    const payload = JSON.stringify({ mode, customer, timing, items, total })
    const result = db
      .prepare(
        'INSERT INTO sales(created,due,status,payload,request_key,digest,response,mail) VALUES(?,?,?,?,?,?,?,?)',
      )
      .run(
        now.toISOString(),
        dueAt,
        status,
        payload,
        order.idempotencyKey,
        hash,
        JSON.stringify(response),
        sendMail && cfg.mailEnabled ? 'queued' : 'off',
      )
    if (status === 'accepted') job(db, result.lastInsertRowid, now, true)
    return response
  })
}
const transitions = {
  accept: ['pending', 'accepted'],
  reject: ['pending', 'rejected'],
  complete: ['accepted', 'completed'],
}
export function action(db, id, op, now) {
  transaction(db, () => {
    if (op === 'reprint') {
      const order = db.prepare('SELECT status FROM sales WHERE id=?').get(id)
      check(
        ['completed', 'accepted'].includes(order?.status),
        'Nachdruck erst nach Annahme möglich.',
        409,
      )
      check(
        !db
          .prepare("SELECT 1 FROM print_jobs WHERE order_id=? AND status IN ('queued','claimed')")
          .get(id),
        'Druckauftrag ist bereits unterwegs.',
        409,
      )
      job(db, id, now)
      return
    }
    check(Object.hasOwn(transitions, op), 'Aktion unbekannt.', 404)
    const [from, to] = transitions[op]
    const { changes } = db.prepare('UPDATE sales SET status=? WHERE id=? AND status=?').run(to, id, from)
    check(changes, 'Diese Bestellung wurde bereits bearbeitet oder ist nicht verfügbar.', 409)
    if (op === 'accept') job(db, id, now, true)
  })
}
function fromRow(row) {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.created,
    dueAt: row.due,
    mail: row.mail,
    ...JSON.parse(row.payload),
  }
}
export function fullOrder(db, id) {
  return fromRow(db.prepare('SELECT * FROM sales WHERE id=?').get(id))
}
export function list(db, q) {
  const keyword = String(q || '')
    .trim()
    .toLowerCase()
    .slice(0, 120)
  const rows = keyword
    ? db
        .prepare(
          'SELECT * FROM sales WHERE instr(lower(payload),?) OR instr(CAST(id AS TEXT),?) ORDER BY id DESC LIMIT 500',
        )
        .all(keyword, keyword)
    : db
        .prepare(
          "SELECT * FROM sales WHERE status IN ('pending','accepted') OR id IN (SELECT id FROM sales ORDER BY id DESC LIMIT 500) ORDER BY id DESC",
        )
        .all()
  const jobs = db
    .prepare(
      'SELECT id,order_id AS orderId,status,created AS createdAt,error FROM print_jobs ORDER BY id DESC LIMIT 800',
    )
    .all()
  return { orders: rows.map(fromRow), jobs }
}
