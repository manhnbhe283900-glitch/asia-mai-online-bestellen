import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { defaultSchedule } from '../src/times.js'
import { parseConfig } from './validate.js'
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
export const dbPath = process.env.DB_PATH || 'data/orders.sqlite'
export const mediaPath = process.env.MEDIA_DIR || path.join(path.dirname(dbPath), 'media')
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function open(file = dbPath) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec(
    'PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA secure_delete=ON;',
  )
  transaction(db, () => {
    const migrations = readdirSync('migrations')
      .filter((x) => /^\d+.sql$/.test(x))
      .sort()
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version > migrations.length) throw Error('Newer DB version')
    for (let n = version; n < migrations.length; n++) {
      db.exec(readFileSync('migrations/' + migrations[n], 'utf8'))
      db.exec('PRAGMA user_version=' + (n + 1))
    }
    const photos = read('seed/media.json')
    if (!db.prepare('SELECT id FROM settings').get()) {
      const config = parseConfig({
        menu: read('seed/menu.json'),
        zones: read('seed/zones.json'),
        schedule: defaultSchedule,
        site: read('seed/site.json'),
        autoAccept: true,
        threshold: 3000,
        mailEnabled: true,
        printer: { name: '', width: 80, font: 'Arial', size: 10, copies: 1, compact: false },
      })
      db.prepare('INSERT INTO settings VALUES(1,1,?)').run(JSON.stringify(config))
    }
    for (const p of photos)
      db.prepare('INSERT OR IGNORE INTO media VALUES(?,?,?,?)').run(p.url, p.thumb, p.name, p.bytes)
  })
  return db
}
export function config(db) {
  const row = db.prepare('SELECT version,content FROM settings WHERE id=1').get()
  const saved = JSON.parse(row.content)
  saved.timeoutSeconds ??= 120
  saved.site.picks ??= ['13', '6', '66', '41a']
  return { ...saved, version: row.version }
}
export function maintain(db, retention, now = Date.now()) {
  if (!Number.isInteger(retention) || retention < 1 || retention > 3650)
    throw Error('RETENTION_DAYS must be 1..3650')
  transaction(db, () => {
    db.prepare('DELETE FROM sessions WHERE expires<?').run(now)
    const before = new Date(now - retention * 86400000).toISOString()
    // Only orphaned test prints expire. Orders are removed manually by an authorized operator.
    db.prepare('DELETE FROM print_jobs WHERE order_id IS NULL AND created<?').run(before)
    db.prepare(
      "UPDATE print_jobs SET status='unknown',error='Rückmeldung fehlt. Druck vor einem Nachdruck prüfen.' WHERE status='claimed' AND claimed<?",
    ).run(new Date(now - 15 * 60000).toISOString())
  })
}
