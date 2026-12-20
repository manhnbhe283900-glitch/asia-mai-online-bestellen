"""Shift drills with an isolated server, no live printer, photos or restaurant data."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import os
import secrets
import shutil
import sqlite3
import tempfile
from uuid import uuid4
from zoneinfo import ZoneInfo
from playwright.sync_api import expect, sync_playwright
import e2e

e2e.PORT = 3148
e2e.ORIGIN = f"http://{e2e.HOST}:{e2e.PORT}"
# Observe real AudioBufferSourceNodes, without replacing their rendering.
PROBE = """
window.soundLog = []
for(const key of ['start','stop']){
  const fn=AudioBufferSourceNode.prototype[key]
  AudioBufferSourceNode.prototype[key]=function(...args){
    if(this.loop)window.soundLog.push([key, this.buffer.duration, this.context.state])
    return fn.apply(this,args)
  }
}
// Force SSE to carry background updates without fallback polling.
window.setInterval=()=>0
"""


def check(page, env, password, pw):
    page.add_init_script(PROBE)
    page.set_default_timeout(9000)
    page.goto(e2e.ORIGIN + e2e.ADMIN_PATH + "/")

    def click(label):
        page.get_by_role("button", name=label, exact=True).first.click()

    def fits():
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth+1 &&
            [...document.querySelectorAll('dialog[open] .aDialogBody')].every(el=>el.scrollWidth<=el.clientWidth+1)
        """)

    def verify_audio(active):
        entries = page.evaluate("window.soundLog")
        assert [x[0] for x in entries] == (["start"] if active else ["start", "stop"]), entries
        assert entries[0][1] > 2 and entries[0][2] == "running"

    click("Tiếng Việt")
    page.get_by_label("Mật khẩu", exact=True).fill("wrong")
    click("Đăng nhập")
    expect(page.get_by_role("alert")).to_contain_text("Đăng nhập không thành công")
    page.get_by_label("Mật khẩu", exact=True).fill(password)
    click("Đăng nhập")
    expect(page.locator("h1")).to_have_text("Đơn hàng")
    page.reload()
    expect(page.locator("h1")).to_have_text("Đơn hàng")
    expect(page.get_by_role("button", name="Bật chuông").last).to_be_visible()
    click("Bật chuông")
    expect(page.get_by_role("button", name="Thử chuông")).to_be_visible()
    for label in ["Thực đơn", "Kho ảnh", "Trang web", "Khu vực giao hàng", "Giờ mở cửa",
                  "Cài đặt nhận đơn", "Máy in Bon", "Email", "Đơn hàng"]:
        page.locator("nav").get_by_role("button", name=label, exact=True).click()
        expect(page.locator("h1")).to_have_text(label)
        fits()
        if label == "Cài đặt nhận đơn":
            field = page.get_by_label("Tạm dừng khi mất kết nối sau (giây)")
            expect(field).to_have_value("120")
            field.fill("90")
            click("Deutsch")
            expect(page.locator("h1")).to_have_text("Bestelleinstellungen")
            expect(page.get_by_label("Bei Verbindungsverlust pausieren nach (Sekunden)")).to_have_value("90")
            click("Tiếng Việt")
            click("Hủy thay đổi")
            click("Xác nhận")
    print("PASS  Vietnamese login and errors, persisted language, navigation, draft survives language change")
    shop = page.context.new_page()
    shop.goto(e2e.ORIGIN)
    expect(shop.locator(".away")).to_contain_text("Vorbestellung")
    assert page.request.post(e2e.ORIGIN+'/api/admin/device',data={"confirm":True,"expected":None,"name":"Kasse"}).ok
    expect(shop.locator(".away a")).to_have_attribute("href", "tel:04076759963")
    assert shop.locator("html").get_attribute("lang") == "de"
    e2e.ready(pw, env)
    api = page.request
    cfg = api.get(e2e.ORIGIN+"/api/admin/config").json()
    next(i for c in cfg["menu"] for i in c["items"] if i["id"] == "1")["pickup"] = 500
    version = api.put(e2e.ORIGIN+"/api/admin/config", data=cfg).json()["version"]
    expect(page.locator(".aLive")).to_be_attached()
    date = (datetime.now(ZoneInfo("Europe/Berlin")) + timedelta(days=1)).replace(
        hour=13, minute=0, second=0, microsecond=0)
    if date.weekday() == 0:
        date += timedelta(days=1)

    def order(n):
        payload = {"version": version, "idempotencyKey": str(uuid4()), "mode": "pickup", "total": n*500,
                   "customer": {"name": "Gast "+str(n), "email": "test@example.invalid", "phone": "040 0000"},
                   "timing": {"type": "fixed", "at": date.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")},
                   "items": [{"id": "1", "quantity": n}]}
        res = api.post(e2e.ORIGIN+"/api/orders", data=payload)
        assert res.ok, res.text()
        return res.json()["status"]

    phone=page.context.browser.new_page(viewport={"width":390,"height":844},is_mobile=True)
    phone.goto(e2e.ORIGIN+e2e.ADMIN_PATH+'/')
    phone.get_by_label("Passwort",exact=True).fill(password)
    phone.get_by_role('button',name='Anmelden',exact=True).click()
    expect(phone.locator('h1')).to_have_text('Bestellungen')
    page.bring_to_front()
    assert [order(n) for n in (8, 10, 7, 6)] == ["pending"]*3+["accepted"]
    expect(phone.locator(".aQueue button")).to_have_count(3)
    expect(page.locator(".aQueue button")).to_have_count(3)
    expect(page.locator(".aDialogHead h2")).to_have_text("Đơn #1")
    assert [x.split(" · ")[0] for x in page.locator(".aQueue button").all_inner_texts()] == ["#1", "#2", "#3"]
    verify_audio(True)
    page.bring_to_front()
    page.locator("dialog .aQuickLang").click()
    expect(page.locator(".aDialogHead h2")).to_have_text("Bestellung #1")
    page.locator("dialog .aQuickLang").click()
    verify_audio(True)
    shop.close()
    expect(page.locator("dialog")).to_contain_text("Peking-Suppe")
    for width in [1366, 390, 320]:
        page.set_viewport_size({"width":width, "height":820})
        fits()
    page.set_viewport_size({"width":1366, "height":860})
    page.keyboard.press("Escape")
    expect(page.locator("dialog")).to_have_count(0)
    expect(page.locator(".aReview")).to_have_text("3 đơn chờ")
    for width in [320, 390, 1366]:
        page.set_viewport_size({"width":width, "height":864})
        fits()
        assert page.evaluate("""() => {
            const h=document.querySelector('.aTop h1').getBoundingClientRect()
            const l=document.querySelector('.aLanguage').getBoundingClientRect()
            return h.right<=l.left || h.top>=l.bottom || h.bottom<=l.top
        }""")
    page.locator("nav").get_by_text("Giờ mở cửa").click()
    page.wait_for_timeout(3000)
    verify_audio(True)
    page.context.set_offline(True)
    expect(page.locator(".aContent")).to_contain_text("Mất kết nối.")
    verify_audio(True)
    page.context.set_offline(False)
    expect(page.locator(".aLive")).to_be_visible()
    click("3 đơn chờ")
    click("Nhận đơn")
    expect(phone.locator(".aQueue button")).to_have_count(2)
    expect(page.locator(".aQueue button")).to_have_count(2)
    expect(page.locator(".aDialogHead h2")).to_have_text("Đơn #2")
    verify_audio(True)
    click("Từ chối")
    click("Xác nhận")
    expect(phone.locator(".aQueue button")).to_have_count(1)
    phone.close()
    print("PASS Second phone session receives pending queue, acceptance and rejection via SSE")
    expect(page.locator(".aQueue button")).to_have_count(1)
    expect(page.locator(".aDialogHead h2")).to_have_text("Đơn #3")
    verify_audio(True)
    click("Nhận đơn")
    expect(page.locator(".aReview")).to_have_count(0)
    verify_audio(False)
    states = api.get(e2e.ORIGIN+"/api/admin/orders").json()
    assert sorted(j["orderId"] for j in states["jobs"]) == [1,3,4]
    print("PASS  SSE without timer polling, alarm loop across modal dismissal/navigation/offline, FIFO, one job per acceptance")

    with sqlite3.connect(env["DB_PATH"]) as db:
        db.execute("UPDATE print_jobs SET created=datetime('now','-30 minutes') WHERE order_id=4")
        db.execute("UPDATE sales SET created=datetime('now','-30 minutes'),due=datetime('now','-5 minutes') WHERE id=4")
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    click("Kiểm tra ngay")
    expect(page.locator(".aDialogHead h2")).to_have_text("Đơn #4")
    expect(page.get_by_role("button", name="Cho phép in Bon này")).to_be_disabled()
    page.locator(".aVerify input").check()
    click("Cho phép in Bon này")
    expect(page.locator("dialog")).to_have_count(0)
    click("Deutsch")
    page.locator("nav").get_by_text("Bestellungen", exact=True).click()
    page.locator(".aOrder").last.click()
    click("Bonvorschau")
    expect(page.frame_locator(".aReceipt").locator("header")).to_contain_text("ABHOLUNG")
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    with sqlite3.connect(env["DB_PATH"]) as db:
        db.execute("UPDATE sessions SET expires=0")
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(page.locator("#admin-pw")).to_be_visible()
    expect(page.locator(".aLogin")).to_contain_text("Sitzung abgelaufen")
    assert not api.get(e2e.ORIGIN+"/api/availability").json()["accepting"]
    print("PASS  German shop and receipt, offline phone, explicit overdue review, session loss closes checkout")


def main():
    with tempfile.TemporaryDirectory(dir=e2e.ROOT.parent) as tmp, sync_playwright() as pw:
        password = secrets.token_urlsafe(24)
        env = e2e.test_environment(Path(tmp), password)
        with e2e.local_server(env):
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
            page = browser.new_context(viewport={"width":1366,"height":864}).new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            try:
                check(page, env, password, pw)
                assert not errors, errors
            finally:
                browser.close()


if __name__ == "__main__":
    main()
