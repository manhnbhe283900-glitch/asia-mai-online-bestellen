// Bulk import into the private library. Deliberately never infer product codes.
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { open, mediaPath } from '../backend/db.js'
import { encode, storeMedia } from '../backend/media.js'
const root = process.argv[2]
if (!root) throw Error('npm run photos -- <Verzeichnis>')
const db = open()
for (const name of await readdir(root, { recursive: true })) {
  if (!/\.(png|jpe?g|webp)$/i.test(name) || path.basename(name).startsWith('.')) continue
  try {
    const data = await readFile(path.join(root, name))
    if (data.length > 20 * 1024 * 1024) throw Error('20 MiB')
    const p = storeMedia(db, await encode(data, name, mediaPath))
    console.log(p.name, p.url)
  } catch {
    console.warn('Übersprungen:', name)
    process.exitCode = 1
  }
}
db.close()
