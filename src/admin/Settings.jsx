import React from 'react'
import { Plus, Printer } from 'lucide-react'
import { Amount, Button, Field, Remove, Toggle, date } from './ui'
import { ImageChoice } from './Media'

const weekdays = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
const legal = {
  impressum: 'Impressum',
  privacy: 'Datenschutzerklärung',
  allergens: 'Allergene und Zusatzstoffe',
  terms: 'Preise und Bestellbedingungen',
}

export function Website({ config: { site, menu }, change }) {
  const update = (fn) => change((d) => fn(d.site))
  return (
    <>
      <section className="aPanel aStack">
        <h2>Restaurant</h2>
        <ImageChoice
          value={site.logo}
          label="Restaurantlogo"
          required
          set={(v) => update((s) => (s.logo = v))}
        />
        <div className="aBoth">
          <Field
            label="Name"
            value={site.restaurant.name}
            set={(v) => update((s) => (s.restaurant.name = v))}
            required
          />
          <Field
            label="Telefon"
            value={site.restaurant.phone}
            set={(v) => update((s) => (s.restaurant.phone = v))}
            required
          />
        </div>
        <Field
          label="Anschrift"
          value={site.restaurant.address}
          set={(v) => update((s) => (s.restaurant.address = v))}
          required
        />
      </section>
      <section className="aPanel aStack">
        <h2>Startseite</h2>
        <h3>Empfehlungen</h3>
        <p className="aHint">
          Bis zu vier Artikel anzeigen. Inaktive und gelöschte Artikel werden ausgeblendet. Ohne Auswahl
          startet die Speisekarte mit allen Gerichten.
        </p>
        <div className="aBoth">
          {site.picks.map((id, n) => (
            <label key={n} className="aLabel">
              Empfehlung {n + 1}
              <select
                aria-label={'Empfehlung ' + (n + 1)}
                value={id}
                onChange={(e) => {
                  const code = e.target.value
                  update((s) => (s.picks[n] = code))
                }}
              >
                <option value="">Keine</option>
                {menu.map((c) => (
                  <optgroup key={c.id} label={c.name}>
                    {c.items.map((i) => (
                      <option
                        key={i.id}
                        value={i.id}
                        disabled={site.picks.includes(i.id) && id !== i.id}
                      >
                        {i.id} · {i.name}
                        {i.active ? '' : ' (inaktiv)'}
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
              label={n ? 'Kleines Banner ' + n : 'Hauptbanner'}
              set={(v) => update((s) => (s.banners[n].image = v))}
            />
            <div className="aBoth">
              <Field
                label="Überschrift"
                value={banner.title}
                set={(v) => update((s) => (s.banners[n].title = v))}
                required
              />
              <Field
                label="Untertitel"
                value={banner.subtitle}
                set={(v) => update((s) => (s.banners[n].subtitle = v))}
              />
            </div>
          </div>
        ))}
      </section>
      <section className="aPanel aStack">
        <h2>Rechtliche Angaben</h2>
        <p className="aHint">
          Bitte alle Platzhalter vor dem Verkaufsstart ersetzen und die Angaben prüfen lassen.
        </p>
        {Object.entries(legal).map(([field, label]) => (
          <Field
            key={field}
            label={label}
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
        <p className="aHint">Gebiete ohne Mindestbestellwert bleiben inaktiv.</p>
        <Button
          icon={Plus}
          onClick={() => change((d) => d.zones.unshift({ zip: '', active: false, areas: [add()] }))}
        >
          Neue PLZ
        </Button>
      </div>
      {zones.map((zone, n) => {
        const edit = (fn) => change((d) => fn(d.zones[n]))
        return (
          <section key={n} className="aPanel aStack">
            <div className="aBetween">
              <Field
                label="Postleitzahl"
                inputMode="numeric"
                pattern="[0-9]{5}"
                maxLength="5"
                required
                value={zone.zip}
                set={(v) => edit((z) => (z.zip = v))}
              />
              <Toggle label="PLZ aktiv" value={zone.active} set={(v) => edit((z) => (z.active = v))} />
              <Remove
                label="PLZ löschen"
                confirm={'PLZ ' + zone.zip + ' und alle enthaltenen Gebiete löschen?'}
                onRemove={() => change((d) => d.zones.splice(n, 1))}
              />
            </div>
            {zone.areas.map((area, k) => {
              const set = (fn) => edit((z) => fn(z.areas[k]))
              return (
                <div key={k} className="aZone aBorderTop">
                  <Field
                    label="Liefergebiet"
                    required
                    value={area.name}
                    set={(v) => set((a) => (a.name = v))}
                  />
                  <Amount
                    label="Mindestbestellwert"
                    optional={!area.active}
                    value={area.min}
                    set={(v) => set((a) => (a.min = v))}
                  />
                  <Toggle
                    label="Gebiet aktiv"
                    value={area.active}
                    set={(v) => set((a) => (a.active = v))}
                    disabled={!area.min && !area.active}
                  />
                  <Remove
                    label="Liefergebiet löschen"
                    confirm={'Gebiet „' + area.name + '“ löschen?'}
                    onRemove={() => edit((z) => z.areas.splice(k, 1))}
                  />
                </div>
              )
            })}
            <div>
              <Button icon={Plus} onClick={() => edit((z) => z.areas.push(add()))}>
                Liefergebiet hinzufügen
              </Button>
            </div>
          </section>
        )
      })}
    </>
  )
}

export function Hours({ config: { schedule: s }, change }) {
  const update = (fn) => change((d) => fn(d.schedule))
  return (
    <>
      <section className="aPanel aStack">
        <h2>Wochenplan</h2>
        <p className="aHint">
          Alle Zeiten gelten in Seevetal. Mehrere Zeiträume mit Komma trennen, z. B.
          12:00-14:30,17:00-21:00. Ein leeres Feld bedeutet geschlossen.
        </p>
        <div className="aHours">
          {weekdays.map((day, n) => (
            <div key={day}>
              <strong>{day}</strong>
              {Object.entries({
                opening: 'Öffnungszeiten',
                delivery: 'Lieferzeiten',
                lunch: 'Mittagstisch',
              }).map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  aria-label={day + ' ' + label}
                  placeholder="Geschlossen"
                  value={s[key][n]}
                  set={(v) => update((a) => (a[key][n] = v))}
                />
              ))}
            </div>
          ))}
        </div>
      </section>
      {['holidays', 'closures'].map((field) => (
        <section className="aPanel aStack" key={field}>
          <div className="aBetween">
            <h2>{field === 'holidays' ? 'Feiertage' : 'Betriebsferien & Ruhetage'}</h2>
            <Button icon={Plus} onClick={() => update((a) => a[field].push(''))}>
              Datum hinzufügen
            </Button>
          </div>
          <p className="aHint">
            {field === 'holidays'
              ? 'An Feiertagen entfällt der Mittagstisch. Sonstige Öffnungszeiten bleiben gültig.'
              : 'An diesen Tagen bleibt das Restaurant vollständig geschlossen.'}
          </p>
          {field === 'holidays' && (
            <Toggle
              label="Gesetzliche Feiertage in Niedersachsen berücksichtigen"
              value={s.autoHolidays}
              set={(v) => update((a) => (a.autoHolidays = v))}
            />
          )}
          <div className="aInline">
            {s[field].map((day, n) => (
              <div className="aInline" key={n}>
                <Field
                  label={field === 'holidays' ? 'Zusätzlicher Feiertag' : 'Ruhetag'}
                  type="date"
                  required
                  value={day}
                  set={(v) => update((a) => (a[field][n] = v))}
                />
                <Remove label="Datum entfernen" onRemove={() => update((a) => a[field].splice(n, 1))} />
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
      label={label}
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
        <h2>Bestellannahme</h2>
        <Toggle
          label="Online-Bestellungen pausieren"
          value={config.schedule.paused}
          set={(v) => change((d) => (d.schedule.paused = v))}
        />
        <Toggle
          label="Kleine Bestellungen automatisch annehmen"
          value={config.autoAccept}
          set={(v) => change((d) => (d.autoAccept = v))}
        />
        <Amount
          zero
          label="Automatisch annehmen bis einschließlich"
          value={config.threshold}
          set={(v) => change((d) => (d.threshold = v))}
        />
        <p className="aHint">
          Größere Bestellungen müssen Sie manuell annehmen. Bei deaktivierter Automatik müssen Sie jede
          Bestellung bestätigen.
        </p>
      </section>
      <section className="aPanel aStack">
        <h2>Vorbestellungen</h2>
        <p className="aHint">
          Für „Sofort“ gelten die jeweiligen Öffnungs- bzw. Lieferzeiten. Die Vorlaufzeit gilt für
          geplante Bestellungen.
        </p>
        {['pickup', 'delivery'].map((mode) => (
          <div key={mode} className="aStack aBorderTop">
            <h3>{mode === 'pickup' ? 'Abholung' : 'Lieferung'}</h3>
            <div className="aBoth">
              {minute(mode + 'Min', 'Vorlaufzeit in Minuten', 1, 480)}
              {minute(mode + 'Step', 'Zeitabstand in Minuten', 5, 120)}
            </div>
          </div>
        ))}
        {minute('days', 'Wie viele Tage im Voraus kann bestellt werden?', 1, 30)}
      </section>
    </>
  )
}

export function Mail({ config, change }) {
  return (
    <section className="aPanel aStack">
      <h2>Bestellbestätigungen</h2>
      <div className={config.smtpConfigured ? 'aSuccess' : 'aWarning'}>
        {config.smtpConfigured
          ? 'SMTP auf dem Server eingerichtet.'
          : 'SMTP ist noch nicht eingerichtet. Die Zugangsdaten müssen auf dem Server hinterlegt werden.'}
      </div>
      <Toggle
        label="Bestätigung per E-Mail senden"
        value={config.mailEnabled}
        set={(v) => change((d) => (d.mailEnabled = v))}
      />
      <p className="aHint">
        Bei ausstehenden Bestellungen bestätigen wir nur den Eingang. Bei automatisch angenommenen
        Bestellungen bestätigen wir die Annahme. Der Versand setzt eine SMTP-Verbindung voraus.
      </p>
    </section>
  )
}

export const printStates = {
  queued: 'Wartet',
  claimed: 'In Bearbeitung',
  printed: 'Gedruckt',
  failed: 'Fehler',
  unknown: 'Unklar',
}
export const connected = (device) =>
  device?.lastSeen && Date.now() - new Date(device.lastSeen).getTime() < 60000

export function Printers({
  config: { printer, printConfigured },
  change,
  data: { device, jobs },
  testPrint,
  busy,
  dirty,
}) {
  const set = (name) => (value) => change((d) => (d.printer[name] = value))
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
          <h2>Verbindung</h2>
          <span className={'aTag ' + (connected(device) ? 'ok' : 'warn')}>
            {connected(device) ? 'Verbunden' : 'Offline'}
          </span>
        </div>
        {!printConfigured && (
          <p className="aWarning">
            Druckdienst noch nicht eingerichtet. Bitte zuerst den Zugangsschlüssel auf Server und
            Windows-PC hinterlegen.
          </p>
        )}
        <p className="aHint">
          {device?.lastSeen
            ? 'Letzte Meldung am ' + date(device.lastSeen) + ' · ' + device.status
            : 'Noch kein Kontakt zum Druckdienst.'}
        </p>
        <Field
          label="Windows-Drucker"
          list="admin-printers"
          value={printer.name}
          set={set('name')}
          placeholder="Auswahl am Windows-PC"
        />
        <datalist id="admin-printers">
          {device?.printers?.map((name) => (
            <option value={name} key={name} />
          ))}
        </datalist>
        <p className="aHint">
          Einen installierten Drucker wählen oder das Feld für die lokale Auswahl leer lassen.
        </p>
        <div className="aBoth">
          {select('width', 'Papierbreite in mm', [58, 80])}
          {select('copies', 'Anzahl der Kopien', [1, 2, 3])}
          {select('font', 'Schriftart', ['Arial', 'Verdana', 'Tahoma', 'Courier New'])}
          {select('size', 'Schriftgröße in pt', [8, 9, 10, 11, 12])}
        </div>
        <Toggle label="Kompaktes Layout" value={printer.compact} set={set('compact')} />
        <div className="aInline">
          <Button icon={Printer} disabled={busy || dirty || !printConfigured} onClick={testPrint}>
            Testdruck
          </Button>
          {dirty && <p className="aHint">Bitte zuerst speichern.</p>}
        </div>
      </section>
      <section className="aPanel aStack">
        <h2>Druckverlauf</h2>
        <p className="aHint">
          „Gedruckt“ bestätigt die Übergabe an die Windows-Druckwarteschlange. Bitte den tatsächlichen
          Ausdruck am Gerät prüfen.
        </p>
        {!jobs.length && <p className="aHint">Keine Druckaufträge vorhanden.</p>}
        {jobs.map((j) => (
          <div className="aBetween aBorderTop" key={j.id}>
            <div>
              <strong>{j.orderId ? 'Bestellung #' + j.orderId : 'Testdruck'}</strong>
              <p className="aHint">
                Auftrag {j.id} · {date(j.createdAt)}
              </p>
              {j.error && <p className="aError">{j.error}</p>}
            </div>
            <span className={'aTag ' + j.status}>{printStates[j.status]}</span>
          </div>
        ))}
      </section>
    </>
  )
}
