// One template for the Windows renderer and the manual print preview.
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
.receipt{width:${width === 58 ? 48 : 72}mm;margin:auto;font-size:${size}pt;line-height:1.19;
  overflow-wrap:anywhere;letter-spacing:-.02em;padding-bottom:3mm}
header{background:#000;color:#fff;display:grid;grid-template-columns: minmax(0,1fr) max-content;
  align-items:start;gap:1mm;padding:1.5mm 1mm;font-family:Arial,sans-serif}
header b,header strong{display:block}
.person{font-size:.98em}
.person div{margin-top:1mm}
.kind{text-align:right;font-size:min(1em,${width === 58 ? '9pt' : '12pt'});letter-spacing:-.025em}
.appointment{padding-top:.6mm}
.notice{font-size:1.12em}
.future .notice{font-size:${width === 58 ? '12pt' : '16pt'};font-weight:1000;line-height:1;
  max-width:${width === 58 ? '24mm' : '42mm'};margin:0 0 .6mm auto}
.future strong{text-decoration:underline;text-underline-offset:.1em;line-height:1.35}
.ordered,footer{font-size:.84em}
section,.ordered{padding:${gap} 0;border-bottom:.35mm solid #000}
article{padding:${gap} 0}
article+article{border-top:.25mm dashed #000}
.row{display:flex;align-items:flex-start;justify-content:space-between;gap:1mm}
.row b:first-child{min-width:0}
.amount{white-space:nowrap;flex-shrink:0;font-family:Arial,sans-serif}
.option{padding-left:2mm;font-size:.95em}
.note{display:block;margin-top:.7mm;border-left:1mm solid #000;padding-left:1mm;white-space:pre-wrap}
.total{border-top:.55mm solid #000;padding:${gap} 0;font-family:Arial,sans-serif}
.total .row{font-size:${width === 58 ? '1.1em' : '1.18em'};flex-wrap:wrap}
.total .amount{margin-left:auto;font-size:1.2em;line-height:1}
.total>strong{display:block;margin-top:1mm;text-align:right}
footer{padding-top:${gap};border-top:.35mm solid #000;text-align:center}
article,header,section,.total,footer{break-inside:avoid}
</style></head>
<body><main class="receipt">
<header>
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
