// Service must be stopped before changing versions. No database or media replacement.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { describe } from '../../src/disclosures.js'
import { open, transaction } from '../../backend/db.js'
const [operation] = process.argv.slice(2)
const file = process.env.DB_PATH
if (!file || !existsSync(file) || process.env.PRODUCTION_ORDERS !== 'locked')
  throw Error('Missing locked database.')
const db = new DatabaseSync(file)
db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL')
const version = db.prepare('PRAGMA user_version').get().user_version
if (
  ![2, 3, 4].includes(version) ||
  db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' ||
  db.prepare('PRAGMA foreign_key_check').get() ||
  !db.prepare('SELECT 1 FROM settings WHERE id=1').get()
)
  throw Error('Unrecognized or incomplete database.')
if (operation === 'up') {
  db.close()
  const current = open(file)
  current.close()
} else if (operation === 'down') {
  if (version >= 3)
    transaction(db, () => {
      if (
        version >= 4 &&
        db.prepare("SELECT 1 FROM owner_mail WHERE state IN ('sending','queued','awaiting')").get()
      )
        throw Error('Resolve outstanding owner email first.')
      if (db.prepare("SELECT 1 FROM mail_jobs WHERE state IN ('sending','queued')").get())
        throw Error('Resolve outstanding email before downgrading.')
      const saved = db.prepare('SELECT * FROM release_settings WHERE id=1').get()
      if (!saved) throw Error('Not upgraded from v2.')
      const { content } = db.prepare('SELECT content FROM settings WHERE id=1').get()
      let legacy = saved.previous
      if (content !== saved.upgraded) {
        // Project changes into fields the older release understands. Keep the v3
        // version to recover all metadata when reapplying the same upgrade.
        const cfg = JSON.parse(content)
        for (const dish of cfg.menu.flatMap((category) => category.items)) {
          dish.allergens = dish.allergens
            ? describe(dish, cfg.site.substances)
            : dish.legacyAllergens || ''
          delete dish.legacyAllergens
        }
        const { restaurant: r, imprint: i } = cfg.site
        cfg.site.legal.impressum = [
          r.name,
          i.company,
          i.entity,
          i.owner,
          i.representative,
          r.address,
          r.phone,
          i.email,
          i.vat && 'USt-IdNr. ' + i.vat,
          i.wid && 'W-IdNr. ' + i.wid,
          i.register,
          i.number,
          i.authority,
          i.dispute,
          i.extra,
        ]
          .filter(Boolean)
          .join('\n')
        delete cfg.site.substances
        delete cfg.site.imprint
        delete cfg.printer.left
        delete cfg.printer.right
        legacy = JSON.stringify(cfg)
        db.prepare('UPDATE release_settings SET previous=?,upgraded=? WHERE id=1').run(legacy, content)
      }
      db.prepare('UPDATE settings SET content=?,version=version+1 WHERE id=1').run(legacy)
      db.exec('PRAGMA user_version=2')
    })
  db.close()
} else if (operation === 'check') {
  // An installation must never trigger delivery of a stale legacy SMTP reservation.
  if (db.prepare("SELECT 1 FROM sales WHERE mail IN ('queued','sending')").get())
    throw Error('Resolve pending mail first.')
  db.close()
} else throw Error('Invalid operation')
console.log('Schema ' + operation + ' OK')
