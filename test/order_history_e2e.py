"""Fresh loopback-only database, no SMTP, real customer, printer or production traffic."""
import json
import os
from pathlib import Path
import secrets
import shutil
import sqlite3
import tempfile
from playwright.sync_api import sync_playwright, expect
import e2e
from admin_e2e import login, fits, navigate

e2e.PORT = 3178
e2e.ORIGIN = f'http://127.0.0.1:{e2e.PORT}'


def seed(db):
    for i, name in enumerate(['Laura Koch', 'Max Berger', 'Julia Sommer', 'Lena Hahn',
                              'Felix Weber', 'Mia Hoffmann', 'Simon Klein', 'Tobias Fischer'], 1):
        when = f'2026-12-{min(20, 16+i):02d}T{10+i:02d}:25:00.000Z'
        if i == 4:
            when = '2026-12-19T23:15:00.000Z'
        due = '2026-12-22T11:30:00.000Z' if i == 6 else when
        payload = {'mode': 'delivery' if i % 2 else 'pickup',
                   'timing': {'type': 'now'} if due == when else {'type': 'fixed', 'at': due},
                   'customer': {'name': name, 'phone': '040 0000', 'email': 'gast@example.invalid',
                                'street': 'Testweg', 'house': '4', 'zip': '21217', 'area': 'Meckelfeld'},
                   'total': 1890, 'items': [{'name': 'Pho mit Rindfleisch', 'id': '66',
                                             'total': 1890, 'quantity': 1}]}
        if i == 5:
            payload['cancelledAt'] = when
        status = 'accepted' if i == 1 else 'rejected' if i in (5,7) else 'completed'
        db.execute("""INSERT INTO sales(id,created,due,status,payload,request_key,digest,response)
                      VALUES(?,?,?,?,?,?,?,?)""",
                   (i, when, due, status, json.dumps(payload), str(i), str(i), '{}'))
        if status == 'completed':
            db.execute("INSERT INTO print_jobs(order_id,status,created,original) VALUES(?,?,?,1)",
                       (i, 'queued' if i == 3 else 'printed', when))
    db.commit()


def run(browser, options, label):
    with tempfile.TemporaryDirectory() as tmp:
        password = secrets.token_urlsafe(27)
        env = e2e.test_environment(Path(tmp), password)
        with e2e.local_server(env), sqlite3.connect(env['DB_PATH']) as db:
            seed(db)
            page = browser.new_page(**options, timezone_id='America/Los_Angeles', locale='de-DE')
            page.set_default_timeout(10000)
            errors, writes = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: writes.append(r.url.split('/api/admin/')[-1])
                    if r.method != 'GET' and not r.url.endswith(('/heartbeat', '/login')) else None)

            def capture(el, section):
                if os.getenv('UI_CAPTURES'):
                    el.screenshot(scale='css', path=str(Path(os.environ['UI_CAPTURES']) / f'{label}-{section}.png'))

            def ids():
                return [r[0] for r in db.execute('SELECT id FROM sales ORDER BY id')]

            login(page, password)
            rows = page.locator('.aOrder')
            expect(rows).to_have_count(8)
            expect(page.locator('.aOrderLine').filter(has_text='Laura Koch').locator('.aBtn')).to_have_count(0)
            page.get_by_role('button', name='Bestellung löschen #3', exact=True).click()
            dialog = page.locator('dialog[open]').last
            expect(dialog).to_contain_text('Druck oder E-Mail noch ausstehend')
            expect(dialog.get_by_role('checkbox')).to_have_count(0)
            dialog.get_by_role('button', name='Abbrechen').click()
            navigate(page, 'Alle Bestellungen ansehen')
            groups = page.locator('.aOrderDay')
            expect(groups).to_have_count(4)
            expect(rows).to_have_count(0)
            expect(groups.first).to_contain_text('20.12.2026')
            expect(groups.first).to_contain_text('5 Bestellungen')
            capture(page.locator('.aMain'), 'days')
            groups.first.click()
            expect(rows).to_have_count(5)
            page.locator('.aLanguage button[lang="vi"]').click()
            expect(page.locator('h1')).to_have_text('Xem lại tất cả đơn hàng')
            expect(groups.first).to_contain_text('5 đơn')
            fits(page)
            if label == 'laptop':
                for w in [320,375,600,768,801,901,1021,1161,1366]:
                    page.set_viewport_size({'width': w, 'height': 900})
                    fits(page)
                    assert page.locator('.aOrderLine').evaluate_all("""rows=>rows.every(r=>
                       r.scrollWidth <= r.clientWidth+1 &&
                       r.querySelector('.aOrder').scrollWidth <= r.querySelector('.aOrder').clientWidth+1 &&
                       r.querySelector('.aBtn').getBoundingClientRect().right <= r.getBoundingClientRect().right+1)"""), w
            capture(page.locator('.aLayout') if label == 'laptop' else page.locator('.aByDate'), 'day')
            page.get_by_role('button', name='Xóa đơn hàng #7', exact=True).click()
            consent = dialog.get_by_role('checkbox')
            confirm = dialog.get_by_role('button', name='Xóa vĩnh viễn')
            expect(confirm).to_be_disabled()
            expect(dialog).to_contain_text('Simon Klein')
            fits(page)
            capture(dialog, 'confirm')
            dialog.get_by_role('button', name='Hủy', exact=True).click()
            assert ids() == list(range(1,9)) and not writes
            rows.filter(has_text='Mia Hoffmann').click()
            expect(dialog).to_contain_text('Mia Hoffmann')
            expect(dialog).to_contain_text('Đặt trước')
            dialog.get_by_role('button',name='Xóa đơn hàng',exact=True).click()
            expect(dialog).to_contain_text('#6')
            consent.check()
            confirm.click()
            expect(rows).to_have_count(4)
            expect(page.locator('dialog[open]')).to_have_count(0)
            expect(groups.first).to_contain_text('4 đơn')
            assert ids() == [1,2,3,4,5,7,8]
            page.get_by_role('button', name='Xóa đơn hàng #5',exact=True).click()
            consent.check()
            confirm.click()
            expect(rows).to_have_count(3)
            assert ids() == [1,2,3,4,7,8]
            field = page.locator('input[type=date]')
            other_day = '2026-12-18'
            field.fill(other_day)
            expect(rows).to_have_count(1)
            expect(rows).to_contain_text('Max Berger')
            page.locator('.aLanguage button[lang="de"]').click()
            page.get_by_role('button',name='Bestellung löschen #2',exact=True).click()
            consent.check()
            dialog.get_by_role('button',name='Endgültig löschen').click()
            expect(page.locator('.aByDate')).to_contain_text('Für diesen Tag sind keine')
            expect(rows).to_have_count(0)
            page.get_by_role('button',name='Alle Tage').click()
            expect(groups).to_have_count(3)
            expect(groups.first).to_contain_text('3 Bestellungen')
            assert writes == ['history/order/6/delete', 'history/order/5/delete','history/order/2/delete']
            assert ids() == [1,3,4,7,8]
            assert db.execute('SELECT order_id,status FROM print_jobs ORDER BY order_id').fetchall()==[(3,'queued'),(4,'printed'),(8,'printed')]
            assert not errors, errors
            page.close()
            print('PASS', label, 'date first, correct Berlin day, consent, cancel, queue, details, delete, last order, DE/VI')


with sync_playwright() as pw:
    chrome = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'))
    run(chrome, {'viewport': {'width': 1366, 'height': 900}}, 'laptop')
    mobile = dict(pw.devices['iPhone 13'])
    mobile.pop('default_browser_type', None)
    if os.getenv('WEBKIT_IPHONE'):
        webkit = pw.webkit.launch()
        run(webkit, mobile, 'iphone-webkit')
        webkit.close()
    else:
        run(chrome, mobile, 'iphone-chromium')
    chrome.close()
