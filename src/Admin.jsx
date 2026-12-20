import { Devices } from './admin/Station'
import { InstallDashboard } from './admin/InstallDashboard'
import { t, language, chooseLanguage, confirmAction, fieldError } from './admin/i18n'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  Monitor,
  ClipboardList,
  Landmark,
  ArrowRight,
  Bell,
  BellOff,
  BookOpen,
  Check,
  Clock,
  Eye,
  EyeOff,
  Globe,
  Image,
  LockKeyhole,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Printer,
  ReceiptText,
  RefreshCw,
  Save,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { api } from './admin/api'
import { useAlerts } from './admin/alerts'
import { Button, date } from './admin/ui'
import { Substances, Imprint } from './admin/Legal'
import { Catalog } from './admin/Catalog'
import { Library, MediaProvider } from './admin/Media'
import { OrderHistory, DeleteOrder } from './admin/OrderHistory'
import { OrderDialog, Orders } from './admin/Orders'
import {
  Hours,
  Mail as MailPage,
  Preferences,
  Printers,
  Website,
  Zones,
  connected,
} from './admin/Settings'
import { validateSchedule } from './times'
import './admin.css'

const pages = {
  orders: ['Bestellungen', ReceiptText, Orders],
  history: ['Alle Bestellungen ansehen', CalendarDays, OrderHistory],
  catalog: ['Speisekarte', BookOpen, Catalog],
  substances: ['Allergene & Zusatzstoffe', ClipboardList, Substances],
  imprint: ['Impressum', Landmark, Imprint],
  images: ['Mediathek', Image, Library],
  website: ['Website', Globe, Website],
  zones: ['Liefergebiete', MapPin, Zones],
  hours: ['Öffnungszeiten', Clock, Hours],
  preferences: ['Bestelleinstellungen', SlidersHorizontal, Preferences],
  devices: ['Geräteverwaltung', Monitor, Devices],
  printer: ['Bon-Drucker', Printer, Printers],
  mail: ['E-Mail', Mail, MailPage],
}
function Language() {
  return (
    <div className="aLanguage" role="group" aria-label="Deutsch / Tiếng Việt">
      <button
        type="button"
        lang="de"
        aria-pressed={language === 'de'}
        onClick={() => chooseLanguage('de')}
      >
        Deutsch
      </button>
      <button
        type="button"
        lang="vi"
        aria-pressed={language === 'vi'}
        onClick={() => chooseLanguage('vi')}
      >
        Tiếng Việt
      </button>
    </div>
  )
}

function Brand() {
  return (
    <div className="aBrand">
      <img src="/admin-192.webp" alt="" />
      <span>
        ASIA MAI<small>{t('Restaurantverwaltung')}</small>
      </span>
    </div>
  )
}

function Login({ start, initError }) {
  const [reveal, toggle] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const password = e.currentTarget.elements.password.value
    setBusy(true)
    setError('')
    try {
      await api('login', { password })
      await start()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="aLogin">
      <Language />
      <div className="aLoginPanel">
        <div className="aLoginBrand">
          <Brand />
          <span>
            <LockKeyhole size={15} />
            {t('Mitarbeiterbereich')}
          </span>
        </div>
        <form onSubmit={submit}>
          <h1>{t('Anmelden')}</h1>
          <p>{t('Bestellungen und Speisekarte verwalten')}</p>
          <label className="aLabel" htmlFor="admin-pw">
            {t('Passwort')}
          </label>
          <div className="aPassword">
            <input
              type={reveal ? 'text' : 'password'}
              id="admin-pw"
              name="password"
              autoComplete="current-password"
              required
            />
            <Button
              icon={reveal ? EyeOff : Eye}
              title={reveal ? t('Passwort ausblenden') : t('Passwort anzeigen')}
              tone="quiet"
              onClick={() => toggle(!reveal)}
            />
          </div>
          {(error || initError) && (
            <p role="alert" className="aError">
              {t(error || initError)}
            </p>
          )}
          <Button type="submit" tone="primary" icon={ArrowRight} disabled={busy}>
            {busy ? t('Anmeldung läuft …') : t('Anmelden')}
          </Button>
        </form>
      </div>
    </main>
  )
}

const empty = { orders: [], jobs: [], device: null }

function Dashboard({ initial, signOut, alerts }) {
  const [base, setBase] = useState(initial)
  const [config, setConfig] = useState(initial)
  const dirty = config !== base
  const [data, setData] = useState(empty)
  const [selected, select] = useState(null)
  const [removing, askDelete] = useState(null)
  const [reload, retryHistory] = useState(0)
  const [tab, setTab] = useState('all')
  const [page, setPage] = useState('orders')
  const [nav, openNav] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [offline, setOffline] = useState(false)
  const [notice, setNotice] = useState('')
  // The tab only correlates heartbeat replies. The HttpOnly credential identifies the device.
  const [terminal] = useState(() => crypto.randomUUID?.() || Math.random().toString(36).slice(2))
  const lastGood = useRef(0)
  const historyVersion = useRef(0)
  const ack = useRef(null)
  const announced = useRef(new Set())
  const poll = useRef(null)
  const [pageTitle, , Page] = pages[page]
  const label = t(pageTitle)
  const pending = data.orders.filter((o) => o.status === 'pending')
  const reviewOrders = data.orders.filter((o) => o.review)
  const ringing = pending.length > 0
  useEffect(() => {
    if (ringing && alerts.sound) return alerts.play(true)
  }, [ringing, alerts.sound, alerts.play])
  const selectedOrder =
    selected && (data.orders.find((o) => o.id === selected.order.id) || selected.order)
  const printJob =
    (selected &&
      data.jobs.filter((j) => j.orderId === selectedOrder.id).sort((a, b) => b.id - a.id)[0]) ||
    selected?.job
  const refresh = useCallback(async () => {
    poll.current?.abort()
    const request = new AbortController()
    poll.current = request
    const timeout = setTimeout(() => request.abort('timeout'), 12000)
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const latest = await api(
          'heartbeat',
          { tab: terminal, sound: alerts.sound, ringing: ringing && alerts.sound, ack: ack.current },
          'POST',
          request.signal,
        )
        if (request.signal.aborted) return
        ack.current = latest.challenge
        if (historyVersion.current !== latest.historyVersion) {
          historyVersion.current = latest.historyVersion
          select((prev) =>
            prev && ['completed', 'rejected', 'cancelled'].includes(prev.order.status) ? null : prev,
          )
        }
        setData(latest)
        setOffline(false)
        lastGood.current = Date.now()
        if (latest.confirmed) break
      }
    } catch {
      if (!request.signal.aborted || request.signal.reason === 'timeout') setOffline(true)
    } finally {
      clearTimeout(timeout)
      if (poll.current === request) {
        poll.current = null
        if (request.more && !request.signal.aborted) refresh()
      }
    }
  }, [alerts.sound, terminal, ringing])

  useEffect(() => {
    // Hide private order data even when the session expires without internet.
    if (!data.expires) return
    const timeout = setTimeout(
      () => window.dispatchEvent(new Event('sessionexpired')),
      Math.max(0, data.expires - Date.parse(data.now)),
    )
    return () => clearTimeout(timeout)
  }, [data.expires, data.now])
  useEffect(() => {
    refresh()
    // SSE continues to deliver events when background timers are throttled.
    // Always retain a fallback for proxies which buffer streaming responses.
    const stream = window.EventSource ? new EventSource('/api/admin/events') : null
    if (stream) {
      stream.onmessage = () => {
        if (poll.current) poll.current.more = true
        else refresh()
      }
      stream.addEventListener('expired', () => {
        stream.close()
        refresh()
      })
    }
    const interval = setInterval(() => {
      if (!poll.current && Date.now() - lastGood.current >= 4500) refresh()
    }, 5000)
    const lost = () => setOffline(true)
    window.addEventListener('offline', lost)
    const events = ['focus', 'online', 'pageshow']
    for (const event of events) window.addEventListener(event, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      stream?.close()
      clearInterval(interval)
      for (const event of events) window.removeEventListener(event, refresh)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('offline', lost)
      poll.current?.abort()
    }
  }, [refresh])
  useEffect(() => {
    document.title = (pending.length ? '(' + pending.length + ') ' : '') + label + ' · ASIA MAI'
    if (selected) {
      // The visible dialog already lists all pending tickets. Dismissing it
      // must not reopen an earlier ticket or silence the alarm.
      announced.current = new Set(pending.map((o) => o.id))
      return
    }
    if (busy || removing) return
    const target = /^#order-(\d+)$/.exec(location.hash)
    if (target && data.now) {
      const order = data.orders.find((o) => o.id === Number(target[1]))
      history.replaceState(null, '', location.pathname)
      if (order) {
        show(order)
        return
      }
      setError('Bestellung nicht gefunden.')
    }
    const candidate = pending.some((o) => !announced.current.has(o.id)) && pending[0]
    if (candidate) {
      announced.current = new Set(pending.map((o) => o.id))
      setActionError('')
      select({ order: candidate })
    }
  }, [data, selected, busy, label, removing])
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3600)
    return () => clearTimeout(timer)
  }, [notice])

  function change(fn) {
    setConfig((prev) => {
      const next = structuredClone(prev)
      fn(next)
      return next
    })
    setError('')
    setNotice('')
  }
  async function canLeave() {
    return !busy && (!dirty || confirmAction(t('Ungespeicherte Änderungen verwerfen?')))
  }
  async function navigate(key) {
    if (key !== page) {
      if (!(await canLeave())) return
      setConfig(base)
      setPage(key)
      setError('')
      window.scrollTo(0, 0)
    }
    openNav(false)
  }
  function show(order, job) {
    announced.current.add(order.id)
    setActionError('')
    select({ order, job })
  }
  async function save(e) {
    e.preventDefault()
    if (busy || !dirty) return
    setBusy(true)
    setError('')
    try {
      validateSchedule(config.schedule)
      const current = await api('config', config, 'PUT')
      setConfig(current)
      setBase(current)
      setNotice('Änderungen gespeichert')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    if (!(await canLeave())) return
    try {
      await api('logout', {})
      signOut()
    } catch (e) {
      setError(e.message)
      openNav(false)
    }
  }
  async function perform(action, reviewed = false, manual = false, extra = {}) {
    if (busy) return
    setBusy(true)
    setActionError('')
    setError('')
    const test = action === 'testprint'
    try {
      await api(
        test ? 'testprint' : 'orders/' + selectedOrder.id + '/' + action,
        test
          ? {}
          : {
              ...extra,
              reviewed,
              manual,
              jobId: printJob?.id,
              dueAt: selectedOrder.dueAt,
              revision: selectedOrder.offer?.revision ?? null,
            },
      )
      await refresh()
      if (
        !test &&
        ['accept', 'reject', 'complete', 'skip', 'release', 'reprint', 'cancel'].includes(action)
      ) {
        const next = pending.find((o) => o.id !== selectedOrder.id)
        select(next ? { order: next } : null)
      }
      setNotice(
        {
          payment: 'Zahlungsstatus gespeichert',
          cancel: 'Bestellung storniert',
          propose: 'Vorschlag zum Versand vorgemerkt',
          withdraw: 'Vorschlag zurückgezogen',
          accept: 'Bestellung angenommen',
          complete: 'Bestellung erledigt',
          reject: 'Bestellung abgelehnt',
          release: 'Druck freigegeben',
          skip: 'Druck übersprungen',
          reprint: 'Nachdruck angefordert',
          testprint: 'Testdruck angefordert',
        }[action],
      )
    } catch (err) {
      if (test) setError(err.message)
      else setActionError(err.message)
    } finally {
      setBusy(false)
    }
  }
  function navigation(key) {
    const [title, Icon] = pages[key]
    return (
      <button
        type="button"
        aria-current={page === key ? 'page' : undefined}
        key={key}
        onClick={() => navigate(key)}
      >
        <Icon aria-hidden="true" size={18} />
        {t(title)}
        {key === 'orders' && pending.length > 0 && <b className="aBadge">{pending.length}</b>}
      </button>
    )
  }
  const editing = page !== 'orders' && page !== 'history'
  return (
    <MediaProvider config={config} change={change}>
      <div className="aLayout">
        {nav && (
          <button
            type="button"
            className="aShade"
            aria-label={t('Menü schließen')}
            onClick={() => openNav(false)}
          />
        )}
        <aside className={'aSidebar' + (nav ? ' isOpen' : '')}>
          <div className="aBetween">
            <Brand />
            <Button
              tone="quiet aMobile"
              icon={X}
              title={t('Menü schließen')}
              onClick={() => openNav(false)}
            />
          </div>
          <nav>
            <div className="aKicker">{t('Restaurant')}</div>
            {Object.keys(pages).slice(0, 5).map(navigation)}
            <div className="aKicker">{t('Einstellungen')}</div>
            {Object.keys(pages).slice(5).map(navigation)}
          </nav>
          <div className="aSideEnd">
            <div>
              <i className={offline ? 'warn' : 'ok'} />
              {offline ? t('Verbindung unterbrochen') : t('Verbunden')}
            </div>
            <div>
              <i className={!offline && connected(data.device) ? 'ok' : 'warn'} />
              {!offline && connected(data.device) ? t('Druckdienst online') : t('Druckdienst offline')}
            </div>
            <InstallDashboard />
            <button type="button" onClick={logout}>
              <LogOut size={18} />
              {t('Abmelden')}
            </button>
          </div>
        </aside>
        <main className="aMain">
          <div className="aTop">
            <div className="aInline">
              <Button
                icon={Menu}
                tone="aMobile"
                title={t('Menü öffnen')}
                onClick={() => openNav(true)}
              />
              <div className="aTitle">
                <span>
                  {new Intl.DateTimeFormat(language, {
                    timeZone: 'Europe/Berlin',
                    dateStyle: 'full',
                  }).format(new Date())}
                </span>
                <h1>{label}</h1>
              </div>
            </div>
            <div className="aInline">
              {pending.length > 0 && (
                <button type="button" className="aBadge aReview" onClick={() => show(pending[0])}>
                  {pending.length} {t('zu prüfen')}
                </button>
              )}
              <Button
                title={alerts.sound ? t('Klingel testen') : t('Ton einschalten')}
                icon={alerts.sound ? Bell : BellOff}
                onClick={() => (alerts.sound ? !ringing && alerts.play(false) : alerts.unlock())}
              />
              {editing ? (
                <Button
                  type="submit"
                  form="admin-settings"
                  icon={Save}
                  tone="primary"
                  disabled={!dirty || busy}
                >
                  {t('Speichern')}
                </Button>
              ) : (
                <Button
                  icon={RefreshCw}
                  title={t('Bestellungen aktualisieren')}
                  onClick={() => {
                    refresh()
                    retryHistory((x) => x + 1)
                  }}
                />
              )}
              <Language />
            </div>
          </div>
          <div className="aContent aStack">
            {offline && (
              <div role="alert" className="aWarning">
                {t(
                  'Verbindung unterbrochen. Der Bestellstand ist möglicherweise veraltet. Die Verbindung wird automatisch wiederhergestellt.',
                )}
              </div>
            )}
            <div className="aOperations" aria-live="polite">
              <div>
                <b className={!offline && data.accepting ? 'aLive' : 'aStop'}>
                  {!offline && data.accepting
                    ? t('Bestellannahme aktiv')
                    : !offline && data.preordering
                      ? t('Nur Vorbestellungen')
                      : t('Bestellannahme gestoppt')}
                </b>
                <small>
                  {data.reason === 'locked'
                    ? t('Freigabe ausstehend')
                    : data.reason === 'printer'
                      ? t('Drucker prüfen')
                      : data.reason === 'dashboard'
                        ? !data.dashboard?.id
                          ? t('Hauptgerät registrieren')
                          : !data.dashboard?.online
                            ? t('Hauptgerät offline')
                            : t('Klingel aktivieren')
                        : data.reason === 'review'
                          ? t('Rückstand prüfen')
                          : data.reason === 'paused'
                            ? t('Manuelle Pause')
                            : data.requirePrinter === false
                              ? t('Vorschau ohne Druckdienst')
                              : 'ASIA MAI'}
                </small>
              </div>
              <div>
                <b>
                  {t('Hauptgerät ·')} {offline || !data.dashboard?.online ? t('Offline') : t('Online')}
                </b>
                <small>
                  {data.dashboard?.lastSeen
                    ? t('Letzter Kontakt') + ' ' + date(data.dashboard.lastSeen)
                    : '–'}
                </small>
              </div>
              <div>
                <b>
                  {t('Druckdienst ·')} {!offline && data.device?.online ? t('Online') : t('Offline')}
                </b>
                <small>
                  {data.device?.lastSeen ? t('Letzter Kontakt') + ' ' + date(data.device.lastSeen) : '–'}
                </small>
              </div>
              <div>
                <b>
                  {t('Drucker ·')} {!offline && data.device?.ready ? t('Bereit') : t('Offline')}
                </b>
                <small>{data.device?.selected || '–'}</small>
              </div>
            </div>
            {!alerts.sound && (
              <div role="alert" className="aWarning aBetween">
                <strong>{t('Kein Alarmton. Zum Empfangen bitte den Ton einschalten.')}</strong>
                <Button icon={Bell} tone="primary" onClick={alerts.unlock}>
                  {t('Ton einschalten')}
                </Button>
              </div>
            )}
            {data.expires - Date.parse(data.now) <= 3600000 && (
              <div className="aWarning" role="alert">
                {t('Anmeldung endet am')} {date(data.expires)}
                {t('. Bitte vor Schichtwechsel erneut anmelden.')}
              </div>
            )}
            {reviewOrders.length > 0 && (
              <div className="aWarning aBetween" role="alert">
                <strong>
                  {reviewOrders.length} {t('· Verspätete oder ungeklärte Bestellungen')}
                </strong>
                <Button
                  onClick={() =>
                    show(reviewOrders.find((o) => o.status === 'pending' || o.held) || reviewOrders[0])
                  }
                >
                  {t('Jetzt prüfen')}
                </Button>
              </div>
            )}
            {data.reason === 'locked' && (
              <div className="aWarning">
                {t('Online-Bestellungen sind bis zur Freigabe am Server gesperrt.')}
              </div>
            )}
            {data.reason === 'paused' && (
              <div className="aWarning">{t('Die Online-Bestellannahme ist pausiert.')}</div>
            )}
            {error && (
              <div className="aWarning aFloating" role="alert">
                {t(error)}
              </div>
            )}
            {dirty && (
              <div className="aDraft">
                {t('Ungespeicherte Änderungen')}{' '}
                <Button
                  tone="quiet"
                  onClick={async () => {
                    if (await canLeave()) {
                      setConfig(base)
                      setError('')
                    }
                  }}
                >
                  {t('Verwerfen')}
                </Button>
              </div>
            )}
            {editing ? (
              <form id="admin-settings" onSubmit={save}>
                <fieldset disabled={busy} className="aStack">
                  <Page
                    refresh={refresh}
                    offline={offline}
                    saved={base}
                    config={config}
                    change={change}
                    data={data}
                    busy={busy}
                    dirty={dirty}
                    testPrint={() => perform('testprint')}
                  />
                </fieldset>
              </form>
            ) : page === 'history' ? (
              <OrderHistory data={data} reload={reload} show={show} askDelete={askDelete} />
            ) : (
              <Orders
                askDelete={askDelete}
                key={data.historyVersion}
                data={data}
                show={show}
                tab={tab}
                setTab={setTab}
                onCleared={async () => {
                  setTab('all')
                  setNotice('Bestellverlauf gelöscht')
                  await refresh()
                }}
              />
            )}
          </div>
        </main>
      </div>
      {selectedOrder && (
        <OrderDialog
          key={selectedOrder.id}
          askDelete={askDelete}
          order={selectedOrder}
          serverNow={data.now}
          pending={pending}
          show={show}
          alerts={alerts}
          manualOnly={!data.requirePrinter}
          job={printJob}
          config={base}
          error={actionError}
          close={() => {
            if (!busy) select(null)
          }}
          perform={perform}
          busy={busy}
        />
      )}
      {removing && (
        <DeleteOrder
          key={'delete-' + removing.id}
          order={removing}
          close={() => askDelete(null)}
          deleted={(id) => {
            askDelete(null)
            select((prev) => (prev?.order.id === id ? null : prev))
            retryHistory((x) => x + 1)
            setNotice('Bestellung gelöscht')
            refresh()
          }}
        />
      )}
      {notice && (
        <div role="status" className="aNotice">
          <Check size={18} />
          {t(notice)}
        </div>
      )}
    </MediaProvider>
  )
}

export default function Admin() {
  const [initial, setInitial] = useState(undefined)
  const [error, setError] = useState('')
  const alerts = useAlerts()
  const [lang, setLang] = useState(language)
  useEffect(() => {
    document.documentElement.lang = lang
    if (!initial) document.title = t('Restaurantverwaltung · ASIA MAI')
    function update() {
      setLang(language)
    }
    window.addEventListener('adminlanguage', update)
    return () => window.removeEventListener('adminlanguage', update)
  }, [lang, initial])
  const [reconnecting, retry] = useState(false)
  const load = useCallback(async () => {
    try {
      setInitial(await api('config', undefined, 'GET', AbortSignal.timeout(10000)))
      retry(false)
      setError('')
    } catch (e) {
      setInitial(null)
      retry(!e.status || e.status >= 500)
      if (e.status !== 401) setError(e.message)
    }
  }, [])
  useEffect(() => {
    const expired = () => {
      setError('Sitzung abgelaufen. Bitte erneut anmelden.')
      setInitial(null)
    }
    window.addEventListener('sessionexpired', expired)
    load()
    return () => window.removeEventListener('sessionexpired', expired)
  }, [load])
  useEffect(() => {
    if (!reconnecting) return
    const id = setInterval(load, 12000)
    window.addEventListener('online', load)
    return () => {
      clearInterval(id)
      window.removeEventListener('online', load)
    }
  }, [reconnecting, load])
  return (
    <div
      className="admin"
      lang={lang}
      onInvalidCapture={fieldError}
      onInputCapture={(e) => e.target.setCustomValidity?.('')}
    >
      {initial === undefined ? (
        <div className="aLogin">{t('Anmeldung wird geprüft …')}</div>
      ) : initial ? (
        <Dashboard initial={initial} alerts={alerts} signOut={() => setInitial(null)} />
      ) : (
        <Login start={load} initError={error} />
      )}
    </div>
  )
}
