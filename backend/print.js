import { check } from './validate.js'
import { transaction, config } from './db.js'
import { fullOrder } from './orders.js'
import { receiptHTML } from '../src/receipt.js'

function sample(now) {
  return {
    id: 'TEST',
    mode: 'pickup',
    customer: { name: 'Testdruck', phone: '–' },
    createdAt: now.toISOString(),
    dueAt: now.toISOString(),
    timing: { type: 'now' },
    items: [
      {
        id: 'TEST',
        name: 'Druckprobe – keine Bestellung',
        quantity: 1,
        options: [],
        note: 'äöü ÄÖÜ ß €',
        total: 0,
      },
    ],
    total: 0,
  }
}
export function claim(db, body, now) {
  return transaction(db, () => {
    if (body.ready === false) {
      const allowed =
        Number.isSafeInteger(body.waitingId) &&
        !!db
          .prepare("UPDATE print_jobs SET claimed=? WHERE id=? AND status='claimed'")
          .run(now.toISOString(), body.waitingId).changes
      return { job: null, allowed }
    }
    const row = db
      .prepare("SELECT id,order_id FROM print_jobs WHERE status='queued' ORDER BY id LIMIT 1")
      .get()
    if (!row) return { job: null }
    const { printer, site } = config(db)
    const order = row.order_id ? fullOrder(db, row.order_id) : sample(now)
    const html = receiptHTML(order, printer, now, site.restaurant)
    db.prepare("UPDATE print_jobs SET status='claimed',claimed=? WHERE id=?").run(
      now.toISOString(),
      row.id,
    )
    return { job: { id: row.id, printer, html } }
  })
}
export function result(db, id, body) {
  const status = body.status
  check(['printed', 'failed', 'unknown'].includes(status), 'Druckstatus ungültig.')
  const job = db.prepare('SELECT status FROM print_jobs WHERE id=?').get(id)
  check(job, 'Druckauftrag unbekannt.', 404)
  if (job.status === status || job.status === 'unknown') return
  check(job.status === 'claimed', 'Druckauftrag nicht aktiv.', 409)
  db.prepare('UPDATE print_jobs SET status=?,error=? WHERE id=?').run(
    status,
    status === 'printed' ? '' : String(body.error || '').slice(0, 200),
    id,
  )
}
