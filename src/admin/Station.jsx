import React, { useEffect, useState } from 'react'
import { Monitor, Printer, Server, Trash2, Send } from 'lucide-react'
import { Button, Field, Toggle, date } from './ui'
import { api } from './api'
import { confirmAction, t, language } from './i18n'

function Connection({ title, icon: Icon, name, online, last, note }) {
  return (
    <div className="aDevice">
      <Icon size={22} />
      <div>
        <h3>{t(title)}</h3>
        <strong>{name || '–'}</strong>
        <p className="aHint">
          {t('Letzter Kontakt')} ·{' '}
          {last
            ? new Date(last).toLocaleString(language === 'vi' ? 'vi-VN' : 'de-DE', {
                timeZone: 'Europe/Berlin',
              })
            : '–'}
        </p>
        {note && <p>{note}</p>}
      </div>
      <b className={online ? 'isLive' : ''}>{online ? t('Online') : t('Offline')}</b>
    </div>
  )
}

export function Devices({ config, change, data, refresh, offline }) {
  const [name, setName] = useState('')
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const main = data.dashboard,
    service = data.device
  const here = main?.id && data.stationId === main.id
  async function update(remove) {
    const expected = main.id
    const question = remove
      ? 'Hauptgerät abmelden?'
      : expected
        ? 'Bisheriges Hauptgerät durch dieses Gerät ersetzen?'
        : 'Dieses Gerät als Hauptgerät bestätigen?'
    if (!(await confirmAction(t(question)))) return
    setBusy(true)
    setIssue('')
    try {
      await api('device', { expected, confirm: true, remove, name })
      setName('')
      await refresh()
    } catch (e) {
      setIssue(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Geräteübersicht')}</h2>
        <Connection
          title="Hauptgerät – Dashboard"
          icon={Monitor}
          name={main?.name || t('Nicht registriert')}
          online={!offline && main?.online}
          last={main?.lastSeen}
          note={here ? t('Dieses Gerät') : null}
        />
        <Connection
          title="PrintService"
          icon={Server}
          name={service?.name}
          online={!offline && service?.online}
          last={service?.lastSeen}
        />
        <Connection
          title="Bondrucker"
          icon={Printer}
          name={service?.selected || config.printer.name}
          online={!offline && service?.ready}
          last={service?.printerLastSeen}
          note={!offline && service?.online && !service.ready ? t(service.status) : null}
        />
      </section>
      <section className="aPanel aStack">
        <h2>{t('Hauptgerät')}</h2>
        <p>
          {t(
            'Nur dieses Browserprofil meldet den Empfang im Restaurant. Andere Anmeldungen unterdrücken keine E-Mail. Das Dashboard muss geöffnet und angemeldet bleiben.',
          )}
        </p>
        <p className="aHint">
          {t(
            'Verbindung alle 5 Sekunden. Nach 15 Sekunden ohne Antwort gilt das Hauptgerät als offline.',
          )}
        </p>
        {!here && (
          <>
            <Field
              label={t('Gerätename')}
              value={name}
              set={setName}
              maxLength={80}
              placeholder={t('Zum Beispiel Laptop an der Kasse')}
            />
            <div>
              <Button
                icon={Monitor}
                tone="primary"
                disabled={!main || busy || !name.trim() || offline}
                onClick={() => update(false)}
              >
                {t('Dieses Gerät als Hauptgerät festlegen')}
              </Button>
            </div>
          </>
        )}
        {main?.id && (
          <div>
            <Button icon={Trash2} disabled={busy || offline} onClick={() => update(true)}>
              {t('Hauptgerät abmelden')}
            </Button>
          </div>
        )}
        {issue && (
          <p role="alert" className="aError">
            {t(issue)}
          </p>
        )}
      </section>
      <section className="aPanel aStack">
        <Field
          label={t('Name der Druckstation')}
          value={config.printStation}
          set={(v) =>
            change((d) => {
              d.printStation = v
            })
          }
          maxLength={80}
          required
        />
        <p className="aHint">
          {t('Anzeigename des PrintService. Die Druckerauswahl bleibt unverändert.')}
        </p>
      </section>
    </>
  )
}
const labels = {
  new: 'Neue Vorbestellung',
  reminder: 'Erinnerung',
  test: 'Testmail',
  queued: 'Wartet',
  sending: 'Wird gesendet',
  failed: 'Fehler',
  sent: 'Vom Mailserver angenommen',
  unknown: 'Unklar',
  awaiting: 'Warte auf Hauptgerät',
}
export function OwnerAlerts({ config, change, dirty }) {
  const settings = config.alerts
  const set = (k) => (v) =>
    change((d) => {
      d.alerts[k] = v
    })
  const [jobs, log] = useState([])
  const [error, warn] = useState('')
  const [sending, busy] = useState(false)
  const key = React.useRef(null)
  useEffect(() => {
    let active = true
    const read = async () => {
      try {
        const rows = await api('alerts')
        if (active) log(rows)
      } catch (e) {
        if (active) warn(e.message)
      }
    }
    read()
    const timer = setInterval(read, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])
  async function send() {
    if (!(await confirmAction(t('Testmail an die gespeicherte Adresse senden?')))) return
    busy(true)
    warn('')
    try {
      key.current ||= crypto.randomUUID()
      await api('alerts/test', { version: config.version, key: key.current })
      key.current = null
      log(await api('alerts'))
    } catch (e) {
      warn(e.message)
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Vorbestellungen · Benachrichtigungen')}</h2>
        <Field
          label={t('Empfänger im Restaurant')}
          type="email"
          autoComplete="off"
          maxLength={254}
          value={settings.recipient}
          set={set('recipient')}
          required={settings.offline || settings.reminders}
        />
        <Toggle
          label={t('Neue Vorbestellungen per E-Mail bei offline gemeldetem Hauptgerät')}
          value={settings.offline}
          set={set('offline')}
        />
        <Toggle
          label={t('An unbestätigte Vorbestellungen erinnern')}
          value={settings.reminders}
          set={set('reminders')}
        />
        <Field
          label={t('Minuten vor dem gewünschten Termin')}
          type="number"
          min={1}
          max={1440}
          required
          disabled={!settings.reminders}
          value={settings.minutes}
          set={(v) => set('minutes')(Number(v))}
        />
        <p className="aHint">
          {t(
            'Erinnerungen sind auch bei geöffnetem Dashboard aktiv. Die E-Mail an den Gast wird separat eingestellt.',
          )}
        </p>
        {(!settings.recipient || dirty) && (
          <p className="aHint">{t('Bitte zuerst die Empfängeradresse speichern.')}</p>
        )}
        <div>
          <Button
            icon={Send}
            onClick={send}
            disabled={!config.smtpConfigured || !settings.recipient || dirty || sending}
          >
            {t('Testmail senden')}
          </Button>
        </div>
        {error && (
          <p className="aError" role="alert">
            {t(error)}
          </p>
        )}
      </section>
      <section className="aPanel aStack">
        <h2>{t('Versandprotokoll · Restaurant')}</h2>
        {!jobs.length && <p className="aHint">{t('Noch keine Benachrichtigungen.')}</p>}
        {jobs.map((j) => (
          <div key={j.id} className="aBetween aBorderTop">
            <div>
              <strong>
                {t(labels[j.event])} {j.orderId ? '#' + j.orderId : ''}
              </strong>
              <p className="aHint">
                {date(j.created)} · {t('Versuche')} {j.attempts}
              </p>
            </div>
            <strong className={['failed', 'unknown'].includes(j.state) ? 'aError' : ''}>
              {j.state === 'queued' && j.retryAfter
                ? t('Neuer Versuch') + ' · ' + date(j.retryAfter)
                : t(labels[j.state])}
            </strong>
          </div>
        ))}
      </section>
    </>
  )
}
