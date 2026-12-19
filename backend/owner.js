import { z } from 'zod'
import { config, transaction } from './db.js'
import { smtp, classify } from './email.js'
import { stationTTL } from './devices.js'
import { check } from './validate.js'
import { formatBerlin } from '../src/times.js'

const recipient = z.email().max(254)
const amounts = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const money = (cents) => amounts.format(cents / 100)
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const active = new WeakSet()
const retry = [60_000, 300_000, 900_000]
export function planNotice(db, id, cfg, dashboard, now) {
  if (!cfg.alerts.offline) return
  const wait = dashboard.online && dashboard.id
  db.prepare(
    "INSERT INTO owner_mail(order_id,event,state,station,created,retry_after) VALUES(?,'new',?,?,?,?)",
  ).run(id, wait ? 'awaiting' : 'queued', wait || null, now, wait ? now + stationTTL : 0)
}
export function noticeLog(db) {
  return db
    .prepare(
      "SELECT id,order_id AS orderId,event,state,created,attempts,retry_after AS retryAfter,error FROM owner_mail WHERE state!='skipped' ORDER BY id DESC LIMIT 50",
    )
    .all()
}
export function testNotice(db, body, now) {
  const cfg = config(db)
  check(
    cfg.version === body?.version && recipient.safeParse(cfg.alerts.recipient).success,
    'Bitte zuerst die Empfängeradresse speichern.',
    409,
  )
  check(z.uuid().safeParse(body?.key).success, 'Ungültige Testanfrage.')
  db.prepare(
    "INSERT OR IGNORE INTO owner_mail(event,state,created,message_key) VALUES('test','queued',?,?)",
  ).run(now, body.key)
  return db.prepare("SELECT id,state FROM owner_mail WHERE message_key=? AND event='test'").get(body.key)
}

function prepare(db, settings, now) {
  // The device must acknowledge delivery of the snapshot. Connectivity alone
  // cannot suppress an alert if the final packet never reached the dashboard.
  db.prepare(
    "UPDATE owner_mail SET state='queued',retry_after=0 WHERE state='awaiting' AND retry_after<=?",
  ).run(now)
  if (!settings.offline)
    db.exec(
      "UPDATE owner_mail SET state='skipped',error='disabled' WHERE event='new' AND state IN ('queued','awaiting')",
    )
  if (!settings.reminders) {
    db.exec(
      "UPDATE owner_mail SET state='skipped',error='disabled' WHERE event='reminder' AND state='queued'",
    )
    return
  }
  const cutoff = new Date(now + settings.minutes * 60_000).toISOString()
  // An offline alert for a newly placed, near-due order already requests
  // confirmation. If the device acknowledges it, the reminder is still due.
  db.prepare(
    `INSERT OR IGNORE INTO owner_mail (order_id,event,state,created,error)
 SELECT s.id,'reminder',
 CASE WHEN n.id IS NOT NULL AND n.state IN ('queued','sent','sending','unknown') AND julianday(s.due)-julianday(s.created)<=?/1440.0 + 1e-8 THEN 'skipped' ELSE 'queued' END,?,
 CASE WHEN n.id IS NOT NULL AND n.state IN ('queued','sent','sending','unknown') AND julianday(s.due)-julianday(s.created)<=?/1440.0 + 1e-8 THEN 'combined' ELSE '' END
 FROM sales s LEFT JOIN owner_mail n ON n.order_id=s.id AND n.event='new'
 WHERE s.status='pending' AND s.due<>s.created AND s.due<=? AND coalesce(n.state,'')!='awaiting'
 AND NOT EXISTS(SELECT 1 FROM owner_mail m WHERE m.order_id=s.id AND m.event='reminder')`,
  ).run(settings.minutes, now, settings.minutes, cutoff)
}
function reserve(db, now) {
  const settings = config(db).alerts
  prepare(db, settings, now)
  if (!recipient.safeParse(settings.recipient).success) return
  const row = db
    .prepare(
      `SELECT m.*,s.payload,s.created AS placed,s.due,s.status,json_extract(s.response,'$.status')='accepted' AS auto,
 (SELECT status FROM print_jobs WHERE order_id=m.order_id ORDER BY id DESC LIMIT 1) AS print
 FROM owner_mail m LEFT JOIN sales s ON s.id=m.order_id
 WHERE m.state='queued' AND m.retry_after<=? AND
 (m.event<>'reminder' OR (s.status='pending' AND s.due<=?))
 ORDER BY m.id LIMIT 1`,
    )
    .get(now, new Date(now + settings.minutes * 60000).toISOString())
  if (!row) return
  row.attempts++
  db.prepare(
    "UPDATE owner_mail SET state='sending',attempts=?,retry_after=0 WHERE id=? AND state='queued'",
  ).run(row.attempts, row.id)
  return { row, to: settings.recipient }
}
function notification(row, to, env) {
  const sender = recipient.parse(env.SMTP_FROM)
  const info = {
    from: { name: 'Asia Mai – Bestellsystem', address: sender },
    to: { address: recipient.parse(to) },
    replyTo: sender,
    messageId: '<owner-' + row.message_key + '@' + sender.split('@')[1] + '>',
    disableFileAccess: true,
    disableUrlAccess: true,
  }
  if (row.event === 'test')
    return {
      ...info,
      subject: 'ASIA MAI · Test der Benachrichtigungen',
      text: 'Test des Bestellsystems. Keine Bestellung.',
      html: '<p>Test des Bestellsystems. Keine Bestellung.</p>',
    }
  const { customer, mode, items, total, paymentStatus, deliveryFee, reference } = JSON.parse(row.payload)
  const name = customer.name.replace(/[\r\n]/g, ' ').slice(0, 100)
  const via = mode === 'delivery' ? 'Lieferung' : 'Abholung'
  const remind = row.event === 'reminder'
  const state = {
    pending: 'Bestätigung erforderlich.',
    accepted: 'Bestätigt.',
    completed: 'Erledigt.',
    rejected: 'Abgelehnt.',
  }[row.status]
  const decision = row.status === 'accepted' && row.auto ? 'Automatisch bestätigt.' : state
  const preview = remind
    ? [name + ' · ' + via + ' · ' + formatBerlin(row.due), money(total) + ' · Noch nicht bestätigt.']
    : [
        'Neue Vorbestellung von ' + name,
        via + ' · ' + formatBerlin(row.due) + ' · ' + money(total),
        decision,
      ]
  const detail = [
    'Bestellung #' + row.order_id + ' · ' + name,
    ...(reference ? [reference] : []),
    'Bestellt am ' + formatBerlin(row.placed),
    via + ' · ' + formatBerlin(row.due),
    ...items.map(
      (i) =>
        i.quantity +
        ' × ' +
        i.name +
        (i.options?.length ? ' (' + i.options.join(', ') + ')' : '') +
        ' · ' +
        money(i.total) +
        (i.note ? ' · Hinweis: ' + i.note : ''),
    ),
    'Lieferkosten ' + money(deliveryFee || 0),
    'Gesamtbetrag ' + money(total),
    mode === 'delivery' ? 'Barzahlung bei Lieferung' : 'Bezahlung bei Abholung',
    'Zahlung · ' +
      ({ paid: 'Bezahlt', refunded: 'Erstattet', failed: 'Fehlgeschlagen' }[paymentStatus] ||
        'Ausstehend'),
    'Bestellstatus · ' + decision,
    'Druck · ' +
      ({
        queued: 'Wartet',
        claimed: 'In Bearbeitung',
        printed: 'An Windows übergeben',
        unknown: 'Ausgabe prüfen',
        failed: 'Fehler',
      }[row.print] || 'Nicht freigegeben'),
  ]
  const origin = new URL(env.PUBLIC_ORIGIN)
  if (
    !/^\/[0-9a-f]{48}$/.test(env.ADMIN_PATH) ||
    !(
      origin.protocol === 'https:' ||
      (origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))
    )
  )
    throw Error('Dashboard configuration')
  const link = origin.origin + env.ADMIN_PATH + '/#order-' + row.order_id
  const button = 'Bestellung im Dashboard öffnen'
  return {
    ...info,
    subject: remind ? '⚠️ Vorbestellung wartet auf Bestätigung' : '🔔 Neue Vorbestellung von ' + name,
    text: [...preview, '', ...detail, '', button, link].join('\n'),
    html:
      '<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:18px;color:#21362c;font:17px/1.5 Arial,sans-serif;overflow-wrap:anywhere"><div style="max-width:560px;margin:auto"><strong>' +
      preview.map(escape).join('<br>') +
      '</strong><hr>' +
      detail.map((d) => '<p>' + escape(d) + '</p>').join('') +
      '<a style="display:inline-block;padding:14px;background:#a82025;color:white;border-radius:10px" href="' +
      escape(link) +
      '">' +
      button +
      '</a></div></body></html>',
  }
}
export async function processOwnerMail(db, transport = smtp, now = Date.now(), env = process.env) {
  if (active.has(db)) return
  active.add(db)
  try {
    if (!transport) {
      transaction(db, () => prepare(db, config(db).alerts, now))
      return
    }
    for (let n = 0; n < 10; n++) {
      const work = transaction(db, () => reserve(db, now))
      if (!work) break
      const { row, to } = work
      let state = 'sent',
        next = 0,
        error = ''
      try {
        const mail = notification(row, to, env)
        const res = await transport.sendMail(mail)
        if (!res?.accepted?.length || res.rejected?.length) state = 'failed'
      } catch (e) {
        state = classify(e)
        if (state === 'queued') {
          const delay = retry[row.attempts - 1]
          if (delay) next = now + delay
          else state = 'failed'
        }
      }
      if (state !== 'sent') {
        error = 'smtp-' + state
        console.warn('Owner SMTP', row.id, row.event, state, row.attempts)
      }
      db.prepare(
        "UPDATE owner_mail SET state=?,retry_after=?,error=? WHERE id=? AND state='sending'",
      ).run(state, next, error, row.id)
    }
  } finally {
    active.delete(db)
  }
}
