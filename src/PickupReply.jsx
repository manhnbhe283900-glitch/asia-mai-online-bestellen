import React, { useEffect, useState } from 'react'
import { formatBerlin } from './times'
import './shop.css'

export default function PickupReply({ token }) {
  const [at, time] = useState(null),
    [busy, wait] = useState(true),
    [status, finish] = useState(''),
    [error, warn] = useState('')
  async function respond(choice) {
    wait(true)
    warn('')
    try {
      const response = await fetch('/api/pickup-offer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, choice }),
        signal: AbortSignal.timeout(10000),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      if (choice === 'inspect') time(data.at)
      else {
        finish(choice)
        history.replaceState(null, '', '/')
      }
    } catch (e) {
      warn(e.message || 'Die Antwort konnte nicht bestätigt werden. Bitte im Restaurant nachfragen.')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    respond('inspect')
  }, [])
  return (
    <main className="shop" style={{ maxWidth: 540, padding: '40px 24px', margin: 'auto' }}>
      <img src="/dashboard-192.png" alt="ASIA MAI" width="72" height="72" />
      <h1>Vorgeschlagene Abholzeit</h1>
      {at && (
        <p>
          <strong>{formatBerlin(at)}</strong>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {status ? (
        <p role="status">
          {status === 'confirmed'
            ? 'Vielen Dank. Sie haben der neuen Abholzeit zugestimmt.'
            : 'Sie haben den Vorschlag abgelehnt. Die ursprüngliche Zeit bleibt angefragt.'}{' '}
          Bitte warten Sie noch auf die Bestätigung des Restaurants.
        </p>
      ) : (
        at && (
          <>
            <p>Die Bestellung bleibt bis zur Entscheidung des Restaurants unbestätigt.</p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button
                className="primary"
                type="button"
                disabled={busy}
                onClick={() => respond('confirmed')}
              >
                Neue Zeit bestätigen
              </button>
              <button type="button" disabled={busy} onClick={() => respond('declined')}>
                Vorschlag ablehnen
              </button>
            </div>
          </>
        )
      )}
      <p>
        <a href="/">Zur Speisekarte</a>
      </p>
    </main>
  )
}
