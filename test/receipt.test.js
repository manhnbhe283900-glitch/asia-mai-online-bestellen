import { test } from 'node:test'
import assert from 'node:assert/strict'
import { receiptHTML } from '../src/receipt.js'

const now = new Date('2026-12-16T17:07:00Z')
const order = {
  id: 17,
  mode: 'delivery',
  createdAt: now,
  timing: { type: 'relative', minutes: 120 },
  dueAt: '2026-12-16T19:07:00Z',
  customer: {
    name: 'Ä & „<Test>“',
    phone: '040 0000',
    email: 'should-not-appear',
    zip: '21217',
    area: 'Meckelfeld',
    street: 'Musterweg',
    house: '1a',
  },
  items: [
    {
      id: 'M5',
      name: 'Nudeln',
      options: ['Huhn & Gemüse'],
      quantity: 2,
      note: '<script>alert(1)</script>',
      total: 2160,
    },
  ],
  total: 2160,
}

test('Bon · HEUTE, Berlin local time, safe escaped data and address', () => {
  const html = receiptHTML(order, { width: 80, font: 'Arial";}</style><script>' }, now)
  for (const text of [
    'width:72mm',
    'background:#000;color:#fff',
    'LIEFERUNG',
    'GEPLANT',
    'HEUTE',
    '16.12.2026 um 18:07 Uhr',
    '20:07 Uhr',
    'BARZAHLUNG',
    '21217 Meckelfeld',
    'Musterweg 1a',
    '2 × M5. Nudeln',
    '21,60',
    'Huhn &amp; Gemüse',
    '&lt;script&gt;',
  ])
    assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, /NICHT HEUTE|<script>|should-not-appear|Lieferzeit|Abholzeit/)
})

test('Bon · NICHT HEUTE! on 58 mm, Berlin midnight and DST, no collection address', () => {
  const later = { ...order, mode: 'pickup', dueAt: '2026-07-07T22:30:00Z', timing: { type: 'fixed' } }
  const html = receiptHTML(later, { width: 58 }, new Date('2026-07-07T21:59:00Z'))
  for (const text of [
    'width:48mm',
    'ABHOLUNG',
    'NICHT HEUTE!',
    '08.07.2026',
    '00:30 Uhr',
    'text-decoration:underline',
    'Bezahlung bei Abholung',
  ])
    assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, /Lieferadresse|Musterweg|BARZAHLUNG|Lieferzeit|Abholzeit/)
  const reprint = receiptHTML(later, {}, new Date('2026-07-07T22:01:00Z'))
  assert.doesNotMatch(reprint, /NICHT HEUTE/)
})

test('Bon · SOFORT, no estimated time, custom footer and multiple lines', () => {
  const html = receiptHTML(
    { ...order, timing: { type: 'now' }, items: [...order.items, ...order.items] },
    { width: 58, font: 'Verdana', size: 11 },
    now,
    { name: 'A&B', address: 'Weg 1', phone: '123' },
  )
  for (const text of ['SOFORT', 'A&amp;B', 'Weg 1', 'Tel. 123', 'font-size:11pt'])
    assert.ok(html.includes(text))
  assert.doesNotMatch(html, /GEPLANT|HEUTE|20:07 Uhr/)
  assert.equal(html.match(/<article>/g).length, 2)
})
