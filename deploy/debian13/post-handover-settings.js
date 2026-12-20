// Operate as asia-mai. The root-owned snapshot contains hashes and a margin only.
// Never replace a live database or roll back a subsequent Admin save.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { initializeDeliverySettings, transaction } from '../../backend/db.js'
import { validateSchedule } from '../../src/times.js'
const [action, file, snapshot] = process.argv.slice(2)
if (!file || !['plan', 'verify', 'undo'].includes(action)) throw Error('Invalid settings operation')
const db = new DatabaseSync(file, { readOnly: action !== 'undo' })
db.exec('PRAGMA busy_timeout=5000')
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const read = () => db.prepare('SELECT version,content FROM settings WHERE id=1').get()
if (action === 'plan') {
  const { version, content } = read()
  const cfg = JSON.parse(content)
  const before = digest(cfg)
  const left = cfg.printer.left
  const initialized = initializeDeliverySettings(cfg)
  validateSchedule(cfg.schedule)
  console.log(JSON.stringify({ version, before, left, initialized, after: digest(cfg) }))
} else {
  const plan = JSON.parse(snapshot)
  function apply() {
    const { version, content } = read()
    const cfg = JSON.parse(content)
    if (action === 'verify') {
      validateSchedule(cfg.schedule)
      if (!cfg.schedule.deliveryCutoffs || version < plan.version + Number(plan.initialized))
        throw Error('Missing delivery settings')
      if (version === plan.version + Number(plan.initialized) && digest(cfg) !== plan.after)
        throw Error('Settings changed unexpectedly')
      if (version > plan.version + Number(plan.initialized))
        console.log('Concurrent Admin save detected. Kept live settings.')
      console.log(
        'SETTINGS OK | cutoffs Mo-Su: ' + cfg.schedule.deliveryCutoffs.map((v) => v || '-').join(' / '),
      )
      console.log(
        'PAPER ' +
          cfg.printer.width +
          ' mm | margins ' +
          cfg.printer.left +
          ' / ' +
          cfg.printer.right +
          ' mm',
      )
      return
    }
    if (!plan.initialized || digest(cfg) === plan.before) return
    if (version !== plan.version + 1 || digest(cfg) !== plan.after) {
      console.log('Newer Admin settings retained. Check margins on the previous release.')
      return
    }
    delete cfg.schedule.deliveryCutoffs
    cfg.printer.left = plan.left
    if (digest(cfg) !== plan.before) throw Error('Unexpected rollback difference')
    db.prepare('UPDATE settings SET version=version+1,content=? WHERE id=1 AND version=?').run(
      JSON.stringify(cfg),
      version,
    )
    console.log('Original margins and schedule restored. Orders and queues untouched.')
  }
  if (action === 'undo') transaction(db, apply)
  else apply()
}
db.close()
