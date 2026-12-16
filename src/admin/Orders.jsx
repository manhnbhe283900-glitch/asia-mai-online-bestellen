import React, { useEffect, useRef, useState } from 'react'
import {
  CalendarClock,
  Check,
  ChevronRight,
  CircleCheckBig,
  Clock,
  Inbox,
  Mail,
  MapPin,
  Phone,
  Printer,
  ReceiptText,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react'
import { receiptHTML } from '../receipt'
import { api } from './api'
import { Button, Dialog, SearchBox, date, euro, today } from './ui'
import { printStates } from './Settings'

const statuses = {
  pending: 'Zu prüfen',
  accepted: 'Angenommen',
  rejected: 'Abgelehnt',
  completed: 'Erledigt',
}
const sent = { off: 'Versand aus', failed: 'E-Mail-Fehler', sent: 'Gesendet', queued: 'Versand geplant' }
const timeShort = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  minute: '2-digit',
})
const planned = (o) => o.timing.type !== 'now'
const mode = (o) => (o.mode === 'delivery' ? 'Lieferung' : 'Abholung')
const hour = (o) =>
  planned(o)
    ? today(o.dueAt)
      ? 'Heute, ' + timeShort.format(new Date(o.dueAt))
      : date(o.dueAt)
    : 'Sofort'
const getJob = (jobs, id) =>
  jobs.reduce((result, j) => (j.orderId === id && (!result || j.id > result.id) ? j : result), null)
const tabs = {
  all: 'Alle',
  pending: 'Zu prüfen',
  accepted: 'Angenommen',
  scheduled: 'Geplant',
  completed: 'Erledigt',
  rejected: 'Abgelehnt',
}

function Status({ status }) {
  return <span className={'aTag ' + status}>{statuses[status]}</span>
}
function PrintState({ job }) {
  return (
    <span className={'aPrintState ' + (job?.status || '')}>
      <Printer size={14} />
      {job ? printStates[job.status] : 'Kein Druck'}
    </span>
  )
}
function Manual({ config, order, close }) {
  const iframe = useRef(null)
  const [html] = useState(() => receiptHTML(order, config.printer, new Date(), config.site.restaurant))
  return (
    <Dialog
      title="Bonvorschau"
      subtitle={'Manueller Druck · ' + config.printer.width + ' mm'}
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Schließen</Button>
          <Button icon={Printer} tone="primary" onClick={() => iframe.current?.contentWindow.print()}>
            Manuell drucken
          </Button>
        </>
      }
    >
      <p className="aWarning">
        Ein manueller Ausdruck stoppt keinen laufenden Druckauftrag. Bitte vor dem Drucken auf doppelte
        Bons prüfen.
      </p>
      <iframe ref={iframe} className="aReceipt" title="Bon" srcDoc={html} />
    </Dialog>
  )
}

export function OrderDialog({ order: o, job, config, close, busy, perform, error }) {
  const [manual, setManual] = useState(false)
  const c = o.customer
  const canPrint = o.status === 'accepted' || o.status === 'completed'
  return (
    <Dialog
      title={'Bestellung #' + o.id}
      subtitle={mode(o) + ' · ' + hour(o)}
      onClose={close}
      actions={
        <>
          {error && (
            <p role="alert" className="aError">
              {error}
            </p>
          )}
          {o.status === 'pending' && (
            <>
              <Button
                tone="danger"
                icon={X}
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Bestellung #' + o.id + ' wirklich ablehnen?')) perform('reject')
                }}
              >
                Ablehnen
              </Button>
              <Button tone="primary" icon={Check} disabled={busy} onClick={() => perform('accept')}>
                Annehmen
              </Button>
            </>
          )}
          {o.status === 'accepted' && (
            <Button
              tone="primary"
              icon={CircleCheckBig}
              disabled={busy}
              onClick={() => perform('complete')}
            >
              Als erledigt markieren
            </Button>
          )}
          {['rejected', 'completed'].includes(o.status) && <Button onClick={close}>Schließen</Button>}
        </>
      }
    >
      <div className="aBetween">
        <Status status={o.status} />
        <span className="aHint">Bestellt am {date(o.createdAt)}</span>
      </div>
      {planned(o) && (
        <div className={today(o.dueAt) ? 'aSuccess' : 'aWarning'}>
          <strong>
            {today(o.dueAt) ? 'Heute' : 'Nicht heute!'} · {mode(o)} am {date(o.dueAt)} Uhr
          </strong>
        </div>
      )}
      <div className="aSubPanel aContact">
        <h3>{c.name}</h3>
        <a href={'tel:' + c.phone.replace(/[^\d+]/g, '')}>
          <Phone size={15} />
          {c.phone}
        </a>
        <span>
          <Mail size={15} />
          {c.email} · {sent[o.mail]}
        </span>
        {o.mode === 'delivery' && (
          <strong>
            <MapPin size={15} />
            {c.street} {c.house}, {c.zip} {c.area}
          </strong>
        )}
      </div>
      <details open className="aItems">
        <summary>
          {o.items.length} {o.items.length === 1 ? 'Position' : 'Positionen'}
        </summary>
        {o.items.map((item, k) => (
          <div key={k}>
            <div className="aBetween">
              <strong>
                {item.quantity} × {item.id}. {item.name}
              </strong>
              <strong>{euro(item.total)}</strong>
            </div>
            {!!item.options?.length && (
              <p className="aHint">{item.options.filter(Boolean).join(' · ')}</p>
            )}
            {item.note && <p className="aError">Hinweis – {item.note}</p>}
          </div>
        ))}
      </details>
      <div className="aBetween aBorderTop">
        <span>{o.mode === 'delivery' ? 'Barzahlung bei Lieferung' : 'Bezahlung bei Abholung'}</span>
        <h2>{euro(o.total)}</h2>
      </div>
      {canPrint && (
        <>
          <div className="aBetween">
            <PrintState job={job} />
            <div className="aInline">
              <Button icon={ReceiptText} onClick={() => setManual(true)}>
                Bonvorschau
              </Button>
              <Button
                icon={Printer}
                disabled={busy || ['queued', 'claimed'].includes(job?.status)}
                onClick={() => {
                  if (
                    window.confirm(
                      'Bon #' +
                        o.id +
                        ' erneut drucken? Vorher bitte auf einen bereits erfolgten Ausdruck prüfen.',
                    )
                  )
                    perform('reprint')
                }}
              >
                Nachdrucken
              </Button>
            </div>
          </div>
          {job?.error && <p className="aError">{job.error}</p>}
        </>
      )}
      {manual && <Manual config={config} order={o} close={() => setManual(false)} />}
    </Dialog>
  )
}

export function Orders({ data, show, tab, setTab }) {
  const [query, search] = useState('')
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  const term = query.trim()
  useEffect(() => {
    setHistory((prev) => (prev?.query === term ? prev : null))
    setError('')
    if (!term) return
    const request = new AbortController()
    const timer = setTimeout(async () => {
      try {
        setHistory({
          query: term,
          ...(await api('orders?q=' + encodeURIComponent(term), undefined, 'GET', request.signal)),
        })
      } catch (e) {
        if (!request.signal.aborted) setError(e.message)
      }
    }, 330)
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [term, data])

  const { orders, jobs } = history?.query === term && term ? history : data
  const scheduled = (o) => planned(o) && ['pending', 'accepted'].includes(o.status)
  const current = data.orders.filter((o) => today(o.createdAt))
  const pending = data.orders.filter((o) => o.status === 'pending')
  const accepted = data.orders.filter((o) => o.status === 'accepted')
  const cards = [
    [Inbox, 'Heute eingegangen', current.length, 'all'],
    [Clock, 'Zu prüfen', pending.length, 'pending'],
    [ShoppingBag, 'Angenommen', accepted.length, 'accepted'],
    [CalendarClock, 'Geplant', data.orders.filter(scheduled).length, 'scheduled'],
  ]
  const visible = orders.filter(
    (o) => tab === 'all' || (tab === 'scheduled' ? scheduled(o) : o.status === tab),
  )
  const [limit, more] = useState(40)
  return (
    <>
      <div className="aStats">
        {cards.map(([Icon, label, count, filter]) => (
          <button
            type="button"
            className={filter === 'pending' && count ? 'aUrgent' : ''}
            key={label}
            onClick={() => {
              search('')
              setTab(filter)
            }}
          >
            <Icon size={20} />
            <span>{label}</span>
            <b>{count}</b>
          </button>
        ))}
      </div>
      <div className="aPanel aOrderPanel">
        <div className="aOrderTools">
          <h2>Bestellverlauf</h2>
          <SearchBox value={query} set={search} placeholder="Bestellnummer oder Name" />
        </div>
        <div className="aTabs">
          {Object.entries(tabs).map(([id, label]) => (
            <button type="button" key={id} onClick={() => setTab(id)} aria-pressed={tab === id}>
              {label}
            </button>
          ))}
        </div>
        {error ? (
          <p role="alert" className="aWarning">
            {error}
          </p>
        ) : term && !history ? (
          <div className="aEmpty">Suche läuft …</div>
        ) : !visible.length ? (
          <div className="aEmpty">
            <ReceiptText size={36} />
            <h3>{term || tab !== 'all' ? 'Keine passenden Bestellungen' : 'Noch keine Bestellungen'}</h3>
            <p>
              {term || tab !== 'all'
                ? 'Ändern Sie den Filter oder die Suche.'
                : 'Neue Bestellungen erscheinen hier automatisch.'}
            </p>
          </div>
        ) : (
          <>
            <div className="aOrderHead">
              <span>Bestellung</span>
              <span>Termin</span>
              <span>Status</span>
              <span>Bon</span>
              <span>Betrag</span>
            </div>
            {visible.slice(0, limit).map((o) => {
              const Icon = o.mode === 'delivery' ? Truck : ShoppingBag
              const job = getJob(jobs, o.id)
              return (
                <button type="button" className="aOrder" key={o.id} onClick={() => show(o, job)}>
                  <span>
                    <strong>
                      #{o.id} · {o.customer.name}
                    </strong>
                    <small>{date(o.createdAt)}</small>
                  </span>
                  <span>
                    <strong>
                      <Icon size={15} />
                      {mode(o)}
                    </strong>
                    <small>{hour(o)}</small>
                  </span>
                  <Status status={o.status} />
                  <PrintState job={job} />
                  <b>{euro(o.total)}</b>
                  <ChevronRight size={17} />
                </button>
              )
            })}
            {visible.length > limit && (
              <div className="aMore">
                <Button onClick={() => more(limit + 40)}>Weitere Bestellungen laden</Button>
              </div>
            )}
          </>
        )}
      </div>
      {orders.length >= 500 && (
        <p className="aHint">
          Die neuesten 500 Bestellungen werden angezeigt. Für ältere Bestellungen bitte die Suche
          verwenden.
        </p>
      )}
    </>
  )
}
