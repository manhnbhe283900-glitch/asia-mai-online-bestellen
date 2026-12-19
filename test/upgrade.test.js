import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { open, config } from '../backend/db.js'

test('v2 custom installation, upgrade, restart, rollback and re-upgrade keep settings and journal', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'mai-v2-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'live.sqlite')
  const seed = open(':memory:')
  const cfg = config(seed)
  seed.close()
  delete cfg.version
  delete cfg.site.imprint
  delete cfg.site.substances
  delete cfg.printer.left
  delete cfg.printer.right
  cfg.threshold = 4865
  cfg.site.banners[0].title = 'Eigene Inhalte'
  cfg.printer.name = 'Bluetooth-445'
  cfg.site.legal.impressum = 'Bisheriger Betreiber'
  cfg.menu[0].items[0].pickup = 515
  cfg.menu[0].items[0].allergens = 'Nur bei Auswahl von Cashew'
  cfg.zones[0].active = false
  cfg.schedule.paused = true
  cfg.menu[1].items.reverse()
  for (const dish of cfg.menu.flatMap((c) => c.items)) {
    if (dish.legacyAllergens) {
      dish.allergens = dish.legacyAllergens
      delete dish.legacyAllergens
    }
  }
  const before = JSON.stringify(cfg)
  let db = new DatabaseSync(file)
  for (const id of ['001', '002']) db.exec(readFileSync('migrations/' + id + '.sql', 'utf8'))
  db.exec(`PRAGMA user_version=2;
 INSERT INTO print_jobs(id,status,created,original) VALUES(7,'queued','now',0),(8,'claimed','now',0),(9,'unknown','now',0);
 INSERT INTO media VALUES('/media/test.webp','/media/th.webp','test',100);
 INSERT INTO sales(created,due,status,payload,request_key,digest,response,mail) VALUES ('n','n','accepted','{}','test','hash','{}','sent');`)
  db.prepare('INSERT INTO settings VALUES(1,38,?)').run(before)
  db.close()
  function run(action, ok = true) {
    const check = spawnSync(process.execPath, ['deploy/debian13/schema.js', action], {
      env: { DB_PATH: file, PRODUCTION_ORDERS: 'locked' },
      encoding: 'utf8',
    })
    assert.equal(check.status, ok ? 0 : 1, check.stderr)
  }
  run('check')
  run('up')
  db = open(file)
  const upgraded = config(db)
  assert.equal(upgraded.site.imprint.extra, 'Bisheriger Betreiber')
  assert.equal(upgraded.menu[0].items[0].legacyAllergens, 'Nur bei Auswahl von Cashew')
  assert.equal(upgraded.printer.left, 23)
  assert.equal(upgraded.printer.right, 4)
  assert.equal(upgraded.site.substances.length, 18)
  assert.equal(upgraded.threshold, 4865)
  assert.equal(db.prepare('SELECT count(*) n FROM media').get().n, 1)
  db.close()
  run('down')
  db = new DatabaseSync(file)
  assert.equal(db.prepare('SELECT content FROM settings').get().content, before)
  db.close()
  run('up')
  db = open(file)
  db.exec(
    `UPDATE settings SET content=json_set(content,'$.site.imprint.owner','Probe','$.printer.left',25,'$.menu[0].items[0].allergens','1 11')`,
  )
  db.close()
  run('down')
  db = new DatabaseSync(file)
  assert.equal(config(db).menu[0].items[0].allergens, 'Mit Farbstoff, Soja')
  db.close()
  run('up')
  db = open(file)
  const final = config(db)
  assert.equal(final.printer.name, 'Bluetooth-445')
  assert.equal(final.printer.left, 25)
  assert.equal(final.menu[0].items[0].allergens, '1 11')
  assert.equal(final.site.imprint.owner, 'Probe')
  assert.equal(final.site.banners[0].title, 'Eigene Inhalte')
  assert.equal(final.schedule.paused, true)
  assert.equal(final.menu[0].items[0].pickup, 515)
  assert.deepEqual(
    db
      .prepare('SELECT id,status FROM print_jobs ORDER BY id')
      .all()
      .map((row) => [row.id, row.status]),
    [
      [7, 'queued'],
      [8, 'claimed'],
      [9, 'unknown'],
    ],
  )
  assert.equal(db.prepare('SELECT count(*) n FROM mail_jobs').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM sales').get().n, 1)
  db.close()
})
