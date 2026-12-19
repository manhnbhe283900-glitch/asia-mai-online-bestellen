import { codes, unknownCode } from '../disclosures'
import { t, confirmAction } from './i18n'
import React, { useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, GripVertical, Pencil, Plus, Search } from 'lucide-react'
import { Amount, Button, Dialog, Field, Move, Remove, SearchBox, Toggle, euro, swap } from './ui'
import { ImageChoice, Thumbnail } from './Media'

const blankOption = () => ({ name: '', pickup: 0, delivery: 0 })
const blankItem = () => ({
  id: '',
  name: '',
  description: '',
  pickup: null,
  delivery: null,
  groups: [],
  active: true,
  lunch: false,
  vegan: false,
  spicy: false,
  allergens: '',
  image: null,
})
const closeOK = (original, current) =>
  JSON.stringify(original) === JSON.stringify(current) ||
  confirmAction(t('Ungespeicherte Eingaben verwerfen?'))

function Groups({ groups, update }) {
  const change = (fn) => update((d) => fn(d.groups))
  return (
    <section className="aStack aBorderTop">
      <div className="aBetween">
        <h3>{t('Varianten & Extras')}</h3>
        <Button
          icon={Plus}
          onClick={() => change((g) => g.push({ name: '', required: false, options: [blankOption()] }))}
        >
          {t('Gruppe hinzufügen')}
        </Button>
      </div>
      <p className="aHint">
        {t('Pro Gruppe ist eine Auswahl möglich. Tragen Sie für jede Option den Aufpreis ein.')}
      </p>
      {groups.map((group, n) => {
        const edit = (fn) => change((g) => fn(g[n]))
        return (
          <div key={n} className="aSubPanel aStack">
            <div className="aBetween">
              <Field
                label={t('Gruppe')}
                value={group.name}
                set={(v) => edit((g) => (g.name = v))}
                placeholder={t('z. B. Beilage')}
                required
              />
              <Toggle
                label={t('Pflichtauswahl')}
                value={group.required}
                set={(v) => edit((g) => (g.required = v))}
              />
              <Remove label={t('Gruppe löschen')} onRemove={() => change((g) => g.splice(n, 1))} />
            </div>
            {group.options.map((o, k) => {
              const set = (field) => (v) => edit((g) => (g.options[k][field] = v))
              return (
                <div key={k} className="aOption">
                  <Field label={t('Option')} value={o.name} set={set('name')} required />
                  <Amount zero label={t('Abholung +')} value={o.pickup} set={set('pickup')} />
                  <Amount zero label={t('Lieferung +')} value={o.delivery} set={set('delivery')} />
                  {group.options.length > 1 && (
                    <Remove
                      label={t('Option löschen')}
                      onRemove={() => edit((g) => g.options.splice(k, 1))}
                    />
                  )}
                </div>
              )
            })}
            <div>
              <Button icon={Plus} onClick={() => edit((g) => g.options.push(blankOption()))}>
                {t('Weitere Option')}
              </Button>
            </div>
          </div>
        )
      })}
    </section>
  )
}

function EditItem({ substances, menu, location, change, close }) {
  const { category, index } = location
  const existing = menu[category].items[index]
  const [item, setItem] = useState(existing || blankItem)
  const [target, setTarget] = useState(category)
  const [error, setError] = useState('')
  const update = (fn) =>
    setItem((prev) => {
      const d = structuredClone(prev)
      fn(d)
      return d
    })
  const set = (key) => (value) => update((d) => (d[key] = value))
  const cancel = async () => {
    if (await closeOK([existing || blankItem(), category], [item, target])) close()
  }
  function apply() {
    const id = item.id.trim()
    if (!id || !item.name.trim()) return setError('Bitte Artikelnummer und Name eingeben.')
    if (menu.some((c) => c.items.some((i) => i !== existing && i.id.toLowerCase() === id.toLowerCase())))
      return setError('Diese Artikelnummer ist bereits vergeben.')
    if (!item.pickup || !item.delivery) return setError('Bitte beide Preise eingeben.')
    for (const g of item.groups) {
      const names = g.options.map((o) => o.name.trim().toLowerCase())
      if (!g.name.trim() || names.includes('') || new Set(names).size !== names.length)
        return setError('Bitte jede Gruppe benennen und unterschiedliche Optionen angeben.')
    }
    const invalid = unknownCode(item.allergens, substances)
    if (invalid)
      return setError(t('Unbekannte Nummer. Bitte die Liste prüfen.') + ' · ' + invalid.slice(0, 20))
    const next = { ...item, id, name: item.name.trim(), allergens: codes(item.allergens).join(' ') }
    if (next.allergens) delete next.legacyAllergens
    change((d) => {
      if (existing && existing.id !== id)
        d.site.picks = d.site.picks.map((p) => (p === existing.id ? id : p))
      if (!existing || target !== category) {
        if (existing) d.menu[category].items.splice(index, 1)
        d.menu[target].items.push(next)
      } else d.menu[category].items[index] = next
    })
    close()
  }
  return (
    <Dialog
      wide
      title={existing ? t('Artikel bearbeiten') : t('Neuer Artikel')}
      subtitle={menu[category].name}
      onClose={cancel}
      onSubmit={apply}
      actions={
        <>
          {error && (
            <div className="aError" role="alert">
              {t(error)}
            </div>
          )}
          <Button onClick={cancel}>{t('Abbrechen')}</Button>
          <Button tone="primary" icon={Check} type="submit">
            {t('Übernehmen')}
          </Button>
        </>
      }
    >
      <div className="aBoth">
        <ImageChoice value={item.image} set={set('image')} />
        <div className="aInline">
          {Object.entries({
            active: t('Aktiv'),
            lunch: t('Mittagstisch'),
            spicy: t('Scharf'),
            vegan: t('Vegan'),
          }).map(([field, label]) => (
            <Toggle key={field} label={label} value={item[field]} set={set(field)} />
          ))}
        </div>
      </div>
      <div className="aBoth">
        <Field label={t('Artikelnummer')} value={item.id} set={set('id')} required />
        <label className="aLabel">
          {t('Kategorie')}
          <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
            {menu.map((c, n) => (
              <option key={c.id} value={n}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Field label={t('Artikelname')} value={item.name} set={set('name')} required />
      <div className="aBoth">
        <Amount label={t('Abholpreis')} value={item.pickup} set={set('pickup')} />
        <Amount label={t('Lieferpreis')} value={item.delivery} set={set('delivery')} />
      </div>
      <Field
        label={t('Beschreibung')}
        textarea
        rows={2}
        value={item.description}
        set={set('description')}
      />
      <Field
        label={t('Allergene und Zusatzstoffe')}
        placeholder="1 11 12"
        maxLength={2000}
        value={item.allergens}
        set={set('allergens')}
      />
      <p className="aHint">
        {t('Nummern mit Leerzeichen trennen. Leere Felder bedeuten nicht allergenfrei.')}
      </p>
      {item.legacyAllergens && (
        <p className="aWarning">
          {t('Bisherige Angabe bleibt bis zur Eingabe von Nummern erhalten. Bitte vorher prüfen.')}{' '}
          {item.legacyAllergens}
        </p>
      )}
      <Groups groups={item.groups} update={update} />
    </Dialog>
  )
}

function EditCategory({ menu, index, change, close }) {
  const original = menu[index]?.name || ''
  const [name, set] = useState(original)
  const [error, setError] = useState('')
  const cancel = async () => {
    if (await closeOK(original, name)) close()
  }
  function apply() {
    if (
      !name.trim() ||
      menu.some((c, i) => i !== index && c.name.toLowerCase() === name.trim().toLowerCase())
    )
      return setError('Bitte einen eindeutigen Namen eingeben.')
    const id =
      'kat-' +
      Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => v.toString(16).padStart(2, '0')).join(
        '',
      )
    change((d) => {
      if (d.menu[index]) d.menu[index].name = name.trim()
      else d.menu.unshift({ id, name: name.trim(), items: [] })
    })
    close()
  }
  return (
    <Dialog
      title={original ? t('Kategorie bearbeiten') : t('Neue Kategorie')}
      onClose={cancel}
      onSubmit={apply}
      actions={
        <>
          <Button onClick={cancel}>{t('Abbrechen')}</Button>
          <Button tone="primary" type="submit" icon={Check}>
            {t('Übernehmen')}
          </Button>
        </>
      }
    >
      <Field label={t('Name der Kategorie')} value={name} set={set} required />
      {error && (
        <div role="alert" className="aError">
          {t(error)}
        </div>
      )}
    </Dialog>
  )
}

export function Catalog({ config: { menu, site }, change }) {
  const [query, search] = useState('')
  const [hidden, hide] = useState({})
  const [category, editCategory] = useState(null)
  const [item, editItem] = useState(null)
  const drag = useRef(null)
  const filter = query.trim().toLowerCase()
  const matches = (...args) => args.join(' ').toLowerCase().includes(filter)
  const allHidden = menu.every((c) => hidden[c.id])
  const reorder = (a, b) => change((d) => swap(d.menu, a, b))
  function drop(e, section, index) {
    e.preventDefault()
    e.stopPropagation()
    if (!drag.current || drag.current.section !== section) return
    const from = drag.current.index
    if (section === null) reorder(from, index)
    else change((d) => swap(d.menu[section].items, from, index))
    drag.current = null
  }
  function transfer(section, index) {
    return {
      draggable: !filter,
      onDragStart: (e) => {
        drag.current = { section, index }
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(index))
      },
      onDragEnd: () => (drag.current = null),
    }
  }
  const visible = menu
    .map((cat, n) => ({
      cat,
      n,
      items: cat.items
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => matches(cat.name, row.id, row.name)),
    }))
    .filter(({ cat, items }) => items.length || matches(cat.name))
  return (
    <>
      <div className="aBetween">
        <SearchBox value={query} set={search} placeholder={t('Kategorie, Artikel oder Nr.')} />
        <div className="aInline">
          {!filter && (
            <Button onClick={() => hide(Object.fromEntries(menu.map((c) => [c.id, !allHidden])))}>
              {allHidden ? t('Alle aufklappen') : t('Alle zuklappen')}
            </Button>
          )}
          <Button icon={Plus} onClick={() => editCategory(-1)}>
            {t('Kategorie')}
          </Button>
        </div>
      </div>
      {!visible.length && (
        <div className="aPanel aEmpty">
          <Search />
          <h3>{t('Keine passenden Artikel')}</h3>
        </div>
      )}
      {visible.map(({ cat, n, items }) => {
        const update = (fn) => change((d) => fn(d.menu[n].items))
        const collapsed = hidden[cat.id] && !filter
        return (
          <section
            className="aPanel aCategory"
            key={cat.id}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => drop(e, null, n)}
          >
            <div className="aCategoryHead">
              {!filter && (
                <span className="aGrip" title={t('Kategorie verschieben')} {...transfer(null, n)}>
                  <GripVertical size={18} />
                </span>
              )}
              <button
                type="button"
                className="aCategoryName"
                disabled={!!filter}
                aria-expanded={!collapsed}
                onClick={() => hide({ ...hidden, [cat.id]: !collapsed })}
              >
                {collapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
                <h3>{cat.name}</h3>
                <span>{items.length}</span>
              </button>
              <div className="aInline">
                {!filter && <Move index={n} length={menu.length} move={reorder} />}
                <Button
                  icon={Pencil}
                  title={t('Kategorie bearbeiten')}
                  tone="quiet"
                  onClick={() => editCategory(n)}
                />
                <Remove
                  label={t('Kategorie löschen')}
                  confirm={
                    '„' + cat.name + t('“ mit allen ') + cat.items.length + t(' Artikeln löschen?')
                  }
                  onRemove={() => change((d) => d.menu.splice(n, 1))}
                />
                <Button icon={Plus} onClick={() => editItem({ category: n, index: -1 })}>
                  {t('Artikel')}
                </Button>
              </div>
            </div>
            {!collapsed &&
              items.map(({ row, index }) => (
                <div
                  key={row.id}
                  className="aMenuRow"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    if (drag.current?.section !== null) drop(e, n, index)
                  }}
                >
                  {!filter && (
                    <span className="aGrip" title={t('Artikel verschieben')} {...transfer(n, index)}>
                      <GripVertical size={16} />
                    </span>
                  )}
                  <button
                    type="button"
                    className="aArticle"
                    onClick={() => editItem({ category: n, index })}
                  >
                    <Thumbnail url={row.image} />
                    <span>
                      <small>
                        {t('Nr.')} {row.id}
                      </small>
                      <strong>{row.name}</strong>
                    </span>
                  </button>
                  <div className="aMenuPrice">
                    <span>
                      <small>{t('Abholung')}</small>
                      {euro(row.pickup)}
                    </span>
                    <span>
                      <small>{t('Lieferung')}</small>
                      {euro(row.delivery)}
                    </span>
                  </div>
                  <Toggle
                    label={t('Aktiv')}
                    value={row.active}
                    set={(v) => update((arr) => (arr[index].active = v))}
                  />
                  <div className="aInline">
                    {!filter && (
                      <Move
                        index={index}
                        length={cat.items.length}
                        move={(a, b) => update((arr) => swap(arr, a, b))}
                      />
                    )}
                    <Button
                      icon={Pencil}
                      title={t('Artikel ') + row.id + t(' bearbeiten')}
                      tone="quiet"
                      onClick={() => editItem({ category: n, index })}
                    />
                    <Remove
                      label={t('Artikel löschen')}
                      confirm={'„' + row.name + t('“ löschen?')}
                      onRemove={() => update((arr) => arr.splice(index, 1))}
                    />
                  </div>
                </div>
              ))}
          </section>
        )
      })}
      {category !== null && (
        <EditCategory
          index={category}
          menu={menu}
          change={change}
          close={() => {
            editCategory(null)
            search('')
          }}
        />
      )}
      {item && (
        <EditItem
          substances={site.substances}
          location={item}
          menu={menu}
          change={change}
          close={() => editItem(null)}
        />
      )}
    </>
  )
}
