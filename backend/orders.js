import { randomBytes } from 'node:crypto'
import { changeOffer } from './pickup.js'
import { planNotice } from './owner.js'
import { enqueueMail } from './email.js'
import { dayRows, retired } from './history.js'
import { late, held } from './operations.js'
import { config, transaction } from './db.js'
import { parseOrder, check, Problem } from './validate.js'
import { digest } from './auth.js'
import { lunchRule, resolveTime } from '../src/times.js'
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
export function job(db, id, now, original = false, reviewed = false) {
  const started = performance.now()
  db.prepare(
    "INSERT INTO print_jobs(order_id,status,created,original,released) VALUES(?,'queued',?,?,?)",
  ).run(id, now.toISOString(), Number(original), reviewed ? now.toISOString() : null)
  if (process.env.NODE_ENV === 'production')
    console.info('print.insert.ms', (performance.now() - started).toFixed(2))
}
export function placeOrder(db, raw, now, sendMail, reception) {
  const order = parseOrder(raw)
  const hash = digest(JSON.stringify(order))
  return transaction(db, () => {
    check(
      !retired(db, 'sale', order.idempotencyKey),
      'Diese Anfrage wurde bereits verarbeitet. Bitte im Restaurant nachfragen.',
      409,
    )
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
    const state = reception.snapshot(cfg, now)
    check(
      order.timing.type === 'now' ? state.accepting : state.preordering,
      'Online-Bestellungen sind vorübergehend nicht möglich. Bitte anrufen: ' +
        cfg.site.restaurant.phone,
      423,
    )
    check(
      order.version === cfg.version,
      'Die Speisekarte wurde aktualisiert. Bitte Seite neu laden und Bestellung prüfen.',
      409,
    )
    const { items, total } = quote(cfg, order)
    const { mode, customer, timing } = order
    let dueAt
    try {
      dueAt = resolveTime(cfg.schedule, mode, timing, lunchRule(items), now)
    } catch (e) {
      throw new Problem(e.message)
    }
    const status = cfg.autoAccept && total <= cfg.threshold ? 'accepted' : 'pending'
    const response = { status, total }
    const payload = JSON.stringify({
      reference: 'AM-' + randomBytes(10).toString('hex').toUpperCase(),
      mode,
      customer,
      timing,
      items,
      total,
      deliveryFee: 0,
      paymentStatus: 'pending',
      eta: null,
    })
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
    if (timing.type !== 'now') planNotice(db, result.lastInsertRowid, cfg, state.dashboard, +now)
    if (sendMail && cfg.mailEnabled) enqueueMail(db, result.lastInsertRowid, status)
    if (status === 'accepted') job(db, result.lastInsertRowid, now, true)
    return response
  })
}
const transitions = {
  accept: ['pending', 'accepted'],
  reject: ['pending', 'rejected'],
  complete: ['accepted', 'completed'],
}
export function action(db, id, op, now, body = {}) {
  transaction(db, () => {
    const row = db.prepare('SELECT * FROM sales WHERE id=?').get(id)
    check(row, 'Bestellung nicht gefunden.', 404)
    const order = fromRow(row)
    const current = db
      .prepare(
        'SELECT id,status,created AS createdAt,released FROM print_jobs WHERE order_id=? ORDER BY id DESC LIMIT 1',
      )
      .get(id)
    const needsReview = review(order, current, now)
    check(
      !needsReview || body.reviewed === true,
      'Verspätete Bestellung. Bitte zuerst Zeit und Ausgabe prüfen.',
      409,
    )
    if (op === 'payment') {
      const allowed = { pending: ['paid', 'failed'], failed: ['paid'], paid: ['refunded'] }
      check(
        ['accepted', 'completed'].includes(order.status) &&
          body.confirm === true &&
          order.paymentStatus === body.previous &&
          allowed[order.paymentStatus]?.includes(body.paymentStatus),
        'Zahlungsstatus prüfen. Keine Änderung vorgenommen.',
        409,
      )
      // Staff record money handled at the counter or at delivery. No network payment.
      db.prepare(
        "UPDATE sales SET payload=json_set(payload,'$.paymentStatus',?,'$.paymentChangedAt',?) WHERE id=?",
      ).run(body.paymentStatus, now.toISOString(), id)
      return
    }
    if (op === 'cancel') {
      check(
        ['pending', 'accepted'].includes(order.status) &&
          body.previous === order.status &&
          body.confirm === true &&
          order.paymentStatus !== 'paid' &&
          !['claimed', 'unknown'].includes(current?.status) &&
          !db.prepare("SELECT 1 FROM mail_jobs WHERE order_id=? AND state='sending'").get(id),
        'Vor dem Stornieren Zahlung, Versand und Bon prüfen.',
        409,
      )
      changeOffer(db, order, 'reject', body, now)
      // Keep the terminal rejection storage code for older releases. A cancellation
      // is a separate outcome and is excluded from manual rejection purges.
      db.prepare(
        "UPDATE sales SET status='rejected',payload=json_set(payload,'$.cancelledAt',?),mail=CASE WHEN mail='queued' THEN 'off' ELSE mail END WHERE id=?",
      ).run(now.toISOString(), id)
      db.prepare(
        "UPDATE print_jobs SET status='failed',error='Storniert' WHERE order_id=? AND status='queued'",
      ).run(id)
      db.prepare(
        "UPDATE mail_jobs SET state='failed',error='cancelled' WHERE order_id=? AND state='queued'",
      ).run(id)
      db.prepare(
        "UPDATE owner_mail SET state='skipped',error='cancelled' WHERE order_id=? AND state IN ('queued','awaiting')",
      ).run(id)
      return
    }
    if (changeOffer(db, order, op, body, now)) return
    if (op === 'skip') {
      // Upgrades can contain completed, manually served sales with a job still
      // queued. Resolve a specific unclaimed job without touching any other sale.
      check(
        order.status === 'completed' &&
          current?.status === 'queued' &&
          current.id === body.jobId &&
          body.reviewed === true &&
          held(current, order, now),
        'Druckauftrag ist nicht mehr angehalten.',
        409,
      )
      db.prepare(
        "UPDATE print_jobs SET status='failed',error='Manuell erledigt. Kein automatischer Druck.' WHERE id=?",
      ).run(current.id)
      return
    }
    if (op === 'release') {
      check(
        current?.id === body.jobId &&
          current.status === 'queued' &&
          held(current, order, now) &&
          body.reviewed === true,
        'Druckauftrag ist nicht mehr angehalten.',
        409,
      )
      db.prepare('UPDATE print_jobs SET released=? WHERE id=?').run(now.toISOString(), current.id)
      return
    }
    if (op === 'complete' && ['claimed', 'queued'].includes(current?.status) && body.manual === true) {
      check(
        current.id === body.jobId && current.status === 'queued',
        'Druckauftrag ist bereits unterwegs.',
        409,
      )
      db.prepare(
        "UPDATE print_jobs SET status='failed',error='Manuell erledigt. Kein automatischer Druck.' WHERE id=?",
      ).run(current.id)
    } else if (op === 'complete' && current?.status === 'queued') {
      check(!held(current, order, now), 'Druckauftrag zuerst prüfen.', 409)
    }
    if (op === 'reprint') {
      if (body.jobId !== undefined)
        check(body.jobId === current?.id, 'Druckauftrag wurde bereits bearbeitet.', 409)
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
      job(db, id, now, false, true)
      return
    }
    check(Object.hasOwn(transitions, op), 'Aktion unbekannt.', 404)
    const [from, to] = transitions[op]
    const { changes } = db.prepare('UPDATE sales SET status=? WHERE id=? AND status=?').run(to, id, from)
    check(changes, 'Diese Bestellung wurde bereits bearbeitet oder ist nicht verfügbar.', 409)
    db.prepare(
      "UPDATE owner_mail SET state='skipped',error='decided' WHERE order_id=? AND event='reminder' AND state='queued'",
    ).run(id)
    if (['accept', 'reject'].includes(op) && row.mail !== 'off' && config(db).mailEnabled)
      enqueueMail(db, id, to)
    if (op === 'accept') job(db, id, now, true, needsReview)
  })
}
function fromRow(row) {
  const data = JSON.parse(row.payload)
  return {
    id: row.id,
    status: data.cancelledAt ? 'cancelled' : row.status,
    createdAt: row.created,
    dueAt: row.due,
    mail: row.mail,
    paymentStatus: 'pending',
    deliveryFee: 0,
    eta: null,
    ...data,
  }
}
export function fullOrder(db, id) {
  return fromRow(db.prepare('SELECT * FROM sales WHERE id=?').get(id))
}
function review(order, job, now) {
  if (order.status === 'pending') return late(order, now)
  if (job && ['queued', 'claimed'].includes(job.status) && held(job, order, now)) return true
  return (
    order.status === 'accepted' &&
    (['unknown', 'failed'].includes(job?.status) ||
      (order.timing.type !== 'now' && Date.parse(order.dueAt) <= +now))
  )
}
export function list(db, q, now) {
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
          "SELECT * FROM sales WHERE status IN ('pending','accepted') OR id IN (SELECT id FROM sales ORDER BY id DESC LIMIT 500) OR id IN (SELECT order_id FROM print_jobs WHERE status IN ('queued','claimed')) ORDER BY id DESC",
        )
        .all()
  return present(db, rows, now)
}

export function listDay(db, day, now) {
  const rows = dayRows(db, day)
  return present(db, rows, now, JSON.stringify(rows.map((r) => r.id)))
}

function present(db, rows, now, dayIds = null) {
  const jobs = dayIds
    ? db
        .prepare(
          `SELECT id,order_id AS orderId,status,created AS createdAt,error,released
    FROM print_jobs WHERE order_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC`,
        )
        .all(dayIds)
    : db
        .prepare(
          'SELECT id,order_id AS orderId,status,created AS createdAt,error,released FROM print_jobs WHERE id IN (SELECT id FROM print_jobs ORDER BY id DESC LIMIT 800) OR id IN (SELECT MAX(id) FROM print_jobs GROUP BY order_id) ORDER BY id DESC',
        )
        .all()
  const latest = new Map()
  for (const j of jobs) if (!latest.has(j.orderId)) latest.set(j.orderId, j)
  const orders = rows
    .map((row) => {
      const order = fromRow(row)
      const job = latest.get(order.id)
      order.review = review(order, job, now)
      order.held = job?.status === 'queued' && held(job, order, now)
      order.minutes = Math.max(0, Math.floor((+now - Date.parse(order.createdAt)) / 60000))
      return order
    })
    .sort((a, b) =>
      a.status === 'pending'
        ? b.status === 'pending'
          ? a.id - b.id
          : -1
        : b.status === 'pending'
          ? 1
          : Number(b.review) - Number(a.review) || b.id - a.id,
    )
  const offers = new Map(
    db
      .prepare('SELECT order_id,proposed,decision,state,revision FROM pickup_offers')
      .all()
      .map(({ order_id, ...offer }) => [order_id, offer]),
  )
  for (const order of orders) if (offers.has(order.id)) order.offer = offers.get(order.id)
  const visible = new Set(orders.map((o) => o.id))
  return { orders, jobs: jobs.filter((j, i) => i < 800 || visible.has(j.orderId)) }
}
