import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { createTransport } from 'nodemailer'
import { processMail } from '../backend/email.js'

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
    return result.lastInsertRowid
  }
  const get = (id) => db.prepare('SELECT * FROM sales WHERE id=?').get(id)
  return { db, insert, get }
}

test('German mail uses original response and omits times, IDs and private notes', async (t) => {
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
    assert.doesNotMatch(
      subject + text,
      /9374816|XX015|2026|20:07|19:07|Tracking|Privater|nicht veröffentlichen/i,
    )
    assert.match(text, /Testgericht \(Erdnusssoße\)/)
  }
  assert.match(messages[0].text, /angenommen/)
  assert.match(messages[0].text, /Gesamtbetrag 22,30\s€/)
  assert.match(messages[0].text, /Barzahlung bei Lieferung/)
  assert.match(messages[1].subject, /Bestellanfrage eingegangen/)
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
      if (calls === 2) return { accepted: [], rejected: ['gast@example.invalid'] }
      throw new Error('Rejected message for gast@example.invalid')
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
  db.prepare("UPDATE sales SET mail='off' WHERE id=?").run(disabled)
  let sends = 0
  const mock = {
    async sendMail() {
      sends++
      if (sends === 1) throw new Error('offline')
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

test('expired reservations recover after interruption without bypassing the attempt limit', async (t) => {
  const { db, insert, get } = fixture(t)
  const retryable = insert()
  const exhausted = insert()
  db.prepare('UPDATE sales SET retry_after=?,mail_attempts=2').run(now + 1000)
  db.prepare('UPDATE sales SET mail_attempts=3 WHERE id=?').run(exhausted)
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
  assert.equal(get(id).mail, 'queued')
  assert.equal(get(id).mail_attempts, 1)
})
