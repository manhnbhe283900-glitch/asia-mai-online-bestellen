import { hashPassword } from '../backend/auth.js'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
if (process.argv.includes('--init')) {
  const password = randomBytes(18).toString('base64url')
  writeFileSync(
    '.env',
    'ADMIN_HASH=' +
      hashPassword(password) +
      '\nPRINT_TOKEN=' +
      randomBytes(32).toString('hex') +
      '\nADMIN_PATH=/' +
      randomBytes(24).toString('hex') +
      '\n',
    { mode: 0o600, flag: 'wx' },
  )
  console.log('Einmalige Anzeige des Admin-Passworts. Bitte sicher ablegen.\n' + password)
} else {
  process.stdout.write('Neues Passwort (12–256 Zeichen): ')
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({
      write(_chunk, _enc, cb) {
        cb()
      },
    }),
    terminal: true,
  })
  rl.question('', (value) => {
    rl.close()
    console.log('\nADMIN_HASH=' + hashPassword(value))
  })
}
