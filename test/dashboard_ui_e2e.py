"""Order timing and receipt history on loopback. Use WEBKIT_IPHONE=1 for mobile WebKit."""
import json
import os
import secrets
import shutil
import sqlite3
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
import e2e
from admin_e2e import login, fits, navigate

e2e.PORT = 3156
e2e.ORIGIN = f"http://127.0.0.1:{e2e.PORT}"
berlin = ZoneInfo('Europe/Berlin')


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def seed(db):
    now = datetime.now(berlin).replace(microsecond=0)
    # A relative order in the past, a fixed order tomorrow and ASAP in both modes.
    for i, (name, mode, kind, status) in enumerate([
        ('Tim Berger', 'delivery', 'relative', 'completed'),
        ('Nina Hoffmann', 'pickup', 'now', 'completed'),
        ('Emma Weber', 'delivery', 'now', 'accepted'),
        ('Minh Nguyen', 'pickup', 'fixed', 'accepted'),
    ], 1):
        due = now
        if kind != 'now':
            due = (now + timedelta(days=1 if kind == 'fixed' else -1)).replace(hour=13, minute=30, second=0)
        created = min(now, due - timedelta(hours=1)) if kind != 'now' else now
        timing = {'type': kind}
        if kind == 'fixed':
            timing['at'] = iso(due)
        if kind == 'relative':
            timing['minutes'] = 60
        payload = {'mode': mode, 'timing': timing, 'customer': {'name': name, 'phone': '040 0000',
                   'email': 'gast@example.invalid', 'street': 'Testweg', 'house': '4', 'zip': '21217',
                   'area': 'Meckelfeld'}, 'total': 1890,
                   'items': [{'name': 'Pho mit Rindfleisch', 'id': '66', 'total': 1890, 'quantity': 1}]}
        db.execute("""INSERT INTO sales(id,created,due,status,payload,request_key,digest,response)
                      VALUES(?,?,?,?,?,?,?,?)""",
                   (i, iso(created), iso(due), status, json.dumps(payload), str(i), str(i), '{}'))
    # Lower ID is still in flight. A cutoff by ID or timestamp would incorrectly hide it.
    for i, (order_id, status) in enumerate([(4, 'claimed'), (1, 'printed'), (2, 'printed'),
                                            (3, 'queued'), (None, 'failed'), (None, 'unknown')], 1):
        db.execute('INSERT INTO print_jobs(id,order_id,status,created,claimed,original) VALUES(?,?,?,?,?,?)',
                   (i, order_id, status, iso(now), iso(now) if status == 'claimed' else None, int(bool(order_id))))
    db.commit()


def snapshot(db):
    return [db.execute('SELECT * FROM ' + table + ' ORDER BY 1').fetchall()
            for table in ('sales', 'print_jobs', 'settings', 'main_device', 'mail_jobs', 'owner_mail')]


def exercise(browser, options, env, password, label):
    page = browser.new_page(**options, timezone_id='America/Los_Angeles')
    page.set_default_timeout(12000)
    errors, writes = [], []
    unloading = False
    stream_cancelled = False
    heartbeat = e2e.ORIGIN + '/api/admin/heartbeat'
    heartbeats = []

    def response(r):
        if r.url == heartbeat:
            heartbeats.append(r.status)
            if r.status != 200:
                errors.append('heartbeat HTTP ' + str(r.status))

    def failed(r):
        nonlocal stream_cancelled
        if unloading and r.url == e2e.ORIGIN + '/api/admin/events' and r.failure == 'Load request cancelled':
            stream_cancelled = True
        if r.url == heartbeat:
            errors.append('heartbeat ' + str(r.failure))

    def page_error(error):
        # Mobile WebKit fires visibilitychange while destroying the old document.
        # It can reject that document's final fetch before sending any HTTP request.
        # Accept only this diagnostic between SSE cancellation and navigation commit.
        if (label == 'iphone-webkit' and unloading and stream_cancelled and
                str(error).endswith(heartbeat.split('://')[1] + ' due to access control checks.')):
            print('WebKit cancelled the old document heartbeat during reload')
            return
        errors.append(str(error))

    def navigated(frame):
        nonlocal unloading
        if frame == page.main_frame:
            unloading = False

    page.on('pageerror', page_error)
    page.on('requestfailed', failed)
    page.on('response', response)
    page.on('framenavigated', navigated)
    page.on('request', lambda r: writes.append(r.url) if r.method != 'GET' and
            not r.url.endswith(('/heartbeat', '/login')) else None)

    def capture(element, section):
        if os.getenv('UI_CAPTURES'):
            element.screenshot(scale='css', path=str(Path(os.environ['UI_CAPTURES']) / f'{label}-{section}.png'))

    with sqlite3.connect(env['DB_PATH']) as db:
        seed(db)
        before = snapshot(db)
        login(page, password)
        rows = page.locator('.aOrder')
        expect(rows).to_have_count(4)
        fits(page)
        if label == 'laptop':
            for width in [1024, 801, 768, 375, 320, 1366]:
                page.set_viewport_size({'width': width, 'height': 850})
                fits(page)
                assert rows.evaluate_all("""rows => rows.every(el =>
                    el.scrollWidth <= el.clientWidth + 1 &&
                    el.querySelector('.aTimingBadge').getBoundingClientRect().right <= el.getBoundingClientRect().right)""")
        capture(page.locator('.aOrderPanel'), 'orders')
        for idx, (name, delivery, scheduled) in enumerate([
            ('Minh Nguyen', False, True), ('Emma Weber', True, False),
            ('Nina Hoffmann', False, False), ('Tim Berger', True, True)
        ]):
            row = rows.filter(has_text=name)
            badge = row.locator('.aTimingBadge')
            expect(badge).to_have_text('Vorbestellung' if scheduled else 'Ab sofort')
            expect(badge.locator('.lucide-calendar-clock' if scheduled else '.lucide-zap')).to_have_count(1)
            expect(row.locator('.lucide-truck' if delivery else '.lucide-shopping-bag')).to_have_count(1)
            expect(row.locator('.aOrderTiming strong')).to_have_text('Lieferung' if delivery else 'Abholung')
            stamp = row.locator('time')
            expected = datetime.fromisoformat(stamp.get_attribute('datetime')).astimezone(berlin)
            assert expected.strftime('%d.%m.%y') in stamp.inner_text()
            assert expected.strftime('%H:%M') in stamp.inner_text()
            row.click()
            dialog = page.locator('dialog[open]')
            expect(dialog.locator('.aTimingBadge')).to_have_text(badge.inner_text())
            expect(dialog.locator('time')).to_have_text(stamp.inner_text())
            fits(page)
            if idx == 0:
                capture(dialog, 'detail')
            dialog.locator('.aDialogHead').get_by_role('button', name='Schließen', exact=True).click()

        page.locator('.aTabs').get_by_text('Erledigt', exact=True).click()
        expect(rows).to_have_count(2)
        expect(rows.locator('.scheduled')).to_have_text('Vorbestellung')
        page.locator('.aLanguage button[lang="vi"]').click()
        expect(rows.locator('.scheduled')).to_have_text('Đặt trước')
        expect(rows.locator('.immediate')).to_have_text('Làm ngay')
        capture(page.locator('.aOrderPanel'), 'history-vi')
        page.locator('.aLanguage button[lang="de"]').click()
        navigate(page, 'Bon-Drucker')
        log = page.locator('.aPrintHistory')
        entries = log.locator('.aBorderTop')
        expect(entries).to_have_count(6)
        clear = log.get_by_role('button', name='Druckverlauf löschen')
        clear.click()
        expect(dialog).to_contain_text('Abgeschlossene Druckaufträge · 3')
        dialog.get_by_role('button', name='Abbrechen').click()
        expect(entries).to_have_count(6)
        assert before == snapshot(db)
        page.locator('.aLanguage button[lang="vi"]').click()
        clear_vi = log.get_by_role('button', name='Xóa lịch sử in')
        clear_vi.click()
        expect(dialog).to_contain_text('Lệnh in đã kết thúc · 3')
        fits(page)
        capture(dialog, 'confirm-vi')
        # A printer response while the dialog is open must stay visible after confirmation.
        result = page.request.post(e2e.ORIGIN + '/api/print/1/result',
            headers={'Authorization': 'Bearer ' + env['PRINT_TOKEN']}, data={'status': 'printed'})
        assert result.ok
        expect(entries.locator('.printed')).to_have_count(3)
        after_result = snapshot(db)
        dialog.get_by_role('button', name='Xóa lịch sử in').click()
        expect(entries).to_have_count(3)
        for state in ['printed', 'queued', 'unknown']:
            expect(entries.locator('.' + state)).to_have_count(1)
        assert snapshot(db) == after_result
        capture(log, 'after-vi')
        assert heartbeats and set(heartbeats) == {200}
        heartbeats.clear()
        unloading = True
        page.reload()
        assert not unloading
        expect(page.locator('.aLanguage button[lang="vi"]')).to_have_attribute('aria-pressed','true')
        page.locator('.aLanguage button[lang="de"]').click()
        expect(rows).to_have_count(4)
        expect(rows.locator('.aPrintState.printed')).to_have_count(3)
        navigate(page, 'Bon-Drucker')
        expect(entries).to_have_count(3)
        clear.click()
        dialog.get_by_role('button',name='Druckverlauf löschen').click()
        expect(clear).to_be_disabled()
        expect(entries).to_have_count(2)
        expect(entries.locator('.queued')).to_have_count(1)
        expect(entries.locator('.unknown')).to_have_count(1)
        assert snapshot(db) == after_result
        # The worker must still obtain just the one queued ticket, with no replay.
        def claim():
            response = page.request.post(e2e.ORIGIN+'/api/print/claim',
                headers={'Authorization':'Bearer '+env['PRINT_TOKEN']}, data={'protocol':3,'ready':True})
            assert response.ok
            return response.json()['job']
        assert claim()['id'] == 4 and claim() is None
        expect(entries.locator('.claimed')).to_have_count(1)
        assert len(heartbeats) >= 2 and set(heartbeats) == {200}, heartbeats
        assert not errors and not writes, (errors, writes)
        print('PASS', label, 'DE/VI, stored timing, status, cancel, concurrent completion, refresh, claim, no replay')
    page.close()


def run(browser, options, label):
    with tempfile.TemporaryDirectory() as tmp:
        password = secrets.token_urlsafe(27)
        env = e2e.test_environment(Path(tmp), password)
        with e2e.local_server(env):
            exercise(browser, options, env, password, label)


with sync_playwright() as pw:
    chromium = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'))
    run(chromium, {'viewport': {'width': 1366, 'height': 850}}, 'laptop')
    mobile = dict(pw.devices['iPhone 13'])
    mobile.pop('default_browser_type', None)
    if os.getenv('WEBKIT_IPHONE'):
        webkit = pw.webkit.launch()
        run(webkit, mobile, 'iphone-webkit')
        webkit.close()
    else:
        run(chromium, mobile, 'iphone-chromium')
    chromium.close()
