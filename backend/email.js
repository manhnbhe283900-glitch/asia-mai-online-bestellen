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

const smtp =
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

function confirmation(row) {
  const { customer, mode, items, total } = JSON.parse(row.payload)
  const { status } = JSON.parse(row.response)
  if (status !== 'accepted' && status !== 'pending') throw new Error('Bestellantwort ungültig')
  const accepted = status === 'accepted'
  const summary = items.map((item) => {
    const options = item.options?.length ? ' (' + item.options.map(line).join(', ') + ')' : ''
    return `${item.quantity} × ${line(item.name)}${options} – ${price(item.total)}`
  })
  return {
    // The fallback is only used with an injected test transport.
    from: { name: 'ASIA MAI', address: smtpConfigured ? SMTP_FROM : 'noreply@example.invalid' },
    to: { address: address.parse(customer.email) },
    subject: accepted ? 'ASIA MAI – Bestellung bestätigt' : 'ASIA MAI – Bestellanfrage eingegangen',
    text: [
      'Hallo,',
      '',
      accepted
        ? 'vielen Dank für deine Bestellung bei ASIA MAI. Wir haben deine Bestellung angenommen.'
        : 'deine Bestellanfrage ist bei ASIA MAI eingegangen. Diese Nachricht bestätigt nur den Eingang. Die Annahme durch unser Team steht noch aus.',
      '',
      ...summary,
      '',
      'Gesamtbetrag ' + price(total),
      mode === 'delivery' ? 'Barzahlung bei Lieferung' : 'Bezahlung bei Abholung',
      '',
      'Dein Team von ASIA MAI',
    ].join('\n'),
  }
}

const busy = new WeakSet()
const delays = [60_000, 300_000]

// Never hold a SQLite transaction open while awaiting SMTP. Charging each
// attempt before sending bounds retries even when the process is interrupted.
export async function processMail(db, transport = smtp, now = Date.now()) {
  if (!transport || busy.has(db)) return
  busy.add(db)
  try {
    db.prepare(
      `UPDATE sales SET mail='failed',retry_after=0
      WHERE mail='queued' AND mail_attempts>=3 AND retry_after<=?`,
    ).run(now)
    const claim = db.prepare(`UPDATE sales SET mail_attempts=mail_attempts+1,retry_after=?
      WHERE id=(
        SELECT id FROM sales WHERE mail='queued' AND mail_attempts<3 AND retry_after<=?
        AND COALESCE((SELECT json_extract(content,'$.mailEnabled') FROM settings WHERE id=1),1)
        ORDER BY retry_after,id LIMIT 1
      ) RETURNING id,payload,response,mail_attempts`)
    const finish = db.prepare(`UPDATE sales SET mail=?,retry_after=?
      WHERE id=? AND mail='queued' AND mail_attempts=?`)
    for (let count = 0; count < 5; count++) {
      const row = claim.get(now + 15 * 60_000, now)
      if (!row) break
      let state = 'sent'
      let retry = 0
      try {
        const result = await transport.sendMail(confirmation(row))
        if (result?.rejected?.length || result?.accepted?.length === 0) {
          throw new Error('Versand abgelehnt')
        }
      } catch {
        // SMTP exceptions can contain credentials, delivery addresses and message bodies.
        const delay = delays[row.mail_attempts - 1]
        state = delay ? 'queued' : 'failed'
        if (delay) retry = now + delay
      }
      finish.run(state, retry, row.id, row.mail_attempts)
    }
  } finally {
    busy.delete(db)
  }
}
