import {
  lstatSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  linkSync,
  unlinkSync,
  rmdirSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { check, cli, copy, dbPath, hash, inspectDatabase, mediaDir, mediaNames } from './backup.js'

const exists = (p) => Boolean(lstatSync(p, { throwIfNoEntry: false }))

function requireFreshDB() {
  check(
    !['', '-wal', '-shm', '-journal'].some((suffix) => exists(dbPath + suffix)),
    'Am Ziel liegt bereits eine Datenbank oder eine SQLite-Begleitdatei.',
  )
}

// Do not replay actions which could have been completed since the snapshot.
function recoverQueues(db, has) {
  db.exec('PRAGMA secure_delete = ON; BEGIN IMMEDIATE')
  if (has('sessions')) db.exec('DELETE FROM sessions')
  if (has('pickup_offers'))
    db.exec(
      "UPDATE pickup_offers SET credential=NULL,decision='withdrawn',state='unknown' WHERE decision='waiting'",
    )
  if (has('main_device')) db.exec('DELETE FROM main_device')
  if (has('owner_mail'))
    db.exec(`UPDATE owner_mail SET state='unknown',error='restored' WHERE state IN ('awaiting','queued','sending');
  INSERT OR IGNORE INTO owner_mail(order_id,event,state,created,error)
    SELECT id,'reminder','unknown',0,'restored' FROM sales WHERE status='pending' AND due<>created`)
  if (has('mail_jobs'))
    db.exec("UPDATE mail_jobs SET state='unknown',error='restored' WHERE state IN ('queued','sending')")
  if (has('sales')) db.exec("UPDATE sales SET mail='failed' WHERE mail IN ('queued','sending')")
  if (has('print_jobs')) {
    db.exec(`UPDATE print_jobs SET status='unknown', error='Wiederherstellung. Vor dem Nachdruck Ausgabe prüfen.'
             WHERE status IN ('queued', 'claimed')`)
    // The Windows print journal retains IDs, including those issued after this backup.
    db.exec(
      "INSERT INTO sqlite_sequence(name,seq) SELECT 'print_jobs',0 WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='print_jobs')",
    )
    db.prepare("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='print_jobs'").run(Date.now())
  }
  db.exec('COMMIT')
}

async function restore(dir) {
  requireFreshDB()
  const manifest = join(dir, 'manifest.json')
  const digest = await hash(manifest)
  check(
    !process.env.BACKUP_SHA256 || digest === process.env.BACKUP_SHA256,
    'Prüfsumme der Sicherung stimmt nicht überein.',
  )
  const { format, files } = JSON.parse(readFileSync(manifest, 'utf8'))
  check(format === 'asia-mai-v1' && files && typeof files === 'object', 'Unbekanntes Sicherungsformat.')
  const names = mediaNames(join(dir, 'media'))
  // Build paths exclusively from checked directory entries. Never trust a path in the manifest.
  const paths = ['database.sqlite', ...names.map((name) => 'media/' + name)]
  check(paths.length === Object.keys(files).length, 'Unvollständige Sicherung.')
  for (const rel of paths) {
    check((await hash(join(dir, rel))) === files[rel], 'Prüfsummenfehler in der Sicherung.')
  }

  mkdirSync(dirname(dbPath), { recursive: true })
  mkdirSync(mediaDir, { recursive: true })
  check(
    lstatSync(mediaDir).isDirectory() && readdirSync(mediaDir).length === 0,
    'Bitte ein leeres Bilderverzeichnis als Ziel wählen.',
  )
  const stage = mkdtempSync(join(dirname(dbPath), '.restore-'))
  const snapshot = join(stage, 'database.sqlite')
  const copied = []
  try {
    copy(join(dir, 'database.sqlite'), snapshot)
    check((await hash(snapshot)) === files['database.sqlite'], 'Kopierfehler bei der Datenbank.')
    inspectDatabase(snapshot, new Set(names), recoverQueues)
    for (const name of names) {
      const target = join(mediaDir, name)
      copy(join(dir, 'media', name), target)
      copied.push(target)
      check((await hash(target)) === files['media/' + name], 'Kopierfehler bei einem Bild.')
    }
    // Same filesystem, atomic publication. link() refuses an existing target.
    requireFreshDB()
    linkSync(snapshot, dbPath)
  } catch (error) {
    for (const target of copied) unlinkSync(target)
    throw error
  } finally {
    if (exists(snapshot)) unlinkSync(snapshot)
    rmdirSync(stage)
  }
  console.log(`Wiederherstellung abgeschlossen, ${names.length} Bilddateien.`)
}

await cli(restore)
