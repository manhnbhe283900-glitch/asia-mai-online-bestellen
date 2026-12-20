import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { createTransport } from 'nodemailer'
import { enqueueMail, processMail } from '../backend/email.js'

const now = Date.parse('2026-12-16T17:07:00Z')
const schema = readFileSync(new URL('../migrations/001.sql', import.meta.url), 'utf8')

test('only a complete SMTP configuration enables the worker, without opening a connection', () => {
  const uri = new URL('../backend/email.js', import.meta.url).href
  const check = (env) =>
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { smtpConfigured } from ${JSON.stringify(uri)}; console.log(smtpConfigured)`,
      ],
      { env, encoding: 'utf8' },
    ).trim()
  const valid = {
    SMTP_HOST: 'mail.example.invalid',
    SMTP_PORT: '587',
    SMTP_USER: 'test',
    SMTP_PASSWORD: crypto.randomUUID(),
    SMTP_FROM: 'test@example.invalid',
  }
  assert.equal(check({}), 'false')
  assert.equal(check(valid), 'true')
  assert.equal(check({ ...valid, SMTP_PORT: '465' }), 'true')
  assert.equal(check({ ...valid, SMTP_PORT: '65536' }), 'false')
  assert.equal(check({ ...valid, SMTP_PASSWORD: '' }), 'false')
  assert.equal(check({ ...valid, SMTP_FROM: 'one@example.invalid, two@example.invalid' }), 'false')
})

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(schema)
  db.exec(readFileSync('migrations/003.sql', 'utf8'))
  db.prepare('INSERT INTO settings VALUES (1,1,?)').run(JSON.stringify({ mailEnabled: true }))
  const customer = {
    email: 'gast@example.invalid',
    name: 'Privater Name',
    phone: 'nicht veröffentlichen',
  }
  function insert(status = 'accepted', mode = 'delivery', email = customer.email) {
    const total = status === 'accepted' ? 2230 : 4460
    const order = {
      id: 9374816,
      mode,
      customer: { ...customer, email },
      total,
      dueAt: '2026-12-16T19:07:00.000Z',
      items: [
        {
          id: 'XX015',
          quantity: status === 'accepted' ? 1 : 2,
          name: 'Testgericht',
          options: ['Erdnusssoße'],
          note: 'Privater Hinweis',
          total,
        },
      ],
    }
    const result = db
      .prepare(
        `INSERT INTO sales
      (created,due,status,payload,request_key,digest,response,mail)
      VALUES(?,?,?,?,?,?,?,'queued')`,
      )
      .run(
        new Date(now).toISOString(),
        order.dueAt,
        status,
        JSON.stringify(order),
        crypto.randomUUID(),
        'digest',
        JSON.stringify({ status, total }),
      )
    enqueueMail(db, result.lastInsertRowid, status)
    return result.lastInsertRowid
  }
  const get = (id) => db.prepare('SELECT * FROM sales WHERE id=?').get(id)
  return { db, insert, get }
}

test('German mail uses original response and includes item notes and omits Sofort times, IDs and private phone', async (t) => {
  const { db, insert, get } = fixture(t)
  const accepted = insert()
  const pending = insert('pending', 'pickup')
  db.prepare("UPDATE sales SET status='accepted' WHERE id=?").run(pending)
  const messages = []
  const sink = createTransport({ streamTransport: true, buffer: true })
  const mock = {
    async sendMail(message) {
      messages.push(message)
      const rendered = await sink.sendMail(message)
      assert.match(rendered.message.toString(), /To: gast@example.invalid/)
      return { accepted: ['gast@example.invalid'] }
    },
  }
  await processMail(db, mock, now)
  await processMail(db, mock, now + 600_000)
  assert.equal(messages.length, 2)
  for (const { subject, text } of messages) {
    assert.doesNotMatch(subject + text, /9374816|XX015|2026|20:07|19:07|Tracking|nicht veröffentlichen/i)
    assert.match(text, /Privater Hinweis/)
    assert.match(text, /Testgericht \(Erdnusssoße\)/)
  }
  assert.match(messages[0].text, /angenommen/)
  assert.match(messages[0].text, /Gesamtbetrag 22,30\s€/)
  assert.match(messages[0].text, /Barzahlung bei Lieferung/)
  assert.match(messages[1].subject, /Ihre Bestellung ist eingegangen – ASIA MAI/)
  assert.doesNotMatch(messages[1].text, /angenommen/)
  assert.match(messages[1].text, /nur den Eingang/)
  assert.match(messages[1].text, /2 × Testgericht/)
  assert.match(messages[1].text, /Bezahlung bei Abholung/)
  for (const id of [accepted, pending]) {
    assert.equal(get(id).mail, 'sent')
    assert.equal(get(id).mail_attempts, 1)
  }
})

test('temporary failures use backoff, permanent failure preserves exactly one sale and its print job', async (t) => {
  const { db, insert, get } = fixture(t)
  const id = insert()
  db.prepare("INSERT INTO print_jobs(order_id,status,created,original) VALUES (?,'queued',?,1)").run(
    id,
    new Date(now).toISOString(),
  )
  const original = get(id)
  let calls = 0
  const mock = {
    async sendMail() {
      calls++
      throw Object.assign(new Error('Rejected message for gast@example.invalid'), { responseCode: 421 })
    },
  }
  await processMail(db, mock, now)
  assert.equal(get(id).retry_after, now + 60_000)
  await processMail(db, mock, now + 59_999)
  assert.equal(calls, 1)
  await processMail(db, mock, now + 60_000)
  assert.equal(get(id).retry_after, now + 360_000)
  await processMail(db, mock, now + 360_000)
  await processMail(db, mock, now + 86_400_000)
  assert.equal(calls, 3)
  assert.deepEqual(get(id), Object.assign(original, { mail: 'failed', mail_attempts: 3 }))
  assert.equal(db.prepare('SELECT count(*) AS n FROM sales').get().n, 1)
  assert.equal(db.prepare('SELECT status FROM print_jobs WHERE order_id=?').get(id).status, 'queued')
})

test('a failed attempt cannot block later orders, recoveries are final and the dashboard can pause the worker', async (t) => {
  const { db, insert, get } = fixture(t)
  const first = insert()
  const second = insert()
  const disabled = insert()
  db.prepare('DELETE FROM mail_jobs WHERE order_id=?').run(disabled)
  db.prepare("UPDATE sales SET mail='off' WHERE id=?").run(disabled)
  let sends = 0
  const mock = {
    async sendMail() {
      sends++
      if (sends === 1) throw Object.assign(new Error('offline'), { code: 'ECONNREFUSED' })
      return { accepted: ['gast@example.invalid'] }
    },
  }
  db.prepare('UPDATE settings SET content=?').run(JSON.stringify({ mailEnabled: false }))
  await processMail(db, mock, now)
  assert.equal(sends, 0)
  db.prepare('UPDATE settings SET content=?').run(JSON.stringify({ mailEnabled: true }))
  await processMail(db, mock, now)
  assert.equal(get(first).mail, 'queued')
  assert.equal(get(second).mail, 'sent')
  await processMail(db, mock, now + 60_000)
  assert.equal(get(first).mail, 'sent')
  assert.equal(get(first).mail_attempts, 2)
  assert.equal(get(disabled).mail_attempts, 0)
  assert.equal(sends, 3)
})

test('concurrent ticks cannot send the same message or hold a write lock while awaiting SMTP', async (t) => {
  const { db, insert, get } = fixture(t)
  const id = insert()
  const signal = Promise.withResolvers()
  let calls = 0
  const mock = {
    sendMail() {
      calls++
      return signal.promise
    },
  }
  const running = processMail(db, mock, now)
  assert.equal(db.isTransaction, false)
  assert.equal(get(id).mail_attempts, 1)
  await processMail(db, mock, now + 30 * 60_000)
  assert.equal(calls, 1)
  signal.resolve({ accepted: ['gast@example.invalid'] })
  await running
  assert.equal(get(id).mail, 'sent')
})

test('safe transient retries respect retry time and attempt limit', async (t) => {
  const { db, insert, get } = fixture(t)
  const retryable = insert()
  const exhausted = insert()
  db.prepare('UPDATE mail_jobs SET retry_after=?,attempts=2').run(now + 1000)
  db.prepare("UPDATE mail_jobs SET attempts=3,state='failed' WHERE order_id=?").run(exhausted)
  db.prepare("UPDATE sales SET mail='failed' WHERE id=?").run(exhausted)
  let calls = 0
  const mock = {
    async sendMail() {
      calls++
      return { accepted: ['gast@example.invalid'] }
    },
  }
  await processMail(db, mock, now)
  assert.equal(calls, 0)
  await processMail(db, mock, now + 1000)
  assert.equal(calls, 1)
  assert.equal(get(retryable).mail, 'sent')
  assert.equal(get(exhausted).mail, 'failed')
})

test('a malformed recipient cannot add recipients or headers', async (t) => {
  const { db, insert, get } = fixture(t)
  const id = insert('pending', 'delivery', 'gast@example.invalid\r\nBcc: other@example.invalid')
  let calls = 0
  await processMail(
    db,
    {
      async sendMail() {
        calls++
      },
    },
    now,
  )
  assert.equal(calls, 0)
  assert.equal(get(id).mail, 'failed')
  assert.equal(get(id).mail_attempts, 1)
})

test('all four German confirmations, logo, recipient, contact, note, escaping, no Sofort promises', async (t) => {
  const { db, insert } = fixture(t)
  db.prepare('UPDATE settings SET content=?').run(
    JSON.stringify({
      mailEnabled: true,
      site: { restaurant: { address: 'Glüsinger Str. 22b · 21217 Seevetal', phone: '040 1234' } },
    }),
  )
  const messages = []
  for (const mode of ['pickup', 'delivery'])
    for (const scheduled of [false, true]) {
      const id = insert('accepted', mode)
      const row = JSON.parse(db.prepare('SELECT payload FROM sales WHERE id=?').get(id).payload)
      row.timing = { type: scheduled ? 'fixed' : 'now' }
      Object.assign(row.customer, {
        name: '<b>Gast</b>',
        street: 'Testweg',
        house: '1',
        zip: '21217',
        area: 'Seevetal',
      })
      db.prepare('UPDATE sales SET due=?,payload=? WHERE id=?').run(
        '2026-12-17T17:00:00Z',
        JSON.stringify(row),
        id,
      )
    }
  await processMail(db, {
    async sendMail(m) {
      messages.push(m)
      return { accepted: ['gast@example.invalid'] }
    },
  })
  assert.equal(messages.length, 4)
  for (const [i, m] of messages.entries()) {
    assert.equal(m.from.name, 'ASIA MAI')
    assert.equal(m.replyTo, m.from.address)
    assert.equal(m.attachments[0].cid, 'asia-mai-logo')
    assert.match(m.html, /cid:asia-mai-logo/)
    assert.match(m.html, /&lt;b&gt;Gast&lt;\/b&gt;/)
    assert.match(m.text, /040 1234/)
    assert.match(m.text, i < 2 ? /Glüsinger Str. 22b/ : /Testweg 1/)
    if (i % 2) {
      assert.match(m.text, /17\.12\.26, 18:00 Uhr/)
      assert.doesNotMatch(m.text, /Unsere Küche|schnellstmöglich/)
    } else {
      assert.match(m.text, /schnellstmöglich/)
      assert.doesNotMatch(m.text, /Uhr|17\.12/)
    }
  }
})
test('disconnect after DATA never replays automatically', async (t) => {
  const { db, insert, get } = fixture(t)
  const id = insert()
  let calls = 0
  const smtp = {
    async sendMail() {
      calls++
      throw Object.assign(new Error('disconnect'), { code: 'ESOCKET', command: 'DATA' })
    },
  }
  await processMail(db, smtp, now)
  await processMail(db, smtp, now + 86400000)
  assert.equal(get(id).mail, 'unknown')
  assert.equal(calls, 1)
})

test('delivery notice · accepted only, fixed and relative appointments, German HTML and phone link', async (t) => {
  const { db, insert } = fixture(t)
  db.prepare('UPDATE settings SET content=?').run(
    JSON.stringify({ mailEnabled: true, site: { restaurant: { phone: '040 / 555-11' } } }),
  )
  const sent = []
  for (const [event, mode, type] of [
    ['accepted', 'delivery', 'now'],
    ['accepted', 'delivery', 'fixed'],
    ['accepted', 'delivery', 'relative'],
    ['pending', 'delivery', 'now'],
    ['rejected', 'delivery', 'now'],
    ['accepted', 'pickup', 'now'],
    ['accepted', 'pickup', 'fixed'],
  ]) {
    const id = insert(event, mode)
    db.prepare("UPDATE sales SET payload=json_set(payload,'$.timing',json(?)) WHERE id=?").run(
      JSON.stringify({ type }),
      id,
    )
  }
  const transport = {
    async sendMail(m) {
      sent.push(m)
      return { accepted: ['gast@example.invalid'] }
    },
  }
  await processMail(db, transport, now)
  await processMail(db, transport, now + 600000)
  assert.equal(sent.length, 7)
  assert.equal(new Set(sent.map((m) => m.messageId)).size, 7)
  for (const [i, m] of sent.entries()) {
    if (i > 2) {
      assert.doesNotMatch(
        m.text + m.html,
        /Hinweis zu Ihrer Vorbestellung|Hinweis zur Lieferzeit|tel:|30–45 Minuten/,
      )
      continue
    }
    assert.match(m.html, /href="tel:04055511"[^>]*><strong>040 \/ 555-11<\/strong>/)
    assert.match(
      m.text,
      /Bei Fragen zu Ihrer Bestellung kontaktieren Sie uns bitte telefonisch unter:\n\n040 \/ 555-11/,
    )
    if (i === 0) {
      assert.match(m.html, /<strong>30–45 Minuten<\/strong>/)
      assert.match(
        m.text,
        /Bitte beachten Sie, dass die Lieferung ab Bestätigung Ihrer Bestellung etwa 30–45 Minuten dauern kann\./,
      )
      assert.match(m.text, /Wir bitten Sie um etwas Geduld und bedanken uns für Ihr Verständnis\./)
    } else {
      assert.doesNotMatch(m.text + m.html, /30–45|Hinweis zur Lieferzeit|Geduld/)
      assert.match(
        m.text,
        /Hinweis zu Ihrer Vorbestellung\n\nDie Lieferung Ihrer Bestellung erfolgt zum vereinbarten Liefertermin\./,
      )
      assert.match(m.html, /20:07 Uhr/)
    }
  }
})
