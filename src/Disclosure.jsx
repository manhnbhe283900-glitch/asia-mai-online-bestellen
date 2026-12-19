import React from 'react'
export function Disclosure({ site, page }) {
  if (page === 'allergens')
    return (
      <>
        <p>{site.legal.allergens}</p>
        <ol className="substanceList">
          {site.substances.map((row) => (
            <li key={row.code}>
              <b>{row.code}</b>
              <span>{row.name}</span>
            </li>
          ))}
        </ol>
      </>
    )
  if (page !== 'impressum') return <p>{site.legal[page]}</p>
  const r = site.restaurant,
    i = site.imprint
  return (
    <>
      <section className="imprint">
        <h2>Angaben nach § 5 DDG</h2>
        <strong>{r.name}</strong>
        {i.company && <div>{i.company}</div>}
        {i.entity && <div>Rechtsform · {i.entity}</div>}
        {i.owner && <div>Inhaber/in · {i.owner}</div>}
        {i.representative && <div>Vertreten durch {i.representative}</div>}
        <div>{r.address}</div>
        <h2>Kontakt</h2>
        <div>
          Telefon <a href={'tel:' + r.phone.replace(/[^+0-9]/g, '')}>{r.phone}</a>
        </div>
        {i.email && (
          <div>
            E-Mail <a href={'mailto:' + i.email}>{i.email}</a>
          </div>
        )}
        {Object.entries({
          vat: 'Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG',
          wid: 'Wirtschafts-Identifikationsnummer gemäß § 139c AO',
          register: 'Register und Registergericht',
          number: 'Registernummer',
          authority: 'Zuständige Aufsichtsbehörde',
          dispute: 'Verbraucherstreitbeilegung',
          extra: 'Weitere Angaben',
        }).map(
          ([k, name]) =>
            i[k] && (
              <div key={k}>
                <h2>{name}</h2>
                <div>{i[k]}</div>
              </div>
            ),
        )}
      </section>
    </>
  )
}
