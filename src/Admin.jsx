import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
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
import { Button } from './admin/ui'
import { Catalog } from './admin/Catalog'
import { Library, MediaProvider } from './admin/Media'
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
  catalog: ['Speisekarte', BookOpen, Catalog],
  images: ['Mediathek', Image, Library],
  website: ['Website', Globe, Website],
  zones: ['Liefergebiete', MapPin, Zones],
  hours: ['Öffnungszeiten', Clock, Hours],
  preferences: ['Bestelleinstellungen', SlidersHorizontal, Preferences],
  printer: ['Bon-Drucker', Printer, Printers],
  mail: ['E-Mail', Mail, MailPage],
}
const fullDate = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'full' })

function Brand() {
  return (
    <div className="aBrand">
      <img src="/admin-192.webp" alt="" />
      <span>
        ASIA MAI<small>Restaurantverwaltung</small>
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
      <div className="aLoginPanel">
        <div className="aLoginBrand">
          <Brand />
          <span>
            <LockKeyhole size={15} />
            Mitarbeiterbereich
          </span>
        </div>
        <form onSubmit={submit}>
          <h1>Anmelden</h1>
          <p>Bestellungen und Speisekarte verwalten</p>
          <label className="aLabel" htmlFor="admin-pw">
            Passwort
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
              title={reveal ? 'Passwort ausblenden' : 'Passwort anzeigen'}
              tone="quiet"
              onClick={() => toggle(!reveal)}
            />
          </div>
          {(error || initError) && (
            <p role="alert" className="aError">
              {error || initError}
            </p>
          )}
          <Button type="submit" tone="primary" icon={ArrowRight} disabled={busy}>
            {busy ? 'Anmeldung läuft …' : 'Anmelden'}
          </Button>
        </form>
      </div>
    </main>
  )
}

// Browsers allow sound only after an interaction. Do not retain any order
// data or authentication details in browser storage.
function useAlerts() {
  const context = useRef(null)
  const enabled = useRef(true)
  const [sound, setSound] = useState(true)
  const unlock = useCallback(() => {
    if (!window.AudioContext || !enabled.current) return
    try {
      context.current ??= new AudioContext()
      if (context.current.state === 'suspended') context.current.resume().catch(() => {})
    } catch {
      setSound(false)
    }
  }, [])
  useEffect(() => {
    document.addEventListener('pointerdown', unlock)
    document.addEventListener('keydown', unlock)
    return () => {
      document.removeEventListener('pointerdown', unlock)
      document.removeEventListener('keydown', unlock)
      context.current?.close()
      context.current = null
    }
  }, [unlock])
  const ring = useCallback(() => {
    const audio = context.current
    if (!enabled.current || !audio) return
    for (const [k, hz] of [784, 988, 1175].entries()) {
      const gain = audio.createGain()
      const tone = audio.createOscillator()
      tone.frequency.value = hz
      const t = audio.currentTime + k * 0.19
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
      tone.connect(gain)
      gain.connect(audio.destination)
      tone.start(t)
      tone.stop(t + 0.41)
    }
  }, [])
  function toggle() {
    enabled.current = !sound
    setSound(!sound)
    if (!sound) {
      unlock()
      ring()
    }
  }
  return { sound, toggle, ring }
}

const empty = { orders: [], jobs: [], device: null }

function Dashboard({ initial, signOut, alerts }) {
  const [base, setBase] = useState(initial)
  const [config, setConfig] = useState(initial)
  const dirty = config !== base
  const [data, setData] = useState(empty)
  const [selected, select] = useState(null)
  const [tab, setTab] = useState('all')
  const [page, setPage] = useState('orders')
  const [nav, openNav] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [offline, setOffline] = useState(false)
  const [notice, setNotice] = useState('')
  const seen = useRef(new Set())
  const announced = useRef(new Set())
  const poll = useRef(null)
  const [label, , Page] = pages[page]
  const pending = data.orders.filter((o) => o.status === 'pending')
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
      const latest = await api('orders', undefined, 'GET', request.signal)
      if (!request.signal.aborted) {
        setData(latest)
        setOffline(false)
        const waiting = latest.orders.filter((o) => o.status === 'pending')
        if (waiting.some((o) => !seen.current.has(o.id))) alerts.ring()
        seen.current = new Set(waiting.map((o) => o.id))
      }
    } catch {
      if (!request.signal.aborted || request.signal.reason === 'timeout') setOffline(true)
    } finally {
      clearTimeout(timeout)
      if (poll.current === request) poll.current = null
    }
  }, [alerts.ring])

  useEffect(() => {
    refresh()
    const interval = setInterval(() => {
      if (!poll.current) refresh()
    }, 5500)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', refresh)
      poll.current?.abort()
    }
  }, [refresh])
  useEffect(() => {
    document.title = (pending.length ? '(' + pending.length + ') ' : '') + label + ' · ASIA MAI'
    if (selected || busy) return
    const candidate = pending.find((o) => !announced.current.has(o.id))
    if (candidate) {
      announced.current.add(candidate.id)
      setActionError('')
      select({ order: candidate })
    }
  }, [data, selected, busy, label])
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
  function canLeave() {
    return !busy && (!dirty || window.confirm('Ungespeicherte Änderungen verwerfen?'))
  }
  function navigate(key) {
    if (key !== page) {
      if (!canLeave()) return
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
    if (!canLeave()) return
    try {
      await api('logout', {})
      signOut()
    } catch (e) {
      setError(e.message)
      openNav(false)
    }
  }
  async function perform(action) {
    if (busy) return
    setBusy(true)
    setActionError('')
    setError('')
    const test = action === 'testprint'
    try {
      await api(test ? 'testprint' : 'orders/' + selectedOrder.id + '/' + action, {})
      await refresh()
      if (!test) select(null)
      setNotice(
        {
          accept: 'Bestellung angenommen',
          complete: 'Bestellung erledigt',
          reject: 'Bestellung abgelehnt',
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
        {title}
        {key === 'orders' && pending.length > 0 && <b className="aBadge">{pending.length}</b>}
      </button>
    )
  }
  const editing = page !== 'orders'
  return (
    <MediaProvider config={config} change={change}>
      <div className="aLayout">
        {nav && (
          <button
            type="button"
            className="aShade"
            aria-label="Menü schließen"
            onClick={() => openNav(false)}
          />
        )}
        <aside className={'aSidebar' + (nav ? ' isOpen' : '')}>
          <div className="aBetween">
            <Brand />
            <Button
              tone="quiet aMobile"
              icon={X}
              title="Menü schließen"
              onClick={() => openNav(false)}
            />
          </div>
          <nav>
            <div className="aKicker">Restaurant</div>
            {Object.keys(pages).slice(0, 4).map(navigation)}
            <div className="aKicker">Einstellungen</div>
            {Object.keys(pages).slice(4).map(navigation)}
          </nav>
          <div className="aSideEnd">
            <div>
              <i className={offline ? 'warn' : 'ok'} />
              {offline ? 'Verbindung unterbrochen' : 'Verbunden'}
            </div>
            <div>
              <i className={connected(data.device) ? 'ok' : 'warn'} />
              {connected(data.device) ? 'Druckdienst online' : 'Druckdienst offline'}
            </div>
            <button type="button" onClick={logout}>
              <LogOut size={18} />
              Abmelden
            </button>
          </div>
        </aside>
        <main className="aMain">
          <div className="aTop">
            <div className="aInline">
              <Button icon={Menu} tone="aMobile" title="Menü öffnen" onClick={() => openNav(true)} />
              <div className="aTitle">
                <span>{fullDate.format(new Date())}</span>
                <h1>{label}</h1>
              </div>
            </div>
            <div className="aInline">
              {pending.length > 0 && (
                <button type="button" className="aBadge aReview" onClick={() => show(pending[0])}>
                  {pending.length} zu prüfen
                </button>
              )}
              <Button
                title={alerts.sound ? 'Ton ausschalten' : 'Ton einschalten'}
                icon={alerts.sound ? Bell : BellOff}
                onClick={alerts.toggle}
              />
              {editing ? (
                <Button
                  type="submit"
                  form="admin-settings"
                  icon={Save}
                  tone="primary"
                  disabled={!dirty || busy}
                >
                  Speichern
                </Button>
              ) : (
                <Button icon={RefreshCw} title="Bestellungen aktualisieren" onClick={refresh} />
              )}
            </div>
          </div>
          <div className="aContent aStack">
            {offline && (
              <div role="alert" className="aWarning">
                Verbindung unterbrochen. Der Bestellstand ist möglicherweise veraltet. Die Verbindung
                wird automatisch wiederhergestellt.
              </div>
            )}
            {base.schedule.paused && (
              <div className="aWarning">Die Online-Bestellannahme ist pausiert.</div>
            )}
            {error && (
              <div className="aWarning aFloating" role="alert">
                {error}
              </div>
            )}
            {dirty && (
              <div className="aDraft">
                Ungespeicherte Änderungen{' '}
                <Button
                  tone="quiet"
                  onClick={() => {
                    if (canLeave()) {
                      setConfig(base)
                      setError('')
                    }
                  }}
                >
                  Verwerfen
                </Button>
              </div>
            )}
            {editing ? (
              <form id="admin-settings" onSubmit={save}>
                <fieldset disabled={busy} className="aStack">
                  <Page
                    config={config}
                    change={change}
                    data={data}
                    busy={busy}
                    dirty={dirty}
                    testPrint={() => perform('testprint')}
                  />
                </fieldset>
              </form>
            ) : (
              <Orders data={data} show={show} tab={tab} setTab={setTab} />
            )}
          </div>
        </main>
      </div>
      {selectedOrder && (
        <OrderDialog
          key={selectedOrder.id}
          order={selectedOrder}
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
      {notice && (
        <div role="status" className="aNotice">
          <Check size={18} />
          {notice}
        </div>
      )}
    </MediaProvider>
  )
}

export default function Admin() {
  const [initial, setInitial] = useState(undefined)
  const [error, setError] = useState('')
  const alerts = useAlerts()
  const load = useCallback(async () => {
    try {
      setInitial(await api('config'))
      setError('')
    } catch (e) {
      setInitial(null)
      if (e.status !== 401) setError(e.message)
    }
  }, [])
  useEffect(() => {
    document.title = 'Restaurantverwaltung · ASIA MAI'
    const expired = () => setInitial(null)
    window.addEventListener('sessionexpired', expired)
    load()
    return () => window.removeEventListener('sessionexpired', expired)
  }, [load])
  return (
    <div className="admin">
      <link rel="manifest" href="/admin.webmanifest" />
      {initial === undefined ? (
        <div className="aLogin">Anmeldung wird geprüft …</div>
      ) : initial ? (
        <Dashboard initial={initial} alerts={alerts} signOut={() => setInitial(null)} />
      ) : (
        <Login start={load} initError={error} />
      )}
    </div>
  )
}
