"""Station enrollment and recovery with two separate browser profiles on loopback."""
import os, shutil, secrets, tempfile, time
from pathlib import Path
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
from admin_e2e import login, navigate, press, save, fits
import e2e

e2e.PORT = 3154
e2e.ORIGIN = f'http://127.0.0.1:{e2e.PORT}'
root = e2e.ORIGIN + '/api/'
def register(page,name):
    navigate(page,'Geräteverwaltung')
    page.get_by_label('Gerätename',exact=True).fill(name)
    press(page,'Dieses Gerät als Hauptgerät festlegen')
    press(page,'Bestätigen')
    expect(page.locator('.aDevice').first).to_contain_text(name)
    expect(page.locator('.aDevice').first).to_contain_text('Online')
    expect(page.locator('.aDevice').first).to_contain_text('Dieses Gerät')
    fits(page)

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    password=secrets.token_urlsafe(27)
    env=e2e.test_environment(Path(tmp),password)
    with e2e.local_server(env):
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'))
        desk=browser.new_context(viewport={'width':1366,'height':840})
        page=desk.new_page()
        page.set_default_timeout(9000)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        login(page,password)
        register(page,'Kasse 1')
        state=desk.storage_state()
        cookie=next(c for c in state['cookies'] if c['name']=='mai_station')
        assert cookie['httpOnly'] and cookie['sameSite']=='Strict' and cookie['expires']>time.time()+86400
        assert 'mai_station=' not in page.evaluate('document.cookie')
        phone=browser.new_page(viewport={'width':390,'height':844})
        login(phone,password)
        api=phone.request
        read=lambda:api.get(root+'admin/orders').json()
        assert read()['stationId'] is None and read()['dashboard']['online']
        navigate(phone,'Geräteverwaltung')
        expect(phone.locator('.aDevice').first).not_to_contain_text('Dieses Gerät')
        press(phone,'Hauptgerät abmelden')
        phone.locator('dialog').get_by_role('button',name='Abbrechen').click()
        assert read()['dashboard']['online']
        for w in [390,320,1366]:
            page.set_viewport_size({'width':w,'height':850})
            fits(page)
        navigate(page,'E-Mail')
        page.get_by_label('Empfänger im Restaurant').fill('boss@example.invalid')
        page.get_by_label('Minuten vor dem gewünschten Termin').fill('40')
        save(page)
        expect(page.get_by_role('button',name='Testmail senden')).to_be_disabled()
        public=api.get(root+'shop').json()
        assert 'boss@example.invalid' not in str(public)
        day=(datetime.now(ZoneInfo('Europe/Berlin'))+timedelta(days=1)).replace(hour=12,minute=0,second=0,microsecond=0)
        navigate(page,'Öffnungszeiten')
        press(page,'Sondertag hinzufügen')
        page.get_by_label('Datum',exact=True).last.fill(day.date().isoformat())
        page.get_by_label('Öffnungszeiten',exact=True).last.fill('12:00-20:30')
        save(page)
        cfg=api.get(root+'admin/config').json()
        assert cfg['alerts']['minutes']==40 and cfg['schedule']['special'][0]['opening']=='12:00-20:30'
        print('PASS registration, phone isolation, mobile layout, cancel, special hours, mail settings')
        desk.close()
        e2e.ready(pw,env)
        deadline=time.monotonic()+18
        while read()['dashboard']['online'] and time.monotonic()<deadline: time.sleep(.4)
        assert not read()['dashboard']['online'] and read()['device']['ready']
        assert not api.get(root+'availability').json()['accepting']
        for n in [1,2,7,3,8]:
            data={'mode':'pickup','timing':{'type':'fixed','at':day.astimezone(timezone.utc).isoformat().replace('+00:00','Z')},
                  'customer':{'name':'Gast','phone':'040 1234','email':'guest@example.invalid'},
                  'version':cfg['version'],'items':[{'id':'1','quantity':n}],'total':490*n,'idempotencyKey':secrets.token_hex(20)}
            r=api.post(root+'orders',data=data)
            assert r.ok,r.text()
        assert len(read()['jobs'])==3 and len(api.get(root+'admin/alerts').json())==5
        desk=browser.new_context(storage_state=state,viewport={'width':1250,'height':815})
        page=desk.new_page()
        page.goto(e2e.ORIGIN+e2e.ADMIN_PATH+'/#order-5')
        expect(page.locator('.aDialogHead h2')).to_have_text('Bestellung #5')
        expect(page.locator('.aQueue button')).to_have_count(2)
        assert read()['dashboard']['online'] and len(read()['orders'])==5
        print('PASS closed dashboard, offline preorders, stored cookie, deep link, queue and badge')
        for n in [3,5]:assert api.post(root+f'admin/orders/{n}/accept',data={}).ok
        expect(page.locator('.aQueue button')).to_have_count(0)
        for p in (phone,page):
            if p.locator('dialog[open]').count():p.keyboard.press('Escape')
        register(phone,'Kasse 2')
        assert not page.request.get(root+'admin/orders').json()['stationId']
        assert len(read()['jobs'])==5
        press(phone,'Hauptgerät abmelden')
        press(phone,'Bestätigen')
        expect(phone.locator('.aDevice').first).to_contain_text('Nicht registriert')
        assert not read()['dashboard']['online'] and not errors
        print('PASS replacement and revocation without loss or duplicate jobs')
        browser.close()
