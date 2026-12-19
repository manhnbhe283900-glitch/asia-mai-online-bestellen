import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatBerlin,
  openStatus,
  resolveTime,
  slots,
  timeOptions,
  validateSchedule,
} from '../src/times.js'

import s from '../seed/schedule.json' with { type: 'json' }
const instant = { type: 'now' }
const relative = (minutes) => ({ type: 'relative', minutes })
const fixed = (at) => ({ type: 'fixed', at })
const berlinWinter = (time, date = '2026-12-16') => new Date(date + 'T' + time + ':00+01:00')

test('Berlin service windows include opening but exclude closing, with a split delivery day', () => {
  for (const [time, open, delivery, lunch] of [
    ['10:59', false, false, false],
    ['11:00', true, false, true],
    ['12:00', true, true, true],
    ['14:29', true, true, true],
    ['14:30', true, false, true],
    ['16:59', true, false, false],
    ['17:00', true, true, false],
    ['20:59', true, true, false],
    ['21:00', false, false, false],
  ])
    assert.deepEqual(openStatus(s, berlinWinter(time)), { open, delivery, lunch }, time)
  assert.deepEqual(openStatus(s, berlinWinter('13:00', '2026-12-20')), {
    open: true,
    delivery: true,
    lunch: false,
  })
  assert.deepEqual(openStatus(s, berlinWinter('13:00', '2026-12-21')), {
    open: false,
    delivery: false,
    lunch: false,
  })
})

test('relative choices retain seconds and milliseconds, recalculated from submit', () => {
  const submitted = new Date('2026-12-16T18:07:18.482+01:00')
  const delivery = resolveTime(s, 'delivery', relative(120), false, submitted)
  assert.equal(delivery, '2026-12-16T19:07:18.482Z')
  assert.match(formatBerlin(delivery), /16\.12\.2026 · 20:07 Uhr/)
  assert.equal(resolveTime(s, 'pickup', relative(15), false, submitted), '2026-12-16T17:22:18.482Z')
  assert.equal(resolveTime(s, 'pickup', instant, false, submitted), submitted.toISOString())
  assert.throws(
    () => resolveTime(s, 'delivery', relative(120), false, berlinWinter('19:05')),
    /geschlossen/,
  )
  const pickup = timeOptions(s, 'pickup', false, submitted).map((o) => o.label)
  assert.deepEqual(pickup.slice(0, 5), [
    'Ab sofort',
    'In 15 Minuten',
    'In 30 Minuten',
    'In 45 Minuten',
    'In 60 Minuten',
  ])
  assert.deepEqual(
    timeOptions(s, 'delivery', false, submitted).map((o) => o.label),
    ['Sofort', 'In 30 Minuten', 'In 60 Minuten', 'In 90 Minuten', 'In 120 Minuten', 'In 150 Minuten'],
  )
})

test('closed, break and Monday exclude immediate service but offer the next valid reservation', () => {
  const closed = berlinWinter('21:17', '2026-12-20')
  const next = slots(s, 'pickup', false, closed)[0]
  assert.equal(next.timing.at, '2026-12-22T10:00:00.000Z')
  assert.match(next.label, /Di\., 22\.12\.2026 · 11:00 Uhr/)
  assert.deepEqual(timeOptions(s, 'delivery', false, closed), [])
  assert.throws(() => resolveTime(s, 'pickup', instant, false, closed), /geschlossen/)
  assert.throws(() => resolveTime(s, 'delivery', instant, false, berlinWinter('16:17')), /liefern/)
  const nextDelivery = timeOptions(s, 'delivery', false, berlinWinter('16:17'))[0]
  assert.deepEqual(nextDelivery.timing, relative(60))
  assert.equal(resolveTime(s, 'pickup', next.timing, false, closed), next.timing.at)
  assert.equal(
    resolveTime(s, 'pickup', next.timing, false, berlinWinter('10:42', '2026-12-22')),
    next.timing.at,
  )
  assert.throws(
    () => resolveTime(s, 'pickup', next.timing, false, berlinWinter('10:46', '2026-12-22')),
    /zu früh/,
  )
})

test('lunch is decided at receipt time, including reservations while the venue is closed', () => {
  assert.throws(
    () => resolveTime(s, 'pickup', relative(15), true, berlinWinter('14:15')),
    /Mittagstisch/,
  )
  assert.doesNotThrow(() => resolveTime(s, 'pickup', relative(15), true, berlinWinter('14:14')))
  const now = berlinWinter('21:15')
  const tomorrow = slots(s, 'delivery', true, now)[0]
  assert.equal(tomorrow.timing.at, '2026-12-17T11:00:00.000Z')
  assert.equal(resolveTime(s, 'delivery', tomorrow.timing, true, now), tomorrow.timing.at)
  assert.throws(
    () => resolveTime(s, 'delivery', fixed('2026-12-17T16:00:00Z'), true, now),
    /Mittagstisch/,
  )
  assert.throws(
    () => resolveTime(s, 'delivery', fixed('2026-12-20T11:00:00Z'), true, now),
    /Mittagstisch/,
  )
  assert.equal(
    slots(s, 'pickup', true, now).some((o) => /So\./.test(o.label)),
    false,
  )
})

test('Niedersachsen holidays, manual dates, closures and pause do not have the same effect', () => {
  for (const day of ['01-01', '04-03', '05-01', '05-14', '10-03', '10-31', '12-25', '12-26']) {
    const now = new Date('2026-' + day + 'T11:00Z')
    assert.deepEqual(openStatus(s, now), { open: true, delivery: true, lunch: false }, day)
    assert.equal(openStatus({ ...s, autoHolidays: false }, now).lunch, true)
  }
  const alsoMondays = {
    ...s,
    opening: Array(7).fill('11:00-21:00'),
    lunch: Array(7).fill('11:00-14:30'),
  }
  for (const day of ['2026-04-06', '2026-05-25', '2027-03-29', '2027-05-17']) {
    assert.equal(openStatus(alsoMondays, new Date(day + 'T11:00Z')).lunch, false)
  }
  const now = berlinWinter('12:00')
  assert.deepEqual(openStatus({ ...s, holidays: ['2026-12-16'] }, now), {
    open: true,
    delivery: true,
    lunch: false,
  })
  const closed = { ...s, closures: ['2026-12-16'] }
  assert.equal(openStatus(closed, now).open, false)
  assert.throws(() => resolveTime(closed, 'pickup', instant, false, now), /geschlossen/)
  assert.equal(slots(closed, 'pickup', false, now)[0].timing.at, '2026-12-17T10:00:00.000Z')
  const paused = { ...s, paused: true }
  assert.deepEqual(slots(paused, 'pickup', false, now), [])
  assert.deepEqual(timeOptions(paused, 'delivery', false, now), [])
  assert.throws(
    () => resolveTime(paused, 'pickup', fixed('2026-12-17T10:00:00Z'), false, now),
    /keine Bestellungen/,
  )
})

test('step, lead and horizon are enforced using local calendar dates', () => {
  const config = { ...s, days: 1, deliveryMin: 37, deliveryStep: 10 }
  const now = berlinWinter('12:01')
  assert.deepEqual(timeOptions(config, 'delivery', false, now)[1].timing, relative(37))
  assert.deepEqual(timeOptions(config, 'delivery', false, now)[2].timing, relative(47))
  const options = slots(config, 'delivery', false, now)
  assert.equal(options[0].timing.at, '2026-12-16T11:40:00.000Z')
  assert.equal(options.at(-1).timing.at, '2026-12-17T19:50:00.000Z')
  assert.throws(() => resolveTime(config, 'delivery', relative(30), false, now), /Zeitabstand/)
  assert.throws(() => resolveTime(config, 'delivery', fixed('2026-12-16T11:35:00Z'), false, now), /früh/)
  assert.throws(
    () => resolveTime(config, 'delivery', fixed('2026-12-16T11:45:00Z'), false, now),
    /Termin/,
  )
  assert.throws(
    () => resolveTime(config, 'delivery', fixed('2026-12-18T11:50:00Z'), false, now),
    /Voraus/,
  )
  assert.doesNotThrow(() =>
    resolveTime(
      config,
      'delivery',
      fixed('2026-12-18T11:50:00Z'),
      false,
      new Date('2026-12-16T23:10:00Z'),
    ),
  )
})

test('all displayed times pass the server check in both seasons', () => {
  for (const at of ['2026-03-28T11:03:28Z', '2026-10-24T11:03:28Z', '2026-12-29T11:03:28Z']) {
    const now = new Date(at)
    for (const mode of ['pickup', 'delivery']) {
      for (const lunch of [false, true]) {
        const choices = [...slots(s, mode, lunch, now), ...timeOptions(s, mode, lunch, now)]
        assert.ok(choices.length > 0)
        for (const { timing } of choices) {
          const due = resolveTime(s, mode, timing, lunch, now)
          if (timing.type === 'fixed') assert.equal(due, timing.at)
        }
      }
    }
  }
})

test('spring gap is skipped and autumn duplicate local times are unambiguous', () => {
  const config = { ...s, days: 1, opening: Array(7).fill('01:30-03:30') }
  const spring = slots(config, 'pickup', false, new Date('2026-03-28T20:00:00Z'))
  assert.deepEqual(
    spring.map((o) => o.label.slice(18, 23)),
    ['01:30', '01:45', '03:00', '03:15'],
  )
  const fall = slots(config, 'pickup', false, new Date('2026-10-24T20:00:00Z'))
  const repeated = fall.filter((o) => o.label.includes('02:15'))
  assert.equal(repeated.length, 2)
  assert.notEqual(repeated[0].label, repeated[1].label)
  assert.deepEqual(
    repeated.map((o) => o.timing.at),
    ['2026-10-25T00:15:00.000Z', '2026-10-25T01:15:00.000Z'],
  )
})

test('invalid input cannot introduce extra times, bypass minima or hang the slot generator', () => {
  const now = berlinWinter('12:05')
  assert.throws(() => resolveTime(s, 'other', instant, false, now), /Lieferung/)
  for (const timing of [
    null,
    {},
    { type: 'immediate' },
    relative(-30),
    relative(0),
    relative('30'),
    relative(37),
    relative(30.1),
    relative(9999),
    fixed(null),
    fixed('2026-12-16T13:00'),
    fixed('2026-12-16T13:00:30Z'),
    fixed('2026-12-16T24:00:00Z'),
    fixed('2026-12-33T13:00:00Z'),
    fixed('2026-12-16T13:00:00.001Z'),
    fixed('2026-12-16T13:00:00Zxxx'),
  ])
    assert.throws(() => resolveTime(s, 'delivery', timing, false, now))
  for (const bad of [
    { days: 0 },
    { days: 31 },
    { days: 1.5 },
    { pickupMin: -1 },
    { deliveryStep: 0 },
    { paused: 'true' },
    { autoHolidays: 0 },
    { closures: ['2026-02-29'] },
    { holidays: [null] },
    { delivery: [] },
    { opening: Array(7).fill('11:00-25:00') },
    { lunch: Array(7).fill('11:00-11:00') },
    { opening: Array(7).fill('11:00-18:00,17:00-21:00') },
    { delivery: Array(7).fill('12:60-17:00') },
  ])
    assert.throws(() => validateSchedule({ ...s, ...bad }))
  assert.doesNotThrow(() =>
    validateSchedule({ ...s, opening: Array(7).fill('09:00 – 14:30, 18:00 - 24:00') }),
  )
})

test('Configured hours remain independent, split shifts and final instant lunch minute', () => {
  const duty = {
    ...s,
    opening: Array(7).fill('09:00-11:00'),
    delivery: Array(7).fill('12:00-14:30,17:00-21:00'),
    lunch: Array(7).fill('10:00-14:30'),
  }
  const at = berlinWinter('15:00')
  assert.equal(
    resolveTime(duty, 'delivery', relative(120), false, at),
    berlinWinter('17:00').toISOString(),
  )
  assert.throws(() => resolveTime(duty, 'delivery', relative(60), false, at))
  assert.throws(() => resolveTime(duty, 'pickup', relative(120), false, at))
  const end = new Date('2026-12-16T14:30:59.999+01:00')
  for (const mode of ['delivery', 'pickup']) {
    const hours = { ...duty, opening: duty.delivery }
    assert.equal(resolveTime(hours, mode, instant, true, end), end.toISOString())
    assert.throws(() => resolveTime(hours, mode, instant, true, berlinWinter('14:31')))
    assert.ok(timeOptions(hours, mode, true, end).some((o) => o.timing.type === 'now'))
  }
  assert.ok(
    !timeOptions({ ...s, immediate: false }, 'pickup', false, berlinWinter('13:00')).some(
      (o) => o.timing.type === 'now',
    ),
  )
})
test('Special days replace the weekly rows, empty means no service and holidays disable lunch', () => {
  const day = '2026-12-21'
  const special = [{ date: day, opening: '09:00-15:00', delivery: '', lunch: '09:00-10:00' }]
  const d = { ...s, special }
  const when = berlinWinter('09:30', day)
  assert.deepEqual(openStatus(d, when), { open: true, lunch: true, delivery: false })
  assert.ok(!openStatus({ ...d, holidays: [day] }, when).lunch)
  assert.throws(() => validateSchedule({ ...s, special: special.concat(special) }))
  assert.throws(() => validateSchedule({ ...s, special, closures: [day] }))
  assert.ok(
    slots(d, 'pickup', true, berlinWinter('23:30', '2026-12-20')).some(
      (o) => o.timing.at === when.toISOString(),
    ),
  )
})

test('mixed cart uses regular cutoff and shares the service grid even when lunch starts off grid', () => {
  const special = [{ date: '2026-12-16', opening: '11:00-14:30', delivery: '', lunch: '11:07-14:30' }]
  const d = { ...s, special }
  const end = berlinWinter('14:30')
  assert.throws(() => resolveTime(d, 'pickup', instant, 'mixed', end))
  assert.equal(resolveTime(d, 'pickup', instant, true, end), end.toISOString())
  assert.ok(!timeOptions(d, 'pickup', 'mixed', end).some((o) => o.timing.type === 'now'))
  const early = berlinWinter('09:00')
  const [choice] = slots(d, 'pickup', 'mixed', early)
  assert.equal(choice.timing.at, berlinWinter('11:15').toISOString())
  for (const lunch of [true, false, 'mixed'])
    assert.equal(resolveTime(d, 'pickup', choice.timing, lunch, early), choice.timing.at)
})
