import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './base.css'

const root = createRoot(document.getElementById('root'))
const admin = /^\/admin\/?$/.test(location.pathname)
async function start() {
  try {
    if (admin) {
      document.title = 'ASIA MAI · Verwaltung'
      const { default: Admin } = await import('./Admin.jsx')
      root.render(<Admin />)
    } else {
      const [{ default: Shop }, res] = await Promise.all([import('./Shop.jsx'), fetch('/api/shop')])
      if (!res.ok) throw Error()
      root.render(<Shop shop={await res.json()} />)
    }
  } catch {
    root.render(
      <main style={{ padding: '10vh 7vw' }}>
        <h1>ASIA MAI</h1>
        <p>Die Verbindung konnte nicht hergestellt werden.</p>
        <button onClick={() => location.reload()}>Erneut versuchen</button>
      </main>,
    )
  }
}
start()
