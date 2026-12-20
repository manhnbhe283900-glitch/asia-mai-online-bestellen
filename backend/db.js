import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { imprintKeys } from '../src/disclosures.js'
import { defaultVerticalMargin } from '../src/receipt.js'
import { initialCutoffs } from '../src/times.js'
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
// Used by the updater on a private in-memory copy before switching releases.
export function initializeDeliverySettings(settings) {
  if (settings.schedule.deliveryCutoffs !== undefined) return false
  settings.schedule.deliveryCutoffs = initialCutoffs(
    settings.schedule.delivery,
    read('seed/delivery-cutoffs.json'),
  )
  const p = settings.printer
  if (p.width === 80 && [20, 23].includes(p.left) && p.right === 4) p.left = 4
  return true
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
    function upgrade(data) {
      const defaults = read('seed/disclosures.json')
      data.site.substances ??= defaults.substances.map((row) => ({ ...row, uid: 'paper-' + row.code }))
      if (!data.site.imprint) {
        data.site.imprint = Object.fromEntries(imprintKeys.map((key) => [key, '']))
        data.site.imprint.email = defaults.email
        if (data.site.legal.impressum !== read('seed/site.json').legal.impressum)
          data.site.imprint.extra = data.site.legal.impressum
      }
      for (const item of data.menu.flatMap((category) => category.items)) {
        if (item.allergens && item.legacyAllergens === undefined) {
          item.legacyAllergens = item.allergens
          item.allergens = ''
        }
      }
      data.printer.left ??= data.printer.width === 80 ? 4 : 5
      data.printer.right ??= data.printer.width === 80 ? 4 : 5
      return data
    }
    if (!db.prepare('SELECT id FROM settings').get()) {
      const config = parseConfig(
        upgrade({
          menu: read('seed/menu.json'),
          zones: read('seed/zones.json'),
          schedule: {
            ...read('seed/schedule.json'),
            deliveryCutoffs: read('seed/delivery-cutoffs.json'),
          },
          site: read('seed/site.json'),
          autoAccept: true,
          threshold: 3000,
          mailEnabled: true,
          printer: { name: '', width: 80, font: 'Arial', size: 10, copies: 1, compact: false },
        }),
      )
      db.prepare('INSERT INTO settings VALUES(1,1,?)').run(JSON.stringify(config))
      for (const p of read('seed/media.json'))
        db.prepare('INSERT OR IGNORE INTO media VALUES(?,?,?,?)').run(p.url, p.thumb, p.name, p.bytes)
    } else if (version < 3) {
      const existing = db.prepare('SELECT content FROM settings WHERE id=1').get().content
      const prior = db.prepare('SELECT * FROM release_settings WHERE id=1').get()
      if (prior && prior.previous !== existing)
        throw Error('Settings changed after rollback. Reconcile before upgrading.')
      const next = prior?.upgraded ?? JSON.stringify(upgrade(JSON.parse(existing)))
      if (!prior) db.prepare('INSERT INTO release_settings VALUES(1,?,?)').run(existing, next)
      db.prepare('UPDATE settings SET version=version+1,content=? WHERE id=1').run(next)
    }
    if (version < 4) {
      const current = db.prepare('SELECT content FROM settings WHERE id=1').get()
      const snapshot = db.prepare('SELECT * FROM station_release_settings WHERE id=1').get()
      if (snapshot && current.content !== snapshot.previous)
        throw Error('Settings changed since v4 rollback. Reconcile before upgrading.')
      const cfg = JSON.parse(snapshot?.upgraded ?? current.content)
      cfg.schedule.special ??= []
      cfg.alerts ??= {
        recipient: process.env.SMTP_FROM || '',
        offline: true,
        reminders: true,
        minutes: 30,
      }
      cfg.printStation ??= 'ASIA MAI Print'
      db.prepare('UPDATE settings SET content=? WHERE id=1').run(JSON.stringify(cfg))
    }
    // V4 keeps its schema. Only initialize missing fields, never overwrite a
    // deliberately empty cutoff or a later manual adjustment on restart.
    const settings = JSON.parse(db.prepare('SELECT content FROM settings WHERE id=1').get().content)
    if (initializeDeliverySettings(settings)) {
      db.prepare('UPDATE settings SET version=version+1,content=? WHERE id=1').run(
        JSON.stringify(settings),
      )
    }
    db.exec("UPDATE pickup_offers SET state='unknown' WHERE state='sending'")
    db.exec("UPDATE owner_mail SET state='unknown',error='interrupted' WHERE state='sending'")
    // A restart while DATA was in flight cannot be distinguished from an accepted delivery.
    db.exec(`UPDATE mail_jobs SET state='unknown',error='interrupted' WHERE state='sending';
      UPDATE sales SET mail='unknown' WHERE mail='sending'`)
  })
  return db
}
export function config(db) {
  const row = db.prepare('SELECT version,content FROM settings WHERE id=1').get()
  const saved = JSON.parse(row.content)
  // Existing V4 rows need no rewrite or checkout version change on deployment.
  // The next Admin save persists both fields with the rest of the printer profile.
  saved.printer.top ??= defaultVerticalMargin
  saved.printer.bottom ??= defaultVerticalMargin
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
