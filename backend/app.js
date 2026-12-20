import { respond } from './pickup.js'
import { describe } from '../src/disclosures.js'
import { dashboard } from './dashboard.js'
import { historyDays, previewOrder, clearOrder, previewHistory, clearHistory } from './history.js'
import { reception } from './operations.js'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import multer from 'multer'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { sessions, same, validHash } from './auth.js'
import { config, mediaPath, transaction } from './db.js'
import { parseConfig, Problem, check } from './validate.js'
import { imageRefs, encode, storeMedia } from './media.js'
import { testNotice, noticeLog } from './owner.js'
import { smtpConfigured } from './email.js'
import { placeOrder, action, list, listDay, job } from './orders.js'
import { claim, result } from './print.js'

export function createApp({
  db,
  adminHash,
  adminPath = process.env.ADMIN_PATH,
  printToken = '',
  now = () => new Date(),
  limits = true,
  mediaDir = mediaPath,
  origin = '',
  trustProxy = false,
  production = process.env.NODE_ENV === 'production',
  orderRelease = process.env.PRODUCTION_ORDERS,
  mailAvailable = smtpConfigured,
}) {
  if (!validHash(adminHash)) throw Error('ADMIN_HASH fehlt oder ist ungültig. Siehe npm run password.')
  const secure = origin.startsWith('https://')
  const printConfigured = printToken.length >= 32
  const session = sessions(db, adminHash, secure, now)
  // Only an explicit server-side release can lift the production commissioning lock.
  const releaseLocked = production && orderRelease !== 'enabled'
  const monitor = reception(db, session, production || printConfigured, releaseLocked, secure)
  const clients = new Set()
  const notify = () => {
    for (const tick of clients) tick()
  }
  const available = (cfg) => ({
    version: cfg.version,
    accepting: monitor.snapshot(cfg, now()).accepting,
    releaseLocked,
    preordering: !releaseLocked && !cfg.schedule.paused,
    phone: cfg.site.restaurant.phone,
  })
  const adminConfig = () => ({ ...config(db), smtpConfigured, printConfigured })
  const app = express()
  app.disable('x-powered-by')
  if (trustProxy) app.set('trust proxy', 1)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'frame-src': ["'self'"],
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'upgrade-insecure-requests': secure ? [] : null,
        },
      },
      strictTransportSecurity: secure ? undefined : false,
    }),
  )
  const limit = (points, ms = 60000) =>
    limits
      ? rateLimit({
          windowMs: ms,
          limit: points,
          standardHeaders: 'draft-7',
          legacyHeaders: false,
          message: { error: 'Zu viele Anfragen. Bitte etwas später erneut versuchen.' },
        })
      : (req, res, next) => next()
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD'].includes(req.method)) {
      const source = req.get('origin')
      if (source)
        check(
          source === (origin || req.protocol + '://' + req.get('host')),
          'Zugriff nicht erlaubt.',
          403,
        )
      check(
        !['cross-site', 'same-site'].includes(req.get('sec-fetch-site')),
        'Zugriff nicht erlaubt.',
        403,
      )
      const file = req.path === '/admin/media' && req.is('multipart/form-data')
      check(file || req.is('application/json'), 'Bitte gültige Daten senden.', 415)
    }
    next()
  })
  app.use('/api/admin/config', express.json({ limit: '2mb', inflate: false }))
  app.use('/api', express.json({ limit: '128kb', inflate: false }))
  app.get('/api/health', (req, res) => res.json({ ok: !!db.prepare('SELECT 1').get() }))
  app.get('/api/availability', (req, res) => res.json(available(config(db))))
  app.get('/api/shop', limit(150), (req, res) => {
    const cfg = config(db)
    const { menu, zones, site, schedule, version } = cfg
    res.json({
      availability: available(cfg),
      menu: menu
        .map((c) => ({
          ...c,
          items: c.items
            .filter((i) => i.active)
            .map(({ legacyAllergens, ...item }) => ({
              ...item,
              allergens: describe({ ...item, legacyAllergens }, site.substances),
            })),
        }))
        .filter((c) => c.items.length),
      zones: zones
        .filter((z) => z.active)
        .map((z) => ({ ...z, areas: z.areas.filter((a) => a.active && a.min > 0) }))
        .filter((z) => z.areas.length),
      site: {
        ...site,
        substances: site.substances.map(({ code, name }) => ({ code, name })),
        legal: { ...site.legal, impressum: undefined },
      },
      schedule,
      version,
      now: now().toISOString(),
    })
  })
  app.post('/api/pickup-offer', limit(30), (req, res) => {
    res.json(respond(db, req.body, now()))
    if (req.body.choice !== 'inspect') notify()
  })
  app.post('/api/orders', limit(15, 5 * 60000), (req, res) => {
    res.status(201).json(placeOrder(db, req.body, now(), mailAvailable, monitor))
    notify()
  })
  app.use('/api/print', limit(360), (req, res, next) => {
    check(
      printConfigured && same(req.headers.authorization || '', 'Bearer ' + printToken),
      'Anmeldung erforderlich.',
      401,
    )
    check(!!req.body, 'Daten fehlen.')
    next()
  })
  app.post('/api/print/heartbeat', (req, res) => {
    const { name, width, left, right } = config(db).printer
    const compatible = req.body.protocol === 3
    monitor.printer({ ...req.body, compatible }, now(), { name, width, left, right })
    res.json({ name, width, left, right, protocol: 3, alarm: monitor.fallbackAlarm(now()) })
  })
  app.post('/api/print/claim', (req, res) => {
    if (req.body.protocol !== 3) return res.json({ job: null, allowed: false, update: true })
    res.json(claim(db, req.body, now()))
  })
  app.post('/api/print/:id/result', (req, res) => {
    result(db, Number(req.params.id), req.body)
    notify()
    res.json({ ok: true })
  })
  const admin = express.Router()
  app.use('/api/admin', admin)
  admin.post('/login', limit(8, 10 * 60000), session.login)
  admin.use(session.guard)
  admin.post('/logout', session.logout)
  // No customer data on this stream. A live socket alone is never a heartbeat.
  admin.get('/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'X-Accel-Buffering': 'no',
      'Cache-Control': 'no-store, no-transform',
    })
    res.flushHeaders()
    function tick() {
      if (!session.loggedIn(req)) return res.end('event: expired\ndata: 1\n\n')
      if (!res.writableNeedDrain) res.write('data: refresh\n\n')
    }
    const timer = setInterval(tick, 5000)
    clients.add(tick)
    res.on('close', () => {
      clearInterval(timer)
      clients.delete(tick)
    })
    tick()
  })
  let historyVersion = 0
  function snapshot(req) {
    const instant = now()
    return {
      ...list(db, req.query.q, instant),
      historyVersion,
      stationId: monitor.station.identify(req),
      ...monitor.snapshot(config(db), instant),
      expires: session.valid(session.key(req)),
    }
  }
  admin.post('/heartbeat', (req, res) => {
    const signal = monitor.dashboard(req, req.body, now())
    res.json({ ...snapshot(req), ...signal })
  })
  admin.post('/device', limit(10, 60000), (req, res) => {
    monitor.station.change(req, res)
    notify()
  })
  admin.get('/alerts', (req, res) => res.json(noticeLog(db)))
  admin.post('/alerts/test', limit(3, 60000), (req, res) => {
    check(smtpConfigured, 'SMTP ist noch nicht eingerichtet.', 409)
    res.json(testNotice(db, req.body, +now()))
  })
  admin.get('/config', (req, res) => res.json(adminConfig()))
  admin.put('/config', (req, res) => {
    const cfg = parseConfig(req.body, config(db))
    const liveCodes = new Set(cfg.menu.flatMap((c) => c.items.map((i) => i.id)))
    cfg.site.picks = cfg.site.picks.map((id) => (liveCodes.has(id) ? id : ''))
    transaction(db, () => {
      for (const url of new Set(imageRefs(cfg)))
        check(
          url === '/logo.webp' || db.prepare('SELECT url FROM media WHERE url=?').get(url),
          'Bild ist nicht in der Mediathek.',
        )
      const saved = db
        .prepare('UPDATE settings SET content=?,version=version+1 WHERE version=?')
        .run(JSON.stringify(cfg), Number(req.body.version))
      check(
        saved.changes,
        'Änderungskonflikt. Bitte die Seite neu laden und Ihre Änderungen erneut prüfen.',
        409,
      )
    })
    res.json(adminConfig())
    notify()
  })
  admin.get('/media', (req, res) =>
    res.json({ media: db.prepare('SELECT * FROM media ORDER BY rowid DESC').all() }),
  )
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 },
  })
  admin.post('/media', limit(70), upload.single('image'), async (req, res) => {
    check(req.file, 'Bild fehlt.')
    const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8')
    const photo = await encode(req.file.buffer, name, mediaDir)
    res.status(201).json(storeMedia(db, photo))
  })
  admin.get('/orders', (req, res) => res.json(snapshot(req)))
  admin.get('/history/days', (req, res) => res.json({ days: historyDays(db) }))
  admin.get('/history/day', (req, res) => res.json(listDay(db, req.query.date, now())))
  admin.get('/history/order/:id', (req, res) => res.json(previewOrder(db, req.params.id)))
  admin.post('/history/order/:id/delete', limit(60), (req, res) => {
    const result = clearOrder(db, req.params.id, req.body)
    historyVersion++
    notify()
    res.json(result)
  })
  admin.get('/history', (req, res) => res.json(previewHistory(db)))
  admin.post('/history/clear', limit(12), (req, res) => {
    const result = clearHistory(db, req.body)
    historyVersion++
    notify()
    res.json(result)
  })
  admin.post('/orders/:id/:action', (req, res) => {
    action(db, Number(req.params.id), req.params.action, now(), req.body)
    notify()
    res.json({ ok: true })
  })
  admin.post('/testprint', (req, res) => {
    job(db, null, now())
    res.json({ ok: true })
  })
  app.get('/media/:name', (req, res) => {
    const { name } = req.params
    check(/^[0-9a-f]{64}(-sm)?\.webp$/.test(name), 'Bild nicht gefunden.', 404)
    const url = '/media/' + name.replace('-sm.', '.')
    const cfg = config(db)
    const isPublic = imageRefs({
      ...cfg,
      menu: cfg.menu.map((c) => ({ items: c.items.filter((i) => i.active) })),
    }).includes(url)
    check(isPublic || session.loggedIn(req), 'Bild nicht gefunden.', 404)
    const seed = path.resolve('seed/photos', name)
    res.set('Cache-Control', isPublic ? 'public, max-age=86400' : 'private, no-store')
    res.sendFile(existsSync(seed) ? seed : path.resolve(mediaDir, name))
  })
  dashboard(app, adminPath)
  app.use(
    express.static('dist', {
      index: false,
      setHeaders: (res, file) => {
        if (path.basename(path.dirname(file)) === 'assets')
          res.set('Cache-Control', 'public, max-age=31536000, immutable')
      },
    }),
  )
  app.get(['/', '/impressum', '/datenschutz', '/allergene', '/bestellbedingungen'], (req, res) =>
    res.set('Cache-Control', 'no-cache').sendFile(path.resolve('dist/index.html')),
  )
  app.use((req, res) => res.status(404).json({ error: 'Nicht gefunden.' }))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof Problem) return res.status(err.status).json({ error: err.message })
    if (err instanceof multer.MulterError)
      return res.status(400).json({ error: 'Bitte ein einzelnes Bild bis 20 MB auswählen.' })
    if (err.status >= 400 && err.status < 500)
      return res.status(err.status).json({ error: 'Anfrage oder Dateigröße ungültig.' })
    console.error('Interner Fehler', err.name, err.code || '')
    res.status(500).json({ error: 'Interner Fehler. Bitte später erneut versuchen.' })
  })
  return app
}
