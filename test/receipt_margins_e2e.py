"""Both languages and the actual receipt iframe with a disposable V4 profile."""
import os
import secrets
import shutil
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
import e2e
from admin_e2e import login, navigate, press, save, fits

e2e.PORT = 3170
e2e.ORIGIN = f"http://127.0.0.1:{e2e.PORT}"


def padding(page, top, bottom):
    frame = page.frame_locator(".aPaperPreview iframe").locator(".receipt")
    expect(frame).to_contain_text("Testdruck")
    values = frame.evaluate("""e=>{
        const s=getComputedStyle(e);
        return [s.paddingTop, s.paddingBottom, s.marginLeft, s.width].map(v=>parseFloat(v)*25.4/96)
    }""")
    assert all(abs(n-target)<.05 for n,target in zip(values,[top,bottom,0,76])),values


with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    password=secrets.token_urlsafe(24)
    env=e2e.test_environment(Path(tmp),password)
    with e2e.local_server(env):
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        page=browser.new_page(viewport={"width":1440,"height":1080})
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.set_default_timeout(7000)
        login(page,password)
        url=e2e.ORIGIN+'/api/admin/config'
        cfg=page.request.get(url).json()
        cfg['printer'].update(left=0,right=4,width=80,size=12,compact=True,name='EPSON TM-m30III Receipt')
        assert page.request.put(url,data=cfg).ok
        page.reload()
        navigate(page,'Bon-Drucker')
        group=page.locator('.aReceiptMargins')
        group.locator('input').first.wait_for()
        assert group.locator('input').evaluate_all('(xs)=>xs.map(x=>x.value)')==['0','4','5','5']
        for lang,labels in [('Deutsch',['Linker Rand','Rechter Rand','Oberer Rand','Unterer Rand']),
                            ('Tiếng Việt',['Lề trái','Lề phải','Lề trên','Lề dưới'])]:
            press(page,lang)
            for label in labels:
                field=group.get_by_label(label+' (mm)',exact=True)
                expect(field).to_have_attribute('max','30')
                expect(field).to_have_attribute('min','0')
            for w in [1440,390,320]:
                page.set_viewport_size({'width':w,'height':1080 if w==1440 else 844})
                fits(page)
                positions=group.locator('input').evaluate_all('(xs)=>xs.map(x=>[x.offsetLeft,x.offsetTop])')
                a,b,c,d=positions
                assert a[0]==c[0]<b[0]==d[0] and a[1]==b[1]<c[1]==d[1],positions
                if w>320 and os.getenv('QA_CAPTURE'):
                    group.evaluate('e=>e.scrollIntoView({block:"center"})')
                    page.wait_for_timeout(200)
                    page.screenshot(path=str(Path(os.environ['QA_CAPTURE'])/f'bon-{lang[:2]}-{w}.png'))
        page.set_viewport_size({'width':1440,'height':1080})
        press(page,'Deutsch')
        page.locator('.aPaperPreview summary').click()
        padding(page,5,5)
        top=group.get_by_label('Oberer Rand (mm)')
        bottom=group.get_by_label('Unterer Rand (mm)')
        bottom.fill('31')
        expect(page.locator('.aPaperPreview')).to_have_count(0)
        expect(page.get_by_text('Jeder Rand muss zwischen 0 und 30 mm liegen.')).to_be_visible()
        assert not bottom.evaluate('e=>e.validity.valid')
        bottom.fill('12.5')
        top.fill('0')
        page.locator('.aPaperPreview summary').click()
        padding(page,0,12.5)
        save(page)
        page.reload()
        navigate(page,'Bon-Drucker')
        expect(top).to_have_value('0')
        expect(bottom).to_have_value('12.5')
        page.locator('.aPaperPreview summary').click()
        padding(page,0,12.5)
        assert not errors,errors
        print('PASS 2x2 at 320/390/1440, DE/VI, 80/0/4, preview 5+5, range, 0+12.5, save and reload')
        browser.close()
