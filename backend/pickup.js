import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { config, transaction } from './db.js'
import { digest } from './auth.js'
import { check, Problem } from './validate.js'
import { lunchRule, resolveTime, formatBerlin } from '../src/times.js'
import { smtp, classify } from './email.js'

const invalid = 'Dieser Vorschlag ist nicht mehr verfügbar. Bitte im Restaurant nachfragen.'
const waiting = 'Bitte zuerst die Antwort des Gastes abwarten oder den Vorschlag zurückziehen.'
const allowed = (db, items, at, now) => {
  try {
    return resolveTime(config(db).schedule, 'pickup', { type: 'fixed', at }, lunchRule(items), now)
  } catch {
    throw new Problem('Die vorgeschlagene Abholzeit ist nicht mehr möglich.', 409)
  }
}

export function changeOffer(db, order, op, body, now) {
  const prior = db.prepare('SELECT * FROM pickup_offers WHERE order_id=?').get(order.id)
  if (op === 'accept' && prior) {
    check(prior.decision !== 'waiting', waiting, 409)
    check(body.dueAt === order.dueAt, 'Die Abholzeit hat sich geändert. Bitte erneut prüfen.', 409)
  }
  if (op === 'reject' && prior?.decision === 'waiting') withdraw(db, order.id)
  if (!['propose', 'withdraw'].includes(op)) return false
  check(order.status === 'pending' && order.mode === 'pickup', 'Nur für offene Abholungen.', 409)
  if (op === 'withdraw') {
    check(prior?.decision === 'waiting' && prior.revision === body.revision, invalid, 409)
    withdraw(db, order.id)
    return true
  }
  check(order.mail !== 'off' && config(db).mailEnabled, 'Bitte den E-Mail-Versand prüfen.', 409)
  check(prior?.decision !== 'waiting' && (prior?.revision ?? null) === body.revision, waiting, 409)
  const at = allowed(db, order.items, body.at, now)
  check(at !== order.dueAt, 'Bitte eine andere Zeit wählen.')
  db.prepare(
    "INSERT OR REPLACE INTO pickup_offers(order_id,proposed,revision,decision,state) VALUES(?,?,?,'waiting','queued')",
  ).run(order.id, at, randomUUID())
  return true
}

function withdraw(db, id) {
  db.prepare("UPDATE pickup_offers SET decision='withdrawn',credential=NULL WHERE order_id=?").run(id)
}

// This capability can only answer a specific time proposal. It cannot change
// the order status, pick a different time, or expose any customer's details.
export function respond(db, body, now) {
  check(typeof body?.token === 'string' && /^[a-f0-9]{64}$/.test(body.token), invalid, 404)
  return transaction(db, () => {
    const row = db
      .prepare(
        `SELECT p.*,s.payload FROM pickup_offers p JOIN sales s ON s.id=p.order_id
     WHERE p.credential=? AND p.decision='waiting' AND s.status='pending'`,
      )
      .get(digest(body.token))
    check(row, invalid, 404)
    const data = JSON.parse(row.payload)
    if (body.choice === 'inspect') return { at: row.proposed }
    check(['confirmed', 'declined'].includes(body.choice), invalid)
    if (body.choice === 'confirmed') {
      const at = allowed(db, data.items, row.proposed, now)
      data.timing = { type: 'fixed', at }
      db.prepare('UPDATE sales SET due=?,payload=? WHERE id=?').run(
        at,
        JSON.stringify(data),
        row.order_id,
      )
    }
    db.prepare('UPDATE pickup_offers SET decision=?,credential=NULL WHERE order_id=?').run(
      body.choice,
      row.order_id,
    )
    return { ok: true }
  })
}

const busy = new WeakSet()
export async function processPickupMail(db, transport = smtp, now = Date.now(), env = process.env) {
  if (!transport || busy.has(db)) return
  busy.add(db)
  try {
    const token = randomBytes(32).toString('hex')
    const work = transaction(db, () => {
      if (!config(db).mailEnabled) return
      const row = db
        .prepare(
          `SELECT p.*,s.payload FROM pickup_offers p JOIN sales s ON s.id=p.order_id
      WHERE p.state='queued' AND p.decision='waiting' AND s.status='pending' AND p.retry_after<=?
      AND NOT EXISTS (SELECT 1 FROM mail_jobs m WHERE m.order_id=s.id AND m.state IN ('queued','sending'))
      ORDER BY p.proposed LIMIT 1`,
        )
        .get(now)
      if (!row) return
      db.prepare(
        "UPDATE pickup_offers SET credential=?,state='sending',attempts=attempts+1 WHERE order_id=?",
      ).run(digest(token), row.order_id)
      return row
    })
    if (!work) return
    let state = 'sent',
      next = 0
    try {
      const sender = z.email().parse(env.SMTP_FROM)
      const origin = new URL(env.PUBLIC_ORIGIN)
      if (origin.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(origin.hostname))
        throw Error('HTTPS required')
      const data = JSON.parse(work.payload)
      allowed(db, data.items, work.proposed, new Date(now))
      const link = origin.origin + '/#abholzeit-' + token
      const intro = 'Wir möchten Ihnen eine andere Abholzeit vorschlagen.'
      const when = formatBerlin(work.proposed)
      const note =
        'Bitte teilen Sie uns Ihre Entscheidung mit. Ihre Bestellung wartet noch auf unsere Bestätigung.'
      const res = await transport.sendMail({
        from: { name: 'ASIA MAI', address: sender },
        replyTo: sender,
        to: { address: z.email().parse(data.customer.email) },
        subject: 'Vorschlag für Ihre Abholzeit – ASIA MAI',
        messageId: '<pickup-' + work.revision + '@' + sender.split('@')[1] + '>',
        text: [intro, when, note, link].join('\n\n'),
        html:
          '<div lang="de" style="font:17px/1.5 Arial"><p>' +
          intro +
          '</p><strong>' +
          when +
          '</strong><p>' +
          note +
          '</p><a href="' +
          link +
          '">Abholzeit prüfen</a></div>',
        disableFileAccess: true,
        disableUrlAccess: true,
      })
      if (!res?.accepted?.length || res.rejected?.length) state = 'failed'
    } catch (e) {
      state = e instanceof Problem || e instanceof z.ZodError ? 'failed' : classify(e)
      if (state === 'queued') {
        const delay = [60000, 300000][work.attempts]
        if (delay) next = now + delay
        else state = 'failed'
      }
    }
    db.prepare(
      "UPDATE pickup_offers SET state=?,retry_after=? WHERE revision=? AND state='sending'",
    ).run(state, next, work.revision)
    if (state !== 'sent') console.warn('Pickup SMTP', work.order_id, state)
  } finally {
    busy.delete(db)
  }
}
