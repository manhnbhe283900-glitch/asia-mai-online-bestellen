import sharp from 'sharp'
import crypto from 'node:crypto'
import { mkdir, writeFile, rename, unlink } from 'node:fs/promises'
import path from 'node:path'
import { Problem } from './validate.js'
// Re-encode raster pixels only. No EXIF (including GPS), ICC payloads or source bytes are served.
export async function encode(bytes, original, directory) {
  const source = sharp(bytes, { limitInputPixels: 40000000, failOn: 'error' })
  let variants
  try {
    const info = await source.metadata()
    if (!['jpeg', 'webp', 'png'].includes(info.format) || info.pages > 1) throw Error()
    const render = (size, quality) =>
      source
        .clone()
        .rotate()
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality, effort: 5, alphaQuality: 96, smartSubsample: true })
        .toBuffer()
    variants = await Promise.all([render(1440, 88), render(440, 84)])
  } catch {
    throw new Problem('Bitte eine gültige JPEG-, PNG- oder WebP-Datei bis 40 Megapixel wählen.')
  }
  const hash = crypto.createHash('sha256').update(variants[0]).update(variants[1]).digest('hex')
  const names = [hash + '.webp', hash + '-sm.webp']
  await mkdir(directory, { recursive: true, mode: 0o700 })
  for (const [i, name] of names.entries()) {
    const dest = path.join(directory, name),
      temp = dest + '.' + crypto.randomUUID() + '.tmp'
    try {
      await writeFile(temp, variants[i], { flag: 'wx', mode: 0o600 })
      await rename(temp, dest)
    } finally {
      await unlink(temp).catch(() => {})
    }
  }
  return {
    url: '/media/' + names[0],
    thumb: '/media/' + names[1],
    name: path
      .basename(original)
      .replace(/[\x00-\x1f]/g, '')
      .slice(0, 180),
    bytes: variants[0].length,
  }
}
export function storeMedia(db, p) {
  db.prepare('INSERT OR IGNORE INTO media VALUES(?,?,?,?)').run(p.url, p.thumb, p.name, p.bytes)
  return db.prepare('SELECT * FROM media WHERE url=?').get(p.url)
}
export function imageRefs({ menu, site }) {
  return [
    site.logo,
    ...site.banners.map((b) => b.image),
    ...menu.flatMap((c) => c.items.map((i) => i.image)),
  ].filter(Boolean)
}
