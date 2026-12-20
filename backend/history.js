import { digest } from './auth.js'
import { transaction } from './db.js'
import { check } from './validate.js'

// No order content or mapping survives. These one-way tokens reject stale checkout
// requests and acknowledge late printer callbacks without ever issuing another job.
const token = (kind, key) => digest(kind + ':' + key)
export function retired(db, kind, key) {
  return (
    !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='retired_tokens'").get() &&
    !!db.prepare('SELECT 1 FROM retired_tokens WHERE token=?').get(token(kind, key))
  )
}

const finished = "status IN ('completed','rejected') AND json_extract(payload,'$.cancelledAt') IS NULL"
export function previewHistory(db) {
  const rows = db
    .prepare(
      `SELECT id, created, status, mail,
    EXISTS(SELECT 1 FROM owner_mail WHERE order_id=sales.id AND state IN ('awaiting','queued','sending','unknown')) AS notifying,
    EXISTS(SELECT 1 FROM print_jobs WHERE order_id=sales.id AND status IN ('queued','claimed')) AS printing
    FROM sales WHERE ${finished} ORDER BY id`,
    )
    .all()
  const completed = rows.filter((r) => r.status === 'completed').length
  return {
    completed,
    rejected: rows.length - completed,
    unfinished: rows.filter(
      (r) => r.printing || r.notifying || ['queued', 'sending', 'unknown'].includes(r.mail),
    ).length,
    version: digest(JSON.stringify(rows)),
  }
}

// The list of days carries counts only. All sales are stored as UTC ISO instants.
// Berlin changes offset on whole hours, including both occurrences of 02:00 in October.
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' })
export function historyDays(db) {
  const days = new Map()
  for (const { hour, n } of db
    .prepare(
      'SELECT substr(created,1,13) AS hour,count(*) AS n FROM sales GROUP BY hour ORDER BY hour DESC',
    )
    .iterate()) {
    const day = berlinDay.format(new Date(hour + ':00:00Z'))
    days.set(day, (days.get(day) || 0) + n)
  }
  return Array.from(days, ([date, count]) => ({ date, count }))
}

export function dayRows(db, day) {
  check(
    typeof day === 'string' &&
      /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().slice(0, 10) === day,
    'Bitte ein gültiges Datum wählen.',
    400,
  )
  // Limit candidates to the two UTC dates that can intersect a Berlin date.
  // Never assume a calendar day is exactly 24 hours or use the server timezone.
  const start = Date.parse(day)
  const rows = db
    .prepare('SELECT * FROM sales WHERE created >= ? AND created < ? ORDER BY id DESC')
    .all(new Date(start - 2 * 3600000).toISOString(), new Date(start + 23 * 3600000).toISOString())
  return rows.filter((row) => berlinDay.format(new Date(row.created)) === day)
}

export function previewOrder(db, key) {
  const id = Number(key)
  check(Number.isSafeInteger(id) && id > 0 && String(id) === key, 'Bestellung nicht gefunden.', 404)
  const row = db.prepare('SELECT id,created,due,status,payload,mail FROM sales WHERE id=?').get(id)
  check(row, 'Bestellung nicht gefunden.', 404)
  check(
    ['completed', 'rejected'].includes(row.status),
    'Offene Bestellungen können nicht gelöscht werden.',
    409,
  )
  const jobs = db.prepare('SELECT id,status FROM print_jobs WHERE order_id=? ORDER BY id').all(id)
  const sending = db
    .prepare(
      `SELECT
    EXISTS(SELECT 1 FROM mail_jobs WHERE order_id=? AND state IN ('queued','sending')) OR
    EXISTS(SELECT 1 FROM pickup_offers WHERE order_id=? AND state IN ('queued','sending')) OR
    EXISTS(SELECT 1 FROM owner_mail WHERE order_id=? AND state IN ('awaiting','queued','sending')) AS active`,
    )
    .get(id, id, id)
  check(
    !sending.active &&
      !['queued', 'sending'].includes(row.mail) &&
      !jobs.some((j) => ['queued', 'claimed'].includes(j.status)),
    'Druck oder E-Mail noch ausstehend. Bitte später erneut versuchen.',
    409,
  )
  const data = JSON.parse(row.payload)
  return {
    id,
    createdAt: row.created,
    status: data.cancelledAt ? 'cancelled' : row.status,
    version: digest(JSON.stringify(['delete-one', row, jobs])),
  }
}

export function clearOrder(db, key, body) {
  return purge(db, body, () => {
    const order = previewOrder(db, key)
    check(
      body.id === order.id && order.version === body.version,
      'Der Verlauf hat sich geändert. Bitte erneut prüfen.',
      409,
    )
    return { where: 'id=?', args: [order.id] }
  })
}

export function clearHistory(db, body) {
  return purge(db, body, () => {
    const current = previewHistory(db)
    check(
      current.completed + current.rejected > 0 && current.version === body.version,
      'Der Verlauf hat sich geändert. Bitte erneut prüfen.',
      409,
    )
    return { where: finished, args: [] }
  })
}

// Both actions reserve the SQLite write lock before rechecking their own confirmation.
// Only the two fixed predicates above can reach this private helper.
function purge(db, body, scope) {
  check(
    body?.permitted === true && body?.confirm === true,
    'Bitte die Löschberechtigung bestätigen.',
    400,
  )
  const result = transaction(db, () => {
    const { where, args } = scope()
    // Only the explicit manual action creates this table. No release migration needed.
    db.exec('CREATE TABLE IF NOT EXISTS retired_tokens (token TEXT PRIMARY KEY) STRICT, WITHOUT ROWID')
    const mark = db.prepare('INSERT OR IGNORE INTO retired_tokens(token) VALUES(?)')
    for (const row of db.prepare(`SELECT request_key FROM sales WHERE ${where}`).iterate(...args))
      mark.run(token('sale', row.request_key))
    for (const row of db
      .prepare(`SELECT id FROM print_jobs WHERE order_id IN (SELECT id FROM sales WHERE ${where})`)
      .iterate(...args))
      mark.run(token('job', row.id))
    const { changes } = db.prepare(`DELETE FROM sales WHERE ${where}`).run(...args)
    return { count: changes }
  })
  // secure_delete is ON. A busy reader may defer WAL truncation until a later checkpoint.
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch {
    /* The transaction already committed. */
  }
  return result
}
