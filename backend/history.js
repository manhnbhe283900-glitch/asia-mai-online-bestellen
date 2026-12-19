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

export function clearHistory(db, body) {
  check(
    body?.permitted === true && body?.confirm === true,
    'Bitte die Löschberechtigung bestätigen.',
    400,
  )
  const result = transaction(db, () => {
    const current = previewHistory(db)
    check(
      current.completed + current.rejected > 0 && current.version === body.version,
      'Der Verlauf hat sich geändert. Bitte erneut prüfen.',
      409,
    )
    // Only the explicit manual action creates this table. No release migration needed.
    db.exec('CREATE TABLE IF NOT EXISTS retired_tokens (token TEXT PRIMARY KEY) STRICT, WITHOUT ROWID')
    const mark = db.prepare('INSERT OR IGNORE INTO retired_tokens(token) VALUES(?)')
    for (const row of db.prepare(`SELECT request_key FROM sales WHERE ${finished}`).iterate())
      mark.run(token('sale', row.request_key))
    for (const row of db
      .prepare(`SELECT id FROM print_jobs WHERE order_id IN (SELECT id FROM sales WHERE ${finished})`)
      .iterate())
      mark.run(token('job', row.id))
    const { changes } = db.prepare(`DELETE FROM sales WHERE ${finished}`).run()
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
