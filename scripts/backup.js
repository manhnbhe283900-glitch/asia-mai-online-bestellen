import { createHash } from 'node:crypto'
import { DatabaseSync, backup } from 'node:sqlite'
import {
  createReadStream,
  constants,
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const dbPath = resolve(process.env.DB_PATH || 'data/orders.sqlite')
export const mediaDir = resolve(process.env.MEDIA_DIR || join(dirname(dbPath), 'media'))

export function check(value, message) {
  if (!value) throw new Error(message)
}

export async function cli(command) {
  process.umask(0o077)
  try {
    check(
      process.argv.length === 3 && process.argv[2],
      'Bitte genau ein Sicherungsverzeichnis angeben.',
    )
    const dir = resolve(process.argv[2])
    check(
      ![dbPath, mediaDir].some((p) => p === dir || p.startsWith(dir + sep)) &&
        !dir.startsWith(mediaDir + sep) &&
        !dbPath.startsWith(mediaDir + sep),
      'Sicherung, Datenbank und Bilderverzeichnis müssen getrennt sein.',
    )
    await command(dir)
  } catch (error) {
    console.error('Abbruch:', error.code || error.message)
    process.exitCode = 1
  }
}

export function requireFile(file) {
  check(lstatSync(file).isFile(), 'Reguläre Datei erwartet.')
}

export function copy(source, dest) {
  requireFile(source)
  copyFileSync(source, dest, constants.COPYFILE_EXCL)
  chmodSync(dest, 0o600)
}

export async function hash(file) {
  requireFile(file)
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  return digest.digest('hex')
}

// The live DB is never passed here. Any writes are confined to the private copy.
export function inspectDatabase(file, images, prepareRestore) {
  requireFile(file)
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA journal_mode = DELETE;')
    const has = (table) =>
      db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)
    if (has('media')) {
      for (const { url, thumb } of db.prepare('SELECT url, thumb FROM media').iterate()) {
        for (const path of [url, thumb]) {
          const name = /^\/media\/([\w-][\w.-]*\.webp)$/i.exec(path)?.[1]
          check(
            name &&
              (images.has(name) ||
                lstatSync(join('seed/photos', name), { throwIfNoEntry: false })?.isFile()),
            'Referenziertes Bild fehlt. MEDIA_DIR und seed/photos prüfen.',
          )
        }
      }
    }
    if (prepareRestore) prepareRestore(db, has)
    check(
      db.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok',
      'SQLite-Integritätsprüfung fehlgeschlagen.',
    )
  } finally {
    db.close()
  }
}

export function mediaNames(dir) {
  check(lstatSync(dir).isDirectory(), 'Bilderverzeichnis erwartet.')
  const names = readdirSync(dir)
    .filter((name) => /\.webp$/i.test(name))
    .sort()
  check(
    names.every((name) => /^[\w-][\w.-]*\.webp$/i.test(name)),
    'Ungültiger Bilddateiname.',
  )
  return names
}

async function save(dir) {
  requireFile(dbPath)
  mkdirSync(dirname(dir), { recursive: true })
  mkdirSync(dir)
  mkdirSync(join(dir, 'media'))
  const snapshot = join(dir, 'database.sqlite')
  const live = new DatabaseSync(dbPath, { readOnly: true })
  try {
    await backup(live, snapshot)
  } finally {
    live.close()
  }
  // Immutable uploads are written before their database row. Enumerate after the DB snapshot.
  const names = lstatSync(mediaDir, { throwIfNoEntry: false }) ? mediaNames(mediaDir) : []
  inspectDatabase(snapshot, new Set(names))
  const files = { 'database.sqlite': await hash(snapshot) }
  for (const name of names) {
    const relative = 'media/' + name
    const source = join(mediaDir, name)
    const target = join(dir, relative)
    copy(source, target)
    files[relative] = await hash(target)
    check(files[relative] === (await hash(source)), 'Bild wurde während der Sicherung geändert.')
  }
  const manifest = join(dir, 'manifest.json')
  // An interrupted backup without this final manifest cannot be restored.
  writeFileSync(
    manifest,
    JSON.stringify(
      {
        format: 'asia-mai-v1',
        createdAt: new Date().toISOString(),
        files,
      },
      null,
      2,
    ) + '\n',
    { flag: 'wx' },
  )
  console.log(
    `Sicherung abgeschlossen, ${names.length} Bilddateien. SHA-256 (manifest.json) ${await hash(manifest)}`,
  )
}

if (pathToFileURL(process.argv[1]).href === import.meta.url) await cli(save)
