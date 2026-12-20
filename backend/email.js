import { transaction } from './db.js'
import { readFileSync } from 'node:fs'
import { createTransport } from 'nodemailer'
import { z } from 'zod'

const address = z.email().max(254)
const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env
const port = Number(SMTP_PORT)

export const smtpConfigured = Boolean(
  SMTP_HOST?.trim() &&
  SMTP_USER?.trim() &&
  SMTP_PASSWORD &&
  /^\d{1,5}$/.test(SMTP_PORT) &&
  port > 0 &&
  port <= 65535 &&
  address.safeParse(SMTP_FROM).success,
)

export const smtp =
  smtpConfigured &&
  createTransport({
    host: SMTP_HOST.trim(),
    port,
    secure: port === 465,
    requireTLS: true,
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const price = (cents) => euros.format(cents / 100)
const line = (value) => String(value).replace(/[\r\n]/g, ' ')

const berlin = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'short',
  timeStyle: 'short',
})
const titles = {
  pending: 'Ihre Bestellung ist eingegangen – ASIA MAI',
  accepted: 'Ihre Bestellung wurde bestätigt – ASIA MAI',
  rejected: 'Ihre Bestellung konnte leider nicht angenommen werden – ASIA MAI',
}
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => entities[c])
function deliveryNotice(scheduled, phone) {
  const title = scheduled ? 'Hinweis zu Ihrer Vorbestellung' : 'Hinweis zur Lieferzeit'
  const duration = '30–45 Minuten'
  const info = scheduled
    ? 'Die Lieferung Ihrer Bestellung erfolgt zum vereinbarten Liefertermin.'
    : `Bitte beachten Sie, dass die Lieferung ab Bestätigung Ihrer Bestellung etwa ${duration} dauern kann.`
  const patience = scheduled
    ? ''
    : 'Wir bitten Sie um etwas Geduld und bedanken uns für Ihr Verständnis.'
  const number = line(phone || '').trim()
  const tel = (number.startsWith('+') ? '+' : '') + number.replace(/\D/g, '')
  const contact = number
    ? 'Bei Fragen zu Ihrer Bestellung kontaktieren Sie uns bitte telefonisch unter:'
    : ''
  const link = /^\+?\d+$/.test(tel)
    ? `<a href="tel:${tel}" style="color:#a82025"><strong>${escape(number)}</strong></a>`
    : escape(number)
  return {
    text: [title, info, patience, contact, number].filter(Boolean).join('\n\n'),
    html: `<div style="background:#fff5e7;padding:16px;margin:16px 0;border-radius:12px">
<h2 style="margin:0 0 8px;font-size:18px;line-height:1.3">${title}</h2>
<p style="margin:0">${info.replace(duration, '<strong>' + duration + '</strong>')}</p>
${patience ? '<p style="margin:10px 0 0">' + patience + '</p>' : ''}
${contact ? '<p style="margin:10px 0 0">' + contact + '<br>' + link + '</p>' : ''}</div>`,
  }
}

function message(row, restaurant) {
  const { customer, mode, items, total, timing } = JSON.parse(row.payload)
  const delivery = mode === 'delivery',
    scheduled = timing && timing.type !== 'now'
  const accepted = row.event === 'accepted',
    rejected = row.event === 'rejected'
  const notice = delivery && accepted ? deliveryNotice(scheduled, restaurant.phone) : null
  const title = titles[row.event]
  const intro = [
    'Hallo ' + line(customer.name) + ',',
    'vielen Dank für Ihre Bestellung bei ASIA MAI' + (rejected ? '.' : '!'),
    ...(rejected
      ? [
          'Leider können wir Ihre Bestellung nicht annehmen. Wir bitten um Entschuldigung und Ihr Verständnis.',
          'Bei Fragen können Sie uns gerne telefonisch kontaktieren.',
        ]
      : !accepted
        ? [
            'Wir haben Ihre Bestellung erhalten und prüfen diese derzeit.',
            'Diese Nachricht bestätigt nur den Eingang. Bitte warten Sie auf unsere endgültige Bestätigung per E-Mail.',
          ]
        : [
            'Wir haben Ihre Bestellung angenommen.' +
              (scheduled ? '' : ' Unsere Küche bereitet Ihre Bestellung frisch für Sie zu.'),
            scheduled
              ? delivery
                ? 'Ihre Bestellung wird zum gewünschten Lieferzeitpunkt für Sie zubereitet und geliefert.'
                : 'Ihre Bestellung wird zum gewünschten Abholzeitpunkt für Sie vorbereitet.'
              : delivery
                ? 'Ihre Bestellung wird schnellstmöglich für Sie zubereitet und an die angegebene Adresse geliefert.'
                : 'Ihre Bestellung wird schnellstmöglich für Sie zubereitet und steht anschließend zur Abholung bereit.',
          ]),
  ]
  const detail = rejected
    ? []
    : [
        (delivery ? 'Lieferung' : 'Abholung') +
          ' · ' +
          (scheduled ? berlin.format(new Date(row.due)) + ' Uhr' : 'Sofort'),
        delivery
          ? [customer.street, customer.house, customer.zip, customer.area].filter(Boolean).join(' ')
          : restaurant.address,
        delivery ? 'Barzahlung bei Lieferung' : 'Bezahlung bei Abholung',
      ].filter(Boolean)
  const lines = rejected
    ? []
    : items.map((item) => ({
        label:
          item.quantity +
          ' × ' +
          line(item.name) +
          (item.options?.length ? ' (' + item.options.map(line).join(', ') + ')' : ''),
        note: item.note ? 'Hinweis: ' + line(item.note) : '',
        amount: price(item.total),
      }))
  const bottom = [
    accepted ? 'Vielen Dank für Ihr Vertrauen und guten Appetit!' : '',
    'Ihr ASIA MAI Team',
    !notice && restaurant.phone ? 'Tel. ' + restaurant.phone : '',
  ].filter(Boolean)
  const text = [
    ...intro,
    '',
    ...detail,
    '',
    ...lines.flatMap((i) => [i.label + ' – ' + i.amount, ...(i.note ? [i.note] : [])]),
    rejected ? '' : 'Gesamtbetrag ' + price(total),
    '',
    ...(notice ? [notice.text, ''] : []),
    ...bottom,
  ].join('\n')
  const paragraphs = (values) =>
    values.map((v) => '<p style="margin:0 0 12px">' + escape(v) + '</p>').join('')
  const html = `<!DOCTYPE html><html lang="de"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#fcfaf5;color:#23372b;font:16px/1.5 Arial,sans-serif">
<div style="max-width:560px;margin:12px auto;padding:20px;background:white;border-radius:16px;word-break:break-word;overflow-wrap:anywhere">
<img width="66" height="66" src="cid:asia-mai-logo" alt="ASIA MAI">
<h1 style="font-size:22px;line-height:1.25;color:#a82025">${escape(title.split(' – ')[0])}</h1>
${paragraphs(intro)}
${
  rejected
    ? ''
    : `<div style="background:#f5f6ef;border-radius:12px;padding:14px">${paragraphs(detail)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lines.map((i) => `<tr><td style="padding:12px 4px 12px 0;border-bottom:1px solid #edece7">${escape(i.label)}${i.note ? '<br><small>' + escape(i.note) + '</small>' : ''}</td><td valign="top" align="right" style="padding:12px 0;border-bottom:1px solid #edece7;white-space:nowrap">${i.amount}</td></tr>`).join('')}</table>
<p style="text-align:right;font-size:18px"><b>Gesamtbetrag ${price(total)}</b></p>`
}
${notice?.html || ''}${paragraphs(bottom)}</div></body></html>`
  const sender = smtpConfigured ? SMTP_FROM : 'noreply@example.invalid'
  return {
    from: { name: 'ASIA MAI', address: sender },
    replyTo: sender,
    to: { address: address.parse(customer.email) },
    subject: title,
    text,
    html,
    messageId: '<' + row.message_key + '@' + sender.split('@')[1] + '>',
    attachments: [
      { filename: 'asia-mai.png', cid: 'asia-mai-logo', content: logo, contentType: 'image/png' },
    ],
    disableFileAccess: true,
    disableUrlAccess: true,
  }
}
const logo = readFileSync(new URL('../public/dashboard-192.png', import.meta.url))
const busy = new WeakSet()
const delays = [60_000, 300_000]
export function enqueueMail(db, id, event) {
  if (event !== 'pending')
    db.prepare(
      `UPDATE mail_jobs SET state='failed',error='superseded'
    WHERE order_id=? AND event='pending' AND state='queued' AND attempts>0`,
    ).run(id)
  db.prepare("INSERT INTO mail_jobs(order_id,event,state) VALUES(?,?,'queued')").run(id, event)
  db.prepare("UPDATE sales SET mail='queued',mail_attempts=0,retry_after=0 WHERE id=?").run(id)
}
function latest(db, row, state, retry) {
  db.prepare(
    `UPDATE sales SET mail=?,retry_after=?,mail_attempts=? WHERE id=?
    AND NOT EXISTS(SELECT 1 FROM mail_jobs WHERE order_id=? AND id>?)`,
  ).run(state, retry, row.attempts, row.order_id, row.order_id, row.id)
}
function reserve(db, now) {
  return transaction(db, () => {
    const settings = JSON.parse(db.prepare('SELECT content FROM settings WHERE id=1').get().content)
    if (!settings.mailEnabled) return
    const row = db
      .prepare(
        `SELECT j.*,s.payload,s.due FROM mail_jobs j JOIN sales s ON j.order_id=s.id
      WHERE j.state='queued' AND j.retry_after<=?
      AND NOT EXISTS(SELECT 1 FROM mail_jobs p WHERE p.order_id=j.order_id AND p.id<j.id AND p.state IN ('queued','sending'))
      ORDER BY j.retry_after,j.id LIMIT 1`,
      )
      .get(now)
    if (!row) return
    row.attempts++
    db.prepare("UPDATE mail_jobs SET state='sending',attempts=?,retry_after=0 WHERE id=?").run(
      row.attempts,
      row.id,
    )
    latest(db, row, 'sending', 0)
    return { row, restaurant: settings.site?.restaurant || {} }
  })
}
export function classify(err) {
  if (err.command === 'DATA' && !err.responseCode) return 'unknown'
  if (err.responseCode >= 500 && err.responseCode <= 599) return 'failed'
  if (
    (err.responseCode >= 400 && err.responseCode <= 499) ||
    ['EDNS', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EAUTH', 'ECONNECTION'].includes(err.code)
  )
    return 'queued'
  // A disconnect or timeout after DATA may mean delivery succeeded. Never retry blindly.
  return 'unknown'
}
export async function processMail(db, transport = smtp, now = Date.now()) {
  if (!transport || busy.has(db)) return
  busy.add(db)
  try {
    for (let n = 0; n < 10; n++) {
      const work = reserve(db, now)
      if (!work) break
      const { row, restaurant } = work
      let state = 'sent',
        retry = 0
      try {
        const result = await transport.sendMail(message(row, restaurant))
        if (!result?.accepted?.length || result.rejected?.length) state = 'failed'
      } catch (e) {
        state = e instanceof z.ZodError ? 'failed' : classify(e)
      }
      transaction(db, () => {
        if (state === 'queued') {
          const superseded =
            row.event === 'pending' &&
            db.prepare('SELECT 1 FROM mail_jobs WHERE order_id=? AND id>?').get(row.order_id, row.id)
          const delay = !superseded && delays[row.attempts - 1]
          if (delay) retry = now + delay
          else state = 'failed'
        }
        if (state !== 'sent') console.warn('SMTP', row.id, row.event, state, row.attempts)
        db.prepare(
          "UPDATE mail_jobs SET state=?,retry_after=?,error=? WHERE id=? AND state='sending'",
        ).run(state, retry, state === 'sent' ? '' : 'smtp-' + state, row.id)
        latest(db, row, state, retry)
      })
    }
  } finally {
    busy.delete(db)
  }
}
