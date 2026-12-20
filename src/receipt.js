// One template for the Windows renderer and the manual print preview.
export const defaultVerticalMargin = 5
export const maxReceiptMargin = 30
const day = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const clock = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const money = (cents) => eur.format(cents / 100)
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

export function receiptHTML(order, printer = {}, now = new Date(), restaurant = {}) {
  const width = Number(printer.width) === 58 ? 58 : 80
  const left = printer.left ?? (width === 80 ? 4 : 5)
  const right = printer.right ?? (width === 80 ? 4 : 5)
  // PrintService captures main.receipt including its padding. Never add a
  // second spacer or @page margin, and preserve explicit zeroes.
  const top = printer.top ?? defaultVerticalMargin
  const bottom = printer.bottom ?? defaultVerticalMargin
  const content = Math.round((width - left - right) * 10) / 10
  const font = ['Arial', 'Verdana', 'Tahoma', 'Courier New'].includes(printer.font)
    ? printer.font
    : 'Arial'
  const size = Math.min(12, Math.max(8, Number(printer.size) || 10))
  const gap = printer.compact ? '0.6mm' : '1.5mm'
  const delivery = order.mode === 'delivery'
  const scheduled = order.timing.type !== 'now'
  const due = new Date(order.dueAt)
  const created = new Date(order.createdAt)
  const today = scheduled && day.format(due) === day.format(now)
  const person = order.customer
  const address = delivery
    ? `<section class="address">
    <strong>Lieferadresse</strong>
    <div>${esc(person.street)} ${esc(person.house)}</div>
    <div>${esc(person.zip)} ${esc(person.area)}</div>
  </section>`
    : ''
  const appointment = scheduled
    ? `<div class="appointment ${today ? '' : 'future'}" data-day="${day.format(due)}">
    <b class="notice">${today ? 'HEUTE' : 'NICHT HEUTE!'}</b>
    <strong>${day.format(due)}</strong><strong>${clock.format(due)} Uhr</strong>
  </div>`
    : ''
  const lines = order.items
    .map(
      (item) => `<article>
    <div class="row"><b>${esc(item.quantity)} × ${esc(item.id)}. ${esc(item.name)}</b>
    <b class="amount">${money(item.total)}</b></div>
    ${(item.options || [])
      .filter(Boolean)
      .map((option) => `<div class="option">+ ${esc(option)}</div>`)
      .join('')}
    ${item.note ? `<strong class="note">Hinweis: ${esc(item.note)}</strong>` : ''}
  </article>`,
    )
    .join('')
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ASIA MAI · Bon #${esc(order.id)}</title>
<style>
@page{margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#fff;color:#000;font-family:"${font}",Arial,sans-serif}
.receipt{width:${content}mm;margin:0 0 0 ${left}mm;font-size:${size}pt;line-height:1.19;
  overflow-wrap:anywhere;letter-spacing:-.02em;padding:${top}mm .25mm ${bottom}mm}
header{background:#000;color:#fff;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,auto);
  align-items:start;gap:1mm;padding:1.5mm 1mm;font-family:Arial,sans-serif}
header b,header strong{display:block}
header>*{min-width:0}
@media screen{body{width:${width}mm;background:#f3f0e9}.receipt{background:white}}
@media print{body{width:${width}mm}}
${content < 47 ? 'header{display:block}.kind{margin-top:1mm;border-top:1px solid white;padding-top:1mm}.person{font-size:1em}' : ''}
.person{font-size:.98em}
.person div{margin-top:1mm}
.kind{text-align:right;font-size:min(1em,${content <= 54 ? '9pt' : '12pt'});letter-spacing:-.025em}
.appointment{padding-top:.6mm}
.notice{font-size:1.12em}
.future .notice{font-size:${content <= 54 ? '12pt' : '16pt'};font-weight:1000;line-height:1;
  max-width:${content <= 54 ? '24mm' : '42mm'};margin:0 0 .6mm auto}
.future strong{text-decoration:underline;text-underline-offset:.1em;line-height:1.35}
.ordered,footer{font-size:.84em}
section,.ordered{padding:${gap} 0;border-bottom:.35mm solid #000}
article{padding:${gap} 0}
article+article{border-top:.25mm dashed #000}
.row{display:flex;align-items:flex-start;justify-content:space-between;gap:1mm}
.row b:first-child{min-width:0}
.row{flex-wrap:wrap}
article .row b:first-child{flex:1 1 16mm}
.amount{margin-left:auto;max-width:100%}
.amount{white-space:normal;flex-shrink:0;font-family:Arial,sans-serif}
.option{padding-left:2mm;font-size:.95em}
.note{display:block;margin-top:.7mm;border-left:1mm solid #000;padding-left:1mm;white-space:pre-wrap}
.total{border-top:.55mm solid #000;padding:${gap} 0;font-family:Arial,sans-serif}
.total .row{font-size:${content <= 54 ? '1.1em' : '1.18em'};flex-wrap:wrap}
.total .amount{margin-left:auto;font-size:1.2em;line-height:1}
.total>strong{display:block;margin-top:1mm;text-align:right}
footer{padding-top:${gap};border-top:.35mm solid #000;text-align:center}
article,header,section,.total,footer{break-inside:avoid}
</style></head>
<body><main class="receipt">
<header>
  ${scheduled ? '<strong style="grid-column:1/-1;text-align:center;padding:1mm 0;border-bottom:1px solid white;font-size:1.04em">VORBESTELLUNG</strong>' : ''}
  <div class="person"><strong>${esc(person.name)}</strong>
    <div>#${esc(order.id)}</div><div>${esc(person.phone)}</div></div>
  <div class="kind"><b>${delivery ? 'LIEFERUNG' : 'ABHOLUNG'}</b>
    <b>${scheduled ? 'GEPLANT' : 'SOFORT'}</b>${appointment}</div>
</header>
<div class="ordered">Bestellt: ${day.format(created)} um ${clock.format(created)} Uhr</div>
${address}${lines}
<div class="total"><div class="row"><b>Gesamtbetrag</b><b class="amount">${money(order.total)}</b></div>
<strong>${delivery ? 'BARZAHLUNG' : 'Bezahlung bei Abholung'}</strong></div>
<footer><b>${esc(restaurant.name || 'ASIA MAI')}</b>
<div>${esc(restaurant.address || 'Glüsinger Str. 22b · 21217 Seevetal')}</div>
<div>Tel. ${esc(restaurant.phone || '040 – 76 75 99 63')}</div></footer>
</main></body></html>`
}

export function sample(now) {
  return {
    id: 'TEST',
    mode: 'pickup',
    customer: { name: 'Testdruck', phone: '–' },
    createdAt: now.toISOString(),
    dueAt: now.toISOString(),
    timing: { type: 'now' },
    items: [
      {
        id: 'TEST',
        name: 'Druckprobe – keine Bestellung · langer Text zum Prüfen',
        quantity: 1,
        options: ['Mit Gemüse und Erdnusssoße'],
        note: 'äöü ÄÖÜ ß €',
        total: 0,
      },
    ],
    total: 0,
  }
}
