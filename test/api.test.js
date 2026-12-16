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
async function fixture(t, file = ':memory:') {
  const db = open(file)
  let clock = '2026-12-16T17:07:00.000Z'
  const app = createApp({ db, adminHash, printToken, now: () => new Date(clock), limits: false })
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
      body: JSON.stringify(data),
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
  async function login() {
    const { headers } = await request('/admin/login', { password })
    const session = headers.get('set-cookie')
    assert.match(session, /HttpOnly/i)
    assert.match(session, /SameSite=/i)
    const cookie = session.split(';')[0]
    return (path, body, options = {}) =>
      api('/admin' + path, body, { ...options, headers: { cookie, ...options.headers } })
  }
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
  const { order, deny, api, at, login } = await fixture(t)
  const lunch = order({ items: [item('M5')], total: 900 })
  await deny('/orders', lunch)
  await deny('/orders', { ...lunch, timing: fixed('2026-12-17T14:00:00.000Z') })
  await deny('/orders', { ...lunch, timing: fixed('2026-12-20T11:30:00.000Z') })
  at('2026-12-16T20:01:00Z')
  await deny('/orders', order())
  const tomorrow = { ...lunch, timing: fixed('2026-12-17T11:30:00.000Z') }
  assert.deepEqual(await api('/orders', tomorrow), { status: 'accepted', total: 900 })
  at('2026-12-17T12:05:00Z')
  assert.equal((await api('/orders', order({ items: [item('M5')], total: 900 }))).status, 'accepted')
  at('2026-12-17T13:20:00Z')
  await deny(
    '/orders',
    order({ items: [item('M5')], total: 900, timing: { type: 'relative', minutes: 15 } }),
  )
  at('2026-12-17T14:00:00Z')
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
    await admin(reprint, {})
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

test('retention is measured from the service date and removes linked jobs', async (t) => {
  const { db, order, api } = await fixture(t)
  await api('/orders', order())
  await api('/orders', order({ timing: fixed('2026-12-17T11:30:00.000Z') }))
  const count = (table) => db.prepare('SELECT count(*) n FROM ' + table).get().n
  assert.equal(count('sales'), 2)
  maintain(db, 30, Date.parse('2027-01-16T08:30:00.000Z'))
  assert.equal(count('sales'), 1)
  assert.equal(count('print_jobs'), 1)
  assert.equal(db.prepare('SELECT id FROM sales').get().id, 2)
  maintain(db, 30, Date.parse('2027-01-17T08:30:00.000Z'))
  assert.equal(count('sales'), 0)
  assert.equal(count('print_jobs'), 0)
  assert.equal(count('settings'), 1)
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
