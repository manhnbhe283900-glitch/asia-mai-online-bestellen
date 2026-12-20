import React, { useEffect, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronUp, List, Trash2 } from 'lucide-react'
import { api } from './api'
import { language, t } from './i18n'
import { Button, Dialog, date, euro } from './ui'
import { OrderRows } from './Orders'

function useHistory(path, version) {
  const [result, set] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    api(path, undefined, 'GET', controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) set({ path, requestVersion: version, ...value })
      })
      .catch((error) => {
        if (!controller.signal.aborted) set({ path, requestVersion: version, error: error.message })
      })
    return () => controller.abort()
  }, [path, version])
  return result?.path === path && result.requestVersion === version ? result : null
}

function DayButton({ day, count, open, onClick }) {
  const Icon = open ? ChevronUp : ChevronDown
  return (
    <button type="button" className="aOrderDay" aria-expanded={open} onClick={onClick}>
      <CalendarDays size={20} aria-hidden="true" />
      <time dateTime={day}>{day.split('-').reverse().join('.')}</time>
      <span>
        {count} {language === 'vi' ? 'đơn' : count === 1 ? 'Bestellung' : 'Bestellungen'}
      </span>
      <Icon size={20} aria-hidden="true" />
    </button>
  )
}

export function OrderHistory({ data, show, askDelete, reload }) {
  const [day, select] = useState('')
  const [limit, more] = useState(30)
  // Recount on arrivals or deletions, not on every heartbeat.
  const newest = data.orders.reduce((id, o) => Math.max(id, o.id), 0)
  const version = [data.historyVersion, newest, reload].join('/')
  const result = useHistory(
    day ? 'history/day?date=' + encodeURIComponent(day) : 'history/days',
    version,
  )
  const live = new Map(data.orders.map((o) => [o.id, o]))
  const clear = () => select('')
  return (
    <>
      <div className="aPanel aDayFilter">
        <div>
          <h2>{t('Nach Bestelldatum')}</h2>
          <p className="aHint">
            {t('Ein Datum wählen oder einen Tag in der Liste öffnen. Es gilt die Ortszeit in Berlin.')}
          </p>
        </div>
        <label className="aLabel">
          {t('Datum')}
          <input type="date" value={day} onChange={(e) => select(e.target.value)} />
        </label>
        {day && (
          <Button icon={List} onClick={clear}>
            {t('Alle Tage')}
          </Button>
        )}
      </div>
      <div className="aPanel aOrderPanel aByDate" aria-busy={!result}>
        {!result ? (
          <p className="aEmpty">{t('Suche läuft …')}</p>
        ) : result.error ? (
          <p className="aWarning" role="alert">
            {t(result.error)}
          </p>
        ) : day ? (
          <>
            <DayButton day={day} count={result.orders.length} open onClick={clear} />
            {result.orders.length ? (
              <OrderRows
                key={day}
                orders={result.orders.map((o) => live.get(o.id) || o)}
                jobs={[...data.jobs, ...result.jobs]}
                show={show}
                askDelete={askDelete}
              />
            ) : (
              <p className="aEmpty">{t('Für diesen Tag sind keine Bestellungen gespeichert.')}</p>
            )}
          </>
        ) : !result.days.length ? (
          <p className="aEmpty">{t('Noch keine Bestellungen')}</p>
        ) : (
          <>
            {result.days.slice(0, limit).map(({ date, count }) => (
              <DayButton key={date} day={date} count={count} open={false} onClick={() => select(date)} />
            ))}
            {limit < result.days.length && (
              <div className="aMore">
                <Button onClick={() => more(limit + 30)}>{t('Weitere Tage anzeigen')}</Button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}

export function DeleteOrder({ order, close, deleted }) {
  const [permitted, allow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = 'history/order/' + order.id
  const preview = useHistory(path, order.id)
  const warning =
    error ||
    preview?.error ||
    (preview &&
      (preview.id !== order.id ||
        preview.createdAt !== order.createdAt ||
        preview.status !== order.status) &&
      'Der Verlauf hat sich geändert. Bitte erneut prüfen.')
  const cancel = () => {
    if (!busy) close()
  }
  async function remove() {
    if (!preview || !permitted || busy || warning) return
    setBusy(true)
    try {
      await api(path + '/delete', { id: order.id, version: preview.version, confirm: true, permitted })
      deleted(order.id)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={t('Bestellung löschen')}
      onClose={cancel}
      actions={
        <>
          <Button disabled={busy} onClick={cancel}>
            {t('Abbrechen')}
          </Button>
          {!warning && (
            <Button
              icon={Trash2}
              tone="primary"
              disabled={!preview || !permitted || busy}
              onClick={remove}
            >
              {t('Endgültig löschen')}
            </Button>
          )}
        </>
      }
    >
      <div className="aBetween">
        <strong>
          #{order.id} · {order.customer.name}
        </strong>
        <b>{euro(order.total)}</b>
      </div>
      <p className="aHint">
        {t('Bestellt am')} {date(order.createdAt)}
      </p>
      {warning ? (
        <p className="aWarning" role="alert">
          {t(warning)}
        </p>
      ) : (
        <>
          <p>
            {t(
              'Nur diese Bestellung wird endgültig aus der Datenbank gelöscht. Dies lässt sich nicht rückgängig machen.',
            )}
          </p>
          <p className="aHint">
            {t('Bestehende Sicherungen bleiben bis zum Ablauf ihrer Aufbewahrungsfrist erhalten.')}
          </p>
          <label className="aPurgeConsent">
            <input
              type="checkbox"
              disabled={!preview || busy}
              checked={permitted}
              onChange={(e) => allow(e.target.checked)}
            />
            {t(
              'Ich bestätige, dass der Betrieb diese Daten löschen darf und keine Aufbewahrungspflicht entgegensteht.',
            )}
          </label>
        </>
      )}
    </Dialog>
  )
}
