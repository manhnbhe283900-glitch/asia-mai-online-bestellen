import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
} from 'node:fs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'asia-backup-'))
  const connections = []
  t.after(() => {
    for (const db of connections) db.close()
    rmSync(root, { recursive: true, force: true })
  })
  const media = join(root, 'photos')
  const target = join(root, 'restored')
  const folder = join(root, 'backup')
  const source = join(root, 'live.sqlite')
  const destination = join(target, 'orders.sqlite')
  const open = (file) => {
    const db = new DatabaseSync(file)
    connections.push(db)
    return db
  }
  mkdirSync(media)
  mkdirSync(target)
  const db = open(source)
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE orders(token TEXT PRIMARY KEY, payload TEXT);
    INSERT INTO orders VALUES('old','legacy')`)
  function run(action, success = true, overrides = {}) {
    const dbPath = action === 'backup' ? source : destination
    const mediaDir = action === 'backup' ? media : ''
    const result = spawnSync(process.execPath, [resolve('scripts/' + action + '.js'), folder], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, DB_PATH: dbPath, MEDIA_DIR: mediaDir, BACKUP_SHA256: '', ...overrides },
    })
    assert.equal(result.status, success ? 0 : 1, result.stdout + result.stderr)
    return result.stdout
  }
  return { root, folder, media, target, destination, open, db, run }
}

test('online WAL snapshot preserves legacy data and uploaded files, suppresses replay on recovery', (t) => {
  const { db, open, media, folder, target, destination, run, root } = fixture(t)
  db.exec(readFileSync('migrations/001.sql', 'utf8'))
  db.exec(`PRAGMA user_version=1;
    INSERT INTO sessions VALUES('test',10000,'x');
    INSERT INTO print_jobs(status,created,original) VALUES('queued','t',0),('claimed','t',0),('printed','t',0);
    INSERT INTO sales(created,due,status,payload,request_key,digest,response,mail)
      VALUES('now','now','accepted','{}','request','digest','{}','queued');
    INSERT INTO media VALUES('/media/pic.webp','/media/pic-sm.webp','x',3),
                            ('/media/site.webp','/media/site.webp','y',1);
    BEGIN; INSERT INTO orders VALUES('open','not committed');`)
  mkdirSync(join(root, 'seed/photos'), { recursive: true })
  writeFileSync(join(root, 'seed/photos/site.webp'), 'S')
  writeFileSync(join(media, 'pic.webp'), 'abc')
  writeFileSync(join(media, 'pic-sm.webp'), 'sm')
  const sha = run('backup')
    .trim()
    .match(/[0-9a-f]{64}$/)[0]
  db.exec('COMMIT')
  assert.deepEqual(readdirSync(folder).sort(), ['database.sqlite', 'manifest.json', 'media'])
  run('restore', false, { BACKUP_SHA256: '0'.repeat(64) })
  assert.equal(existsSync(destination), false)
  const start = Date.now()
  run('restore', true, { BACKUP_SHA256: sha })
  assert.deepEqual(readdirSync(join(target, 'media')).sort(), ['pic-sm.webp', 'pic.webp'])
  assert.equal(readFileSync(join(target, 'media/pic.webp'), 'utf8'), 'abc')
  const restored = open(destination)
  assert.equal(restored.prepare('PRAGMA user_version').get().user_version, 1)
  assert.deepEqual(
    restored
      .prepare('SELECT * FROM orders')
      .all()
      .map((row) => row.payload),
    ['legacy'],
  )
  assert.equal(restored.prepare('SELECT * FROM sessions').get(), undefined)
  assert.equal(db.prepare('SELECT * FROM sessions').get().hash, 'test')
  assert.equal(restored.prepare('SELECT mail FROM sales').get().mail, 'failed')
  assert.deepEqual(
    restored
      .prepare('SELECT status FROM print_jobs ORDER BY id')
      .all()
      .map((row) => row.status),
    ['unknown', 'unknown', 'printed'],
  )
  const next = restored
    .prepare("INSERT INTO print_jobs(status,created,original) VALUES('queued','t',0)")
    .run()
  assert.ok(next.lastInsertRowid > start)
  run('restore', false)
  run('backup', false)
})

test('restore rejects altered WebP and SQLite data before creating a database', (t) => {
  const { run, media, folder, target } = fixture(t)
  writeFileSync(join(media, 'a.webp'), 'abc')
  run('backup')
  writeFileSync(join(folder, 'media/a.webp'), 'xyz')
  run('restore', false)
  writeFileSync(join(folder, 'media/a.webp'), 'abc')
  writeFileSync(join(folder, 'database.sqlite'), 'bad')
  run('restore', false)
  assert.deepEqual(readdirSync(target), [])
})

test('v1 recovery with no images preserves existing media and refuses SQLite sidecars', (t) => {
  const { run, destination, target, open } = fixture(t)
  run('backup', true, { MEDIA_DIR: '' })
  mkdirSync(join(target, 'media'))
  writeFileSync(join(target, 'media/original.webp'), 'keep')
  run('restore', false)
  assert.equal(readFileSync(join(target, 'media/original.webp'), 'utf8'), 'keep')
  assert.equal(existsSync(destination), false)
  const fresh = join(target, 'new-media')
  writeFileSync(destination + '-wal', 'keep')
  run('restore', false, { MEDIA_DIR: fresh })
  assert.equal(existsSync(destination), false)
  const clean = join(target, 'fresh.sqlite')
  run('restore', true, { DB_PATH: clean, MEDIA_DIR: fresh })
  assert.equal(open(clean).prepare('SELECT * FROM orders').get().payload, 'legacy')
})

test('a missing image referenced by the database prevents publication', (t) => {
  const { run, db, folder } = fixture(t)
  db.exec(readFileSync('migrations/001.sql', 'utf8'))
  db.exec("INSERT INTO media VALUES('/media/missing.webp','/media/missing-sm.webp','x',3)")
  run('backup', false)
  assert.equal(existsSync(join(folder, 'manifest.json')), false)
})
