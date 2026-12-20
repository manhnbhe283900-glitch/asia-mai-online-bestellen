import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../backend/app.js'
import { open, maintain } from '../backend/db.js'
import { hashPassword } from '../backend/auth.js'

const password = crypto.randomUUID()
const adminHash = await hashPassword(password)
const printToken = crypto.randomUUID() + crypto.randomUUID()
const printer = { authorization: 'Bearer ' + printToken }
const customer = { name: 'Testperson', email: 'test@example.invalid', phone: '040 / 1234' }
const delivery = { ...customer, zip: '21217', area: 'Meckelfeld', street: 'Musterstraße', house: '1a' }
const item = (id, quantity = 1, options = [], note = '') => ({ id, quantity, options, note })
const fixed = (at) => ({ type: 'fixed', at })

// Each fixture owns its SQLite connection and a loopback-only random port.
// No server timer, SMTP service, Windows device or real customer is involved.
async function fixture(t, file = ':memory:', online = true, overrides = {}) {
  const db = open(file)
  let clock = '2026-12-16T17:07:00.000Z'
  const app = createApp({
    db,
    adminHash,
    printToken,
    now: () => new Date(clock),
    limits: false,
    ...overrides,
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
  t.after(close)
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  async function request(
    path,
    data,
    { method = data === undefined ? 'GET' : 'POST', headers = {}, ok = true } = {},
  ) {
    const response = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(path.startsWith('/print/') && data ? { protocol: 3, ...data } : data),
    })
    const body = await response.json()
    const detail = `${method} ${path} → ${response.status} ${body.error || ''}`
    if (ok === true) assert.ok(response.ok, detail)
    else if (ok === false) {
      assert.ok(response.status >= 400 && response.status < 500, detail)
      assert.ok(body.error, detail)
    } else assert.ok(ok.includes(response.status), detail)
    return { body, headers: response.headers }
  }
  const api = async (...args) => (await request(...args)).body
  const deny = (path, data, headers) => api(path, data, { ok: false, headers })
  let deviceCookie = ''
  async function login(enroll = true) {
    const { headers } = await request('/admin/login', { password })
    const session = headers.get('set-cookie')
    assert.match(session, /HttpOnly/i)
    assert.match(session, /SameSite=/i)
    let cookie = session.split(';')[0]
    if (enroll) {
      if (!deviceCookie) {
        const { body } = await request('/admin/orders', undefined, { headers: { cookie } })
        const d = await request(
          '/admin/device',
          { name: 'Kasse', confirm: true, expected: body.dashboard.id },
          { headers: { cookie } },
        )
        deviceCookie = d.headers.get('set-cookie').split(';')[0]
      }
      cookie += '; ' + deviceCookie
    }
    let ack
    return async (path, body, options = {}) => {
      const send = (data) =>
        api('/admin' + path, data, { ...options, headers: { cookie, ...options.headers } })
      if (path !== '/heartbeat' || 'ack' in body) return send(body)
      const first = await send({ ...body, ack })
      if (!first.challenge) return first
      const state = first.confirmed ? first : await send({ ...body, ack: first.challenge })
      ack = state.challenge
      return state
    }
  }
  const pulse = (ready = true) =>
    api(
      '/print/heartbeat',
      { printers: ['Testdrucker'], selected: 'Testdrucker', width: 80, ready },
      { headers: printer },
    )
  async function connect() {
    const admin = await login()
    await pulse()
    await admin('/heartbeat', { sound: true })
    return admin
  }
  if (online) await connect()
  const shop = await api('/shop')
  const order = (changes) => ({
    idempotencyKey: crypto.randomUUID(),
    mode: 'pickup',
    version: shop.version,
    customer,
    items: [item('1')],
    timing: { type: 'now' },
    total: 490,
    ...changes,
  })
  const claim = async () =>
    (await api('/print/claim', { printers: ['Testdrucker'], status: 'ok' }, { headers: printer })).job
  const result = (id, status, ok = true) =>
    api('/print/' + id + '/result', { status }, { headers: printer, ok })
  return {
    db,
    close,
    connect,
    pulse,
    api,
    deny,
    login,
    shop,
    order,
    claim,
    result,
    at: (time) => {
      clock = time
    },
  }
}

test('admin session, public catalogue and printer credentials are isolated', async (t) => {
  const { shop, api, deny, login } = await fixture(t)
  for (const key of ['threshold', 'autoAccept', 'printer', 'smtpConfigured', 'mailEnabled']) {
    assert.equal(Object.hasOwn(shop, key), false)
  }
  await deny('/admin/login', { password: 'wrong-password' })
  await deny('/admin/orders')
  await deny('/admin/config', undefined, printer)
  await deny('/admin/media')
  await deny('/print/claim', { printers: [], status: 'ok' })
  await deny('/print/claim', { printers: [], status: 'ok' }, { authorization: 'Bearer invalid' })
  await deny('/print/1/result', { status: 'printed' })
  const admin = await login()
  const config = await admin('/config')
  assert.equal(config.threshold, 3000)
  assert.equal(config.printConfigured, true)
  assert.equal(JSON.stringify(config).includes(printToken), false)
  await admin('/config', config, {
    method: 'PUT',
    headers: { origin: 'https://other.invalid' },
    ok: false,
  })
  await admin('/logout', {})
  await admin('/orders', undefined, { ok: false })
  assert.equal((await api('/shop')).version, shop.version)
})

test('mode-specific variant and extra prices are recomputed, with no delivery fee or tracking data', async (t) => {
  const { order, api, login, deny } = await fixture(t)
  const items = [item('62', 1, ['Mit Garnelen und Gemüse'])]
  const pickup = order({ items, total: 1550 })
  const door = order({
    mode: 'delivery',
    customer: delivery,
    items,
    total: 1630,
    timing: { type: 'relative', minutes: 120 },
  })
  await deny('/orders', { ...door, total: 1550 })
  assert.deepEqual(await api('/orders', pickup), { status: 'accepted', total: 1550 })
  assert.deepEqual(await api('/orders', door), { status: 'accepted', total: 1630 })
  const extras = order({
    items: [item('12', 2, ['Currysoße', 'Gebratene Nudeln'], 'Ohne Besteck')],
    total: 2780,
  })
  await deny('/orders', { ...extras, total: 2380 })
  assert.deepEqual(await api('/orders', extras), { status: 'accepted', total: 2780 })
  const admin = await login()
  const { orders, jobs } = await admin('/orders')
  assert.equal(orders.length, 3)
  assert.equal(jobs.length, 3)
  const saved = orders.find((o) => o.mode === 'delivery')
  assert.equal(saved.createdAt, '2026-12-16T17:07:00.000Z')
  assert.equal(saved.dueAt, '2026-12-16T19:07:00.000Z')
  assert.deepEqual(saved.timing, door.timing)
  assert.equal(saved.items[0].total, 1630)
  assert.equal(saved.total, 1630)
  const extra = orders.find((o) => o.total === 2780).items[0]
  assert.equal(extra.note, 'Ohne Besteck')
  assert.equal(extra.total, 2780)
  assert.match(extra.options.join(' '), /Gebratene Nudeln/)
})

test('delivery enforces active PLZ/area pairs, address and minimum, including the exact threshold', async (t) => {
  const { order, api, deny, login } = await fixture(t)
  const request = order({
    mode: 'delivery',
    items: [item('7', 5)],
    total: 2250,
    customer: { ...delivery, area: 'Fleestedt' },
  })
  for (const fields of [
    { zip: '99999' },
    { zip: '21218' },
    { area: 'Glüsingen' },
    { area: 'Bullenhausen' },
    { area: '' },
    { house: '' },
    { street: '' },
    { phone: '' },
    { email: 'not-an-email' },
  ])
    await deny('/orders', { ...request, customer: { ...request.customer, ...fields } })
  // 3.90 + 5.50 + 6.50 = 15.90 EUR, 0.10 EUR short of the Meckelfeld minimum.
  await deny('/orders', {
    ...request,
    customer: delivery,
    items: [item('10'), item('1'), item('2')],
    total: 1590,
  })
  assert.deepEqual(await api('/orders', request), { status: 'accepted', total: 2250 })
  const admin = await login()
  assert.equal((await admin('/orders')).orders.length, 1)
})

test('server rejects manipulated totals, variants, quantities, unavailable items and malformed orders', async (t) => {
  const { order, api, deny, login } = await fixture(t)
  for (const override of [
    { total: 1 },
    { items: [] },
    { items: [item('1', 0)] },
    { items: [item('1', 51)], total: 24990 },
    { items: [item('1', 1.5)], total: 735 },
    { items: [item('unknown')] },
    { items: [item('93')], total: 380 },
    { items: [item('12')], total: 1190 },
    { items: [item('12', 1, ['Currysoße', 'Gratis'])], total: 1190 },
    { items: [item('1', 1, [], 'x'.repeat(301))] },
    { customer: { ...customer, email: '' } },
    { mode: 'invalid' },
    { idempotencyKey: '' },
  ])
    await deny('/orders', order(override))
  const valid = order({ items: [{ ...item('1'), name: 'Falscher Name', price: 1, total: 1 }] })
  assert.deepEqual(await api('/orders', valid), { status: 'accepted', total: 490 })
  const admin = await login()
  const { orders } = await admin('/orders')
  assert.equal(orders.length, 1)
  assert.equal(orders[0].items[0].name, 'Peking-Suppe')
  assert.equal(orders[0].items[0].total, 490)
})

test('exactly 30 EUR is accepted once under concurrent retries and key reuse cannot change a sale', async (t) => {
  const { order, api, login, deny, claim } = await fixture(t)
  const request = order({ items: [item('46', 2, ['Reis'])], total: 3000 })
  const results = await Promise.all(Array.from({ length: 5 }, () => api('/orders', request)))
  for (const response of results) assert.deepEqual(response, { status: 'accepted', total: 3000 })
  await deny('/orders', { ...request, items: [item('1')], total: 490 })
  const admin = await login()
  const { orders, jobs } = await admin('/orders')
  assert.equal(orders.length, 1)
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].orderId, orders[0].id)
  assert.equal(jobs[0].status, 'queued')
  const claims = await Promise.all([claim(), claim()])
  assert.equal(claims.filter(Boolean).length, 1)
  assert.equal(claims.find(Boolean).id, jobs[0].id)
})

test('expensive planned orders require an explicit decision, acceptance prints immediately and rejection never prints', async (t) => {
  const { order, api, login, claim } = await fixture(t)
  const request = order({
    items: [item('1', 7)],
    total: 3430,
    timing: fixed('2026-12-17T11:30:00.000Z'),
  })
  assert.deepEqual(await api('/orders', request), { status: 'pending', total: 3430 })
  const second = order({ mode: 'delivery', customer: delivery, items: [item('7', 7)], total: 3150 })
  assert.deepEqual(await api('/orders', second), { status: 'pending', total: 3150 })
  const admin = await login()
  const { orders, jobs } = await admin('/orders')
  assert.equal(jobs.length, 0)
  assert.equal(await claim(), null)
  const pickup = orders.find((o) => o.mode === 'pickup')
  const door = orders.find((o) => o.mode === 'delivery')
  assert.equal(pickup.status, 'pending')
  assert.equal(door.status, 'pending')
  assert.equal(pickup.dueAt, request.timing.at)
  const pickupPath = '/orders/' + pickup.id
  const doorPath = '/orders/' + door.id
  await admin(pickupPath + '/reprint', {}, { ok: false })
  await admin(doorPath + '/reject', {})
  await admin(doorPath + '/accept', {}, { ok: false })
  await admin(doorPath + '/reprint', {}, { ok: false })
  assert.equal(await claim(), null)
  await admin(pickupPath + '/accept', {})
  await admin(pickupPath + '/accept', {}, { ok: [200, 400, 409] })
  await admin(pickupPath + '/reject', {}, { ok: false })
  assert.deepEqual(await api('/orders', request), { status: 'pending', total: 3430 })
  const approved = await admin('/orders')
  assert.equal(approved.jobs.length, 1)
  assert.equal(approved.jobs[0].orderId, pickup.id)
  assert.equal(approved.orders.find((o) => o.id === door.id).status, 'rejected')
  assert.equal(approved.orders.find((o) => o.id === pickup.id).status, 'accepted')
  const ticket = await claim()
  assert.match(ticket.html, /NICHT HEUTE!/)
  assert.match(ticket.html, /12:30/)
  assert.match(ticket.html, /ABHOLUNG/)
  assert.equal(await claim(), null)
  await admin(pickupPath + '/complete', {})
  assert.equal((await admin('/orders')).orders.find((o) => o.id === pickup.id).status, 'completed')
})

test('scheduled lunch is validated at receipt time, even when submitted during closed hours', async (t) => {
  const { order, deny, api, at, login, connect, claim, result } = await fixture(t)
  const lunch = order({ items: [item('M5')], total: 900 })
  await deny('/orders', lunch)
  await deny('/orders', { ...lunch, timing: fixed('2026-12-17T14:00:00.000Z') })
  await deny('/orders', { ...lunch, timing: fixed('2026-12-20T11:30:00.000Z') })
  at('2026-12-16T20:01:00Z')
  await deny('/orders', order())
  await connect()
  const tomorrow = { ...lunch, timing: fixed('2026-12-17T11:30:00.000Z') }
  assert.deepEqual(await api('/orders', tomorrow), { status: 'accepted', total: 900 })
  await result((await claim()).id, 'printed')
  at('2026-12-17T12:05:00Z')
  await connect()
  assert.equal((await api('/orders', order({ items: [item('M5')], total: 900 }))).status, 'accepted')
  await result((await claim()).id, 'printed')
  at('2026-12-17T13:20:00Z')
  await connect()
  await deny(
    '/orders',
    order({ items: [item('M5')], total: 900, timing: { type: 'relative', minutes: 15 } }),
  )
  at('2026-12-17T14:00:00Z')
  await connect()
  await deny(
    '/orders',
    order({ mode: 'delivery', customer: delivery, items: [item('1', 3)], total: 1650 }),
  )
  const admin = await login()
  const { orders } = await admin('/orders')
  assert.equal(orders.length, 2)
  assert.ok(orders.some((o) => o.dueAt === tomorrow.timing.at))
})

test('a disconnected printer retains queued jobs, ambiguous claims and failed prints require explicit reprints', async (t) => {
  const { db, order, api, login, claim, result, at } = await fixture(t)
  const request = order({
    mode: 'delivery',
    customer: delivery,
    items: [item('1', 3)],
    total: 1650,
    timing: { type: 'relative', minutes: 120 },
  })
  await api('/orders', request)
  const admin = await login()
  const { orders, jobs } = await admin('/orders')
  const reprint = '/orders/' + orders[0].id + '/reprint'
  assert.equal(jobs[0].status, 'queued')
  at('2026-12-16T17:37:00.000Z')
  const job = await claim()
  assert.match(job.html, /VORBESTELLUNG/)
  assert.equal(job.id, jobs[0].id)
  assert.match(job.html, /LIEFERUNG/)
  assert.match(job.html, /HEUTE/)
  assert.match(job.html, /20:07/)
  assert.match(job.html, /Musterstraße/)
  assert.equal(job.printer.width, 80)
  assert.equal(await claim(), null)
  at('2026-12-16T17:54:00.000Z')
  maintain(db, 90, Date.parse('2026-12-16T17:54:00.000Z'))
  assert.equal((await admin('/orders')).jobs[0].status, 'unknown')
  assert.equal(await claim(), null)
  for (const state of ['failed', 'unknown', 'printed']) {
    await admin(reprint, { reviewed: true })
    const next = await claim()
    assert.notEqual(next.id, job.id)
    await result(next.id, state)
    await result(next.id, state, [200, 400, 409])
    assert.equal(await claim(), null)
    const snapshot = await admin('/orders')
    assert.equal(snapshot.jobs.find((j) => j.id === next.id).status, state)
  }
  const final = await admin('/orders')
  assert.equal(final.jobs.length, 4)
  assert.equal(final.orders.length, 1)
  assert.equal(final.orders[0].status, 'accepted')
})

test('updated prices, website content and threshold apply to new checkouts while sales retain original snapshots', async (t) => {
  const { order, api, deny, login, shop } = await fixture(t)
  const original = order()
  await api('/orders', original)
  const admin = await login()
  const config = await admin('/config')
  const dish = config.menu.flatMap((category) => category.items).find((o) => o.id === '1')
  dish.name = 'Aktualisierte Suppe'
  dish.pickup = 505
  config.site.banners[0].title = 'Neuer Titel'
  config.threshold = 504
  const saved = await admin('/config', config, { method: 'PUT' })
  assert.ok(saved.version > shop.version)
  await admin('/config', config, { method: 'PUT', ok: false })
  const current = await api('/shop')
  assert.equal(current.site.banners[0].title, 'Neuer Titel')
  assert.equal(current.menu.flatMap((category) => category.items).find((o) => o.id === '1').pickup, 505)
  await deny('/orders', order({ total: 505 }))
  await deny('/orders', order({ version: current.version }))
  assert.deepEqual(await api('/orders', original), { status: 'accepted', total: 490 })
  assert.deepEqual(await api('/orders', order({ version: current.version, total: 505 })), {
    status: 'pending',
    total: 505,
  })
  const { orders } = await admin('/orders')
  assert.equal(orders.length, 2)
  assert.equal(orders.find((o) => o.total === 490).items[0].name, 'Peking-Suppe')
  assert.equal(orders.find((o) => o.total === 505).items[0].name, dish.name)
  const negative = structuredClone(saved)
  negative.menu[0].items[0].pickup = -1
  await admin('/config', negative, { method: 'PUT', ok: false })
  const off = await admin('/config', { ...saved, autoAccept: false, threshold: 5000 }, { method: 'PUT' })
  assert.equal((await api('/orders', order({ version: off.version, total: 505 }))).status, 'pending')
})

test('a fresh server reopens the same database without losing sales or replaying confirmed print jobs', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'asia-api-'))
  const file = join(root, 'test.sqlite')
  try {
    const first = await fixture(t, file)
    const request = first.order()
    const response = await first.api('/orders', request)
    const ticket = await first.claim()
    await first.result(ticket.id, 'printed')
    await first.close()
    const second = await fixture(t, file)
    assert.deepEqual(await second.api('/orders', request), response)
    const admin = await second.login()
    const { orders, jobs } = await admin('/orders')
    assert.equal(orders.length, 1)
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].status, 'printed')
    assert.equal(await second.claim(), null)
    await second.close()
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a print queue failure rolls back the sale and the staff decision atomically', async (t) => {
  const { db, order, api, login } = await fixture(t)
  const admin = await login()
  const pending = order({ items: [item('1', 7)], total: 3430 })
  await api('/orders', pending)
  const auto = order()
  db.exec(
    "CREATE TEMP TRIGGER simulate_error BEFORE INSERT ON print_jobs BEGIN SELECT RAISE(ABORT,'queue unavailable'); END;",
  )
  await api('/orders', auto, { ok: [500] })
  await admin('/orders/1/accept', {}, { ok: [500] })
  const audit = await admin('/orders')
  assert.equal(audit.orders.length, 1)
  assert.equal(audit.orders[0].status, 'pending')
  assert.equal(audit.jobs.length, 0)
  db.exec('DROP TRIGGER simulate_error')
  await api('/orders', auto)
  await admin('/orders/1/accept', {})
  assert.equal((await admin('/orders')).jobs.length, 2)
})

test('maintenance never removes sales or their receipts, including old preorders', async (t) => {
  const { db, order, api, login } = await fixture(t)
  await api('/orders', order())
  await api('/orders', order({ timing: fixed('2026-12-17T11:30:00.000Z') }))
  const admin = await login()
  await admin('/orders/1/complete', {})
  await admin('/testprint', {})
  maintain(db, 30, Date.parse('2027-01-17T08:30:00.000Z'))
  assert.equal(db.prepare('SELECT count(*) n FROM sales').get().n, 2)
  assert.equal(db.prepare('SELECT count(*) n FROM print_jobs').get().n, 2)
})

test('manual purge is authorized, atomic, permanent and cannot reprint or replay deleted checkouts', async (t) => {
  const { db, order, api, login, deny, claim, result } = await fixture(t)
  const admin = await login()
  const costly = () => order({ items: [item('1', 7)], total: 3430 })
  const first = order()
  const second = costly()
  for (const request of [
    first,
    second,
    costly(),
    order({ timing: fixed('2026-12-17T11:30:00.000Z') }),
    order(),
  ])
    await api('/orders', request)
  const job = await claim()
  await admin('/orders/1/complete', {})
  const prior = await admin('/history')
  await admin('/orders/2/reject', {})
  const preview = await admin('/history')
  assert.deepEqual([preview.completed, preview.rejected, preview.unfinished], [1, 1, 1])
  const request = { version: preview.version, confirm: true, permitted: true }
  await deny('/admin/history')
  await deny('/admin/history/clear', request)
  await admin('/history/clear', { ...request, permitted: false }, { ok: [400] })
  await admin('/history/clear', { ...request, confirm: false }, { ok: [400] })
  await admin('/history/clear', { ...request, version: prior.version }, { ok: [409] })
  assert.equal(db.prepare('SELECT count(*) n FROM sales').get().n, 5)
  assert.equal((await admin('/history/clear', request)).count, 2)
  assert.deepEqual(
    db
      .prepare('SELECT id FROM sales ORDER BY id')
      .all()
      .map((r) => r.id),
    [3, 4, 5],
  )
  assert.deepEqual(
    db
      .prepare('SELECT order_id FROM print_jobs ORDER BY id')
      .all()
      .map((r) => r.order_id),
    [4, 5],
  )
  await admin('/history/clear', request, { ok: [409] })
  await admin('/orders/1/reprint', {}, { ok: [404] })
  await result(job.id, 'printed')
  await api('/orders', first, { ok: [409] })
  await api('/orders', second, { ok: [409] })
  assert.equal(db.prepare('SELECT count(*) n FROM print_jobs').get().n, 2)
  await api('/orders', order())
  assert.equal(db.prepare('SELECT max(id) n FROM sales').get().n, 6)
})

test('a paused shop rejects submissions and unknown images cannot enter saved settings', async (t) => {
  const { order, api, login, deny } = await fixture(t)
  const admin = await login()
  const cfg = await admin('/config')
  cfg.site.banners[0].image = '/media/' + 'f'.repeat(64) + '.webp'
  await admin('/config', cfg, { method: 'PUT', ok: false })
  cfg.site.banners[0].image = null
  cfg.site.picks = ['1', '3', '', '']
  cfg.schedule.paused = true
  const saved = await admin('/config', cfg, { method: 'PUT' })
  assert.deepEqual((await api('/shop')).site.picks, ['1', '3', '', ''])
  await deny('/orders', order({ version: saved.version }))
  assert.equal((await admin('/orders')).orders.length, 0)
})

test('throttling blocks repeated submissions before creating orders', async (t) => {
  const db = open(':memory:')
  const app = createApp({ db, adminHash, printToken })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((r) => server.close(r))
    db.close()
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/orders'
  for (let i = 1; i <= 16; i++) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    assert.equal(r.status, i === 16 ? 429 : 400)
    assert.ok((await r.json()).error)
  }
  assert.equal(db.prepare('SELECT count(*) n FROM sales').get().n, 0)
})

const start = Date.parse('2026-12-16T17:07:00Z')
const after = (seconds) => new Date(start + seconds * 1000).toISOString()
test('40 / 50 / 35 EUR FIFO, immediate 30 EUR alongside pending sales and racing claims', async (t) => {
  const { connect, api, order, claim, result } = await fixture(t, ':memory:', false)
  const admin = await connect()
  const cfg = await admin('/config')
  cfg.menu.flatMap((c) => c.items).find((i) => i.id === '1').pickup = 500
  const { version } = await admin('/config', cfg, { method: 'PUT' })
  const sale = (name, n) =>
    order({ version, items: [item('1', n)], total: n * 500, customer: { ...customer, name } })
  const sales = [sale('A', 8), sale('B', 10), sale('C', 7), sale('D', 6)]
  for (const s of sales.slice(0, 3)) assert.equal((await api('/orders', s)).status, 'pending')
  assert.equal(await claim(), null)
  await Promise.all([...sales, sales[3]].map((s) => api('/orders', s)))
  const queue = async () =>
    (await admin('/orders')).orders.filter((o) => o.status === 'pending').map((o) => o.total)
  assert.deepEqual(await queue(), [4000, 5000, 3500])
  const data = await admin('/orders')
  assert.equal(data.orders.length, 4)
  assert.equal(data.jobs.length, 1)
  assert.equal(data.jobs[0].orderId, 4)
  const auto = await claim()
  await result(auto.id, 'printed')
  await Promise.all([1, 2].map(() => admin('/orders/1/accept', {}, { ok: [200, 409] })))
  assert.deepEqual(await queue(), [5000, 3500])
  await admin('/orders/2/reject', {})
  assert.deepEqual(await queue(), [3500])
  await admin('/orders/3/accept', {})
  assert.deepEqual(await queue(), [])
  const jobs = (await Promise.all(Array.from({ length: 8 }, claim))).filter(Boolean)
  assert.equal(new Set(jobs.map((j) => j.id)).size, 2)
  assert.equal(jobs.length, 2)
  assert.deepEqual((await admin('/orders')).jobs.map((j) => j.orderId).sort(), [1, 3, 4])
})
test('heartbeat independent of user input for 12 h, session hard expiry and immediate logout', async (t) => {
  const { api, at, connect, login, pulse } = await fixture(t, ':memory:', false)
  const admin = await connect()
  const available = async () => (await api('/availability')).accepting
  for (let second = 60; second <= 43200; second += 60) {
    at(after(second))
    await pulse()
    const signal = await admin('/heartbeat', { sound: true })
    assert.equal(signal.accepting, true)
    assert.equal(signal.expires, start + 16 * 3600 * 1000)
  }
  at(after(16 * 3600 - 5))
  await pulse()
  assert.equal((await admin('/heartbeat', { sound: true })).accepting, true)
  at(after(16 * 3600))
  await admin('/heartbeat', { sound: true }, { ok: [401] })
  assert.equal(await available(), false)
  const next = await login()
  await next('/heartbeat', { sound: true })
  assert.equal(await available(), true)
  await next('/logout', {})
  assert.equal(await available(), false)
})
test('sound, printer, timeout, manual pause and backend order guard are independent', async (t) => {
  const { api, login, order, pulse, at } = await fixture(t, ':memory:', false)
  const admin = await login()
  const blocked = async () => {
    assert.equal((await api('/availability')).accepting, false)
    assert.match((await api('/orders', order(), { ok: [423] })).error, /anrufen/)
  }
  await blocked()
  await pulse()
  await admin('/heartbeat', { sound: false })
  await blocked()
  assert.equal((await admin('/heartbeat', { sound: true })).accepting, true)
  await pulse(false)
  await blocked()
  await pulse()
  at(after(14))
  assert.equal((await api('/availability')).accepting, true)
  at(after(15))
  await blocked()
  at(after(119))
  await admin('/heartbeat', { sound: true })
  assert.equal((await api('/availability')).accepting, true)
  await pulse()
  at(after(134))
  await blocked()
  await admin('/heartbeat', { sound: true })
  at(after(239))
  await admin('/heartbeat', { sound: true })
  await blocked()
  const cfg = await admin('/config')
  assert.equal(cfg.timeoutSeconds, 120)
  cfg.timeoutSeconds = 29
  await admin('/config', cfg, { method: 'PUT', ok: false })
  cfg.timeoutSeconds = 60
  const saved = await admin('/config', cfg, { method: 'PUT' })
  await pulse()
  at(after(299))
  await blocked()
  saved.schedule.paused = true
  await admin('/config', saved, { method: 'PUT' })
  await pulse()
  assert.equal((await admin('/heartbeat', { sound: true })).reason, 'paused')
  await blocked()
})
for (const minutes of [5, 30, 120]) {
  test(
    'outage ' + minutes + ' minutes: replay-safe checkout, explicit review of each delayed order',
    async (t) => {
      const { api, order, connect, at, claim, result, pulse } = await fixture(t, ':memory:', false)
      const admin = await connect()
      const first = order({ timing: { type: 'relative', minutes: 15 } })
      const original = await api('/orders', first)
      await api('/orders', order({ items: [item('1', 8)], total: 3920 }))
      at(after(minutes * 60))
      assert.deepEqual(await api('/orders', first), original)
      await api('/orders', order(), { ok: [423] })
      await pulse()
      const state = await admin('/heartbeat', { sound: true })
      assert.equal(state.review, minutes < 15 ? 1 : 2)
      assert.equal(state.reason, 'review')
      assert.equal(state.orders[0].minutes, minutes)
      assert.equal(state.orders[0].review, true)
      assert.equal(state.orders[1].held, minutes >= 15)
      if (minutes >= 15) assert.equal(await claim(), null)
      await admin('/orders/2/accept', {}, { ok: [409] })
      await admin('/orders/2/reject', { reviewed: true })
      await admin('/orders/1/release', { reviewed: true, jobId: 42 }, { ok: [409] })
      if (minutes >= 15) await admin('/orders/1/release', { reviewed: true, jobId: 1 })
      await admin('/orders/1/release', { reviewed: true, jobId: 1 }, { ok: [409] })
      const printed = await claim()
      await result(printed.id, 'printed')
      assert.equal(await claim(), null)
      assert.equal((await api('/availability')).accepting, true)
      assert.equal((await admin('/orders')).orders.length, 2)
    },
  )
}
test('loss during render denies late submission and prevents replay after restart', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'asia-ops-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'shop.db')
  const a = await fixture(t, file, false)
  await a.connect()
  await a.api('/orders', a.order())
  const job = await a.claim()
  await a.close()
  const b = await fixture(t, file, false)
  b.at(after(300))
  assert.equal((await b.api('/availability')).accepting, false)
  const admin = await b.connect()
  const check = await b.api('/print/claim', { waitingId: job.id, ready: false }, { headers: printer })
  assert.equal(check.allowed, false)
  assert.equal((await admin('/orders')).jobs[0].status, 'unknown')
  assert.equal(await b.claim(), null)
  await admin('/orders/1/complete', { reviewed: true })
  assert.equal((await b.api('/availability')).accepting, true)
})

test('one-way requests never keep checkout open and a suspended browser triggers Windows backup sound', async (t) => {
  const { login, pulse, api, at, order } = await fixture(t, ':memory:', false)
  const admin = await login()
  await pulse()
  const first = await admin('/heartbeat', { sound: true, ack: null })
  assert.equal(first.accepting, false)
  const heard = await admin('/heartbeat', { sound: true, ack: first.challenge })
  assert.equal(heard.accepting, true)
  await api('/orders', order({ items: [item('1', 8)], total: 3920 }))
  assert.equal((await pulse()).alarm, true)
  await admin('/heartbeat', { sound: true, ack: heard.challenge, ringing: true })
  assert.equal((await pulse()).alarm, false)
  at(after(21))
  assert.equal((await pulse()).alarm, true)
  for (const s of [40, 80, 120]) {
    at(after(s))
    await pulse()
    const invalid = await admin('/heartbeat', { sound: true, ack: heard.challenge, ringing: true })
    assert.equal(invalid.confirmed, false)
    if (s === 120) assert.equal(invalid.reason, 'dashboard')
  }
  await admin('/orders/1/reject', { reviewed: true })
  assert.equal((await pulse()).alarm, false)
  assert.equal((await api('/availability')).accepting, false)
})

test('completed backlog can be individually retired without printing', async (t) => {
  const { db, order, api, connect, at, claim } = await fixture(t, ':memory:', false)
  const admin = await connect()
  await api('/orders', order())
  await admin('/orders/1/complete', {})
  at(after(301))
  await connect()
  assert.equal((await admin('/orders')).orders[0].held, true)
  await admin('/orders/1/skip', { jobId: 1 }, { ok: [409] })
  await admin('/orders/1/skip', { jobId: 2, reviewed: true }, { ok: [409] })
  await admin('/orders/1/skip', { jobId: 1, reviewed: true })
  assert.equal(await claim(), null)
  assert.equal((await admin('/orders')).accepting, true)
  assert.equal(db.prepare('SELECT status FROM sales WHERE id=1').get().status, 'completed')
})

test('a scheduled deadline crossed after approval needs fresh review even within two minutes', async (t) => {
  const { api, order, connect, at, claim, pulse } = await fixture(t, ':memory:', false)
  const admin = await connect()
  await api(
    '/orders',
    order({ items: [item('1', 8)], total: 3920, timing: { type: 'relative', minutes: 15 } }),
  )
  at(after(870))
  await pulse()
  await admin('/heartbeat', { sound: true })
  await admin('/orders/1/accept', { reviewed: true })
  at(after(900))
  await admin('/heartbeat', { sound: true })
  assert.equal(await claim(), null)
  assert.equal((await admin('/orders')).reason, 'review')
  await admin('/orders/1/release', { jobId: 1, reviewed: true })
  assert.equal((await claim()).id, 1)
  assert.equal(await claim(), null)
})

test('production stays locked even with live stations, admin edits, malformed flags or a restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'asia-release-'))
  const file = join(dir, 'test.sqlite')
  const previous = process.env.PRODUCTION_ORDERS
  delete process.env.PRODUCTION_ORDERS
  try {
    for (const orderRelease of [undefined, 'locked', 'true', 'ENABLED']) {
      const { api, order, db, connect, close } = await fixture(t, file, false, {
        production: true,
        orderRelease,
      })
      const admin = await connect()
      const cfg = await admin('/config')
      cfg.schedule.paused = false
      await admin('/config', cfg, { method: 'PUT' })
      const state = await admin('/heartbeat', { sound: true })
      assert.equal(state.reason, 'locked')
      assert.equal(state.dashboard.audible, true)
      assert.equal(state.device.ready, true)
      assert.equal((await api('/availability')).accepting, false)
      assert.equal((await api('/availability')).releaseLocked, true)
      assert.equal((await api('/shop')).availability.accepting, false)
      assert.match((await api('/orders', order(), { ok: [423] })).error, /anrufen/)
      for (const table of ['sales', 'print_jobs']) {
        assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0)
      }
      await close()
    }
    const released = await fixture(t, file, false, { production: true, orderRelease: 'enabled' })
    assert.equal((await released.api('/availability')).accepting, false)
    assert.equal((await released.api('/availability')).releaseLocked, false)
    await released.connect()
    assert.equal((await released.api('/availability')).accepting, true)
    await released.close()
  } finally {
    if (previous !== undefined) process.env.PRODUCTION_ORDERS = previous
    rmSync(dir, { recursive: true, force: true })
  }
})

test('production never falls back to the preview mode without a printer credential', async (t) => {
  const { login, api, order } = await fixture(t, ':memory:', false, {
    printToken: '',
    production: true,
    orderRelease: 'enabled',
  })
  const admin = await login()
  const state = await admin('/heartbeat', { sound: true })
  assert.equal(state.dashboard.audible, true)
  assert.equal(state.requirePrinter, true)
  assert.equal(state.reason, 'printer')
  await api('/orders', order(), { ok: [423] })
  await api('/print/heartbeat', { ready: true }, { headers: printer, ok: [401] })
})

test('simultaneous mixed checkouts and parallel staff actions retain every unique sale once', async (t) => {
  const { api, order, login, claim } = await fixture(t)
  const admin = await login()
  const batch = Array.from({ length: 12 }, (_, i) =>
    order({ total: i % 2 ? 3430 : 490, items: [item('1', i % 2 ? 7 : 1)] }),
  )
  await Promise.all([...batch, ...batch].map((o) => api('/orders', o)))
  const data = await admin('/orders')
  const queue = data.orders.filter((o) => o.status === 'pending')
  assert.equal(queue.length, 6)
  assert.deepEqual(
    queue.map((o) => o.id),
    queue.map((o) => o.id).sort((a, b) => a - b),
  )
  assert.equal(data.orders.length, 12)
  assert.equal(data.jobs.length, 6)
  await Promise.all(queue.map((o, i) => admin('/orders/' + o.id + (i % 2 ? '/accept' : '/reject'), {})))
  const after = await admin('/orders')
  assert.equal(after.jobs.length, 9)
  assert.equal(new Set(after.jobs.map((j) => j.orderId)).size, 9)
  const claimed = (await Promise.all(Array.from({ length: 14 }, claim))).filter(Boolean)
  assert.equal(claimed.length, 9)
  assert.equal(new Set(claimed.map((j) => j.id)).size, 9)
})

test('desk and phone race to accept 30.01, exact cents and final emails with safe replay', async (t) => {
  const { connect, login, db, api, order, claim, result } = await fixture(t, ':memory:', false, {
    mailAvailable: true,
  })
  const admin = await connect(),
    phone = await login()
  const cfg = await admin('/config')
  const rows = cfg.menu.flatMap((c) => c.items).filter((i) => !i.groups.length && !i.lunch && i.active)
  const prices = [2999, 3000, 3001, 5000]
  prices.forEach((v, n) => (rows[n].pickup = v))
  let updated = await admin('/config', cfg, { method: 'PUT' })
  const sale = (n) => order({ version: updated.version, items: [item(rows[n].id)], total: prices[n] })
  for (const n of [0, 1, 2, 3]) {
    const body = sale(n)
    const [a, b] = await Promise.all([api('/orders', body), api('/orders', body)])
    assert.deepEqual(a, b)
    assert.equal(a.status, n <= 1 ? 'accepted' : 'pending')
  }
  const events = () =>
    db
      .prepare('SELECT order_id,event FROM mail_jobs ORDER BY id')
      .all()
      .map((r) => [r.order_id, r.event])
  assert.deepEqual(events(), [
    [1, 'accepted'],
    [2, 'accepted'],
    [3, 'pending'],
    [4, 'pending'],
  ])
  for (let n = 1; n <= 2; n++) await result((await claim()).id, 'printed')
  assert.equal(await claim(), null)
  updated = await admin('/config', { ...updated, threshold: 5000 }, { method: 'PUT' })
  assert.equal((await api('/orders', sale(3))).status, 'accepted')
  assert.equal((await phone('/orders')).orders.filter((x) => x.status === 'pending').length, 2)
  const race = await Promise.all(
    [admin, phone].map((client) => client('/orders/3/accept', {}, { ok: [200, 409] })),
  )
  assert.equal(race.filter((x) => x.ok).length, 1)
  await phone('/orders/4/reject', {})
  await admin('/orders/4/accept', {}, { ok: [409] })
  assert.deepEqual(events().slice(4), [
    [5, 'accepted'],
    [3, 'accepted'],
    [4, 'rejected'],
  ])
  assert.deepEqual(
    db
      .prepare('SELECT order_id FROM print_jobs ORDER BY id')
      .all()
      .map((x) => x.order_id),
    [1, 2, 5, 3],
  )
  const { processMail } = await import('../backend/email.js')
  const inbox = []
  const sink = {
    async sendMail(msg) {
      inbox.push(msg)
      return { accepted: ['test@example.invalid'] }
    },
  }
  await processMail(db, sink)
  await processMail(db, sink)
  assert.equal(inbox.length, 7)
  assert.equal(new Set(inbox.map((m) => m.messageId)).size, 7)
  assert.equal(inbox[2].subject, 'Ihre Bestellung ist eingegangen – ASIA MAI')
  assert.equal(inbox[5].subject, 'Ihre Bestellung wurde bestätigt – ASIA MAI')
  assert.equal(inbox[6].subject, 'Ihre Bestellung konnte leider nicht angenommen werden – ASIA MAI')
  assert.doesNotMatch(inbox[6].text, /Gesamtbetrag|Küche|Zubereitung/)
  assert.equal(
    (await phone('/orders')).orders.every((o) => o.mail === 'sent'),
    true,
  )
})

test('allergen lookup, invalid and in-use numbers, ordering, protected fields, live imprint', async (t) => {
  const { api, login, shop } = await fixture(t)
  const admin = await login()
  let cfg = await admin('/config')
  const update = (code = 200) => admin('/config', cfg, { method: 'PUT', ok: [code] })
  assert.equal(cfg.site.substances.length, 18)
  assert.match(shop.menu[0].items[0].allergens, /nicht bestätigt/)
  const dish = cfg.menu[0].items[0]
  dish.allergens = '999'
  await update(400)
  dish.allergens = ' 1   11 12  11 '
  cfg.site.imprint.owner = 'Name nur im Test'
  cfg = await update()
  assert.equal(cfg.menu[0].items[0].allergens, '1 11 12')
  assert.equal((await api('/shop')).menu[0].items[0].allergens, 'Mit Farbstoff, Soja, Erdnüsse')
  const soja = cfg.site.substances.splice(10, 1)[0]
  await update(400)
  cfg.site.substances.unshift(soja)
  soja.code = '44'
  await update(400)
  soja.code = '11'
  soja.name = 'Sojabohnen'
  cfg = await update()
  const data = await api('/shop')
  assert.equal(data.site.substances[0].name, 'Sojabohnen')
  assert.equal(data.menu[0].items[0].allergens, 'Mit Farbstoff, Sojabohnen, Erdnüsse')
  assert.equal(data.site.imprint.owner, 'Name nur im Test')
  cfg.printer.left = 47
  cfg.printer.right = 20
  await update(400)
})

test('slow SMTP and paper failure are independent, interrupted SMTP is held after restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ase-mail-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'orders.sqlite')
  const { db, order, api, claim, result, close } = await fixture(t, file, true, { mailAvailable: true })
  const { processMail } = await import('../backend/email.js')
  const pending = Promise.withResolvers()
  const inbox = []
  await api('/orders', order())
  const work = processMail(db, {
    sendMail(msg) {
      inbox.push(msg)
      return pending.promise
    },
  })
  const print = await claim()
  await api('/orders', order())
  await result(print.id, 'failed')
  await api('/orders', order(), { ok: [423] })
  assert.equal(db.isTransaction, false)
  assert.equal(inbox.length, 1)
  db.exec("UPDATE settings SET content=json_set(content,'$.mailEnabled',json('false'))")
  pending.resolve({ accepted: ['test@example.invalid'] })
  await work
  assert.equal(db.prepare('SELECT mail FROM sales').get().mail, 'sent')
  db.exec(
    "UPDATE settings SET content=json_set(content,'$.mailEnabled',json('true'));UPDATE mail_jobs SET state='sending' WHERE order_id=2;UPDATE sales SET mail='sending' WHERE id=2",
  )
  await close()
  const reopened = open(file)
  await processMail(reopened, {
    sendMail(msg) {
      inbox.push(msg)
    },
  })
  assert.equal(inbox.length, 1)
  assert.equal(reopened.prepare('SELECT mail FROM sales WHERE id=2').get().mail, 'unknown')
  assert.equal(reopened.prepare("SELECT count(*) n FROM print_jobs WHERE status='queued'").get().n, 1)
  reopened.close()
})

test('previous print client cannot claim or validate a job with custom margins', async (t) => {
  const { api, login, claim } = await fixture(t)
  const admin = await login()
  await admin('/testprint', {})
  const old = await api('/print/claim', { protocol: 2, ready: true }, { headers: printer })
  assert.equal(old.job, null)
  const job = await claim()
  assert.equal(job.printer.left, 4)
  assert.equal(job.printer.right, 4)
  assert.match(job.html, /width:72mm/)
  assert.equal(
    (await api('/print/claim', { protocol: 2, ready: false, waitingId: job.id }, { headers: printer }))
      .allowed,
    false,
  )
})

import { processOwnerMail } from '../backend/owner.js'
const ownerEnv = {
  SMTP_FROM: 'asia@example.invalid',
  PUBLIC_ORIGIN: 'https://example.invalid',
  ADMIN_PATH: '/' + 'e'.repeat(48),
}
function alerts(db, changes = {}) {
  const content = JSON.parse(db.prepare('SELECT content FROM settings').get().content)
  Object.assign(content.alerts, { recipient: 'owner@example.invalid' }, changes)
  db.prepare('UPDATE settings SET content=?').run(JSON.stringify(content))
}
const collect = (messages) => ({
  sendMail: async (m) => {
    messages.push(m)
    return { accepted: [m.to.address] }
  },
})
test('Five preorders overnight, no devices, print first, phone and terminal recover independently, no replay', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'asia-mail-'))
  const file = join(dir, 'db')
  const a = await fixture(t, file, false, { production: true, orderRelease: 'enabled' })
  const night = '2026-12-14T22:15:00Z' // closed Monday
  a.at(night)
  alerts(a.db)
  const cfg = JSON.parse(a.db.prepare('select content from settings').get().content)
  const costs = [1800, 2500, 6500, 2200, 8500]
  const menu = cfg.menu
    .flatMap((c) => c.items)
    .filter((i) => i.active && !i.lunch && !i.groups.length)
    .slice(0, 5)
  menu.forEach((v, n) => (v.pickup = costs[n]))
  a.db.prepare('update settings set content=?').run(JSON.stringify(cfg))
  const phone = await a.login(false)
  assert.equal((await phone('/heartbeat', { sound: true })).dashboard.online, false)
  assert.equal((await a.api('/availability')).preordering, true)
  await a.api('/orders', a.order(), { ok: [423] })
  const times = ['11:00', '11:30', '12:00', '16:30', '18:00']
  for (const [i, dish] of menu.entries()) {
    const data = a.order({
      items: [item(dish.id)],
      total: costs[i],
      timing: fixed('2026-12-15T' + times[i] + ':00.000Z'),
    })
    const res = await a.api('/orders', data)
    assert.equal(res.status, costs[i] > 3000 ? 'pending' : 'accepted')
    assert.deepEqual(await a.api('/orders', data), res)
  }
  const inbox = []
  const tick = (db, when) => processOwnerMail(db, collect(inbox), Date.parse(when), ownerEnv)
  await tick(a.db, night)
  assert.equal(inbox.length, 5)
  assert.equal(new Set(inbox.map((m) => m.messageId)).size, 5)
  for (const m of inbox) {
    assert.equal(m.to.address, 'owner@example.invalid')
    assert.match(m.subject, /🔔 Neue Vorbestellung von Testperson/)
    assert.match(m.html, /Bestellung im Dashboard öffnen/)
    assert.ok(m.text.includes(ownerEnv.ADMIN_PATH + '/#order-'))
    assert.match(m.text, /15\.12\.2026/)
    assert.doesNotMatch(m.text.split('\n').slice(0, 3).join(' '), /040|Straße/)
  }
  assert.equal(inbox.filter((m) => m.text.includes('Automatisch bestätigt.')).length, 3)
  assert.equal(inbox.filter((m) => m.text.includes('Bestätigung erforderlich.')).length, 2)
  await a.close()
  const b = await fixture(t, file, false, { production: true, orderRelease: 'enabled' })
  b.at('2026-12-15T08:00:00Z')
  await b.pulse(true)
  for (const id of [1, 2, 4]) {
    const j = await b.claim()
    assert.match(j.html, /VORBESTELLUNG/)
    assert.match(j.html, new RegExp('#' + id + '<'))
    await b.result(j.id, 'printed')
  }
  assert.equal(await b.claim(), null)
  const admin = await b.connect()
  const list = await admin('/orders')
  assert.equal(list.orders.length, 5)
  assert.deepEqual(
    list.orders.filter((o) => o.status === 'pending').map((o) => o.id),
    [3, 5],
  )
  assert.equal(list.review, 0)
  for (const id of [3, 5]) {
    await admin('/orders/' + id + '/accept', {})
    const j = await b.claim()
    assert.match(j.html, new RegExp('#' + id + '<'))
    await b.result(j.id, 'printed')
  }
  await b.close()
  const c = await fixture(t, file, false)
  await tick(c.db, '2026-12-15T18:30:00Z')
  assert.equal(inbox.length, 5)
  assert.equal(await c.claim(), null)
  assert.equal(c.db.prepare("select count(*) n from print_jobs where status='printed'").get().n, 5)
  await c.close()
  rmSync(dir, { recursive: true, force: true })
})
test('only registered station ACKs a snapshot, printer offline alone does not alert, heartbeat expires at 15s', async (t) => {
  const a = await fixture(t, ':memory:', false)
  const main = await a.login(),
    phone = await a.login(false)
  const beat = () => main('/heartbeat', { sound: true })
  const session = await beat()
  assert.equal(session.stationId, session.dashboard.id)
  assert.equal(session.dashboard.online, true)
  assert.equal(session.device.online, false)
  alerts(a.db)
  const post = () => a.api('/orders', a.order({ timing: fixed('2026-12-17T11:00:00Z') }))
  const inbox = []
  const tick = (n) => processOwnerMail(a.db, collect(inbox), start + n * 1000, ownerEnv)
  await post()
  await beat()
  a.at(after(5))
  await beat()
  await tick(16)
  assert.equal(inbox.length, 0)
  await post()
  await beat() // browser loses the response
  a.at(after(19))
  assert.equal((await phone('/heartbeat', { sound: true })).dashboard.online, true)
  a.at(after(20))
  const p = await phone('/heartbeat', { sound: true })
  assert.equal(p.stationId, null)
  assert.equal(p.dashboard.online, false)
  await tick(20)
  assert.equal(inbox.length, 1)
  await post()
  await beat()
  await beat()
  await tick(24)
  assert.equal(inbox.length, 2)
  await phone('/device', { expected: session.stationId, remove: true, confirm: false }, { ok: [400] })
  await phone('/device', { expected: session.stationId, remove: true, confirm: true })
  assert.equal((await beat()).dashboard.online, false)
  assert.equal((await beat()).stationId, null)
  await phone('/device', { expected: session.stationId, name: 'Mobile', confirm: true }, { ok: [409] })
})
test('owner alert retries, scheduled reminder once, no reminders after decision, close-together notices combined', async (t) => {
  const a = await fixture(t, ':memory:', false)
  alerts(a.db)
  const admin = await a.login(false)
  const post = (minutes) =>
    a.api(
      '/orders',
      a.order({ timing: { type: 'relative', minutes }, items: [item('1', 7)], total: 3430 }),
    )
  await post(60)
  await post(60)
  await post(60)
  await post(15)
  const inbox = []
  const tick = (n) => processOwnerMail(a.db, collect(inbox), start + n * 1000, ownerEnv)
  await processOwnerMail(
    a.db,
    {
      sendMail: async () => {
        throw { responseCode: 451 }
      },
    },
    start,
    ownerEnv,
  )
  await tick(59)
  assert.equal(inbox.length, 0)
  await tick(60)
  assert.equal(inbox.length, 4)
  await admin('/orders/2/accept', {})
  await admin('/orders/3/reject', {})
  await tick(1799)
  assert.equal(inbox.length, 4)
  await Promise.all([tick(1800), tick(1800)])
  assert.equal(inbox.length, 5)
  assert.match(inbox.at(-1).subject, /wartet auf Bestätigung/)
  assert.match(inbox.at(-1).text, /Bestellung #1 /)
  await tick(3600)
  assert.equal(inbox.length, 5)
  assert.equal(a.db.prepare('select count(*) n from print_jobs').get().n, 1)
})
test('production lock and owner pause block future checkouts even with valid dates', async (t) => {
  for (const flag of ['locked', 'enabled']) {
    const a = await fixture(t, ':memory:', false, { production: true, orderRelease: flag })
    if (flag === 'enabled')
      a.db.exec("UPDATE settings SET content=json_set(content,'$.schedule.paused',json('true'))")
    assert.equal((await a.api('/availability')).preordering, false)
    await a.api('/orders', a.order({ timing: fixed('2026-12-17T11:00:00Z') }), { ok: [423] })
    assert.equal(a.db.prepare('select count(*) n from sales').get().n, 0)
  }
})

import { processPickupMail } from '../backend/pickup.js'
test('pickup proposal is single-use, only a valid lunch slot, no public acceptance or printing', async (t) => {
  const a = await fixture(t, ':memory:', false, { mailAvailable: true })
  const admin = await a.login(false)
  const at = '2026-12-17T11:00:00.000Z'
  const other = '2026-12-17T12:15:00.000Z'
  const data = a.order({ timing: fixed(at), items: [item('M5', 4)], total: 3600 })
  await a.api('/orders', data)
  const cmd = '/orders/1/propose'
  await admin(cmd, { at: '2026-12-17T17:00:00.000Z', revision: null }, { ok: [409] })
  await admin(cmd, { at: other, revision: null })
  await admin('/orders/1/accept', {}, { ok: [409] })
  a.db.exec("UPDATE mail_jobs SET state='sent' WHERE event='pending'")
  const out = []
  await processPickupMail(a.db, collect(out), start, ownerEnv)
  await processPickupMail(a.db, collect(out), start, ownerEnv)
  assert.equal(out.length, 1)
  const token = out[0].text.split('#abholzeit-')[1]
  assert.equal(token.length, 64)
  assert.ok(!JSON.stringify(await admin('/orders')).includes(token))
  const path = '/pickup-offer'
  assert.deepEqual(await a.api(path, { token, choice: 'inspect' }), { at: other })
  await a.api(path, { token, choice: 'accept' }, { ok: [400] })
  const cfg = await admin('/config')
  cfg.schedule.closures.push('2026-12-17')
  const closed = await admin('/config', cfg, { method: 'PUT' })
  await a.api(path, { token, choice: 'confirmed' }, { ok: [409] })
  closed.schedule.closures = []
  await admin('/config', closed, { method: 'PUT' })
  await a.api(path, { token, choice: 'confirmed' })
  await a.api(path, { token, choice: 'confirmed' }, { ok: [404] })
  const result = await admin('/orders')
  assert.equal(result.orders[0].dueAt, other)
  assert.equal(result.orders[0].status, 'pending')
  assert.equal(result.jobs.length, 0)
  await admin('/orders/1/accept', { dueAt: at }, { ok: [409] })
  await admin('/orders/1/accept', { dueAt: other })
  assert.match((await a.claim()).html, /13:15 Uhr/)
})

test('cash record is separate from print and cancellation, refund cannot be replayed, no cancelled reminders', async (t) => {
  const a = await fixture(t, ':memory:', false)
  alerts(a.db)
  const admin = await a.login(false)
  const timing = { type: 'relative', minutes: 60 }
  await a.api('/orders', a.order({ timing }))
  await a.api('/orders', a.order({ timing, items: [item('1', 7)], total: 3430 }))
  const pay = (previous, paymentStatus, ok = true) =>
    admin('/orders/1/payment', { confirm: true, previous, paymentStatus }, { ok })
  await pay('pending', 'failed')
  await pay('failed', 'paid')
  await pay('failed', 'paid', [409])
  await admin('/orders/1/cancel', { confirm: true, previous: 'accepted' }, { ok: [409] })
  await pay('paid', 'refunded')
  await pay('paid', 'refunded', [409])
  assert.equal((await admin('/orders')).orders.find((o) => o.id === 1).status, 'accepted')
  await admin('/orders/1/cancel', { confirm: true, previous: 'accepted' })
  await admin('/orders/2/cancel', { confirm: true, previous: 'pending' })
  assert.equal(await a.claim(), null)
  const inbox = []
  await processOwnerMail(a.db, collect(inbox), start + 1800000, ownerEnv)
  assert.equal(inbox.length, 0)
  const data = await admin('/orders')
  assert.ok(data.orders.every((o) => o.status === 'cancelled'))
  assert.equal((await admin('/history')).rejected, 0)
  assert.equal(data.orders.find((o) => o.id === 1).paymentStatus, 'refunded')
})

test('day navigation uses Berlin creation dates through DST and returns only the selected day beyond 500 orders', async (t) => {
  const { db, login, deny } = await fixture(t)
  const admin = await login()
  await deny('/admin/history/days')
  await deny('/admin/history/day?date=2026-03-29')
  for (const date of ['2026-02-29', '2026-3-24', '2026-12-01&date=2026-12-02', '', 'bad']) {
    await admin('/history/day?date=' + date, undefined, { ok: [400] })
  }
  const insert = db.prepare(
    "INSERT INTO sales(created,due,status,payload,request_key,digest,response) VALUES(?,'2027-01-02T11:00:00.000Z','completed',?,?,'d','{}')",
  )
  const add = (instant) =>
    insert.run(
      instant,
      JSON.stringify({ customer, timing: fixed('2027-01-02T11:00:00.000Z') }),
      crypto.randomUUID(),
    )
  for (const stamp of [
    '03-28T22:59:59.999',
    '03-28T23:00:00.000',
    '03-29T21:59:59.999',
    '03-29T22:00:00.000',
    '10-24T22:00:00.000',
    '10-25T00:30:00.000',
    '10-25T01:30:00.000',
    '10-25T22:59:59.999',
    '10-25T23:00:00.000',
  ])
    add('2026-' + stamp + 'Z')
  for (let i = 0; i < 502; i++) add('2026-12-19T23:05:00.000Z')
  db.exec(
    "INSERT INTO print_jobs(order_id,status,created,original) VALUES(2,'printed','old',1),(3,'printed','old',1),(4,'printed','other',1)",
  )
  const { days } = await admin('/history/days')
  assert.deepEqual(
    days,
    [
      ['12-20', 502],
      ['10-26', 1],
      ['10-25', 4],
      ['03-30', 1],
      ['03-29', 2],
      ['03-28', 1],
    ].map(([date, count]) => ({ date: '2026-' + date, count })),
  )
  const read = (date) => admin('/history/day?date=2026-' + date)
  assert.ok(!(await admin('/orders')).orders.some((o) => o.id === 2))
  const spring = await read('03-29')
  assert.deepEqual(
    spring.orders.map((o) => o.id),
    [3, 2],
  )
  assert.deepEqual(
    spring.jobs.map((j) => j.orderId),
    [3, 2],
  )
  assert.deepEqual(
    (await read('10-25')).orders.map((o) => o.id),
    [8, 7, 6, 5],
  )
  assert.equal((await read('12-20')).orders.length, 502)
  assert.deepEqual(await read('03-25'), { orders: [], jobs: [] })
})

test('retire a single closed order only after consent and queue completion, without replay or changing neighbours', async (t) => {
  const { db, login, deny, api, order, claim, result } = await fixture(t)
  const admin = await login()
  const original = order()
  await api('/orders', original)
  for (const next of [
    order({ items: [item('1', 7)], total: 3430 }),
    order(),
    order({ timing: fixed('2026-12-17T11:30:00.000Z') }),
    order(),
  ])
    await api('/orders', next)
  const url = '/history/order/'
  const remove = (id, body, ok = true) => admin(url + id + '/delete', body, { ok })
  const request = async (id) => ({ ...(await admin(url + id)), confirm: true, permitted: true })
  const job = await claim()
  await admin('/orders/1/complete', {})
  await admin('/orders/2/reject', {})
  await admin('/orders/5/cancel', { confirm: true, previous: 'accepted' })
  await deny('/admin' + url + '2')
  await deny('/admin' + url + '2/delete', await request(2))
  for (const key of ['0', '2a', '-1', '1e0', '1.0', '987654'])
    await admin(url + key, undefined, { ok: [404] })
  for (const id of [1, 3, 4]) {
    await admin(url + id, undefined, { ok: [409] })
    await remove(id, { ...(await request(2)), id }, [409])
  }
  await result(job.id, 'printed')
  const preview = await request(1)
  await remove(1, { ...preview, permitted: false }, [400])
  await remove(1, { ...preview, confirm: false }, [400])
  await remove(2, { ...preview, id: 2 }, [409])
  await remove(1, { ...preview, id: 2 }, [409])
  await admin('/history/clear', preview, { ok: [409] })
  await admin('/orders/1/payment', { confirm: true, previous: 'pending', paymentStatus: 'paid' })
  await remove(1, preview, [409])
  db.exec("INSERT INTO owner_mail(order_id,event,state,created) VALUES(1,'new','sending',1)")
  await admin(url + 1, undefined, { ok: [409] })
  db.exec("UPDATE owner_mail SET state='sent' WHERE order_id=1")
  const final = await request(1)
  const state = () =>
    JSON.stringify(
      ['sales', 'print_jobs', 'mail_jobs', 'owner_mail', 'pickup_offers'].map((table) =>
        db
          .prepare(
            'SELECT * FROM ' + table + ' WHERE ' + (table === 'sales' ? 'id' : 'order_id') + '!=1',
          )
          .all(),
      ),
    )
  const untouched = state()
  assert.deepEqual(await remove(1, final), { count: 1 })
  assert.equal(state(), untouched)
  await remove(1, final, [404])
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sales WHERE id=1').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM owner_mail WHERE order_id=1').get().n, 0)
  assert.equal((await admin('/history/days')).days[0].count, 4)
  await result(job.id, 'printed')
  await api('/orders', original, { ok: [409] })
  await admin('/orders/1/reprint', {}, { ok: [404] })
  assert.equal((await admin('/history')).rejected, 1)
  await remove(5, await request(5))
  await remove(2, await request(2))
  assert.deepEqual((await admin('/orders')).orders.map((o) => o.id).sort(), [3, 4])
  assert.equal((await admin('/orders')).historyVersion, 3)
})

test('delivery · stale basket rejected, manual acceptance after cutoff, one confirmation and print per order', async (t) => {
  const { db, order, api, at, connect, claim, result } = await fixture(t, ':memory:', false, {
    mailAvailable: true,
  })
  const { processMail } = await import('../backend/email.js')
  const mail = []
  const flush = () =>
    processMail(db, {
      async sendMail(m) {
        mail.push(m)
        return { accepted: ['test@example.invalid'] }
      },
    })
  at('2026-12-16T13:00:58Z')
  const admin = await connect()
  const cfg = await admin('/config')
  cfg.site.restaurant.phone = '+49 (40) 123-456'
  const { version } = await admin('/config', cfg, { method: 'PUT' })
  const cart = (q) =>
    order({ mode: 'delivery', version, customer: delivery, items: [item('1', q)], total: 550 * q })
  const now = cart(3),
    later = cart(3)
  assert.equal((await api('/orders', now)).status, 'accepted')
  assert.equal((await api('/orders', cart(6))).status, 'pending')
  await flush()
  assert.equal(mail.length, 2)
  assert.doesNotMatch(mail[1].html, /Hinweis zur Lieferzeit|30–45 Minuten/)
  at('2026-12-16T13:01:00Z')
  assert.match((await api('/orders', later, { ok: [400] })).error, /Bestellannahme/)
  assert.equal((await api('/orders', now)).status, 'accepted')
  await admin('/orders/2/accept', {})
  await flush()
  await flush()
  assert.equal(mail.length, 3)
  for (const m of [mail[0], mail[2]]) {
    assert.match(m.text, /Hinweis zur Lieferzeit/)
    assert.match(m.html, /<strong>30–45 Minuten<\/strong>/)
    assert.match(m.html, /href="tel:\+4940123456"/)
  }
  for (const id of [1, 2]) {
    const job = await claim()
    assert.equal(job.id, id)
    assert.match(job.html, /LIEFERUNG/)
    assert.match(job.html, /padding:5mm .25mm 5mm/)
    await result(job.id, 'printed')
  }
  assert.equal(await claim(), null)
  assert.equal(db.prepare('SELECT count(*) n FROM sales').get().n, 2)
})

test('delivery · Admin changes, invalid shifts, special hours, restart and offline preorders', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'cutoff-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'shop.sqlite')
  const a = await fixture(t, file)
  const admin = await a.login()
  const cfg = await admin('/config')
  const before = structuredClone(cfg.schedule.delivery)
  assert.deepEqual(cfg.schedule.deliveryCutoffs, ['', ...Array(6).fill('14:00,20:30')])
  cfg.schedule.deliveryCutoffs[2] = '14:00'
  await admin('/config', cfg, { method: 'PUT', ok: [400] })
  cfg.schedule.deliveryCutoffs[2] = '14:00,18:05'
  cfg.schedule.special.push({
    date: '2026-12-17',
    opening: '',
    delivery: '12:00-14:00',
    lunch: '',
    deliveryCutoffs: '14:30',
  })
  await admin('/config', cfg, { method: 'PUT', ok: [400] })
  cfg.schedule.special[0].deliveryCutoffs = '13:00'
  const { version } = await admin('/config', cfg, { method: 'PUT' })
  const cart = a.order({
    mode: 'delivery',
    version,
    customer: delivery,
    items: [item('1', 3)],
    total: 1650,
  })
  assert.match((await a.api('/orders', cart, { ok: [400] })).error, /Bestellannahme/)
  await a.close()
  const b = await fixture(t, file, false, { mailAvailable: true })
  assert.deepEqual(b.shop.schedule.delivery, before)
  assert.equal(b.shop.schedule.deliveryCutoffs[2], '14:00,18:05')
  assert.deepEqual(b.shop.schedule.special, cfg.schedule.special)
  b.at('2026-12-16T22:00:00Z')
  await b.api('/orders', cart, { ok: [423] })
  assert.equal(
    (await b.api('/orders', { ...cart, timing: fixed('2026-12-17T12:30:00Z') })).status,
    'accepted',
  )
  assert.equal(b.db.prepare('select count(*) n from owner_mail').get().n, 1)
  await b.close()
})

test('Bon · V4 defaults preserve 80/0/4, four margins persist across restart and older Dashboard saves', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'bon-margins-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'shop.sqlite')
  const a = await fixture(t, file, false)
  a.db.exec(`UPDATE settings SET content=json_remove(json_set(content,
    '$.printer.left',0,'$.printer.right',4,'$.printer.size',12,
    '$.printer.name','EPSON TM-m30III Receipt','$.printer.compact',json('true')),
    '$.printer.top','$.printer.bottom')`)
  const before = a.db.prepare('select content from settings').get().content
  const admin = await a.login()
  let cfg = await admin('/config')
  assert.deepEqual(cfg.printer, { ...JSON.parse(before).printer, top: 5, bottom: 5 })
  assert.equal(a.db.prepare('select content from settings').get().content, before)
  for (const key of ['left', 'right', 'top', 'bottom']) {
    for (const bad of [-0.1, 30.1, null, '5']) {
      const edit = structuredClone(cfg)
      edit.printer[key] = bad
      await admin('/config', edit, { method: 'PUT', ok: [400] })
    }
  }
  const badWidth = structuredClone(cfg)
  Object.assign(badWidth.printer, { left: 30, right: 30 })
  assert.match((await admin('/config', badWidth, { method: 'PUT', ok: [400] })).error, /32 mm/)
  for (const [left, right, top, bottom] of [
    [30, 0, 30, 0],
    [0, 30, 0, 30],
    [0, 4, 0, 7.5],
  ]) {
    Object.assign(cfg.printer, { left, right, top, bottom })
    const saved = await admin('/config', cfg, { method: 'PUT' })
    assert.deepEqual(saved.printer, cfg.printer)
    cfg = saved
  }
  const profile = structuredClone(cfg.printer)
  delete cfg.printer.top
  delete cfg.printer.bottom
  await admin('/config', cfg, { method: 'PUT' })
  assert.deepEqual(
    JSON.parse(a.db.prepare('select content from settings').get().content).printer,
    profile,
  )
  await a.close()
  const b = await fixture(t, file, false)
  const login = await b.login()
  const reopened = await login('/config')
  assert.deepEqual(reopened.printer, profile)
  assert.deepEqual(reopened.schedule, cfg.schedule)
  await b.close()
})

test('Bon · test, automatic print and explicit reprint use the saved margins once, including zero', async (t) => {
  const { order, login, api, claim, result, pulse } = await fixture(t)
  const admin = await login()
  let cfg = await admin('/config')
  Object.assign(cfg.printer, {
    width: 80,
    left: 0,
    right: 4,
    top: 2.5,
    bottom: 13,
    size: 12,
    compact: true,
  })
  cfg = await admin('/config', cfg, { method: 'PUT' })
  await pulse()
  await admin('/testprint', {})
  const cart = order({ version: cfg.version })
  assert.equal((await api('/orders', cart)).status, 'accepted')
  for (const id of [1, 2]) {
    const job = await claim()
    assert.equal(job.id, id)
    assert.deepEqual(job.printer, cfg.printer)
    assert.match(job.html, /width:76mm;margin:0 0 0 0mm/)
    assert.equal(job.html.split('padding:2.5mm .25mm 13mm').length, 2)
    assert.match(job.html, /@page\{margin:0\}/)
    await result(id, 'printed')
  }
  Object.assign(cfg.printer, { top: 30, bottom: 0 })
  cfg = await admin('/config', cfg, { method: 'PUT' })
  await admin('/orders/1/reprint', { jobId: 2 })
  const reprint = await claim()
  assert.equal(reprint.id, 3)
  assert.match(reprint.html, /padding:30mm .25mm 0mm/)
  assert.deepEqual(reprint.printer, cfg.printer)
  await result(reprint.id, 'printed')
  assert.equal(await claim(), null)
})
