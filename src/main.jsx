import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './base.css'

const root = createRoot(document.getElementById('root'))
const admin = document.documentElement.dataset.dashboard === 'true'
if (admin) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    window.maiInstallPrompt = event
  })
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./worker.js', { scope: './' }).catch(() => {})
  }
}
async function start() {
  try {
    const offer = /^#abholzeit-([0-9a-f]{64})$/.exec(location.hash)
    if (!admin && offer) {
      const { default: PickupReply } = await import('./PickupReply.jsx')
      root.render(<PickupReply token={offer[1]} />)
    } else if (admin) {
      document.title = 'ASIA MAI · Verwaltung'
      const { default: Admin } = await import('./Admin.jsx')
      root.render(<Admin />)
    } else {
      const [{ default: Shop }, res] = await Promise.all([import('./Shop.jsx'), fetch('/api/shop')])
      if (!res.ok) throw Error()
      root.render(<Shop shop={await res.json()} />)
    }
  } catch {
    let vietnamese = false
    try {
      vietnamese = admin && localStorage.getItem('asia-mai-admin-language') === 'vi'
    } catch {}
    root.render(
      <main style={{ padding: '10vh 7vw' }}>
        <h1>ASIA MAI</h1>
        <p>
          {vietnamese
            ? 'Không thể kết nối với máy chủ.'
            : 'Die Verbindung konnte nicht hergestellt werden.'}
        </p>
        {!admin && (
          <p>
            Online-Bestellungen sind vorübergehend nicht möglich. Bitte anrufen{' '}
            <a href="tel:04076759963">040 – 76 75 99 63</a>
          </p>
        )}
        <button onClick={() => location.reload()}>{vietnamese ? 'Thử lại' : 'Erneut versuchen'}</button>
      </main>,
    )
  }
}
start()
