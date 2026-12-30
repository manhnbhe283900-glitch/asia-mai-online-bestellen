import { priceName, defaults, unitPrice } from './prices'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  MapPin,
  Minus,
  Pencil,
  Plus,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react'
import {
  lunchRule,
  timeOptions,
  slots,
  resolveTime,
  formatBerlin,
  deliveryCutoffPassed,
  cutoffMessage,
} from './times.js'
import './checkout.css'

const currency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const euro = (cents) => currency.format(cents / 100)
const modeName = (mode) => (mode === 'delivery' ? 'Lieferung' : 'Abholung')
const timeName = (mode) => (mode === 'delivery' ? 'Lieferzeit' : 'Abholzeit')
const timingKey = (timing) => (!timing ? '' : timing.at || String(timing.minutes || timing.type))
const timeLabel = (timing, mode) => {
  if (!timing) return 'Zeit auswählen'
  if (timing.type === 'now') return mode === 'delivery' ? 'Sofort' : 'Ab sofort'
  if (timing.type === 'relative') return 'In ' + timing.minutes + ' Minuten'
  return formatBerlin(timing.at)
}

function timeError(schedule, mode, timing, lunch, now) {
  if (!timing) return ''
  try {
    resolveTime(schedule, mode, timing, lunch, now)
    return ''
  } catch (error) {
    return error.message
  }
}

function Hint({ children, warning = false }) {
  return (
    <div className={'ck-hint' + (warning ? ' ck-warn' : '')} role={warning ? 'alert' : 'note'}>
      {warning ? <CircleAlert /> : <Clock3 />}
      <span>{children}</span>
    </div>
  )
}

function TimePicker({ schedule, mode, timing, onChange, lunch, now }) {
  const minute = Math.floor(now.getTime() / 60000)
  const { relative, dates } = useMemo(() => {
    const relative = timeOptions(schedule, mode, lunch, now)
    const dates = new Map()
    for (const { label, timing } of slots(schedule, mode, lunch, now)) {
      const [date, time] = label.split(' · ')
      if (!dates.has(date)) dates.set(date, [])
      dates.get(date).push({ label: time, timing })
    }
    return { relative, dates }
  }, [schedule, mode, lunch, minute])

  const endDate = timing?.type === 'fixed' ? formatBerlin(timing.at).split(' · ')[0] : ''
  const [pickedDate, setPickedDate] = useState(endDate)
  const [planned, setPlanned] = useState(!!endDate)
  const fixed = planned || !relative.length
  const date = dates.has(pickedDate) ? pickedDate : dates.keys().next().value
  const times = dates.get(date) || []
  const error = timeError(schedule, mode, timing, lunch, now)
  if (schedule.paused) return <Hint warning>Wir nehmen zurzeit keine Bestellungen an.</Hint>
  const cutoff = mode === 'delivery' && deliveryCutoffPassed(schedule, now)
  if (!relative.length && !dates.size) {
    return (
      <Hint warning>
        {cutoff && 'Die Bestellannahme für sofortige Lieferungen ist für diese Schicht beendet. '}
        Aktuell ist {lunch ? 'für den Mittagstisch ' : ''}keine {modeName(mode)} möglich.
      </Hint>
    )
  }

  return (
    <section className="ck-block ck-time">
      <h3>
        <Clock3 />
        {timeName(mode)}
      </h3>
      {error ? (
        <Hint warning>{error}</Hint>
      ) : cutoff ? (
        <p>{cutoffMessage}</p>
      ) : lunch ? (
        <p>Wir zeigen dir die verfügbaren Zeiten für den Mittagstisch.</p>
      ) : (
        !relative.some((o) => o.timing.type === 'now') && (
          <p>
            {mode === 'delivery'
              ? 'Unser Lieferservice ist derzeit nicht verfügbar. Eine Vorbestellung für die nächste Lieferzeit ist möglich.'
              : 'Eine sofortige Abholung ist gerade nicht möglich. Du kannst vorbestellen.'}
          </p>
        )
      )}
      {mode === 'pickup' && timing?.type === 'now' && !error && (
        <p>Die Zubereitungszeit beträgt je nach Gericht ca. 5–10 Minuten.</p>
      )}
      {(!timing || error) &&
        !relative.some((o) => o.timing.type === 'now') &&
        (dates.size > 0 || relative.length > 0) && (
          <p>
            Nächster Termin ·{' '}
            {formatBerlin(
              new Date(
                Math.min(
                  relative.length ? +now + relative[0].timing.minutes * 60000 : Infinity,
                  dates.size ? Date.parse(dates.values().next().value[0].timing.at) : Infinity,
                ),
              ),
            )}
          </p>
        )}
      {!!relative.length && (
        <label>
          Wann?
          <select
            value={fixed ? 'fixed' : error ? '' : timingKey(timing)}
            required
            onChange={(event) => {
              const key = event.target.value
              setPlanned(key === 'fixed')
              onChange(relative.find((o) => timingKey(o.timing) === key)?.timing || null)
            }}
          >
            <option value="" disabled>
              Bitte wählen
            </option>
            {relative.map((o) => (
              <option key={timingKey(o.timing)} value={timingKey(o.timing)}>
                {o.label}
              </option>
            ))}
            {!!dates.size && <option value="fixed">Vorbestellen · Datum und Uhrzeit</option>}
          </select>
        </label>
      )}
      {fixed && !!dates.size && (
        <div className="ck-pair">
          <label>
            Datum
            <select
              required
              value={date}
              onChange={(event) => {
                setPickedDate(event.target.value)
                onChange(null)
              }}
            >
              {[...dates.keys()].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            Uhrzeit
            <select
              required
              value={error ? '' : timing?.at || ''}
              onChange={(event) => {
                onChange(times.find((t) => t.timing.at === event.target.value)?.timing || null)
              }}
            >
              <option value="" disabled>
                Bitte wählen
              </option>
              {times.map(({ label, timing }) => (
                <option key={timing.at} value={timing.at}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {timing?.type === 'relative' && !error && (
        <p>Die {timing.minutes} Minuten zählen ab dem Absenden deiner Bestellung.</p>
      )}
    </section>
  )
}

function Counter({ quantity, onChange, name, max = 50 }) {
  return (
    <div className="ck-counter" role="group" aria-label={'Anzahl ' + name}>
      <button
        type="button"
        disabled={quantity === 1}
        aria-label={'Weniger ' + name}
        onClick={() => onChange(quantity - 1)}
      >
        <Minus />
      </button>
      <output>{quantity}</output>
      <button
        type="button"
        disabled={quantity >= max}
        aria-label={'Mehr ' + name}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus />
      </button>
    </div>
  )
}

const emptyCustomer = { name: '', phone: '', email: '', street: '', house: '', zip: '', area: '' }
const activeAreas = (zones, zip) =>
  zones
    .find((z) => z.active && z.zip === zip)
    ?.areas.filter((area) => area.active && Number.isInteger(area.min)) || []

const customerKey = 'asia-mai.customer.v1'
const contactKeys = ['name', 'phone', 'email']
function customerFields(customer, delivery) {
  const keys = delivery ? Object.keys(emptyCustomer) : contactKeys
  return Object.fromEntries(keys.map((k) => [k, customer[k]]))
}

function readCustomer() {
  try {
    const entry = JSON.parse(localStorage.getItem(customerKey))
    if (!entry) return null
    if (!Number.isFinite(entry.until) || entry.until <= Date.now()) {
      localStorage.removeItem(customerKey)
      return null
    }
    const fields = customerFields(entry.fields, !!entry.fields.zip)
    if (Object.values(fields).every((v) => typeof v === 'string' && v.trim() && v.length <= 254))
      return fields
  } catch {
    // Storage is optional, including in private browsing.
  }
  return null
}

function saveCustomer({ customer, mode }) {
  try {
    const fields = customerFields(customer, mode === 'delivery')
    const previous = mode === 'pickup' && readCustomer()
    const until = Date.now() + 90 * 86400000
    // A pickup by the same customer should not erase a still-valid delivery address.
    if (previous?.zip && contactKeys.every((k) => previous[k] === fields[k]))
      return true
    localStorage.setItem(customerKey, JSON.stringify({ fields, until }))
    return true
  } catch {
    return false
  }
}

function normalizedValue(key, value) {
  if (key === 'phone') return value.replace(/\D/g, '')
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
}

function completion(fields, key, saved, delivery, zones) {
  if (!saved || !key) return null
  const sameArea = delivery && saved.zip && saved.zip === fields.zip && saved.area === fields.area &&
    activeAreas(zones, saved.zip).some((a) => a.name === saved.area)
  const keys = sameArea ? [...contactKeys, 'street', 'house'] : contactKeys
  if (!keys.includes(key) || fields[key] === saved[key] ||
      !normalizedValue(key, saved[key]).startsWith(normalizedValue(key, fields[key]))) return null

  // Keep the user's own edits. Never combine different addresses or contacts automatically.
  const next = { ...fields, [key]: saved[key] }
  const compatible = keys.every((k) => k === key || !fields[k] ||
    normalizedValue(k, fields[k]) === normalizedValue(k, saved[k]))
  if (compatible) {
    for (const k of keys) if (!next[k]) next[k] = saved[k]
  }
  return next
}

function Address({ shop, profile, initialZip, initialMode, lunch, now, submit, hasItem, editing }) {
  const [focus, setFocus] = useState(null)
  const [saved, setSaved] = useState(readCustomer)
  const [notice, setNotice] = useState('')
  const [mode, setMode] = useState(initialMode)
  const [fields, setFields] = useState({
    ...emptyCustomer,
    ...profile?.customer,
    ...(initialZip && initialZip !== profile?.customer.zip ? { zip: initialZip, area: '', street: '', house: '' } : {}),
  })
  const [pickupTime, setPickupTime] = useState(profile?.mode === 'pickup' ? profile.timing : null)
  const areas = activeAreas(shop.zones, fields.zip)
  const area = areas.find((a) => a.name === fields.area)
  const delivery = mode === 'delivery'
  const ready = delivery ? !!area : mode === 'pickup'
  const invalidTime = !delivery && timeError(shop.schedule, mode, pickupTime, lunch, now)
  const proposal = completion(fields, focus, saved, delivery, shop.zones)
  function suggest(...names) {
    if (!proposal || !names.includes(focus)) return null
    const title = names.length > 1 && proposal.street === saved.street && proposal.house === saved.house
      ? saved.street + ' ' + saved.house : saved[focus]
    const several = Object.keys(proposal).some((k) => k !== focus && proposal[k] !== fields[k])
    return (
      <button
        type="button"
        data-previous-order=""
        style={{
          width: '100%', minHeight: 48, padding: '9px 12px', borderRadius: 10,
          background: 'var(--ck-wash)', border: '1px solid var(--ck-rule)',
          textAlign: 'left', justifyContent: 'space-between', flexWrap: 'wrap',
        }}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const next = completion(fields, focus, readCustomer(), delivery, shop.zones)
          if (next && Object.keys(proposal).every((k) => next[k] === proposal[k])) {
            setFields(next)
            setNotice('')
          } else {
            setSaved(readCustomer())
            setNotice('Angaben nicht mehr aktuell. Bitte erneut auswählen.')
          }
          setFocus(null)
        }}
      >
        <span style={{ overflowWrap: 'anywhere' }}>{title}</span>
        <span style={{ fontSize: 13, color: 'var(--ck-red)' }}>
          {several ? 'Angaben übernehmen' : 'Übernehmen'}
        </span>
      </button>
    )
  }
  const field = (name) => ({
    name,
    required: true,
    value: fields[name],
    onFocus: () => {
      setSaved(readCustomer())
      setFocus(name)
    },
    onClick: () => setFocus(name),
    onChange: (e) => {
      setFocus(name)
      const cleared = name === 'zip' || name === 'area' ? { street: '', house: '' } : {}
      setFields({ ...fields, ...cleared, [name]: e.target.value, ...(name === 'zip' && { area: '' }) })
    },
  })

  function save(event) {
    event.preventDefault()
    if (!ready || (!delivery && (!pickupTime || invalidTime))) return
    const keys = delivery ? Object.keys(emptyCustomer) : ['name', 'phone', 'email']
    const customer = Object.fromEntries(keys.map((key) => [key, fields[key].trim()]))
    const timing = delivery ? (profile?.mode === mode ? profile.timing : null) : pickupTime
    submit({ mode, customer, timing })
  }

  return (
    <form className="ck-form" onSubmit={save}>
      <div className="ck-content">
        <div className="ck-mode" role="group" aria-label="Bestellart">
          <button type="button" aria-pressed={delivery} onClick={() => setMode('delivery')}>
            <Truck />
            Lieferung
          </button>
          <button type="button" aria-pressed={mode === 'pickup'} onClick={() => setMode('pickup')}>
            <ShoppingBag />
            Abholung
          </button>
        </div>
        {!mode && <p>Wähle deine Bestellart, um fortzufahren.</p>}
        {delivery && (
          <section className="ck-block">
            <h3>
              <MapPin />
              Liefergebiet
            </h3>
            <label>
              Postleitzahl
              <select {...field('zip')} autoComplete="postal-code">
                <option value="" disabled>
                  PLZ auswählen
                </option>
                {shop.zones
                  .filter((z) => z.active)
                  .map((z) => (
                    <option key={z.zip}>{z.zip}</option>
                  ))}
              </select>
            </label>
            {fields.zip &&
              (areas.length ? (
                <label>
                  Liefergebiet
                  <select {...field('area')}>
                    <option value="" disabled>
                      Ort auswählen
                    </option>
                    {areas.map((a) => (
                      <option key={a.name} value={a.name}>
                        D-{fields.zip} {a.name} – ab {euro(a.min)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <Hint warning>An diese PLZ liefern wir zurzeit nicht.</Hint>
              ))}
            {area && (
              <p>
                Mindestbestellwert für {area.name} <strong>{euro(area.min)}</strong>
              </p>
            )}
          </section>
        )}
        {mode && !delivery && (
          <div className="ck-venue">
            <Store />
            <div>
              <strong>{shop.site.restaurant.name}</strong>
              <p>{shop.site.restaurant.address}</p>
            </div>
          </div>
        )}
        {ready && (
          <>
            <section
              className="ck-block"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setFocus(null)
              }}
              onKeyDown={(e) => {
                if (!proposal) return
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  setFocus(null)
                } else if (e.key === 'ArrowDown' && e.target.tagName === 'INPUT') {
                  e.preventDefault()
                  e.currentTarget.querySelector('[data-previous-order]')?.focus()
                }
              }}
            >
              <h3>Deine Angaben</h3>
              <label>
                Vor- und Nachname
                <input {...field('name')} autoComplete="name" pattern=".*\S.*" maxLength={120} />
              </label>
              {suggest('name')}
              <label>
                Telefonnummer
                <input
                  {...field('phone')}
                  type="tel"
                  autoComplete="tel"
                  pattern="(?:[^0-9]*[0-9]){4,}[^0-9]*"
                  title="Bitte gib deine Telefonnummer mit Ortsvorwahl ein."
                />
              </label>
              {suggest('phone')}
              {delivery && (
                <div className="ck-pair ck-street">
                  <label>
                    Straße
                    <input
                      {...field('street')}
                      autoComplete="address-line1"
                      pattern=".*\S.*"
                      maxLength={160}
                    />
                  </label>
                  <label>
                    Hausnummer
                    <input
                      {...field('house')}
                      autoComplete="address-line2"
                      pattern=".*\S.*"
                      maxLength={30}
                    />
                  </label>
                </div>
              )}
              {delivery && suggest('street', 'house')}
              <label>
                E-Mail-Adresse
                <input {...field('email')} type="email" autoComplete="email" maxLength={254} />
              </label>
              {suggest('email')}
              <p>
                Nach einer erfolgreichen Bestellung merken wir uns deine Kontaktdaten und ggf. die
                Lieferadresse für Vorschläge in diesem Browser bis zu 90 Tage. Andere Nutzer dieses
                Browsers können sie sehen.{' '}
                {saved && (
                  <button type="button" className="ck-link" onMouseDown={(e) => e.preventDefault()} onClick={() => {
                    try {
                      localStorage.removeItem(customerKey)
                      setSaved(null)
                      setNotice('Gespeicherte Angaben gelöscht.')
                    } catch {
                      setNotice('Löschen nicht möglich. Bitte Browser-Einstellungen prüfen.')
                    }
                  }}>Gespeicherte Angaben löschen</button>
                )}
                <span role="status">{notice}</span>
              </p>
              <p>
                Wir verwenden deine Angaben zur Bearbeitung deiner Bestellung.{' '}
                <a href="/datenschutz" target="_blank" rel="noopener">
                  Datenschutz
                </a>
              </p>
            </section>
            {!delivery && (
              <TimePicker
                mode={mode}
                schedule={shop.schedule}
                timing={pickupTime}
                lunch={lunch}
                now={now}
                onChange={setPickupTime}
              />
            )}
          </>
        )}
      </div>
      {mode && (
        <footer className="ck-footer">
          <button
            className="ck-action"
            type="submit"
            disabled={!ready || (!delivery && (!pickupTime || !!invalidTime)) || shop.schedule.paused}
          >
            {editing ? 'Angaben übernehmen' : hasItem ? 'Weiter zum Gericht' : 'Zur Speisekarte'}{' '}
            <ArrowRight />
          </button>
        </footer>
      )}
    </form>
  )
}

function Prices({ item, options, mode }) {
  return (
    <div className="ck-prices">
      {['pickup', 'delivery'].map((kind) => (
        <div key={kind} aria-current={mode === kind}>
          <span>{priceName(kind)}</span>
          <strong>{euro(unitPrice(item, options, kind))}</strong>
        </div>
      ))}
    </div>
  )
}

function Dish({ item, existing, profile, schedule, now, submit, changeMode, error }) {
  const { mode } = profile
  const [quantity, setQuantity] = useState(existing?.quantity || 1)
  const [choices, setChoices] = useState(existing?.options || defaults(item))
  const [note, setNote] = useState(existing?.note || '')
  const [timing, setTiming] = useState(profile.timing)
  const mustSelectTime =
    mode === 'pickup' && item.lunch && !!timeError(schedule, mode, profile.timing, true, now)
  const amount = unitPrice(item, choices, mode) * quantity
  const missing = item.groups.some((group, i) => group.required && !choices[i])

  function save(e) {
    e.preventDefault()
    if (missing || !item.active) return
    submit({ id: item.id, options: choices, quantity, note: note.trim() }, timing)
  }

  return (
    <form className="ck-form" onSubmit={save}>
      <div className="ck-content">
        <div className="ck-dish">
          {item.image && <img alt={item.name} src={item.image} />}
          <div>
            <p>{item.description}</p>
            {item.allergens && <p className="ck-fine">Allergene und Zusatzstoffe · {item.allergens}</p>}
          </div>
        </div>
        <Prices item={item} options={choices} mode={mode} />
        {!existing && (
          <button className="ck-link ck-end" type="button" onClick={changeMode}>
            Bestellart ändern
          </button>
        )}
        {mustSelectTime && (
          <TimePicker
            mode={mode}
            schedule={schedule}
            timing={timing}
            lunch
            now={now}
            onChange={setTiming}
          />
        )}
        {mode === 'delivery' && item.lunch && (
          <Hint>Wähle an der Kasse eine Lieferzeit innerhalb der Mittagstischzeiten.</Hint>
        )}
        {item.groups.map((group, i) => (
          <fieldset key={i} className="ck-options">
            <legend>
              {group.name} <small>{group.required ? 'Pflichtauswahl' : 'Optional'}</small>
            </legend>
            {group.options.map((option) => {
              const selected = choices[i] === option.name
              return (
                <label key={option.name} className="ck-option">
                  <input
                    type={group.required ? 'radio' : 'checkbox'}
                    name={'group-' + i}
                    checked={selected}
                    required={group.required}
                    onChange={() =>
                      setChoices(
                        choices.map((choice, j) =>
                          i === j ? (selected && !group.required ? '' : option.name) : choice,
                        ),
                      )
                    }
                  />
                  <span>{option.name}</span>
                  {!!option[mode] && <strong>+ {euro(option[mode])}</strong>}
                </label>
              )
            })}
          </fieldset>
        ))}
        <label>
          Anmerkung <small>Optional</small>
          <textarea
            rows={2}
            placeholder="Dein Wunsch an die Küche"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {error && <Hint warning>{error}</Hint>}
      </div>
      <footer className="ck-footer ck-add">
        <Counter quantity={quantity} onChange={setQuantity} name={item.name} />
        <button
          className="ck-action"
          disabled={
            !item.active ||
            (mustSelectTime && (!timing || !!timeError(schedule, mode, timing, true, now)))
          }
          type="submit"
        >
          {existing ? 'Übernehmen' : 'In den Warenkorb'} <span>{euro(amount)}</span>
        </button>
      </footer>
    </form>
  )
}

function Summary({ profile: { mode, customer, timing }, restaurant, edit, compact = false }) {
  const delivery = mode === 'delivery'
  return (
    <section className="ck-summary">
      <div className="ck-between">
        <h3>
          {delivery ? <Truck /> : <ShoppingBag />}
          {modeName(mode)}
        </h3>
        {edit && (
          <button className="ck-link" type="button" onClick={edit}>
            <Pencil />
            Ändern
          </button>
        )}
      </div>
      {!compact && (
        <p>
          {customer.name}
          <br />
          {customer.phone} · {customer.email}
        </p>
      )}
      {delivery ? (
        <p>
          {customer.street} {customer.house}, {customer.zip} {customer.area}
        </p>
      ) : (
        <p>{restaurant.address}</p>
      )}
      {compact && timing && <p>{timeLabel(timing, mode)}</p>}
    </section>
  )
}

function CartLines({ lines, edit, adjust }) {
  return (
    <ul className="ck-lines">
      {lines.map(({ item, line, price, issue }, index) => (
        <li key={index} className={issue ? 'ck-conflict' : ''}>
          <div className="ck-between">
            <strong>
              {!edit && line.quantity + ' × '}
              {item.id}. {item.name}
            </strong>
            <strong>{euro(price)}</strong>
          </div>
          {issue && <Hint warning>{issue}</Hint>}
          {line.options.some(Boolean) && <p>{line.options.filter(Boolean).join(' · ')}</p>}
          {line.note && (
            <p>
              <em>„{line.note}“</em>
            </p>
          )}
          {edit && (
            <div className="ck-between ck-controls">
              <Counter quantity={line.quantity} name={item.name} onChange={(n) => adjust(index, n)} />
              <button type="button" className="ck-link" onClick={() => edit(index)}>
                <Pencil />
                Bearbeiten
              </button>
              <button
                type="button"
                className="ck-icon"
                aria-label={item.name + ' löschen'}
                onClick={() => adjust(index, 0)}
              >
                <Trash2 />
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function Total({ amount }) {
  return (
    <div className="ck-between ck-total">
      <strong>Gesamtbetrag</strong>
      <strong>{euro(amount)}</strong>
    </div>
  )
}

function Cart({ lines, total, profile, restaurant, editProfile, edit, adjust, browse, next, minimum }) {
  if (!lines.length)
    return (
      <>
        <div className="ck-empty">
          <ShoppingBag />
          <h3>Dein Warenkorb ist leer</h3>
          <p>Wähle ein Gericht aus unserer Speisekarte.</p>
        </div>
        <footer className="ck-footer">
          <button className="ck-action" onClick={browse}>
            Zur Speisekarte <ArrowRight />
          </button>
        </footer>
      </>
    )
  const missing = minimum - total
  return (
    <>
      <div className="ck-content">
        <Summary profile={profile} restaurant={restaurant} edit={editProfile} compact />
        <CartLines lines={lines} edit={edit} adjust={adjust} />
        {missing <= 0 && (
          <button className="ck-link" onClick={browse}>
            <Plus />
            Weitere Gerichte hinzufügen
          </button>
        )}
      </div>
      <footer className="ck-footer">
        {missing > 0 && (
          <Hint warning>
            Noch <strong>{euro(missing)}</strong> bis zum Mindestbestellwert von {euro(minimum)}. Bitte
            wähle weitere Gerichte.
          </Hint>
        )}
        <Total amount={total} />
        {missing > 0 ? (
          <button className="ck-action" onClick={browse}>
            Zur Speisekarte <ArrowRight />
          </button>
        ) : (
          <button className="ck-action" onClick={next}>
            Zur Kasse <ArrowRight />
          </button>
        )}
      </footer>
    </>
  )
}

function Review({
  lines,
  total,
  profile,
  shop,
  editProfile,
  setTiming,
  backToCart,
  lunch,
  now,
  submit,
  error,
  busy,
}) {
  const { mode, timing } = profile
  const invalidTime = timeError(shop.schedule, mode, timing, lunch, now) || lines.some((l) => l.issue)
  return (
    <form
      className="ck-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (timing && !invalidTime) submit()
      }}
    >
      <div className="ck-content">
        <Summary profile={profile} restaurant={shop.site.restaurant} edit={busy ? null : editProfile} />
        <fieldset disabled={busy} className="ck-timing">
          <TimePicker
            mode={mode}
            schedule={shop.schedule}
            timing={timing}
            lunch={lunch}
            now={now}
            onChange={setTiming}
          />
        </fieldset>
        <section>
          <h3>Deine Bestellung</h3>
          <CartLines lines={lines} />
          {lines.some((l) => l.issue) && (
            <button type="button" className="ck-link" onClick={backToCart}>
              Warenkorb bearbeiten
            </button>
          )}
        </section>
        <p className="ck-fine">
          Bitte prüfe deine Angaben. Hier findest du unsere{' '}
          <a href="/bestellbedingungen" target="_blank" rel="noopener">
            Bestellbedingungen
          </a>{' '}
          und die{' '}
          <a href="/datenschutz" target="_blank" rel="noopener">
            Datenschutzerklärung
          </a>
          .
        </p>
      </div>
      <footer className="ck-footer">
        {error && <Hint warning>{error}</Hint>}
        <div>
          <Total amount={total} />
          <p>{mode === 'delivery' ? 'Barzahlung bei Lieferung' : 'Bezahlung bei Abholung'}</p>
        </div>
        <button
          className="ck-action"
          type="submit"
          disabled={busy || shop.schedule.paused || !timing || !!invalidTime}
        >
          {busy ? 'Wird übermittelt …' : 'Zahlungspflichtig bestellen'}
        </button>
      </footer>
    </form>
  )
}

function Confirmation({ result, close }) {
  const accepted = result.status === 'accepted'
  return (
    <>
      <div className="ck-empty">
        {accepted ? <CircleCheck /> : <Clock3 />}
        <h3>{accepted ? 'Deine Bestellung ist bestätigt.' : 'Deine Anfrage ist eingegangen.'}</h3>
        <p>
          {accepted
            ? 'Vielen Dank für deine Bestellung!'
            : 'Wir prüfen deine Bestellung noch. Sie ist noch nicht bestätigt. Bitte bleib telefonisch erreichbar.'}
        </p>
        <p>
          Gesamtbetrag <strong>{euro(result.total)}</strong>
        </p>
      </div>
      <footer className="ck-footer">
        <button className="ck-action" onClick={close}>
          Schließen
        </button>
      </footer>
    </>
  )
}

function keyForOrder() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join(
    '-',
  )
}

function Sheet({ title, back, close, busy, children, stage }) {
  const ref = useRef(null)
  const heading = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = old
    }
  }, [])
  useLayoutEffect(() => {
    heading.current.focus({ preventScroll: true })
    ref.current.querySelector('.ck-content')?.scrollTo(0, 0)
  }, [stage])
  return (
    <dialog
      className="checkout ck-dialog"
      ref={ref}
      aria-labelledby="ck-heading"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) close()
      }}
    >
      <div className="ck-sheet">
        <header className="ck-header">
          {back && (
            <button className="ck-icon" onClick={back} aria-label="Zurück" disabled={busy}>
              <ArrowLeft />
            </button>
          )}
          <h2 tabIndex={-1} ref={heading} id="ck-heading">
            {title}
          </h2>
          <button className="ck-icon" onClick={close} aria-label="Schließen" disabled={busy}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export default function Checkout({ shop, action, onUpdate, onBrowse, onClose }) {
  const [saveFailed, setSaveFailed] = useState(false)
  const [profile, setProfile] = useState(null)
  const [cart, setCart] = useState([])
  const known = useRef(new Map())
  const [stage, setStage] = useState('')
  const [afterAddress, setAfterAddress] = useState('')
  const [item, setItem] = useState(null)
  const [index, setIndex] = useState(-1)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const pendingRequest = useRef(null)
  const offset = useMemo(() => (shop.now ? Date.parse(shop.now) - Date.now() : 0), [shop.now])
  const [now, setNow] = useState(() => new Date(Date.now() + offset))
  const catalog = useMemo(
    () => new Map(shop.menu.flatMap((category) => category.items.map((item) => [item.id, item]))),
    [shop.menu],
  )
  const lines = cart.map((line) => {
    const current = catalog.get(line.id)
    const item = current || known.current.get(line.id)
    const issue = !current
      ? 'Dieser Artikel ist nicht mehr verfügbar. Bitte aus dem Warenkorb entfernen.'
      : item.groups.length !== line.options.length ||
          item.groups.some((g, i) =>
            !line.options[i] ? g.required : !g.options.some((o) => o.name === line.options[i]),
          )
        ? 'Die Auswahl hat sich geändert. Bitte den Artikel neu auswählen.'
        : profile.mode === 'delivery' &&
            !activeAreas(shop.zones, profile.customer.zip).some((a) => a.name === profile.customer.area)
          ? 'Bitte das Liefergebiet und die Adresse prüfen.'
          : timeError(shop.schedule, profile.mode, profile.timing, item.lunch, now)
    return { line, item, issue, price: unitPrice(item, line.options, profile.mode) * line.quantity }
  })
  const total = lines.reduce((sum, line) => sum + line.price, 0)
  const count = cart.reduce((sum, line) => sum + line.quantity, 0)
  const lunch = lunchRule(lines.map((l) => l.item))
  const mode = profile?.mode || null
  const area =
    mode === 'delivery' &&
    activeAreas(shop.zones, profile.customer.zip).find((a) => a.name === profile.customer.area)
  const minimum = area?.min || 0
  useEffect(() => {
    if (
      stage === 'review' &&
      !sending.current &&
      (total < minimum || (mode === 'delivery' && !area) || lines.some((l) => !catalog.has(l.line.id)))
    )
      go('cart')
  }, [shop.version, stage, total, minimum, mode, area])

  function go(stage) {
    setStage(stage)
    setToast(null)
    setError('')
  }

  function close() {
    if (sending.current) return
    go('')
    onClose()
  }

  function browse() {
    close()
    onBrowse()
  }

  function address(next) {
    setAfterAddress(next)
    go('address')
  }

  useEffect(() => {
    onUpdate({ mode, count, total })
  }, [mode, count, total, onUpdate])

  useEffect(() => {
    if (!stage) return
    const refresh = () => setNow(new Date(Date.now() + offset))
    refresh()
    const timer = setInterval(refresh, 15000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [stage, offset])

  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(timeout)
  }, [toast])

  // Avoid losing the only retry key during a connection interruption.
  useEffect(() => {
    function warn(event) {
      if (pendingRequest.current) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  useEffect(() => {
    if (!action || sending.current) return
    if (pendingRequest.current) return go('uncertain')
    if (shop.schedule.paused) return go('paused')
    setItem(action.item || null)
    setIndex(-1)
    if (action.type === 'cart') return go('cart')
    if (action.type === 'item' && profile) return go('dish')
    address(action.type === 'item' ? 'dish' : '')
  }, [action])

  useEffect(() => {
    if (stage === 'paused' && !shop.schedule.paused) close()
  }, [stage, shop.schedule.paused])

  function adjust(index, quantity) {
    setCart((lines) =>
      quantity === 0
        ? lines.filter((_, n) => n !== index)
        : lines.map((line, n) => (n === index ? { ...line, quantity } : line)),
    )
  }

  function saveDish(next, timing) {
    known.current.set(next.id, item)
    const updated = cart.filter((_, n) => n !== index)
    const matching = updated.findIndex(
      (line) =>
        next.id === line.id &&
        next.note === line.note &&
        next.options.every((choice, n) => choice === line.options[n]),
    )
    if (matching >= 0) {
      const quantity = updated[matching].quantity + next.quantity
      if (quantity > 50) return setError('Pro Position sind höchstens 50 Stück möglich.')
      updated[matching] = { ...updated[matching], quantity }
    } else if (index >= 0) updated.splice(index, 0, next)
    else if (updated.length >= 60)
      return setError('Der Warenkorb kann höchstens 60 Positionen enthalten.')
    else updated.push(next)
    setCart(updated)
    setProfile({ ...profile, timing })
    if (index >= 0) return go('cart')
    close()
    setToast({ name: item.name, quantity: next.quantity })
  }

  // An interrupted response may still correspond to an accepted order. A retry
  // sends the exact same request, including its original idempotency key.
  async function send() {
    if (sending.current) return
    if (!pendingRequest.current && (total < minimum || lines.some((l) => l.issue) || !profile?.timing))
      return go('cart')
    sending.current = true
    setBusy(true)
    setError('')
    const retry = !!pendingRequest.current
    pendingRequest.current ||= JSON.stringify({
      version: shop.version,
      idempotencyKey: keyForOrder(),
      ...profile,
      items: cart,
      total,
    })
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: pendingRequest.current,
        signal: AbortSignal.timeout(20000),
      })
      const data = await response.json()
      if (response.status >= 500 || (retry && [408, 425, 429].includes(response.status)))
        throw new Error()
      if (!response.ok) {
        pendingRequest.current = null
        go('review')
        setError(data.error || 'Bitte prüfe deine Angaben.')
        return
      }
      if (!['pending', 'accepted'].includes(data.status)) throw new Error()
      pendingRequest.current = null
      setSaveFailed(!saveCustomer(profile))
      setResult(data)
      setCart([])
      setProfile(null)
      go('done')
    } catch {
      go('uncertain')
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  const titles = {
    paused: 'Bestellpause',
    address: 'Deine Bestellung',
    cart: 'Warenkorb',
    dish: item && item.id + '. ' + item.name,
    review: 'Bestellung prüfen',
    done: 'Vielen Dank',
    uncertain: 'Bestätigung ausstehend',
  }
  let back
  if (stage === 'review' || (stage === 'dish' && index >= 0)) back = () => go('cart')
  if (stage === 'address' && afterAddress && profile) back = () => go(afterAddress)

  return (
    <>
      {!!stage && (
        <Sheet stage={stage} title={titles[stage]} back={back} close={close} busy={busy}>
          {(stage === 'paused' ||
            (shop.schedule.paused && ['review', 'address', 'cart'].includes(stage))) && (
            <div className="ck-content">
              <Hint warning>
                Online-Bestellungen sind vorübergehend nicht möglich. Bitte anrufen{' '}
                <a href={'tel:' + shop.availability.phone.replace(/[^+0-9]/g, '')}>
                  {shop.availability.phone}
                </a>
              </Hint>
            </div>
          )}
          {stage === 'done' && saveFailed && (
            <Hint>Bestellung eingegangen. Speichern im Browser war nicht möglich.</Hint>
          )}
          {stage === 'address' && (
            <Address
              shop={shop}
              profile={profile}
              now={now}
              initialMode={action?.mode || mode}
              initialZip={action?.zip}
              lunch={
                afterAddress === 'dish' && item ? lunchRule([...lines.map((l) => l.item), item]) : lunch
              }
              hasItem={afterAddress === 'dish'}
              editing={!!profile && !!afterAddress}
              submit={(details) => {
                setProfile(details)
                if (afterAddress === 'review') return go('cart')
                if (afterAddress) return go(afterAddress)
                browse()
              }}
            />
          )}
          {stage === 'dish' && (
            <Dish
              item={item}
              existing={cart[index]}
              profile={profile}
              schedule={shop.schedule}
              now={now}
              submit={saveDish}
              changeMode={() => address('dish')}
              error={error}
            />
          )}
          {stage === 'cart' && (
            <Cart
              lines={lines}
              total={total}
              profile={profile}
              restaurant={shop.site.restaurant}
              editProfile={() => address('cart')}
              browse={browse}
              minimum={minimum}
              adjust={adjust}
              edit={(i) => {
                setItem(lines[i].item)
                setIndex(i)
                go('dish')
              }}
              next={() => go('review')}
            />
          )}
          {stage === 'review' && (
            <Review
              lines={lines}
              total={total}
              profile={profile}
              shop={shop}
              editProfile={() => address('review')}
              lunch={lunch}
              now={now}
              error={error}
              busy={busy}
              setTiming={(timing) => {
                setError('')
                setProfile({ ...profile, timing })
              }}
              backToCart={() => go('cart')}
              submit={send}
            />
          )}
          {stage === 'done' && <Confirmation result={result} close={close} />}
          {stage === 'uncertain' && (
            <>
              <div className="ck-content">
                <Hint warning>
                  Die Verbindung wurde unterbrochen. Deine Bestellung könnte bereits eingegangen sein.
                </Hint>
                <p>
                  Versuche es hier mit derselben Bestellung erneut. Falls das Problem bleibt, rufe uns
                  bitte unter{' '}
                  <a href={'tel:' + shop.site.restaurant.phone.replace(/[^+0-9]/g, '')}>
                    {shop.site.restaurant.phone}
                  </a>{' '}
                  an.
                </p>
              </div>
              <footer className="ck-footer">
                <button className="ck-action" disabled={busy} onClick={send}>
                  {busy ? 'Wird geprüft …' : 'Erneut versuchen'}
                </button>
              </footer>
            </>
          )}
        </Sheet>
      )}
      {!stage && toast && (
        <div className="checkout ck-toast" role="status">
          <Check />
          <span>
            {toast.quantity} × {toast.name} hinzugefügt
          </span>
          <button onClick={() => go('cart')}>
            Zum Warenkorb <ChevronRight />
          </button>
        </div>
      )}
    </>
  )
}
