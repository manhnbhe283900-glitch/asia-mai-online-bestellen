import { randomUUID } from 'node:crypto'
// The last positive signal must belong to this process. A restart is a
// closed gate until the restaurant checks in again, never cached "online".
export function reception(db, session, requirePrinter, releaseLocked = false) {
  const consoles = new Map()
  let device = { lastSeen: null, printers: [], status: '', ready: false }
  function dashboard(req, body, now) {
    const id = session.key(req)
    const tab = String(body?.tab || 'default').slice(0, 64)
    const key = id + ':' + tab
    const previous = consoles.get(key)
    // A one-way connection can keep POSTing indefinitely without displaying a
    // single order. Only an echo of the previous response extends readiness.
    const confirmed = !!previous && previous.challenge === body?.ack
    const challenge = randomUUID()
    consoles.set(key, {
      id,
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
      if (c.sound && c.ringing && session.valid(c.id) && +now - c.seen < 20000) return false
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
    device = {
      lastSeen: now.toISOString(),
      printers,
      selected,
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
    let last = null,
      audible = false
    for (const [key, c] of consoles) {
      if (!session.valid(c.id) || +now - c.contact >= 900000) {
        consoles.delete(key)
        continue
      }
      if (c.seen !== null) last = Math.max(last || 0, c.seen)
      if (recent(c.seen) && c.sound) audible = true
    }
    const online = !!device.lastSeen && recent(Date.parse(device.lastSeen))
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
      reason,
      review,
      requirePrinter,
      dashboard: {
        online: recent(last),
        lastSeen: last == null ? null : new Date(last).toISOString(),
        audible,
      },
      device: { ...device, online, ready },
    }
  }
  return { dashboard, printer, snapshot, fallbackAlarm }
}

// A fixed safety limit for unattended tickets, independent of how long
// the owner allows a connection to recover. "Sofort" has due === created.
const limit = 120000
export function late(order, now, since = order.createdAt) {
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
    AND (created<=? OR (due<>created AND due<=?))`,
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
      OR (j.status IN ('queued','claimed') AND (coalesce(j.released,j.created)<=?
        OR (s.due<>s.created AND s.due<=? AND (j.released IS NULL OR j.released<s.due)))))`,
      )
      .get(before, at).n
  )
}
