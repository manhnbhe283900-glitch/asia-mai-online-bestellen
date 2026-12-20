"""Bilingual hours editor and a Berlin delivery cart with a simulated shop clock."""
import os
import secrets
import shutil
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
import e2e
from admin_e2e import login, navigate, press, save, fits

e2e.PORT = 3166
e2e.ORIGIN = f"http://127.0.0.1:{e2e.PORT}"
cutoff = 'Letzte Bestellannahme für Lieferungen'
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    password = secrets.token_urlsafe(24)
    env = e2e.test_environment(Path(tmp), password)
    with e2e.local_server(env):
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        page = browser.new_page(viewport={"width":1366, "height":900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(7000)
        login(page,password)
        navigate(page,"Öffnungszeiten")
        wed = page.get_by_label('Mittwoch ' + cutoff, exact=True)
        expect(wed).to_have_value('14:00,20:30')
        expect(page.get_by_label('Montag ' + cutoff, exact=True)).to_have_value('')
        wed.fill('14:00')
        press(page,'Speichern')
        expect(page.locator('.aWarning.aFloating')).to_contain_text('genau eine')
        wed.fill('13:50,20:10')
        press(page,'Sondertag hinzufügen')
        special = page.locator('.aSubPanel').filter(has_text=cutoff)
        special.get_by_label('Datum',exact=True).fill('2026-12-17')
        special.get_by_label('Lieferzeiten',exact=True).fill('12:00-14:00')
        special.get_by_label(cutoff,exact=True).fill('13:00')
        save(page)
        page.reload()
        navigate(page,"Öffnungszeiten")
        expect(wed).to_have_value('13:50,20:10')
        expect(special.get_by_label(cutoff,exact=True)).to_have_value('13:00')
        for lang in ['Deutsch','Tiếng Việt']:
            press(page,lang)
            for w in [1366,1120,1024,810,390,320]:
                page.set_viewport_size({"width":w,"height":920})
                fits(page)
                if w in [1366,390] and os.getenv('QA_CAPTURE'):
                    page.evaluate('window.scrollTo(0,0)')
                    page.screenshot(path=os.path.join(os.environ['QA_CAPTURE'],f'hours-{lang[:2]}-{w}.png'))
        expect(page.locator('.aHours')).to_contain_text('Giờ cuối nhận đơn giao hàng')
        page.locator('.aHours > div').nth(2).locator('input').nth(2).fill('13:00,21:01')
        press(page,'Lưu')
        expect(page.locator('.aWarning.aFloating')).to_contain_text('phải nằm trong ca')
        print('PASS German/Vietnamese, weekly and special cutoff, validation, reload, 320–1366 px')
        # Exercise the live bundle at a fixed Berlin time without changing the server.
        shop = browser.new_page(viewport={'width':390,'height':844},timezone_id='Asia/Ho_Chi_Minh')
        shop.on('pageerror',lambda e: errors.append(str(e)))
        shop.set_default_timeout(7000)
        def simulated(route):
            response = route.fetch()
            data = response.json()
            data['now']='2026-12-16T12:51:00Z'  # 13:51 in Berlin
            data.get('availability',data).update(accepting=True,preordering=True)
            route.fulfill(response=response,json=data)
        shop.route('**/api/shop',simulated)
        shop.route('**/api/availability',simulated)
        shop.goto(e2e.ORIGIN)
        shop.locator('.choose-delivery:visible').first.click()
        e2e.address(shop)
        e2e.press(shop,'Zur Speisekarte')
        e2e.add(shop,'6')
        e2e.open_cart(shop)
        for _ in range(2):
            shop.locator('.ck-counter button').last.click()
        e2e.press(shop,'Zur Kasse')
        picker = shop.locator('.ck-time')
        expect(picker).to_contain_text('für diese Schicht beendet')
        expect(picker.locator('option[value="now"]')).to_have_count(0)
        if picker.locator('option[value="fixed"]').count():
            picker.locator('select').first.select_option('fixed')
        times = picker.locator('select').last
        assert times.locator('option').nth(1).get_attribute('value')=='2026-12-16T16:00:00.000Z'
        dates = picker.locator('select').nth(-2)
        assert '21.12.2026' not in dates.inner_text()
        dates.select_option(index=1)
        assert times.locator('option').last.get_attribute('value')=='2026-12-17T12:30:00.000Z'
        times.select_option(index=1)
        e2e.check_dialog(shop)
        assert not errors, errors
        print('PASS mobile cart after custom cutoff, next shift, weekly closure, valid special preorder after its cutoff')
        browser.close()
