import { randomBytes, randomUUID } from 'node:crypto'
import { digest, same } from './auth.js'
import { transaction } from './db.js'
import { check } from './validate.js'

export const stationTTL = 15000
export function stations(db, secure) {
  const cookie = secure ? '__Host-mai-station' : 'mai_station'
  const options = { httpOnly: true, secure, sameSite: 'strict', path: '/' }
  const read = () => db.prepare('SELECT * FROM main_device WHERE singleton=1').get()
  function identify(req) {
    const row = read()
    if (!row) return null
    const token = req.headers.cookie
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    return token && same(digest(token), row.credential) ? row.device_id : null
  }
  function change(req, res) {
    const { confirm, expected, name, remove } = req.body || {}
    check(confirm === true, 'Bitte die Änderung des Hauptgeräts bestätigen.')
    check(
      remove === true ||
        (typeof name === 'string' && name.trim() && name.length <= 80 && !/[\x00-\x1f]/.test(name)),
      'Bitte einen Gerätenamen eingeben.',
    )
    const token = randomBytes(32).toString('hex')
    transaction(db, () => {
      const prev = read()
      check(
        expected === (prev?.device_id ?? null) && (!remove || prev),
        'Das Hauptgerät wurde bereits geändert. Bitte erneut prüfen.',
        409,
      )
      db.exec('DELETE FROM main_device')
      if (!remove)
        db.prepare('INSERT INTO main_device VALUES(1,?,?,?,NULL)').run(
          randomUUID(),
          name.trim(),
          digest(token),
        )
      db.exec("UPDATE owner_mail SET state='queued',retry_after=0 WHERE state='awaiting'")
    })
    if (remove) res.clearCookie(cookie, options)
    else res.cookie(cookie, token, { ...options, maxAge: 365 * 86400000 })
    res.json({ ok: true })
  }
  function confirm(id, now, highwater) {
    transaction(db, () => {
      db.prepare('UPDATE main_device SET last_seen=? WHERE device_id=?').run(+now, id)
      // A challenge covers only orders already included in the preceding response.
      db.prepare(
        "UPDATE owner_mail SET state='skipped',error='ack' WHERE station=? AND state='awaiting' AND order_id<=? AND retry_after>?",
      ).run(id, highwater, +now)
    })
  }
  return { read, identify, change, confirm }
}
