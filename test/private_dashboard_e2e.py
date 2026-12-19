"""Private route, manifest and mobile UI with a fresh disposable local installation."""
import os
from pathlib import Path
import secrets
import shutil
import tempfile
from playwright.sync_api import expect, sync_playwright
import e2e

e2e.PORT=3151
e2e.ORIGIN=f"http://127.0.0.1:{e2e.PORT}"
root=e2e.ORIGIN
path=e2e.ADMIN_PATH+'/'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    password=secrets.token_urlsafe(24)
    env=e2e.test_environment(Path(tmp),password)
    with e2e.local_server(env):
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        page=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
        page.set_default_timeout(7000)
        api=page.request
        for stale in ['/admin','/admin/','/admin?from=old','/admin.webmanifest','/admin/worker.js','/'+secrets.token_hex(24)+'/']:
            r=api.get(root+stale,max_redirects=0)
            assert r.status==404 and 'location' not in r.headers,stale
        for public in ['/','/api/shop','/api/availability','/index.html']:
            r=api.get(root+public)
            assert r.ok and path not in r.text() and 'rel="manifest"' not in r.text()
        for asset in (e2e.ROOT/'dist').rglob('*'):
            if asset.is_file(): assert e2e.ADMIN_PATH.encode() not in asset.read_bytes()
        assert api.get(root+'/api/admin/orders').status==401
        r=page.goto(root+path)
        assert r.ok and r.headers['referrer-policy']=='no-referrer' and 'no-store' in r.headers['cache-control']
        expect(page.locator('#admin-pw')).to_be_visible()
        assert page.locator('link[rel=manifest]').get_attribute('href')==path+'app.webmanifest'
        manifest=api.get(root+path+'app.webmanifest').json()
        assert manifest['scope']==manifest['start_url']==manifest['id']==path
        assert manifest['display']=='standalone' and manifest['name']=='ASIA MAI'
        for icon in manifest['icons']:
            b=api.get(root+icon['src']).body()
            assert b.startswith(b'\x89PNG') and str(int.from_bytes(b[16:20],'big'))==icon['sizes'].split('x')[0]
        assert page.locator('link[rel=apple-touch-icon]').get_attribute('href')=='/dashboard-180.png'
        assert page.evaluate("() => Promise.race([navigator.serviceWorker.ready.then(r=>r.scope),new Promise(res=>setTimeout(()=>res('timeout'),5000))])")==root+path
        assert not page.evaluate('() => caches.keys()')
        print('PASS 404, private route, no referrer or public disclosure, manifest, app icons and worker scope')
        page.get_by_role("button",name="Tiếng Việt",exact=True).click()
        page.locator('#admin-pw').fill(password)
        page.get_by_role("button",name="Đăng nhập",exact=True).click()
        expect(page.locator("h1")).to_have_text("Đơn hàng")
        for width in [320,375,430,768,1366]:
            page.set_viewport_size({"width":width,"height":810})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),width
        page.set_viewport_size({"width":390,"height":844})
        page.get_by_role('button',name='Xóa lịch sử',exact=True).click()
        expect(page.locator('dialog[open]')).to_contain_text('Không có đơn')
        page.get_by_role('button',name='Hủy',exact=True).click()
        page.locator('.aTop .aMobile').click()
        page.evaluate("delete window.maiInstallPrompt")
        page.get_by_role("button",name="Cài ứng dụng",exact=True).click()
        expect(page.locator("dialog[open]")).to_contain_text("iPhone")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        print('PASS phone login, Vietnamese manual history and install UI, widths 320–1366')
        browser.close()
