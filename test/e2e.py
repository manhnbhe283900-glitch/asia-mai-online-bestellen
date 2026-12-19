"""Browser checks for a locally built shop. No production DB, SMTP or printer."""
from contextlib import contextmanager
from datetime import datetime
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.request import build_opener, ProxyHandler

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ADMIN_PATH = "/" + secrets.token_hex(24)
HOST = "127.0.0.1"
PORT = 3146
ORIGIN = f"http://{HOST}:{PORT}"


def test_environment(directory, password):
    # No inherited shell secrets, NODE_OPTIONS, SMTP settings, proxy or .env file.
    env = {k: os.environ[k] for k in ("PATH", "SystemRoot", "COMSPEC", "TEMP", "TMP") if k in os.environ}
    password_hash = subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import { hashPassword } from './backend/auth.js';"
         "import { readFileSync } from 'node:fs';"
         "console.log(hashPassword(readFileSync(0,'utf8')))"],
        input=password, cwd=ROOT, env=env, text=True,
    ).strip()
    env.update({
        "NODE_ENV": "test", "ADMIN_PATH": ADMIN_PATH, "HOST": HOST, "PORT": str(PORT),
        "PUBLIC_ORIGIN": ORIGIN, "ADMIN_HASH": password_hash, "PRINT_TOKEN": secrets.token_hex(32),
        "DB_PATH": str(directory / "testorders.sqlite"), "MEDIA_DIR": str(directory / "testmedia"),
    })
    return env


@contextmanager
def local_server(env):
    # Never point the test client at an existing service.
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((HOST, PORT))
        except OSError as exc:
            raise RuntimeError(f"Port {PORT} must be free for this isolated test") from exc
    process = subprocess.Popen(["node", "server.js"], cwd=ROOT, env=env)
    try:
        http = build_opener(ProxyHandler({}))
        for _ in range(120):
            if process.poll() is not None:
                raise RuntimeError("The test backend failed to start")
            try:
                with http.open(ORIGIN + "/api/shop", timeout=1) as shop:
                    if shop.status == 200 and Path(env["DB_PATH"]).exists():
                        break
            except (URLError, TimeoutError):
                pass
            time.sleep(.10)
        else:
            raise RuntimeError("The test backend did not become ready")
        yield
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def ready(pw, env, password=None):
    api = pw.request.new_context(base_url=ORIGIN)
    try:
        if password:
            assert api.post("/api/admin/login", data={"password": password}).ok
            challenge = api.post("/api/admin/heartbeat", data={"sound": True}).json()["challenge"]
            assert api.post("/api/admin/heartbeat", data={"sound": True, "ack": challenge}).json()["confirmed"]
        assert api.post("/api/print/heartbeat",
                        headers={"Authorization": "Bearer " + env["PRINT_TOKEN"]},
                        data={"protocol":3,"selected": "Test", "printers": ["Test"], "ready": True, "width": 80}).ok
    finally:
        api.dispose()


def customer_page(browser, width, height, errors):
    page = browser.new_page(viewport={"width": width, "height": height}, locale="de-DE",
                            timezone_id="Asia/Ho_Chi_Minh")
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(8_000)
    assert page.goto(ORIGIN).ok
    expect(page.locator(".menu-search input")).to_be_attached()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    return page


def field(page, name):
    return page.locator(f"dialog [name='{name}']")


def press(page, name):
    page.locator("dialog").get_by_role("button", name=name, exact=True).click()


def check_dialog(page):
    dialog = page.locator("dialog.checkout")
    expect(dialog).to_be_visible()
    assert dialog.evaluate("""dialog => [dialog, ...dialog.querySelectorAll('.ck-content')]
        .every(el => el.scrollWidth <= el.clientWidth + 1)"""), "Unexpected horizontal scrolling"


def contact(page):
    field(page, "name").fill("Testbestellung E2E")
    field(page, "phone").fill("040 000000")
    field(page, "email").fill("test@example.invalid")


def address(page):
    expect(field(page, "area")).to_have_count(0)
    expect(field(page, "name")).to_have_count(0)
    zip_select = field(page, "zip")
    zip_select.select_option("21217")
    area = field(page, "area")
    expect(area.locator("option[value='Glüsingen']")).to_have_count(0)
    expect(area.locator("option[value='Meckelfeld']")).to_contain_text("16,00")
    area.select_option("Meckelfeld")
    contact(page)
    field(page, "street").fill("Teststraße")
    field(page, "house").fill("1a")
    check_dialog(page)


def appointment(page):
    # Also works when the restaurant is closed and the picker only offers fixed times.
    times = page.locator("dialog .ck-time select")
    expect(times.first).to_be_visible()
    if times.first.locator('option[value="fixed"]').count():
        times.first.select_option("fixed")
    date, clock = times.nth(-2), times.last
    date.select_option(index=1)
    clock.select_option(index=1)
    at = clock.input_value()
    assert at.endswith("Z") and datetime.fromisoformat(at.replace("Z", "+00:00")).minute in (0, 15, 30, 45)
    return at


def add(page, number, note="", options=()):
    page.locator(".menu-search input").fill(number)
    card = page.locator(f".food-card[data-code='{number}']")
    card.locator("button").first.click()
    expect(page.locator(".ck-dish")).to_be_visible()
    for option in options:
        page.locator("dialog").get_by_label(option).check()
    page.locator("dialog textarea").fill(note)
    check_dialog(page)
    page.locator(".ck-add .ck-action").click()
    expect(page.locator("dialog.checkout")).to_have_count(0)


def open_cart(page):
    page.locator(".cart-button:visible").first.click()
    expect(page.locator(".ck-total")).to_be_visible()
    check_dialog(page)


def order_response(response, status, amount):
    assert response.ok, f"Order API returned HTTP {response.status}"
    result = response.json()
    assert result["status"] == status and result["total"] == amount
    assert not ({"id", "code", "tracking", "token", "orderId"} & result.keys())


def menu_navigation(page):
    expect(page.locator(".banners .banner")).to_have_count(3)
    expect(page.locator(".food-card")).to_have_count(4)
    expect(page.locator('a[href="/admin"]')).to_have_count(0)
    page.locator(".lunch-banner").click()
    expect(page.locator(".food-card")).to_have_count(6)
    expect(page.locator(".lunch-info")).to_contain_text("11:00–14:30")
    page.get_by_role("button", name="Alle Gerichte", exact=True).click()
    expect(page.locator(".food-card")).to_have_count(53)
    expect(page.locator(".food-card.plain button")).to_have_count(47)
    for width in (320,390,795,1024,1440):
        page.set_viewport_size({"width":width,"height":864})
        assert page.evaluate("document.body.scrollWidth <= innerWidth + 1")
    page.set_viewport_size({"width":1366,"height":864})
    page.get_by_role("button",name="Alle Kategorien").click()
    page.locator(".cat-picker").get_by_role("button",name="Suppen",exact=True).click()
    expect(page.locator(".food-card")).to_have_count(5)
    page.locator(".area-banner").click()
    expect(page.locator(".zone-line")).to_have_count(0)
    for zipcode,count in (("21218",2),("21220",1),("21079",2),("21217",4)):
        press(page,zipcode)
        expect(page.locator(".zone-line")).to_have_count(count)
    press(page,"Lieferung wählen")
    expect(field(page, "zip")).to_have_value("21217")
    expect(field(page, "name")).to_have_count(0)
    page.keyboard.press("Escape")
    for path in ("impressum","datenschutz","bestellbedingungen","allergene"):
        assert page.goto(ORIGIN+"/"+path).ok
        expect(page.locator(".policy h1")).to_be_visible()
    assert page.goto(ORIGIN).ok
    print("PASS  Menu · 53 items, 47 without photos, five screen widths, lunch, PLZ, four legal pages")


def pickup(page):
    page.locator(".choose-pickup:visible").first.click()
    expect(field(page, "zip")).to_have_count(0)
    contact(page)
    at = appointment(page)
    press(page, "Zur Speisekarte")
    choices = ("Currysoße", "Gebratene Nudeln")
    for note in ("Mild", "Mild", "Scharf"):
        add(page, "12", note, choices)
    open_cart(page)
    rows = page.locator(".ck-lines li")
    expect(rows).to_have_count(2)
    expect(rows.first.locator("output")).to_have_text("2")
    expect(rows.last).to_contain_text("Scharf")
    rows.last.locator(".ck-icon").click()
    expect(page.locator(".ck-total")).to_contain_text("27,80")
    press(page, "Zur Kasse")
    expect(page.locator(".ck-time select").last).to_have_value(at)
    expect(page.locator(".ck-footer")).to_contain_text("Bezahlung bei Abholung")
    check_dialog(page)
    with page.expect_response(ORIGIN + "/api/orders") as posted:
        press(page, "Zahlungspflichtig bestellen")
    order_response(posted.value, "accepted", 2780)
    expect(page.locator("dialog")).to_contain_text("Deine Bestellung ist bestätigt.")
    print("PASS  Pickup · required options, surcharge, notes, merge, delete, fixed appointment, acceptance")
    return at


def delivery(page):
    page.locator(".choose-delivery:visible").first.click()
    address(page)
    expect(page.locator(".ck-time")).to_have_count(0)
    press(page, "Zur Speisekarte")
    add(page, "6")
    open_cart(page)
    expect(page.locator(".ck-warn")).to_contain_text("9,50")
    expect(page.get_by_role("button", name="Zur Kasse", exact=True)).to_have_count(0)
    for _ in range(4):
        page.locator(".ck-counter button").last.click()
    expect(page.locator(".ck-total")).to_contain_text("32,50")
    press(page, "Ändern")
    press(page, "Abholung")
    appointment(page)
    press(page, "Angaben übernehmen")
    expect(page.locator(".ck-total")).to_contain_text("29,50")
    press(page, "Ändern")
    press(page, "Lieferung")
    address(page)
    press(page, "Angaben übernehmen")
    expect(page.locator(".ck-total")).to_contain_text("32,50")
    press(page, "Zur Kasse")
    at = appointment(page)
    expect(page.locator(".ck-footer")).to_contain_text("Barzahlung bei Lieferung")
    check_dialog(page)

    # Real SQLite commit on the first attempt. Only the return path is interrupted.
    attempts = []

    def lost_reply(route):
        attempts.append(route.request.post_data_json)
        if len(attempts) == 1:
            result = route.fetch()
            order_response(result, "pending", 3250)
            route.abort()
        else:
            route.continue_()

    page.route(ORIGIN + "/api/orders", lost_reply)
    press(page, "Zahlungspflichtig bestellen")
    expect(page.locator("dialog")).to_contain_text("Verbindung wurde unterbrochen")
    with page.expect_response(ORIGIN + "/api/orders") as posted:
        press(page, "Erneut versuchen")
    order_response(posted.value, "pending", 3250)
    assert len(attempts) == 2 and attempts[0] == attempts[1]
    expect(page.locator("dialog")).to_contain_text("Deine Anfrage ist eingegangen.")
    expect(page.locator("dialog")).not_to_contain_text("Deine Bestellung ist bestätigt.")
    print("PASS  Delivery · postcode gate, minimum, repricing, no fee, interrupted response, pending review")
    return at


def check_persistence(playwright, password, pickup_at, delivery_at):
    api = playwright.request.new_context(base_url=ORIGIN, extra_http_headers={"Origin": ORIGIN})
    try:
        assert api.get("/api/admin/orders").status in (401, 403)
        assert api.post("/api/admin/login", data={"password": password}).ok
        res = api.get("/api/admin/orders")
        assert res.ok
        data = res.json()
        assert len(data["orders"]) == 2, "Retry created a duplicate order"
        orders = {o["mode"]: o for o in data["orders"]}
        for mode, amount, status, at in (("pickup", 2780, "accepted", pickup_at),
                                         ("delivery", 3250, "pending", delivery_at)):
            order = orders[mode]
            assert order["status"] == status and order["dueAt"] == at
            assert order["total"] == amount == sum(line["total"] for line in order["items"])
        assert len(data["jobs"]) == 1 and data["jobs"][0]["orderId"] == orders["pickup"]["id"]
        print("PASS  Restart · two stored orders, correct totals and dates, exactly one eligible print job")
    finally:
        api.dispose()


def main():
    if not __debug__:
        raise RuntimeError("Run Python without -O so assertions are enabled")
    if not (ROOT / "dist/index.html").is_file():
        raise FileNotFoundError("Run npm run build first")
    with tempfile.TemporaryDirectory(prefix="asia-e2e-", dir=ROOT.parent) as tmp, sync_playwright() as pw:
        password = secrets.token_urlsafe(32)
        env = test_environment(Path(tmp), password)
        errors = []
        with local_server(env):
            ready(pw, env, password)
            chromium = os.getenv("CHROMIUM_PATH") or shutil.which("chromium")
            browser = pw.chromium.launch(executable_path=chromium)
            try:
                desktop = customer_page(browser, 1366, 864, errors)
                menu_navigation(desktop)
                pickup_at = pickup(desktop)
                desktop.close()
                mobile = customer_page(browser, 390, 844, errors)
                delivery_at = delivery(mobile)
                mobile.close()
                assert not errors, errors
            finally:
                browser.close()
        with local_server(env):
            check_persistence(pw, password, pickup_at, delivery_at)


if __name__ == "__main__":
    main()
