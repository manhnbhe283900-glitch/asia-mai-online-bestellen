import React, { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button, Dialog } from './ui'
import { t } from './i18n'
import { api } from './api'

export function ClearHistory({ onCleared }) {
  const [preview, setPreview] = useState(null)
  const [permitted, setPermitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => {
    if (!busy) {
      setPreview(null)
      setError('')
      setPermitted(false)
    }
  }
  async function review() {
    setBusy(true)
    setError('')
    try {
      setPreview(await api('history'))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!permitted || busy || !preview) return
    setBusy(true)
    try {
      await api('history/clear', { version: preview.version, confirm: true, permitted })
      setPreview(null)
      setPermitted(false)
      await onCleared()
    } catch (e) {
      setError(e.message)
      setPermitted(false)
    } finally {
      setBusy(false)
    }
  }
  const count = preview && preview.completed + preview.rejected
  return (
    <>
      <Button icon={Trash2} tone="danger" disabled={busy} onClick={review}>
        {t('Verlauf löschen')}
      </Button>
      {error && !preview && (
        <p role="alert" className="aError">
          {t(error)}
        </p>
      )}
      {preview && (
        <Dialog
          title={t('Bestellverlauf löschen')}
          onClose={close}
          actions={
            <>
              <Button onClick={close} disabled={busy}>
                {t('Abbrechen')}
              </Button>
              {count > 0 && !error && (
                <Button icon={Trash2} tone="primary" onClick={remove} disabled={!permitted || busy}>
                  {t('Endgültig löschen')}
                </Button>
              )}
            </>
          }
        >
          {count > 0 ? (
            <>
              <strong>
                {t('Erledigt')} · {preview.completed} &nbsp; {t('Abgelehnt')} · {preview.rejected}
              </strong>
              <p>
                {t(
                  'Alle erledigten und abgelehnten Bestellungen werden unabhängig vom Suchfilter endgültig aus der Datenbank gelöscht. Offene Bestellungen und laufende Vorbestellungen bleiben erhalten.',
                )}
              </p>
              <p>
                {t('Bestehende Sicherungen bleiben bis zum Ablauf ihrer Aufbewahrungsfrist erhalten.')}
              </p>
              {preview.unfinished > 0 && (
                <p className="aWarning">
                  {t(
                    'Offene Druck- oder E-Mail-Aufträge dieser Bestellungen werden entfernt. Bereits gestartete Ausgaben können noch ankommen.',
                  )}{' '}
                  ({preview.unfinished})
                </p>
              )}
              {!error && (
                <label className="aPurgeConsent">
                  <input
                    type="checkbox"
                    checked={permitted}
                    onChange={(e) => setPermitted(e.target.checked)}
                  />
                  {t(
                    'Ich bestätige, dass der Betrieb diese Daten löschen darf und keine Aufbewahrungspflicht entgegensteht.',
                  )}
                </label>
              )}
            </>
          ) : (
            <p>{t('Keine erledigten oder abgelehnten Bestellungen vorhanden.')}</p>
          )}
          {error && (
            <p className="aError" role="alert">
              {t(error)}
            </p>
          )}
        </Dialog>
      )}
    </>
  )
}
