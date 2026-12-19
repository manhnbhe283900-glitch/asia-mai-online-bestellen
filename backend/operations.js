import { stations, stationTTL } from './devices.js'
import { randomUUID } from 'node:crypto'
// The last positive signal must belong to this process. A restart is a
// closed gate until the restaurant checks in again, never cached "online".
export function reception(db, session, requirePrinter, releaseLocked = false, secure = false) {
  const consoles = new Map()
  const station = stations(db, secure)
  const contact = db.prepare('SELECT * FROM print_contact').get()
  const iso = (ms) => (ms == null ? null : new Date(ms).toISOString())
  let serviceActive = false
  let device = {
    lastSeen: iso(contact?.last_seen),
    printerLastSeen: iso(contact?.ready_seen),
    selected: contact?.printer || '',
    printers: [],
    status: '',
    ready: false,
  }
  function dashboard(req, body, now) {
    const id = session.key(req)
    const tab = String(body?.tab || 'default').slice(0, 64)
    const main = station.identify(req)
    const key = id + ':' + tab
    const prior = consoles.get(key)
    const previous = prior?.main === main ? prior : null
    // A one-way connection can keep POSTing indefinitely without displaying a
    // single order. Only an echo of the previous response extends readiness.
    const confirmed = !!previous && previous.challenge === body?.ack
    if (confirmed && main) station.confirm(main, now, previous.highwater)
    const challenge = randomUUID()
    consoles.set(key, {
      id,
      main,
      highwater: main ? db.prepare('SELECT coalesce(max(id),0) AS id FROM sales').get().id : 0,
      challenge,
      seen: confirmed ? +now : (previous?.seen ?? null),
      contact: +now,
      sound: body?.sound === true && (confirmed || previous?.sound === true),
      ringing: confirmed && body?.ringing === true,
    })
    return { challenge, confirmed }
  }
  function fallbackAlarm(now) {
    if (!db.prepare("SELECT 1 FROM sales WHERE status='pending' LIMIT 1").get()) return false
    for (const c of consoles.values()) {
      if (
        c.main &&
        c.main === station.read()?.device_id &&
        c.sound &&
        c.ringing &&
        session.valid(c.id) &&
        +now - c.seen < stationTTL
      )
        return false
    }
    return true
  }
  function printer(body, now, profile) {
    const issues = {
      offline: 'Drucker offline',
      paper: 'Papier fehlt oder Papierstau',
      driver: 'Druckertreiber prüfen',
      cover: 'Abdeckung offen',
      paused: 'Drucker angehalten',
      format: 'Papierformat oder Ränder prüfen',
      missing: 'Drucker nicht gefunden.',
      error: 'Druckerfehler',
      profile: 'Druckprofil wird aktualisiert.',
    }
    const printers = Array.isArray(body.printers)
      ? body.printers.filter((n) => typeof n === 'string' && n.length <= 300).slice(0, 80)
      : []
    const selected = String(body.selected || '').slice(0, 300)
    const ready =
      body.compatible &&
      !!selected &&
      body.ready === true &&
      printers.includes(selected) &&
      profile.width === body.width &&
      (!profile.name || selected === profile.name)
    serviceActive = true
    const printerLastSeen = ready
      ? now.toISOString()
      : selected && selected !== device.selected
        ? null
        : device.printerLastSeen
    if (
      !device.lastSeen ||
      +now - Date.parse(device.storedAt ?? 0) >= 5000 ||
      ready !== device.ready ||
      (selected && device.selected !== selected)
    ) {
      db.prepare('INSERT OR REPLACE INTO print_contact VALUES(1,?,?,?)').run(
        +now,
        selected || device.selected || '',
        printerLastSeen ? Date.parse(printerLastSeen) : null,
      )
      device.storedAt = now.toISOString()
    }
    device = {
      storedAt: device.storedAt,
      printerLastSeen,
      lastSeen: now.toISOString(),
      printers,
      selected: selected || device.selected,
      width: body.width,
      ready,
      status: ready
        ? 'Bereit'
        : !body.compatible
          ? 'Print Service aktualisieren.'
          : Object.hasOwn(issues, body.issue)
            ? issues[body.issue]
            : 'Drucker oder Papier prüfen.',
      geometry:
        Array.isArray(body.geometry) &&
        body.geometry.length === 3 &&
        body.geometry.every((x) => Number.isFinite(x) && x >= 0 && x <= 120)
          ? body.geometry
          : null,
      margins: [profile.left, profile.right],
    }
  }
  function snapshot(cfg, now) {
    const ttl = cfg.timeoutSeconds * 1000
    const recent = (ms) => ms != null && +now >= ms && +now - ms < ttl
    const main = station.read()
    let last = null,
      audible = false
    for (const [key, c] of consoles) {
      if (!session.valid(c.id) || +now - c.contact >= 900000) {
        consoles.delete(key)
        continue
      }
      if (
        !main ||
        c.main !== main.device_id ||
        c.seen === null ||
        +now < c.seen ||
        +now - c.seen >= stationTTL
      )
        continue
      if (c.seen !== null) last = Math.max(last || 0, c.seen)
      if (recent(c.seen) && c.sound) audible = true
    }
    const online = serviceActive && !!device.lastSeen && recent(Date.parse(device.lastSeen))
    const ready =
      online &&
      device.ready &&
      device.width === cfg.printer.width &&
      device.margins?.[0] === cfg.printer.left &&
      device.margins?.[1] === cfg.printer.right &&
      (!cfg.printer.name || device.selected === cfg.printer.name)
    const review = unresolved(db, now, requirePrinter)
    const reason = releaseLocked
      ? 'locked'
      : cfg.schedule.paused
        ? 'paused'
        : !audible
          ? 'dashboard'
          : requirePrinter && !ready
            ? 'printer'
            : review
              ? 'review'
              : ''
    return {
      now: now.toISOString(),
      accepting: !reason,
      preordering: !releaseLocked && !cfg.schedule.paused,
      reason,
      review,
      requirePrinter,
      dashboard: {
        online: last !== null,
        id: main?.device_id ?? null,
        name: main?.name || '',
        lastSeen: iso(main?.last_seen),
        audible,
      },
      device: { ...device, name: cfg.printStation, online, ready },
    }
  }
  return { dashboard, printer, snapshot, fallbackAlarm, station }
}

// A fixed safety limit for unattended tickets, independent of how long
// the owner allows a connection to recover. "Sofort" has due === created.
const limit = 120000
export function late(order, now, since = order.createdAt) {
  if (order.timing.type !== 'now' && +now < Date.parse(order.dueAt)) return false
  return (
    +now - Date.parse(since) >= limit ||
    (order.timing.type !== 'now' &&
      Date.parse(since) < Date.parse(order.dueAt) &&
      +now >= Date.parse(order.dueAt))
  )
}
export function held(job, order, now) {
  return (
    late(order, now, job.released || job.createdAt) ||
    (!job.released && order.timing.type !== 'now' && +now >= Date.parse(order.dueAt))
  )
}
function unresolved(db, now, requirePrinter) {
  const before = new Date(+now - limit).toISOString()
  const at = now.toISOString()
  const pending = db
    .prepare(
      `SELECT count(*) AS n FROM sales WHERE status='pending'
    AND ((created=due AND created<=?) OR (due<>created AND due<=?))`,
    )
    .get(before, at).n
  if (!requirePrinter) return pending
  return (
    pending +
    db
      .prepare(
        `SELECT count(*) AS n FROM print_jobs j JOIN sales s ON s.id=j.order_id
    WHERE j.id=(SELECT max(id) FROM print_jobs WHERE order_id=s.id)
    AND ((s.status='accepted' AND j.status IN ('failed','unknown'))
      OR (j.status IN ('queued','claimed') AND ((coalesce(j.released,j.created)<=? AND s.due<=?
        ) OR (s.due<>s.created AND s.due<=? AND (j.released IS NULL OR j.released<s.due)))))`,
      )
      .get(before, at, at).n
  )
}
