import { lunchRule, slots, formatBerlin } from '../times'
import { ClearHistory } from './ClearHistory'
import { t, language, confirmAction } from './i18n'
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
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { receiptHTML } from '../receipt'
import { api } from './api'
import { Button, Dialog, SearchBox, date, euro, today } from './ui'
import { printStates } from './Settings'

const statuses = {
  pending: 'Zu prüfen',
  accepted: 'Angenommen',
  rejected: 'Abgelehnt',
  cancelled: 'Storniert',
  completed: 'Erledigt',
}
const sent = {
  sending: 'Versand läuft',
  unknown: 'Versand unklar. Postfach prüfen.',
  off: 'Versand aus',
  failed: 'E-Mail-Fehler',
  sent: 'Gesendet',
  queued: 'Versand geplant',
}
// The stored choice determines the badge, including after the appointment has passed.
const planned = (o) => o.timing.type !== 'now'
const closed = (o) => ['rejected', 'completed', 'cancelled'].includes(o.status)
const mode = (o) => (o.mode === 'delivery' ? t('Lieferung') : t('Abholung'))

function OrderTiming({ order }) {
  const scheduled = planned(order)
  const Type = scheduled ? CalendarClock : Zap
  const Mode = order.mode === 'delivery' ? Truck : ShoppingBag
  return (
    <span className="aOrderTiming">
      <strong>
        <Mode size={15} aria-hidden="true" />
        {mode(order)}
      </strong>
      <span className={'aTimingBadge ' + (scheduled ? 'scheduled' : 'immediate')}>
        <Type size={15} aria-hidden="true" />
        {t(scheduled ? 'Vorbestellung' : 'Ab sofort')}
      </span>
      <time dateTime={order.dueAt}>
        {date(order.dueAt)}
        {language === 'de' && ' Uhr'}
      </time>
    </span>
  )
}

const getJob = (jobs, id) =>
  jobs.reduce((result, j) => (j.orderId === id && (!result || j.id > result.id) ? j : result), null)
const tabs = {
  all: 'Alle',
  pending: 'Zu prüfen',
  accepted: 'Angenommen',
  scheduled: 'Geplant',
  completed: 'Erledigt',
  rejected: 'Abgelehnt',
  cancelled: 'Storniert',
}

function Status({ status }) {
  return <span className={'aTag ' + status}>{t(statuses[status])}</span>
}
function PrintState({ job }) {
  return (
    <span className={'aPrintState ' + (job?.status || '')}>
      <Printer size={14} />
      {job ? t(printStates[job.status]) : t('Kein Druck')}
    </span>
  )
}
function Manual({ config, order, close, blocked }) {
  const iframe = useRef(null)
  const [html] = useState(() => receiptHTML(order, config.printer, new Date(), config.site.restaurant))
  return (
    <Dialog
      title={t('Bonvorschau')}
      subtitle={t('Manueller Druck · ') + config.printer.width + ' mm'}
      onClose={close}
      actions={
        <>
          <Button onClick={close}>{t('Schließen')}</Button>
          <Button
            icon={Printer}
            tone="primary"
            disabled={blocked}
            onClick={() => iframe.current?.contentWindow.print()}
          >
            {t('Manuell drucken')}
          </Button>
        </>
      }
    >
      {blocked && <p className="aWarning">{t('Druckauftrag läuft. Nur Vorschau.')}</p>}
      <p className="aWarning">
        {t(
          'Ein manueller Ausdruck stoppt keinen laufenden Druckauftrag. Bitte vor dem Drucken auf doppelte Bons prüfen.',
        )}
      </p>
      <iframe ref={iframe} className="aReceipt" title={t('Bon')} srcDoc={html} />
    </Dialog>
  )
}

function PickupProposal({ order, config, perform, locked, reviewed, now }) {
  const offer = order.offer
  const [at, setAt] = useState('')
  const choices = React.useMemo(
    () =>
      slots(config.schedule, 'pickup', lunchRule(order.items), new Date(now)).filter(
        (slot) => slot.timing.at !== order.dueAt,
      ),
    [config.schedule, order.dueAt, Math.floor(Date.parse(now) / 60000)],
  )
  return (
    <section className="aSubPanel aStack">
      {offer && (
        <p>
          {t(
            {
              waiting: 'Antwort des Gastes steht aus',
              withdrawn: 'Vorschlag zurückgezogen',
              declined: 'Vorschlag abgelehnt',
              confirmed: 'Neue Abholzeit bestätigt',
            }[offer.decision],
          )}{' '}
          · {formatBerlin(offer.proposed)} · {t(sent[offer.state])}
        </p>
      )}
      {offer?.decision === 'waiting' ? (
        <Button
          disabled={locked}
          onClick={async () => {
            if (await confirmAction(t('Vorschlag zurückziehen?'))) perform('withdraw', reviewed)
          }}
        >
          {t('Vorschlag zurückziehen')}
        </Button>
      ) : (
        <details>
          <summary>{t('Andere Abholzeit vorschlagen')}</summary>
          <div className="aStack">
            <select aria-label={t('Neue Abholzeit')} value={at} onChange={(e) => setAt(e.target.value)}>
              <option value="">{t('Neue Abholzeit')}</option>
              {choices.map((s) => (
                <option key={s.timing.at} value={s.timing.at}>
                  {s.label}
                </option>
              ))}
            </select>
            <Button
              disabled={locked || !at || !choices.some((s) => s.timing.at === at)}
              onClick={async () => {
                if (await confirmAction(t('Vorschlag per E-Mail senden?')))
                  perform('propose', reviewed, false, { at })
              }}
            >
              {t('Vorschlag senden')}
            </Button>
          </div>
        </details>
      )}
    </section>
  )
}

export function OrderDialog({
  serverNow,
  order: o,
  job,
  config,
  close,
  busy,
  perform,
  error,
  pending,
  show,
  alerts,
  manualOnly,
  askDelete,
}) {
  const [manual, setManual] = useState(false)
  const [reviewed, confirmReview] = useState(false)
  const locked = busy || (o.review && !reviewed)
  const decide = (action) =>
    perform(
      action,
      reviewed,
      action === 'complete' && job?.status === 'queued' && (o.held || manualOnly),
    )
  const c = o.customer
  const canPrint = o.status === 'accepted' || o.status === 'completed'
  return (
    <Dialog
      title={t('Bestellung #') + o.id}
      onClose={close}
      actions={
        <>
          {error && (
            <p role="alert" className="aError">
              {t(error)}
            </p>
          )}
          {o.status === 'pending' && (
            <>
              <Button
                tone="danger"
                icon={X}
                disabled={locked}
                onClick={async () => {
                  if (await confirmAction(t('Bestellung #') + o.id + t(' wirklich ablehnen?')))
                    decide('reject')
                }}
              >
                {t('Ablehnen')}
              </Button>
              <Button
                tone="primary"
                icon={Check}
                disabled={locked || o.offer?.decision === 'waiting'}
                onClick={() => decide('accept')}
              >
                {t('Annehmen')}
              </Button>
            </>
          )}
          {o.status === 'accepted' && (
            <Button
              tone="primary"
              icon={CircleCheckBig}
              disabled={locked || (job?.status === 'claimed' && o.review)}
              onClick={() => decide('complete')}
            >
              {o.held ? t('Ohne Druck abschließen') : t('Als erledigt markieren')}
            </Button>
          )}
          {closed(o) && (
            <>
              <Button icon={Trash2} tone="danger" disabled={busy} onClick={() => askDelete(o)}>
                {t('Bestellung löschen')}
              </Button>
              <Button onClick={close}>{t('Schließen')}</Button>
            </>
          )}
        </>
      }
    >
      {!alerts.sound && (
        <div className="aWarning aBetween">
          {t('Kein Alarmton')}
          <Button tone="primary" onClick={alerts.unlock}>
            {t('Ton einschalten')}
          </Button>
        </div>
      )}
      {pending.length > 0 && (
        <div className="aQueue">
          <b className="aBadge">
            {pending.length} {t('zu prüfen')}
          </b>
          {pending.map((entry) => (
            <button
              type="button"
              disabled={busy}
              aria-pressed={o.id === entry.id}
              key={entry.id}
              onClick={() => show(entry)}
            >
              #{entry.id} · {euro(entry.total)}
            </button>
          ))}
        </div>
      )}
      <div className="aBetween">
        <Status status={o.status} />
        <span className="aHint">
          {t('Bestellt am')} {date(o.createdAt)}
        </span>
      </div>
      <div className="aBetween aTimingDetail">
        <OrderTiming order={o} />
        {planned(o) && (
          <strong className={today(o.dueAt) ? 'aSuccess' : 'aWarning'}>
            {today(o.dueAt) ? t('Heute') : t('Nicht heute!')}
          </strong>
        )}
        {['pending', 'accepted'].includes(o.status) && (
          <strong>
            {t('Wartezeit ·')} {o.minutes} {t('Min.')}
          </strong>
        )}
      </div>
      {o.review && (
        <section className="aWarning aStack" role="alert">
          <strong>
            {t('Verspätet oder Druck ungeklärt. Uhrzeit, Kundenwunsch und vorhandene Bons prüfen.')}
          </strong>
          <label className="aVerify">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => confirmReview(e.target.checked)}
            />
            {t('Geprüft und mit der Küche abgestimmt')}
          </label>
          {o.held && !manualOnly && (
            <Button tone="primary" disabled={locked} onClick={() => decide('release')}>
              {t('Diesen Bon freigeben')}
            </Button>
          )}
          {o.held && o.status === 'completed' && (
            <Button disabled={locked} onClick={() => decide('skip')}>
              {t('Druck überspringen')}
            </Button>
          )}
          {job?.status === 'claimed' && <p>{t('Rückmeldung vom Druckdienst abwarten.')}</p>}
        </section>
      )}
      {o.mode === 'pickup' &&
        o.status === 'pending' &&
        (o.offer || (config.smtpConfigured && config.mailEnabled && o.mail !== 'off')) && (
          <PickupProposal
            order={o}
            config={config}
            now={serverNow}
            perform={perform}
            locked={locked}
            reviewed={reviewed}
          />
        )}
      <div className="aSubPanel aContact">
        <h3>{c.name}</h3>
        <a href={'tel:' + c.phone.replace(/[^\d+]/g, '')}>
          <Phone size={15} />
          {c.phone}
        </a>
        <span>
          <Mail size={15} />
          {c.email} · {t(sent[o.mail])}
        </span>
        {o.mode === 'delivery' && (
          <strong>
            <MapPin size={15} />
            {c.street} {c.house}, {c.zip} {c.area}
          </strong>
        )}
      </div>
      {o.reference && <small className="aHint">{o.reference}</small>}
      {['pending', 'accepted', 'completed'].includes(o.status) && (
        <details className="aSubPanel">
          <summary>
            {t('Zahlung')} ·{' '}
            {t(
              {
                pending: 'Ausstehend',
                paid: 'Bezahlt',
                failed: 'Fehlgeschlagen',
                refunded: 'Erstattet',
              }[o.paymentStatus],
            )}
          </summary>
          <div className="aStack">
            <p className="aHint">
              {t(
                'Nur bereits erfolgte Zahlungen und Rückgaben dokumentieren. Es wird kein Geld überwiesen.',
              )}
            </p>
            <div className="aInline">
              {o.status !== 'pending' &&
                (o.paymentStatus === 'paid'
                  ? ['refunded']
                  : o.paymentStatus === 'pending'
                    ? ['paid', 'failed']
                    : o.paymentStatus === 'failed'
                      ? ['paid']
                      : []
                ).map((value) => {
                  const label = t(
                    {
                      paid: 'Zahlung erhalten',
                      failed: 'Zahlung fehlgeschlagen',
                      refunded: 'Geld zurückgegeben',
                    }[value],
                  )
                  return (
                    <Button
                      key={value}
                      disabled={locked}
                      onClick={async () => {
                        if (await confirmAction(label + ' · #' + o.id + ' · ' + euro(o.total) + '?'))
                          perform('payment', reviewed, false, {
                            confirm: true,
                            previous: o.paymentStatus,
                            paymentStatus: value,
                          })
                      }}
                    >
                      {label}
                    </Button>
                  )
                })}
              {o.status !== 'completed' && (
                <Button
                  tone="danger"
                  disabled={
                    locked || o.paymentStatus === 'paid' || ['unknown', 'claimed'].includes(job?.status)
                  }
                  onClick={async () => {
                    if (
                      await confirmAction(
                        t('Gast und Küche informiert? Bestellung jetzt stornieren?') + ' #' + o.id,
                      )
                    )
                      perform('cancel', reviewed, false, { confirm: true, previous: o.status })
                  }}
                >
                  {t('Bestellung stornieren')}
                </Button>
              )}
            </div>
          </div>
        </details>
      )}
      <details open className="aItems">
        <summary>
          {o.items.length} {o.items.length === 1 ? t('Position') : t('Positionen')}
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
            {item.note && (
              <p className="aError">
                {t('Hinweis –')} {item.note}
              </p>
            )}
          </div>
        ))}
      </details>
      <div className="aBetween aBorderTop">
        <span>
          {o.mode === 'delivery' ? t('Barzahlung bei Lieferung') : t('Bezahlung bei Abholung')}
        </span>
        <h2>{euro(o.total)}</h2>
      </div>
      {canPrint && (
        <>
          <div className="aBetween">
            <PrintState job={job} />
            <div className="aInline">
              <Button icon={ReceiptText} disabled={locked} onClick={() => setManual(true)}>
                {t('Bonvorschau')}
              </Button>
              <Button
                icon={Printer}
                disabled={locked || ['queued', 'claimed'].includes(job?.status)}
                onClick={async () => {
                  if (
                    await confirmAction(
                      t('Bon #') +
                        o.id +
                        t(' erneut drucken? Vorher bitte auf einen bereits erfolgten Ausdruck prüfen.'),
                    )
                  )
                    decide('reprint')
                }}
              >
                {t('Nachdrucken')}
              </Button>
            </div>
          </div>
          {job?.error && <p className="aError">{t(job.error)}</p>}
        </>
      )}
      {manual && (
        <Manual
          blocked={locked || (!manualOnly && ['claimed', 'queued'].includes(job?.status))}
          config={config}
          order={o}
          close={() => setManual(false)}
        />
      )}
    </Dialog>
  )
}

export function Orders({ data, show, tab, setTab, onCleared, askDelete }) {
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
    [Inbox, t('Heute eingegangen'), current.length, 'all'],
    [Clock, t('Zu prüfen'), pending.length, 'pending'],
    [ShoppingBag, t('Angenommen'), accepted.length, 'accepted'],
    [CalendarClock, t('Geplant'), data.orders.filter(scheduled).length, 'scheduled'],
  ]
  const visible = orders.filter(
    (o) => tab === 'all' || (tab === 'scheduled' ? scheduled(o) : o.status === tab),
  )
  return (
    <>
      <div className="aStats">
        {cards.map(([Icon, label, count, filter]) => (
          <button
            type="button"
            className={filter === 'pending' && count ? 'aUrgent' : ''}
            key={t(label)}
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
          <h2>{t('Bestellverlauf')}</h2>
          <ClearHistory onCleared={onCleared} />
          <SearchBox value={query} set={search} placeholder={t('Bestellnummer oder Name')} />
        </div>
        <div className="aTabs">
          {Object.entries(tabs).map(([id, label]) => (
            <button type="button" key={id} onClick={() => setTab(id)} aria-pressed={tab === id}>
              {t(label)}
            </button>
          ))}
        </div>
        {error ? (
          <p role="alert" className="aWarning">
            {t(error)}
          </p>
        ) : term && !history ? (
          <div className="aEmpty">{t('Suche läuft …')}</div>
        ) : !visible.length ? (
          <div className="aEmpty">
            <ReceiptText size={36} />
            <h3>
              {term || tab !== 'all' ? t('Keine passenden Bestellungen') : t('Noch keine Bestellungen')}
            </h3>
            <p>
              {term || tab !== 'all'
                ? t('Ändern Sie den Filter oder die Suche.')
                : t('Neue Bestellungen erscheinen hier automatisch.')}
            </p>
          </div>
        ) : (
          <OrderRows orders={visible} jobs={jobs} show={show} askDelete={askDelete} />
        )}
      </div>
      {orders.length >= 500 && (
        <p className="aHint">
          {t(
            'Die neuesten 500 Bestellungen werden angezeigt. Für ältere Bestellungen bitte die Suche verwenden.',
          )}
        </p>
      )}
    </>
  )
}

export function OrderRows({ orders, jobs, show, askDelete }) {
  const [limit, more] = useState(40)
  return (
    <>
      <div className="aOrderHead">
        <span>{t('Bestellung')}</span>
        <span>{t('Termin')}</span>
        <span>{t('Status')}</span>
        <span>{t('Bon')}</span>
        <span>{t('Betrag')}</span>
      </div>
      {orders.slice(0, limit).map((o) => {
        const job = getJob(jobs, o.id)
        return (
          <div className="aOrderLine" key={o.id}>
            <button
              type="button"
              className={'aOrder' + (o.review ? ' aLate' : '')}
              onClick={() => show(o, job)}
            >
              <span>
                <strong>
                  #{o.id} · {o.customer.name}
                </strong>
                <small>{date(o.createdAt)}</small>
                {['pending', 'accepted'].includes(o.status) && (
                  <small className="aWait">
                    {o.review && t('Prüfen · ')}
                    {o.minutes} {t('Min. Wartezeit')}
                  </small>
                )}
              </span>
              <OrderTiming order={o} />
              <Status status={o.status} />
              <PrintState job={job} />
              <b>{euro(o.total)}</b>
              <ChevronRight size={17} />
            </button>
            {closed(o) && (
              <Button
                tone="danger"
                icon={Trash2}
                title={t('Bestellung löschen') + ' #' + o.id}
                onClick={() => askDelete(o)}
              />
            )}
          </div>
        )
      })}
      {orders.length > limit && (
        <div className="aMore">
          <Button onClick={() => more(limit + 40)}>{t('Weitere Bestellungen laden')}</Button>
        </div>
      )}
    </>
  )
}
