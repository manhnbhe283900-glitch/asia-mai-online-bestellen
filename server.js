import { open, maintain } from './backend/db.js'
import { createApp } from './backend/app.js'
import { processPickupMail } from './backend/pickup.js'
import { processOwnerMail } from './backend/owner.js'
import { processMail } from './backend/email.js'
process.umask(0o077)
const {
  PORT = 3000,
  HOST = '0.0.0.0',
  PUBLIC_ORIGIN = '',
  ADMIN_HASH,
  PRINT_TOKEN,
  RETENTION_DAYS = 30,
  TRUST_PROXY,
  NODE_ENV,
} = process.env
if (NODE_ENV === 'production' && !PUBLIC_ORIGIN.startsWith('https://'))
  throw Error('PUBLIC_ORIGIN mit HTTPS ist erforderlich.')
const origin = PUBLIC_ORIGIN ? new URL(PUBLIC_ORIGIN).origin : ''
const db = open()
const app = createApp({
  db,
  origin,
  adminHash: ADMIN_HASH,
  printToken: PRINT_TOKEN,
  trustProxy: TRUST_PROXY === '1',
})
const cleanup = () => maintain(db, Number(RETENTION_DAYS))
cleanup()
setInterval(cleanup, 60000).unref()
setInterval(
  () => processMail(db).catch(() => console.error('E-Mail-Warteschlange nicht verfügbar')),
  1000,
).unref()
setInterval(
  () => processOwnerMail(db).catch(() => console.error('Benachrichtigungen nicht verfügbar')),
  1000,
).unref()
setInterval(
  () => processPickupMail(db).catch(() => console.error('Abholvorschläge nicht verfügbar')),
  1000,
).unref()
const server = app.listen(Number(PORT), HOST, () => console.log('ASIA MAI · Port ' + PORT))
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    server.close(() => {
      db.close()
      process.exit(0)
    })
    server.closeAllConnections()
  })
