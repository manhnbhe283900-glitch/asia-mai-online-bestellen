import { PrintHistory } from './PrintHistory'
import { OwnerAlerts } from './Station'
import { receiptHTML, sample, maxReceiptMargin } from '../receipt'
import { t } from './i18n'
import React from 'react'
import { Plus, Printer } from 'lucide-react'
import { Amount, Button, Field, Remove, Toggle, date } from './ui'
import { ImageChoice } from './Media'

const weekdays = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
const legal = {
  privacy: 'Datenschutzerklärung',
  terms: 'Preise und Bestellbedingungen',
}

export function Website({ config: { site, menu }, change }) {
  const update = (fn) => change((d) => fn(d.site))
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Restaurant')}</h2>
        <ImageChoice
          value={site.logo}
          label={t('Restaurantlogo')}
          required
          set={(v) => update((s) => (s.logo = v))}
        />
        <div className="aBoth">
          <Field
            label={t('Name')}
            value={site.restaurant.name}
            set={(v) => update((s) => (s.restaurant.name = v))}
            required
          />
          <Field
            label={t('Telefon')}
            value={site.restaurant.phone}
            set={(v) => update((s) => (s.restaurant.phone = v))}
            required
          />
        </div>
        <Field
          label={t('Anschrift')}
          value={site.restaurant.address}
          set={(v) => update((s) => (s.restaurant.address = v))}
          required
        />
      </section>
      <section className="aPanel aStack">
        <h2>{t('Startseite')}</h2>
        <h3>{t('Empfehlungen')}</h3>
        <p className="aHint">
          {t(
            'Bis zu vier Artikel anzeigen. Inaktive und gelöschte Artikel werden ausgeblendet. Ohne Auswahl startet die Speisekarte mit allen Gerichten.',
          )}
        </p>
        <div className="aBoth">
          {site.picks.map((id, n) => (
            <label key={n} className="aLabel">
              {t('Empfehlung')} {n + 1}
              <select
                aria-label={t('Empfehlung ') + (n + 1)}
                value={id}
                onChange={(e) => {
                  const code = e.target.value
                  update((s) => (s.picks[n] = code))
                }}
              >
                <option value="">{t('Keine')}</option>
                {menu.map((c) => (
                  <optgroup key={c.id} label={c.name}>
                    {c.items.map((i) => (
                      <option
                        key={i.id}
                        value={i.id}
                        disabled={site.picks.includes(i.id) && id !== i.id}
                      >
                        {i.id} · {i.name}
                        {i.active ? '' : t(' (inaktiv)')}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          ))}
        </div>
        {site.banners.map((banner, n) => (
          <div className="aStack aBorderTop" key={n}>
            <ImageChoice
              value={banner.image}
              label={n ? t('Kleines Banner ') + n : t('Hauptbanner')}
              set={(v) => update((s) => (s.banners[n].image = v))}
            />
            <div className="aBoth">
              <Field
                label={t('Überschrift')}
                value={banner.title}
                set={(v) => update((s) => (s.banners[n].title = v))}
                required
              />
              <Field
                label={t('Untertitel')}
                value={banner.subtitle}
                set={(v) => update((s) => (s.banners[n].subtitle = v))}
              />
            </div>
          </div>
        ))}
      </section>
      <section className="aPanel aStack">
        <h2>{t('Rechtliche Angaben')}</h2>
        <p className="aHint">
          {t('Bitte alle Platzhalter vor dem Verkaufsstart ersetzen und die Angaben prüfen lassen.')}
        </p>
        {Object.entries(legal).map(([field, label]) => (
          <Field
            key={field}
            label={t(label)}
            textarea
            rows={6}
            required
            value={site.legal[field]}
            set={(v) => update((s) => (s.legal[field] = v))}
          />
        ))}
      </section>
    </>
  )
}

export function Zones({ config: { zones }, change }) {
  const add = () => ({ name: '', active: false, min: null })
  return (
    <>
      <div className="aBetween">
        <p className="aHint">{t('Gebiete ohne Mindestbestellwert bleiben inaktiv.')}</p>
        <Button
          icon={Plus}
          onClick={() => change((d) => d.zones.unshift({ zip: '', active: false, areas: [add()] }))}
        >
          {t('Neue PLZ')}
        </Button>
      </div>
      {zones.map((zone, n) => {
        const edit = (fn) => change((d) => fn(d.zones[n]))
        return (
          <section key={n} className="aPanel aStack">
            <div className="aBetween">
              <Field
                label={t('Postleitzahl')}
                inputMode="numeric"
                pattern="[0-9]{5}"
                maxLength="5"
                required
                value={zone.zip}
                set={(v) => edit((z) => (z.zip = v))}
              />
              <Toggle
                label={t('PLZ aktiv')}
                value={zone.active}
                set={(v) => edit((z) => (z.active = v))}
              />
              <Remove
                label={t('PLZ löschen')}
                confirm={t('PLZ ') + zone.zip + t(' und alle enthaltenen Gebiete löschen?')}
                onRemove={() => change((d) => d.zones.splice(n, 1))}
              />
            </div>
            {zone.areas.map((area, k) => {
              const set = (fn) => edit((z) => fn(z.areas[k]))
              return (
                <div key={k} className="aZone aBorderTop">
                  <Field
                    label={t('Liefergebiet')}
                    required
                    value={area.name}
                    set={(v) => set((a) => (a.name = v))}
                  />
                  <Amount
                    label={t('Mindestbestellwert')}
                    optional={!area.active}
                    value={area.min}
                    set={(v) => set((a) => (a.min = v))}
                  />
                  <Toggle
                    label={t('Gebiet aktiv')}
                    value={area.active}
                    set={(v) => set((a) => (a.active = v))}
                    disabled={!area.min && !area.active}
                  />
                  <Remove
                    label={t('Liefergebiet löschen')}
                    confirm={t('Gebiet „') + area.name + t('“ löschen?')}
                    onRemove={() => edit((z) => z.areas.splice(k, 1))}
                  />
                </div>
              )
            })}
            <div>
              <Button icon={Plus} onClick={() => edit((z) => z.areas.push(add()))}>
                {t('Liefergebiet hinzufügen')}
              </Button>
            </div>
          </section>
        )
      })}
    </>
  )
}

const cutoffLabel = 'Letzte Bestellannahme für Lieferungen'
const cutoffHint =
  'Für sofortige Lieferungen je Schicht eine Uhrzeit (HH:MM) eintragen, durch Kommas getrennt. Die letzte Minute zählt mit. Ohne Eintrag gelten die Lieferzeiten.'

export function Hours({ config: { schedule: s }, change }) {
  const update = (fn) => change((d) => fn(d.schedule))
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Wochenplan')}</h2>
        <p className="aHint">
          {t(
            'Alle Zeiten gelten in Seevetal. Mehrere Zeiträume mit Komma trennen, z. B. 12:00-14:30,17:00-21:00. Leere Öffnungs-, Liefer- oder Mittagstischzeiten bedeuten geschlossen.',
          )}
        </p>
        <p className="aHint">{t(cutoffHint)}</p>
        <div className="aHours">
          {weekdays.map((day, n) => (
            <div key={day}>
              <strong>{t(day)}</strong>
              {Object.entries({
                opening: t('Öffnungszeiten'),
                delivery: t('Lieferzeiten'),
                deliveryCutoffs: t(cutoffLabel),
                lunch: t('Mittagstisch'),
              }).map(([key, label]) => (
                <Field
                  key={key}
                  label={t(label)}
                  aria-label={t(day) + ' ' + t(label)}
                  placeholder={t(
                    key === 'deliveryCutoffs' && s.delivery[n] ? 'Schichtende' : 'Geschlossen',
                  )}
                  value={s[key][n]}
                  set={(v) => update((a) => (a[key][n] = v))}
                />
              ))}
            </div>
          ))}
        </div>
      </section>
      <section className="aPanel aStack">
        <div className="aBetween">
          <h2>{t('Sonderöffnungszeiten')}</h2>
          <Button
            icon={Plus}
            onClick={() =>
              update((a) =>
                a.special.push({ date: '', opening: '', delivery: '', deliveryCutoffs: '', lunch: '' }),
              )
            }
          >
            {t('Sondertag hinzufügen')}
          </Button>
        </div>
        <p className="aHint">
          {t('Diese Zeiten ersetzen den Wochenplan für das Datum. Feiertage bleiben ohne Mittagstisch.')}
        </p>
        {!!s.special.length && <p className="aHint">{t(cutoffHint)}</p>}
        {s.special.map((rule, i) => (
          <div className="aStack aSubPanel" key={i}>
            <div className="aBetween">
              <Field
                type="date"
                label={t('Datum')}
                required
                value={rule.date}
                set={(v) => update((a) => (a.special[i].date = v))}
              />
              <Remove
                label={t('Datum entfernen')}
                onRemove={() => update((a) => a.special.splice(i, 1))}
              />
            </div>
            {Object.entries({
              opening: 'Öffnungszeiten',
              delivery: 'Lieferzeiten',
              deliveryCutoffs: cutoffLabel,
              lunch: 'Mittagstisch',
            }).map(([field, label]) => (
              <Field
                key={field}
                label={t(label)}
                placeholder={
                  field === 'deliveryCutoffs'
                    ? t(rule.delivery ? 'Schichtende' : 'Geschlossen')
                    : undefined
                }
                value={rule[field]}
                set={(v) => update((a) => (a.special[i][field] = v))}
              />
            ))}
          </div>
        ))}
      </section>
      {['holidays', 'closures'].map((field) => (
        <section className="aPanel aStack" key={field}>
          <div className="aBetween">
            <h2>{field === 'holidays' ? t('Feiertage') : t('Betriebsferien & Ruhetage')}</h2>
            <Button icon={Plus} onClick={() => update((a) => a[field].push(''))}>
              {t('Datum hinzufügen')}
            </Button>
          </div>
          <p className="aHint">
            {field === 'holidays'
              ? t('An Feiertagen entfällt der Mittagstisch. Sonstige Öffnungszeiten bleiben gültig.')
              : t('An diesen Tagen bleibt das Restaurant vollständig geschlossen.')}
          </p>
          {field === 'holidays' && (
            <Toggle
              label={t('Gesetzliche Feiertage in Niedersachsen berücksichtigen')}
              value={s.autoHolidays}
              set={(v) => update((a) => (a.autoHolidays = v))}
            />
          )}
          <div className="aInline">
            {s[field].map((day, n) => (
              <div className="aInline" key={n}>
                <Field
                  label={field === 'holidays' ? t('Zusätzlicher Feiertag') : t('Ruhetag')}
                  type="date"
                  required
                  value={day}
                  set={(v) => update((a) => (a[field][n] = v))}
                />
                <Remove
                  label={t('Datum entfernen')}
                  onRemove={() => update((a) => a[field].splice(n, 1))}
                />
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

export function Preferences({ config, change }) {
  const minute = (name, label, min, max) => (
    <Field
      label={t(label)}
      type="number"
      required
      min={min}
      max={max}
      value={config.schedule[name]}
      set={(v) => change((d) => (d.schedule[name] = v === '' ? null : Number(v)))}
    />
  )
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Bestellannahme')}</h2>
        <Field
          label={t('Bei Verbindungsverlust pausieren nach (Sekunden)')}
          type="number"
          min={30}
          max={900}
          required
          value={config.timeoutSeconds}
          set={(v) => change((d) => (d.timeoutSeconds = v === '' ? null : Number(v)))}
        />
        <p className="aHint">
          {t(
            '30 bis 900 Sekunden. Standard 120 Sekunden. Eine manuelle Pause bleibt auch nach dem Wiederverbinden aktiv.',
          )}
        </p>
        <Toggle
          label={t('Online-Bestellungen pausieren')}
          value={config.schedule.paused}
          set={(v) => change((d) => (d.schedule.paused = v))}
        />
        <Toggle
          label={t('Kleine Bestellungen automatisch annehmen')}
          value={config.autoAccept}
          set={(v) => change((d) => (d.autoAccept = v))}
        />
        <Amount
          zero
          label={t('Automatisch annehmen bis einschließlich')}
          value={config.threshold}
          set={(v) => change((d) => (d.threshold = v))}
        />
        <p className="aHint">
          {t(
            'Größere Bestellungen müssen Sie manuell annehmen. Bei deaktivierter Automatik müssen Sie jede Bestellung bestätigen.',
          )}
        </p>
      </section>
      <section className="aPanel aStack">
        <h2>{t('Vorbestellungen')}</h2>
        <p className="aHint">
          {t(
            'Für „Sofort“ gelten die Öffnungs- bzw. Lieferzeiten und der Bestellschluss für Lieferungen. Die Vorlaufzeit gilt für geplante Bestellungen.',
          )}
        </p>
        {['pickup', 'delivery'].map((mode) => (
          <div key={mode} className="aStack aBorderTop">
            <h3>{mode === 'pickup' ? t('Abholung') : t('Lieferung')}</h3>
            <div className="aBoth">
              {minute(mode + 'Min', t('Vorlaufzeit in Minuten'), 1, 480)}
              {minute(mode + 'Step', t('Zeitabstand in Minuten'), 5, 120)}
            </div>
          </div>
        ))}
        {minute('days', t('Wie viele Tage im Voraus kann bestellt werden?'), 1, 30)}
      </section>
    </>
  )
}

export function Mail({ config, change, dirty }) {
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Bestellbestätigungen')}</h2>
        <div className={config.smtpConfigured ? 'aSuccess' : 'aWarning'}>
          {config.smtpConfigured
            ? t('SMTP auf dem Server eingerichtet.')
            : t(
                'SMTP ist noch nicht eingerichtet. Die Zugangsdaten müssen auf dem Server hinterlegt werden.',
              )}
        </div>
        <Toggle
          label={t('Bestätigung per E-Mail senden')}
          value={config.mailEnabled}
          set={(v) => change((d) => (d.mailEnabled = v))}
        />
        <p className="aHint">
          {t(
            'Offene Bestellungen erhalten eine Eingangsbestätigung. Nach Annahme oder Ablehnung senden wir die Entscheidung. Automatische Annahmen erhalten nur die Bestätigung.',
          )}
        </p>
      </section>
      <OwnerAlerts config={config} change={change} dirty={dirty} />
    </>
  )
}

export const printStates = {
  queued: 'Wartet',
  claimed: 'In Bearbeitung',
  printed: 'Gedruckt',
  failed: 'Fehler',
  unknown: 'Unklar',
}
export const connected = (device) => device?.online

const marginLabels = {
  left: 'Linker Rand (mm)',
  right: 'Rechter Rand (mm)',
  top: 'Oberer Rand (mm)',
  bottom: 'Unterer Rand (mm)',
}

export function Printers({
  config: { printer, printConfigured, site },
  change,
  data: { device, jobs },
  testPrint,
  busy,
  dirty,
}) {
  const set = (name) => (value) =>
    change((d) => {
      d.printer[name] = value
      if (name === 'width')
        Object.assign(d.printer, value === 80 ? { left: 4, right: 4 } : { left: 5, right: 5 })
    })
  const content = Math.round((printer.width - printer.left - printer.right) * 10) / 10
  const marginsValid = Object.keys(marginLabels).every((key) => {
    const value = printer[key]
    return Number.isFinite(value) && value >= 0 && value <= maxReceiptMargin
  })
  const valid = marginsValid && content >= 32
  const preview = React.useMemo(() => {
    const now = new Date()
    return valid ? receiptHTML(sample(now), printer, now, site.restaurant) : ''
  }, [printer, site.restaurant, valid])
  function select(key, label, values) {
    return (
      <label className="aLabel">
        {label}
        <select
          value={printer[key]}
          onChange={(e) => set(key)(key === 'font' ? e.target.value : Number(e.target.value))}
        >
          {values.map((v) => (
            <option value={v} key={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <>
      <section className="aPanel aStack">
        <div className="aBetween">
          <h2>{t('Verbindung')}</h2>
          <span className={'aTag ' + (connected(device) ? 'ok' : 'warn')}>
            {connected(device) ? t('Verbunden') : t('Offline')}
          </span>
        </div>
        {!printConfigured && (
          <p className="aWarning">
            {t(
              'Druckdienst noch nicht eingerichtet. Bitte zuerst den Zugangsschlüssel auf Server und Windows-PC hinterlegen.',
            )}
          </p>
        )}
        <p className="aHint">
          {device?.lastSeen
            ? t('Letzte Meldung am ') + date(device.lastSeen) + ' · ' + t(device.status)
            : t('Noch kein Kontakt zum Druckdienst.')}
        </p>
        <Field
          label={t('Windows-Drucker')}
          list="admin-printers"
          value={printer.name}
          set={set('name')}
          placeholder={t('Auswahl am Windows-PC')}
        />
        <datalist id="admin-printers">
          {device?.printers?.map((name) => (
            <option value={name} key={name} />
          ))}
        </datalist>
        <p className="aHint">
          {t('Einen installierten Drucker wählen oder das Feld für die lokale Auswahl leer lassen.')}
        </p>
        <div className="aBoth">
          {select('width', t('Papierbreite in mm'), [58, 80])}
          {select('copies', t('Anzahl der Kopien'), [1, 2, 3])}
          {select('font', t('Schriftart'), ['Arial', 'Verdana', 'Tahoma', 'Courier New'])}
          {select('size', t('Schriftgröße in pt'), [8, 9, 10, 11, 12])}
        </div>
        <div className="aBoth aReceiptMargins">
          {Object.entries(marginLabels).map(([key, label]) => (
            <Field
              key={key}
              type="number"
              step="0.1"
              min="0"
              max={maxReceiptMargin}
              required
              label={t(label)}
              value={printer[key]}
              set={(v) => set(key)(v === '' ? null : Number(v))}
            />
          ))}
        </div>
        <p className={valid ? 'aHint' : 'aWarning'}>
          {valid ? (
            <>
              <strong>
                {t('Inhaltsbreite')} · {content} mm
              </strong>{' '}
              · {t('Ab Papierkante gemessen. Der Treiberrand wird nicht addiert.')}
            </>
          ) : !marginsValid ? (
            t('Jeder Rand muss zwischen 0 und 30 mm liegen.')
          ) : (
            t('Mindestens 32 mm Druckbreite erforderlich.')
          )}
        </p>
        {device?.ready && device.geometry && !dirty && (
          <p className="aHint">
            {t('Treiber · Papier / Start / Druckbreite')} · {device.geometry.join(' / ')} mm
          </p>
        )}
        <Toggle label={t('Kompaktes Layout')} value={printer.compact} set={set('compact')} />
        {valid && (
          <details className="aPaperPreview">
            <summary>
              {t('Bonvorschau')} · {printer.width} mm
            </summary>
            <iframe title={t('Bon')} className="aReceipt" sandbox="" srcDoc={preview} />
          </details>
        )}
        <div className="aInline">
          <Button icon={Printer} disabled={busy || dirty || !valid || !printConfigured} onClick={testPrint}>
            {t('Testdruck')}
          </Button>
          {dirty && <p className="aHint">{t('Bitte zuerst speichern.')}</p>}
        </div>
      </section>
      <PrintHistory jobs={jobs} states={printStates} />
    </>
  )
}
