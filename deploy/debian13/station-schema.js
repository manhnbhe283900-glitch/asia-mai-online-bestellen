// Only use for the locked v3 <-> v4 switch. Stop the service before up/down.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { open, transaction } from '../../backend/db.js'

const [operation] = process.argv.slice(2)
const file = process.env.DB_PATH
if (!file || !existsSync(file) || process.env.PRODUCTION_ORDERS !== 'locked')
  throw Error('Missing locked database.')
const db = new DatabaseSync(file)
db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA synchronous=FULL')
const version = db.prepare('PRAGMA user_version').get().user_version
const exists = (sql) => !!db.prepare(sql).get()
if (
  ![3, 4].includes(version) ||
  db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' ||
  exists('PRAGMA foreign_key_check') ||
  !exists('SELECT 1 FROM settings WHERE id=1')
)
  throw Error('Unrecognized or incomplete database.')
// A maintenance window must not move pending decisions, unsent notifications,
// or reservations already handed off to a Windows client between versions.
if (
  exists("SELECT 1 FROM sales WHERE status IN ('pending','accepted') OR mail IN ('queued','sending')") ||
  exists("SELECT 1 FROM mail_jobs WHERE state IN ('sending','queued')") ||
  exists("SELECT 1 FROM print_jobs WHERE status IN ('claimed','queued')") ||
  (version === 4 &&
    (exists("SELECT 1 FROM owner_mail WHERE state IN ('sending','queued','awaiting')") ||
      exists("SELECT 1 FROM pickup_offers WHERE decision='waiting' OR state='sending'")))
)
  throw Error('Finish active orders and resolve pending print or email jobs before switching releases.')
if (operation === 'up') {
  db.close()
  const current = open(file)
  current.close()
} else if (operation === 'down') {
  if (version === 4)
    transaction(db, () => {
      const { content } = db.prepare('SELECT content FROM settings WHERE id=1').get()
      const old = JSON.parse(content)
      delete old.schedule.special
      delete old.alerts
      delete old.printStation
      const previous = JSON.stringify(old)
      db.prepare('INSERT OR REPLACE INTO station_release_settings VALUES(1,?,?)').run(previous, content)
      db.prepare('UPDATE settings SET content=?,version=version+1 WHERE id=1').run(previous)
      db.exec('PRAGMA user_version=3')
    })
  db.close()
} else if (operation === 'check') db.close()
else throw Error('Invalid operation')
console.log('Station schema ' + operation + ' OK')
