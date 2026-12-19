import React, { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button, Dialog, date } from './ui'
import { t } from './i18n'

// These are display preferences only. Never filter the shared jobs collection,
// call a printer endpoint, or treat an unacknowledged job as finished.
const key = 'asia-mai-hidden-print-jobs-v1'
const finished = (job) => job.status === 'printed' || job.status === 'failed'
const identity = (job) => job.id + '/' + job.createdAt
function readHidden() {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved)) return new Set(saved.filter((id) => typeof id === 'string'))
  } catch {
    // A browser can block local storage.
  }
  return new Set()
}

export function PrintHistory({ jobs, states }) {
  const [hidden, setHidden] = useState(readHidden)
  const [preview, setPreview] = useState(null)
  const [temporary, setTemporary] = useState(false)
  const visible = jobs.filter((j) => !finished(j) || !hidden.has(identity(j)))
  const ended = visible.filter(finished)
  useEffect(() => {
    const sync = (event) => {
      if (event.key === key || event.key === null) setHidden(readHidden())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function hide() {
    // Use the exact snapshot shown at confirmation. Printing may have continued
    // while the dialog was open, including jobs with lower IDs.
    const next = new Set([...readHidden(), ...hidden, ...preview])
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
      setTemporary(false)
    } catch {
      setTemporary(true)
    }
    setHidden(next)
    setPreview(null)
  }
  return (
    <section className="aPanel aStack aPrintHistory">
      <div className="aBetween">
        <h2>{t('Druckverlauf')}</h2>
        <Button
          icon={Trash2}
          tone="danger"
          disabled={!ended.length}
          onClick={() => setPreview(ended.map(identity))}
        >
          {t('Druckverlauf löschen')}
        </Button>
      </div>
      {preview && (
        <Dialog
          title={t('Druckverlauf löschen')}
          onClose={() => setPreview(null)}
          actions={
            <>
              <Button onClick={() => setPreview(null)}>{t('Abbrechen')}</Button>
              <Button icon={Trash2} tone="primary" onClick={hide}>
                {t('Druckverlauf löschen')}
              </Button>
            </>
          }
        >
          <strong>
            {t('Abgeschlossene Druckaufträge')} · {preview.length}
          </strong>
          <p>
            {t(
              'Diese Einträge werden nur in diesem Browser ausgeblendet. Offene und unklare Aufträge bleiben sichtbar. Bestellungen und Druckstatus bleiben unverändert. Es wird nichts erneut gedruckt.',
            )}
          </p>
        </Dialog>
      )}
      {temporary && (
        <p className="aWarning" role="status">
          {t(
            'Der Browser konnte die Änderung nicht dauerhaft speichern. Die Einträge sind nur bis zum Verlassen dieser Ansicht ausgeblendet.',
          )}
        </p>
      )}
      <p className="aHint">
        {t(
          '„Gedruckt“ bestätigt die Übergabe an die Windows-Druckwarteschlange. Bitte den tatsächlichen Ausdruck am Gerät prüfen.',
        )}
      </p>
      {!visible.length && (
        <p className="aHint">
          {t(jobs.length ? 'Keine weiteren Druckaufträge sichtbar.' : 'Keine Druckaufträge vorhanden.')}
        </p>
      )}
      {visible.map((j) => (
        <div className="aBetween aBorderTop" key={j.id}>
          <div>
            <strong>{j.orderId ? t('Bestellung #') + j.orderId : t('Testdruck')}</strong>
            <p className="aHint">
              {t('Auftrag')} {j.id} · {date(j.createdAt)}
            </p>
            {j.error && <p className="aError">{t(j.error)}</p>}
          </div>
          <span className={'aTag ' + j.status}>{t(states[j.status])}</span>
        </div>
      ))}
    </section>
  )
}
