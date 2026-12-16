import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { Problem } from './validate.js'
const scrypt = promisify(crypto.scrypt)
const settings = { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }
export const digest = (value) => crypto.createHash('sha256').update(value).digest('hex')
export function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256)
    throw Error('12 bis 256 Zeichen erforderlich.')
  const salt = crypto.randomBytes(16)
  return (
    'scrypt:' +
    salt.toString('hex') +
    ':' +
    crypto.scryptSync(password, salt, 64, settings).toString('hex')
  )
}
export const validHash = (hash) => /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)
export function same(a, b) {
  return crypto.timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))
}
async function matches(password, hash) {
  if (typeof password !== 'string' || password.length > 256 || !validHash(hash)) return false
  const [, salt, key] = hash.split(':')
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), 64, settings)
  return crypto.timingSafeEqual(actual, Buffer.from(key, 'hex'))
}
export function sessions(db, adminHash, secure, now) {
  const cookie = secure ? '__Host-mai' : 'mai_session'
  const options = { httpOnly: true, secure, sameSite: 'strict', path: '/' }
  const ttl = 16 * 3600 * 1000
  const fingerprint = digest(adminHash)
  const key = (req) =>
    digest(
      (req.headers.cookie || '')
        .split(';')
        .map((x) => x.trim())
        .find((x) => x.startsWith(cookie + '='))
        ?.split('=')[1] || '',
    )
  function valid(id) {
    return db
      .prepare('SELECT expires FROM sessions WHERE hash=? AND expires>? AND credential=?')
      .get(id, +now(), fingerprint)?.expires
  }
  const loggedIn = (req) => !!valid(key(req))
  return {
    key,
    valid,
    loggedIn,
    guard(req, res, next) {
      if (!loggedIn(req)) throw new Problem('Bitte erneut anmelden.', 401)
      next()
    },
    async login(req, res) {
      if (!(await matches(req.body?.password, adminHash)))
        throw new Problem('Anmeldung fehlgeschlagen.', 401)
      const token = crypto.randomBytes(32).toString('hex')
      db.prepare('DELETE FROM sessions WHERE hash=?').run(key(req))
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), +now() + ttl, fingerprint)
      res.cookie(cookie, token, { ...options, maxAge: ttl }).json({ ok: true })
    },
    logout(req, res) {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(key(req))
      res.clearCookie(cookie, options).json({ ok: true })
    },
  }
}
