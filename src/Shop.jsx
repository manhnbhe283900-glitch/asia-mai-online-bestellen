import { defaults, priceName, unitPrice } from './prices'
import { Disclosure } from './Disclosure'
import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Clock3,
  Flame,
  Leaf,
  MapPin,
  Menu,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Truck,
  X,
  Sun,
  Star,
  LayoutGrid,
  Info,
  Check,
} from 'lucide-react'
import Checkout from './Checkout'
import { openStatus, isHoliday } from './times'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource-variable/fraunces'
import './shop.css'

const currency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const price = (x) => currency.format(x / 100)
const weekdays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const tel = (phone) => 'tel:' + phone.replace(/[^+0-9]/g, '')
const filterString = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
const legal = {
  '/impressum': ['Impressum', 'impressum'],
  '/datenschutz': ['Datenschutzerklärung', 'privacy'],
  '/allergene': ['Allergene & Zusatzstoffe', 'allergens'],
  '/bestellbedingungen': ['Preise & Bestellbedingungen', 'terms'],
}
function periods(days) {
  const groups = []
  days.forEach((v, i) => {
    if (groups.length && groups.at(-1).time === v) groups.at(-1).end = i
    else groups.push({ start: i, end: i, time: v })
  })
  return groups
    .filter((g) => g.time)
    .map(
      ({ start, end, time }) =>
        (start === end ? weekdays[start] : weekdays[start] + '–' + weekdays[end]) +
        ' ' +
        time.replaceAll('-', '–').replaceAll(',', ' / '),
    )
    .join(' · ')
}
function Logo({ site }) {
  return (
    <a className="shop-logo" href="/" aria-label={site.restaurant.name + ' Startseite'}>
      <img alt="" src={site.logo} width="52" height="52" />
      <strong>{site.restaurant.name}</strong>
    </a>
  )
}
function ShopFooter({ site, open }) {
  const r = site.restaurant
  return (
    <footer className="shop-end">
      <div className="frame">
        <div>
          <Logo site={site} />
          <span>{r.address}</span>
          <a href={tel(r.phone)}>
            <Phone size={15} /> {r.phone}
          </a>
        </div>
        <div>
          <button onClick={() => open('hours')}>Öffnungszeiten</button>
          <button onClick={() => open('areas')}>Liefergebiete</button>
          {Object.entries(legal).map(([url, [title]]) => (
            <a href={url} key={url}>
              {title}
            </a>
          ))}
        </div>
      </div>
    </footer>
  )
}
function Sheet({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      dialog.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="shop-info"
      onCancel={close}
      onClick={(e) => e.target === ref.current && close()}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button aria-label="Schließen" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
function Venue({ type, shop, close, start, open }) {
  const {
    schedule,
    zones,
    site: { restaurant: r },
  } = shop
  const [zip, setZip] = useState('')
  const zone = zones.find((z) => z.zip === zip)
  if (type === 'areas')
    return (
      <Sheet title="Liefergebiete" close={close}>
        <p>Wähle deine Postleitzahl, um die Liefergebiete und Mindestbestellwerte zu sehen.</p>
        <div className="zip-buttons">
          {zones.map((z) => (
            <button key={z.zip} aria-pressed={zip === z.zip} onClick={() => setZip(z.zip)}>
              {z.zip}
            </button>
          ))}
        </div>
        {zone?.areas.map((a) => (
          <p className="zone-line" key={a.name}>
            D-{zip} {a.name}
            <b>ab {price(a.min)}</b>
          </p>
        ))}
        <p>
          Keine zusätzlichen Liefergebühren. Außerhalb dieser Gebiete kannst du deine Bestellung bei uns
          abholen.
        </p>
        <button
          className="primary"
          onClick={() => {
            close()
            start(zone ? 'delivery' : 'pickup', zone?.zip)
          }}
        >
          {zone ? 'Lieferung wählen' : 'Abholung wählen'}
          <ArrowRight size={17} />
        </button>
      </Sheet>
    )
  return (
    <Sheet title={type === 'contact' ? 'Kontakt' : 'Öffnungszeiten'} close={close}>
      <p>
        <b>{r.name}</b>
      </p>
      <p>
        <MapPin size={17} /> {r.address}
      </p>
      <p>
        <a href={tel(r.phone)}>
          <Phone size={17} /> {r.phone}
        </a>
      </p>
      <hr />
      {[
        ['Öffnungszeiten', 'opening'],
        ['Lieferzeiten', 'delivery'],
        ['Mittagstisch', 'lunch'],
      ].map(([title, k]) => (
        <div key={k}>
          <h3>{title}</h3>
          <p>{periods(schedule[k]) || 'Geschlossen'}</p>
          {k === 'opening' &&
            schedule[k].map((s, i) => (s ? null : <span key={i}>{weekdays[i]} · Ruhetag </span>))}
          {k === 'lunch' && schedule.autoHolidays && (
            <small>Ausgenommen gesetzliche Feiertage in Niedersachsen.</small>
          )}
        </div>
      ))}
      {schedule.special?.length > 0 && (
        <div>
          <h3>Sonderöffnungszeiten</h3>
          {[...schedule.special]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((x) => (
              <p key={x.date}>
                <strong>{x.date.split('-').reverse().join('.')}</strong>
                <br />
                Abholung · {x.opening || 'Geschlossen'}
                <br />
                Lieferung · {x.delivery || 'Geschlossen'}
                <br />
                Mittagstisch ·{' '}
                {x.lunch &&
                !schedule.holidays.includes(x.date) &&
                !(schedule.autoHolidays && isHoliday(x.date))
                  ? x.lunch
                  : 'Geschlossen'}
              </p>
            ))}
        </div>
      )}
      {!!schedule.holidays.length && (
        <p>
          Kein Mittagstisch am{' '}
          {schedule.holidays.map((d) => d.split('-').reverse().join('.')).join(', ')}
        </p>
      )}
      {!!schedule.closures.length && (
        <p>
          Zusätzlich geschlossen am{' '}
          {schedule.closures.map((d) => d.split('-').reverse().join('.')).join(', ')}
        </p>
      )}
      <button className="primary" onClick={() => open('areas')}>
        Liefergebiete anzeigen <ArrowRight size={17} />
      </button>
    </Sheet>
  )
}
function Hero({ shop, start, lunch, areas }) {
  const [main, mid, area] = shop.site.banners
  return (
    <section className="banners" aria-label="Online bestellen">
      <div className="banner main-banner">
        <div className="hero-art" aria-hidden="true">
          {main.image && (
            <>
              <img fetchPriority="high" src={main.image} alt="" />
              <span />
              <span />
            </>
          )}
        </div>
        <div className="hero-copy">
          <div className="hero-kicker">
            <span />
            {main.subtitle}
          </div>
          <h1 className={main.title.length > 35 ? 'long' : ''}>{main.title}</h1>
          <div className="order-buttons">
            <button className="choose-delivery" onClick={() => start('delivery')}>
              <Truck /> Lieferung
            </button>
            <button className="choose-pickup" onClick={() => start('pickup')}>
              <ShoppingBag /> Abholung
            </button>
          </div>
        </div>
      </div>
      <button
        className="banner lunch-banner"
        onClick={
          shop.menu.some((c) => c.id === 'mittag')
            ? lunch
            : () => document.getElementById('speisekarte').scrollIntoView()
        }
      >
        {mid.image && <img src={mid.image} className="promo-image" alt="" />}
        <span className="mini-copy">
          <span className="mini-kicker">
            <Sun size={15} />
            {periods(shop.schedule.lunch) || 'Mittagsangebot'}
          </span>
          <strong>{mid.title}</strong>
          <span>{mid.subtitle}</span>
          <b>
            Zum Angebot <ArrowRight />
          </b>
        </span>
      </button>
      <button className="banner area-banner" onClick={areas}>
        <img
          src={area.image || '/roller.svg'}
          className={'promo-image ' + (!area.image ? 'roller' : '')}
          alt=""
        />
        <span className="mini-copy">
          <strong>{area.title}</strong>
          <span>{area.subtitle}</span>
          <b>
            PLZ prüfen <ArrowRight />
          </b>
        </span>
      </button>
    </section>
  )
}
function FoodCard({ item, mode, add }) {
  const options = defaults(item)
  return (
    <article className={'food-card ' + (item.image ? 'pictured' : 'plain')} data-code={item.id}>
      <div className="dish-body">
        <div className="dish-flags">
          <b>{item.id === 'extras' ? 'Extra' : 'Nr. ' + item.id}</b>
          {item.spicy && (
            <span>
              <Flame size={14} /> Scharf
            </span>
          )}
          {item.vegan && (
            <span>
              <Leaf size={14} /> Vegan
            </span>
          )}
        </div>
        {item.image && (
          <div className="dish-img">
            <img
              loading="lazy"
              decoding="async"
              src={item.image.replace('.webp', '-sm.webp')}
              alt={item.name}
            />
          </div>
        )}
        <h3>{item.name}</h3>
        <p>{item.description}</p>
        {options.some(Boolean) && (
          <p className="default-variant">Vorauswahl · {options.filter(Boolean).join(' · ')}</p>
        )}
      </div>
      {item.allergens && (
        <details>
          <summary>Allergene &amp; Zusatzstoffe</summary>
          <p>{item.allergens}</p>
        </details>
      )}
      <div className="card-bottom">
        <div className="prices">
          {['pickup', 'delivery'].map((k) => (
            <div key={k} className={mode === k ? 'focus-price' : ''}>
              <span>{priceName(k)}</span>
              <strong>{price(unitPrice(item, options, k))}</strong>
            </div>
          ))}
        </div>
        <button className="add-btn" aria-label={item.name + ' bestellen'} onClick={add}>
          <Plus size={18} />
          <span>Bestellen</span>
        </button>
      </div>
    </article>
  )
}
function MenuList({ shop, mode, active, choose, search, query, add }) {
  const items = shop.menu.flatMap((category) => category.items)
  const feature = [...new Set(shop.site.picks)]
    .map((id) => items.find((i) => i.id === id))
    .filter(Boolean)
  const cats = shop.menu.filter((c) => c.id !== 'mittag')
  const lunch = shop.menu.find((c) => c.id === 'mittag')
  const nav = [
    ...(feature.length ? [{ id: 'picks', name: 'Empfehlungen', icon: Star, items: feature }] : []),
    { id: 'all', name: 'Alle Gerichte', icon: LayoutGrid },
    ...(lunch ? [{ ...lunch, icon: Sun }] : []),
    ...cats,
  ]
  const rail = useRef(null)
  const [more, setMore] = useState(false)
  const term = filterString(query.trim())
  const found = term
    ? items.filter((i) =>
        /^m?\d+[a-z]?$/.test(term)
          ? i.id.toLowerCase() === term
          : filterString(i.id + ' ' + i.name + ' ' + i.description).includes(term),
      )
    : null
  const chosen = nav.find((c) => c.id === active) || nav[0]
  const groups = found
    ? [{ id: 'search', name: found.length + ' Treffer', items: found }]
    : chosen.id === 'all'
      ? shop.menu
      : [chosen]
  function change(id) {
    choose(id)
    setMore(false)
    requestAnimationFrame(() =>
      rail.current
        ?.querySelector('[aria-pressed=true]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    )
  }
  return (
    <section id="speisekarte" className="menu-list">
      <div className="menu-intro">
        <h2>Speisekarte</h2>
        <label className="menu-search">
          <Search size={19} />
          <input
            aria-label="Gericht suchen"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Gericht oder Nummer suchen"
          />
          {query && (
            <button aria-label="Suche löschen" onClick={() => search('')}>
              <X size={16} />
            </button>
          )}
        </label>
      </div>
      <div className="category-nav">
        <div className="category-rail" ref={rail}>
          {nav.map(({ name, id, icon: Icon }) => (
            <button key={id} onClick={() => change(id)} aria-pressed={!term && id === chosen.id}>
              {Icon && <Icon size={17} />} {name}
            </button>
          ))}
        </div>
        <button aria-label="Alle Kategorien" className="category-more" onClick={() => setMore(true)}>
          <ChevronDown size={20} />
        </button>
      </div>
      {more && (
        <Sheet title="Kategorien" close={() => setMore(false)}>
          <div className="cat-picker">
            {nav.map((c) => (
              <button key={c.id} onClick={() => change(c.id)}>
                {c.name}
                {c.id === chosen.id ? <Check /> : <ChevronRight />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {groups.map((c) => (
        <section className="food-group" key={c.id}>
          {(groups.length > 1 || found) && <h3 className="category-heading">{c.name}</h3>}
          {c.items.some((i) => i.lunch) && (
            <p className="lunch-info">
              <Clock3 size={17} />
              {periods(shop.schedule.lunch) || 'Kein regulärer Mittagstisch'}
              {shop.schedule.autoHolidays ? ' · außer an Feiertagen' : ''} · inklusive 3 Frühlingsrollen
            </p>
          )}
          {c.items.length ? (
            <div className="food-grid">
              {c.items.map((i) => (
                <FoodCard key={i.id} item={i} mode={mode} add={() => add(i)} />
              ))}
            </div>
          ) : (
            <div className="no-hits">
              Kein Gericht gefunden.{' '}
              <button onClick={() => change('all')}>Alle Gerichte anzeigen</button>
            </div>
          )}
        </section>
      ))}
      {chosen.id !== 'all' && !term && (
        <button className="show-all" onClick={() => change('all')}>
          Alle Gerichte anzeigen <ArrowRight size={17} />
        </button>
      )}
      <p className="food-info">
        <Info size={16} />
        <a href="/allergene" target="_blank" rel="noopener">
          Allergene und Zusatzstoffe
        </a>
      </p>
    </section>
  )
}
export default function Shop({ shop: initial }) {
  const [current, updateShop] = useState(initial)
  let shop = current
  const [availability, setAvailability] = useState(shop.availability)
  const { site } = shop
  const schedule = React.useMemo(
    () => ({
      ...current.schedule,
      paused: !availability.preordering,
      immediate: availability.accepting,
    }),
    [current.schedule, availability.preordering, availability.accepting],
  )
  shop = { ...shop, schedule, availability }
  useEffect(() => {
    let active = true,
      fetching = false
    async function check() {
      if (fetching) return
      fetching = true
      try {
        const r = await fetch('/api/availability', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        })
        if (!r.ok) throw Error()
        const json = await r.json()
        if (active) {
          if (json.version && json.version !== current.version) {
            const fresh = await fetch('/api/shop', {
              cache: 'no-store',
              signal: AbortSignal.timeout(8000),
            })
            if (!fresh.ok) throw Error()
            const updated = await fresh.json()
            if (active) {
              updateShop(updated)
              setAvailability(updated.availability)
            }
          } else setAvailability(json)
        }
      } catch {
        if (active) setAvailability({ accepting: false, phone: site.restaurant.phone })
      } finally {
        fetching = false
      }
    }
    const interval = setInterval(check, 12000)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    return () => {
      active = false
      clearInterval(interval)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
    }
  }, [site.restaurant.phone, current.version])
  const [modal, open] = useState(null)
  const [action, act] = useState(null)
  const [state, update] = useState({ count: 0, total: 0 })
  const [active, setActive] = useState('picks')
  const [query, search] = useState('')
  const [mobile, toggleMobile] = useState(false)
  const [now, tick] = useState(() => new Date(shop.now))
  useEffect(() => {
    const t = Date.now()
    tick(new Date(shop.now))
    const interval = setInterval(() => tick(new Date(Date.parse(shop.now) + Date.now() - t)), 10000)
    return () => clearInterval(interval)
  }, [shop.now])
  const service = openStatus(schedule, now)
  const start = (mode, zip) => {
    if (legal[location.pathname]) return location.assign('/?art=' + mode + (zip ? '&plz=' + zip : ''))
    act({ type: 'start', mode, zip })
  }
  const change = (id) => {
    setActive(id)
    search('')
  }
  const browse = () => {
    toggleMobile(false)
    document.getElementById('speisekarte')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  const policy = legal[location.pathname]
  useEffect(() => {
    const mode = new URLSearchParams(location.search).get('art')
    if (!policy && ['delivery', 'pickup'].includes(mode)) {
      start(mode, shop.zones.find((z) => z.zip === new URLSearchParams(location.search).get('plz'))?.zip)
      history.replaceState(null, '', '/')
    }
  }, [])
  function show(id) {
    toggleMobile(false)
    open(id)
  }
  const status = schedule.paused ? 'Bestellpause' : service.open ? 'Geöffnet' : 'Geschlossen'
  return (
    <div className="shop">
      <header className="shop-head">
        <div className="frame">
          <Logo site={site} />
          {!policy && (
            <>
              <nav className={mobile ? 'expanded' : ''} aria-label="Hauptmenü">
                <button onClick={browse}>Speisekarte</button>
                <button onClick={() => show('areas')}>Liefergebiete</button>
                <button className="mobile-hours" onClick={() => show('hours')}>
                  Öffnungszeiten · {status}
                </button>
                <button onClick={() => show('contact')}>Kontakt</button>
              </nav>
              <div className="shop-tools">
                <button
                  className={'shop-hours ' + (service.open && !schedule.paused ? 'open' : '')}
                  onClick={() => show('hours')}
                  aria-label={status + ' · Öffnungszeiten'}
                >
                  <i />
                  {status} <ChevronDown size={15} />
                </button>
                <button
                  className="cart-button"
                  aria-label={'Warenkorb · ' + state.count + ' Artikel · ' + price(state.total)}
                  onClick={() => act({ type: 'cart' })}
                >
                  <ShoppingBag size={19} />
                  <span>Warenkorb</span> {state.count > 0 && <b>{state.count}</b>}
                  <em>{price(state.total)}</em>
                </button>
                <button
                  className="mobile-toggle"
                  aria-label="Navigation"
                  aria-expanded={mobile}
                  onClick={() => toggleMobile(!mobile)}
                >
                  {mobile ? <X /> : <Menu />}
                </button>
              </div>
            </>
          )}
          {policy && (
            <a href="/">
              Zur Speisekarte <ArrowRight size={15} />
            </a>
          )}
        </div>
      </header>
      {policy ? (
        <main className="frame policy">
          <h1>{policy[0]}</h1>
          <Disclosure site={site} page={policy[1]} />
        </main>
      ) : (
        <main className="frame">
          {state.mode && (
            <button className="my-mode" onClick={() => act({ type: 'edit' })}>
              {state.mode === 'pickup' ? <Store /> : <Truck />}
              {state.mode === 'pickup' ? 'Abholung' : 'Lieferung'} · Angaben ändern{' '}
              <ChevronRight size={17} />
            </button>
          )}
          {(!service.open || !schedule.immediate || schedule.paused) && (
            <div className="away">
              <Clock3 size={17} />
              {schedule.paused ? (
                <span role="alert">
                  Online-Bestellungen sind vorübergehend nicht möglich. Bitte anrufen{' '}
                  <a href={'tel:' + availability.phone.replace(/[^+0-9]/g, '')}>{availability.phone}</a>
                </span>
              ) : !schedule.immediate ? (
                <span>
                  Ab sofort ist gerade nicht möglich. Vorbestellungen sind weiterhin möglich.{' '}
                  <a href={'tel:' + availability.phone.replace(/[^+0-9]/g, '')}>{availability.phone}</a>
                </span>
              ) : (
                'Wir haben derzeit geschlossen. Sie können jedoch gerne eine Vorbestellung aufgeben.'
              )}
            </div>
          )}
          <Hero
            shop={shop}
            start={start}
            areas={() => show('areas')}
            lunch={() => {
              change('mittag')
              browse()
            }}
          />
          <MenuList
            shop={shop}
            mode={state.mode}
            active={active}
            choose={change}
            query={query}
            search={search}
            add={(item) => act({ type: 'item', item })}
          />
        </main>
      )}
      <ShopFooter site={site} open={show} />
      {modal && <Venue type={modal} shop={shop} close={() => open(null)} start={start} open={open} />}
      {!policy && (
        <Checkout
          shop={shop}
          action={action}
          onUpdate={update}
          onClose={() => act(null)}
          onBrowse={browse}
        />
      )}
    </div>
  )
}
