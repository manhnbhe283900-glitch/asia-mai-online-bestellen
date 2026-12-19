import React, { useState } from 'react'
import { Pencil, Plus, Check } from 'lucide-react'
import { codes } from '../disclosures'
import { Button, Field, Move, Remove, swap } from './ui'
import { t } from './i18n'

export function Substances({ config: { menu, site }, saved, change }) {
  const rows = site.substances
  const used = new Set(menu.flatMap((c) => c.items.flatMap((i) => codes(i.allergens))))
  const [editing, edit] = useState(null)
  const update = (fn) => change((d) => fn(d.site.substances))
  const add = () => {
    const uid = crypto.randomUUID()
    update((list) => list.push({ uid, code: '', name: '' }))
    edit(uid)
  }
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Allergene und Zusatzstoffe')}</h2>
        <p className="aHint">
          {t(
            'Namen werden bei allen zugeordneten Artikeln aktualisiert. Verwendete Nummern sind geschützt.',
          )}
        </p>
        <div role="table" className="aCodes" aria-label={t('Allergene und Zusatzstoffe')}>
          <div role="row" className="aCodeRow aCodeHead">
            <b role="columnheader">{t('Nr.')}</b>
            <b role="columnheader">{t('Bezeichnung auf Deutsch')}</b>
            <b role="columnheader">{t('Aktionen')}</b>
          </div>
          {rows.map(({ uid, name, code }, i) => {
            const locked =
                used.has(code) &&
                saved.site.substances.some((row) => row.code === code && row.uid === uid),
              active = editing === uid
            return (
              <div key={uid} role="row" className="aCodeRow">
                <div role="cell">
                  {active && !locked ? (
                    <input
                      aria-label={t('Nummer')}
                      required
                      autoFocus
                      inputMode="numeric"
                      pattern="[1-9][0-9]{0,5}"
                      maxLength="6"
                      value={code}
                      onChange={(e) => {
                        const v = e.target.value
                        update((list) => (list[i].code = v))
                      }}
                    />
                  ) : (
                    <strong>{code}</strong>
                  )}
                </div>
                <div role="cell">
                  {active ? (
                    <input
                      aria-label={t('Bezeichnung auf Deutsch')}
                      autoFocus={locked}
                      required
                      maxLength={200}
                      value={name}
                      onChange={(e) => {
                        const v = e.target.value
                        update((list) => (list[i].name = v))
                      }}
                    />
                  ) : (
                    name
                  )}
                  {locked && <small>{t('In Verwendung')}</small>}
                </div>
                <div role="cell" className="aCodeBtns">
                  <Move
                    index={i}
                    length={rows.length}
                    move={(a, b) => update((list) => swap(list, a, b))}
                  />
                  <Button
                    title={active ? t('Fertig') : t('Bearbeiten')}
                    icon={active ? Check : Pencil}
                    onClick={() => edit(active ? null : uid)}
                  />
                  {!locked && (
                    <Remove
                      label={t('Eintrag löschen')}
                      confirm={t('Eintrag wirklich löschen?')}
                      onRemove={() => update((list) => list.splice(i, 1))}
                    />
                  )}
                </div>
              </div>
            )
          })}
        </div>
        <div>
          <Button icon={Plus} onClick={add}>
            {t('Eintrag hinzufügen')}
          </Button>
        </div>
        <Field
          textarea
          rows={4}
          label={t('Hinweis auf der Website')}
          value={site.legal.allergens}
          set={(v) => change((d) => (d.site.legal.allergens = v))}
        />
      </section>
    </>
  )
}

const legalFields = [
  ['owner', 'Vor- und Nachname des Inhabers'],
  ['company', 'Eingetragener Firmenname'],
  ['entity', 'Rechtsform'],
  ['representative', 'Vertretungsberechtigte Person'],
  ['vat', 'Umsatzsteuer-Identifikationsnummer'],
  ['wid', 'Wirtschafts-Identifikationsnummer'],
  ['register', 'Register und Registergericht'],
  ['number', 'Registernummer'],
  ['authority', 'Zuständige Aufsichtsbehörde'],
  ['dispute', 'Verbraucherstreitbeilegung'],
  ['extra', 'Weitere Pflichtangaben'],
]
export function Imprint({ config: { site }, change }) {
  const restaurant = site.restaurant,
    details = site.imprint
  const link = (section, key) => (value) => change((d) => (d.site[section][key] = value))
  return (
    <>
      <section className="aPanel aStack">
        <h2>{t('Anbieter und Kontakt')}</h2>
        <p className="aHint">
          {t('Name, Anschrift und Telefon gelten auch für die Website, Bons und E-Mails.')}
        </p>
        <div className="aBoth">
          <Field label={t('Name')} value={restaurant.name} required set={link('restaurant', 'name')} />
          <Field
            label={t('Telefon')}
            value={restaurant.phone}
            required
            set={link('restaurant', 'phone')}
          />
          <Field
            label={t('Anschrift')}
            value={restaurant.address}
            required
            set={link('restaurant', 'address')}
          />
          <Field
            label={t('E-Mail')}
            value={details.email}
            type="email"
            required
            set={link('imprint', 'email')}
          />
        </div>
      </section>
      <section className="aPanel aStack">
        <h2>{t('Angaben nach § 5 DDG')}</h2>
        <p className="aHint">
          {t(
            'Nur bestätigte Angaben auf Deutsch eintragen. Leere Felder erscheinen nicht auf der Website.',
          )}
        </p>
        {(!details.entity || !(details.owner || details.company)) && (
          <p className="aWarning">
            {t(
              'Vor dem Verkauf Betreiber und Rechtsform ergänzen. Vertretung, Register, Steuer-IDs, Aufsicht und Streitbeilegung prüfen.',
            )}
          </p>
        )}
        <div className="aBoth">
          {legalFields.map(([key, label]) => (
            <Field
              key={key}
              label={t(label)}
              value={details[key]}
              set={link('imprint', key)}
              textarea={['dispute', 'extra', 'authority'].includes(key)}
              rows={4}
              placeholder={t(
                key === 'entity' || (key === 'owner' && !details.company)
                  ? 'Bitte ergänzen'
                  : 'Falls zutreffend ergänzen',
              )}
            />
          ))}
        </div>
      </section>
    </>
  )
}
