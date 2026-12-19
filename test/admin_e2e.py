"""Admin → real API → isolated SQLite/media → public shop. Run after npm run build."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import os
import secrets
import shutil
import tempfile
from uuid import uuid4
from zoneinfo import ZoneInfo
from playwright.sync_api import expect, sync_playwright
import e2e

# Reuse the checkout fixture's sanitized environment. A separate port permits
# running the two suites in parallel without touching the actual restaurant.
e2e.PORT = 3147
e2e.ORIGIN = f"http://{e2e.HOST}:{e2e.PORT}"


def press(page, name):
    page.get_by_role("button", name=name, exact=True).first.click()


def fits(page):
    assert page.evaluate("""() => document.documentElement.scrollWidth <= window.innerWidth + 1
        && Array.from(document.querySelectorAll('dialog[open] .aDialogBody'))
          .every(el => el.scrollWidth <= el.clientWidth + 1)"""), "Horizontal overflow"


def navigate(page, label):
    menu = page.get_by_role("button", name="Menü öffnen")
    if menu.is_visible():
        menu.click()
    press(page, label)
    expect(page.get_by_role("heading", name=label, exact=True)).to_be_visible()
    fits(page)


def save(page):
    with page.expect_response(lambda r: r.request.method == 'PUT' and r.url.endswith('/api/admin/config')) as saved:
        press(page, "Speichern")
    assert saved.value.ok, saved.value.status
    expect(page.get_by_text("Änderungen gespeichert")).to_be_visible()
    expect(page.get_by_role("button", name="Speichern")).to_be_disabled()


def login(page, password):
    assert page.goto(e2e.ORIGIN + e2e.ADMIN_PATH + "/").ok
    page.get_by_label("Passwort", exact=True).fill(password)
    press(page, "Anmelden")
    expect(page.get_by_role("heading", name="Bestellungen", exact=True)).to_be_visible()
    fits(page)


def item(page):
    shop = page.request.get(e2e.ORIGIN + "/api/shop").json()
    return next(i for c in shop["menu"] for i in c["items"] if i["id"] == "QA")


def media(page):
    navigate(page, "Speisekarte")
    press(page, "Artikel")
    page.get_by_label("Artikelnummer", exact=True).fill("QA")
    page.get_by_label("Artikelname", exact=True).fill("Nur im Test")
    page.get_by_label("Abholpreis", exact=True).fill("9,90")
    page.get_by_label("Lieferpreis", exact=True).fill("10.50")
    press(page, "Übernehmen")
    save(page)
    product = item(page)
    assert (product["pickup"], product["delivery"], product["image"]) == (990, 1050, None)

    navigate(page, "Mediathek")
    # Two local fixture sizes. No real menu item is changed, even temporarily.
    uploader = page.locator("input[type=file]")
    uploader.set_input_files([e2e.ROOT / "public" / f"admin-{n}.webp" for n in (192, 512)])
    page.locator(".aGallery button", has_text="admin-512.webp").wait_for()
    press_unused = page.locator(".aTabs button", has_text="Ohne Zuordnung")
    press_unused.click()
    page.get_by_placeholder("Dateiname suchen").fill("admin-")
    expect(page.locator(".aGallery button")).to_have_count(2)
    assert item(page)["image"] is None, "A new upload was assigned automatically"
    page.locator(".aGallery button", has_text="admin-192.webp").click()
    expect(page.get_by_role("button", name="Bild zuordnen", exact=True)).to_be_disabled()
    page.locator("dialog select").select_option("QA")
    press(page, "Bild zuordnen")
    assert item(page)["image"] is None, "Unpublished edits leaked"
    save(page)
    first = item(page)["image"]
    assert first.startswith("/media/") and first.endswith(".webp")
    response = page.request.get(e2e.ORIGIN + first)
    assert response.ok and response.headers["content-type"].startswith("image/webp")
    assert response.body()[8:12] == b"WEBP"
    expect(page.locator(".aGallery button")).to_have_count(1)

    page.set_viewport_size({"width": 390, "height": 844})
    navigate(page, "Speisekarte")
    press(page, "Artikel QA bearbeiten")
    fits(page)
    press(page, "Bild ändern")
    page.get_by_placeholder("Dateiname suchen").fill("admin-512")
    page.locator(".aGallery button").click()
    fits(page)
    press(page, "Dieses Bild verwenden")
    page.get_by_label("Abholpreis", exact=True).fill("10,25")
    press(page, "Übernehmen")
    save(page)
    changed = item(page)
    assert changed["image"] and changed["image"] != first
    assert (changed["pickup"], changed["delivery"]) == (1025, 1050)

    press(page, "Artikel QA bearbeiten")
    press(page, "Entfernen")
    press(page, "Übernehmen")
    save(page)
    assert item(page)["image"] is None
    navigate(page, "Mediathek")
    press_unused.click()
    page.get_by_placeholder("Dateiname suchen").fill("admin-")
    expect(page.locator(".aGallery button")).to_have_count(2)
    print("PASS  Media · explicit assignment, WebP, unassigned list, mobile replace/remove and dual-price edit")


def settings(page):
    for title in ("Liefergebiete", "Öffnungszeiten", "Bestelleinstellungen", "Bon-Drucker", "E-Mail"):
        navigate(page, title)
    navigate(page, "Website")
    page.get_by_label("Überschrift", exact=True).first.fill("Test-Startseite")
    page.get_by_label("Empfehlung 1", exact=True).select_option("QA")
    save(page)
    assert page.request.get(e2e.ORIGIN + "/api/shop").json()["site"]["picks"][0] == "QA"
    assert page.request.get(e2e.ORIGIN + "/api/shop").json()["site"]["banners"][0]["title"] == "Test-Startseite"
    print("PASS  Website · mobile settings navigation and persisted banner content")


def acceptance(page):
    navigate(page, "Bestellungen")
    berlin = ZoneInfo("Europe/Berlin")
    date = (datetime.now(berlin) + timedelta(days=1)).replace(hour=13, minute=0, second=0, microsecond=0)
    if date.weekday() == 0:
        date += timedelta(days=1)
    version = page.request.get(e2e.ORIGIN + "/api/shop").json()["version"]
    order = {
        "version": version, "idempotencyKey": str(uuid4()), "mode": "pickup", "total": 3075,
        "customer": {"name": "Testbestellung", "email": "admin@example.invalid", "phone": "040 0000"},
        "timing": {"type": "fixed", "at": date.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")},
        "items": [{"id": "QA", "quantity": 3, "options": [], "note": "Nur zum Testen"}],
    }
    res = page.request.post(e2e.ORIGIN + "/api/orders", data=order, headers={"Origin": e2e.ORIGIN})
    assert res.ok and res.json()["status"] == "pending"
    expect(page.locator("dialog[open]")).to_contain_text("Testbestellung", timeout=14000)
    fits(page)
    press(page, "Annehmen")
    expect(page.locator(".aOrder")).to_contain_text("Angenommen")
    page.locator(".aOrder").click()
    press(page, "Bonvorschau")
    header = page.frame_locator(".aReceipt").locator("header")
    expect(header).to_contain_text("NICHT HEUTE!")
    expect(header).to_have_css("background-color", "rgb(0, 0, 0)")
    expect(header).to_have_css("color", "rgb(255, 255, 255)")
    page.keyboard.press("Escape")
    press(page, "Als erledigt markieren")
    expect(page.locator(".aOrder")).to_contain_text("Erledigt")
    print("PASS  Orders · incoming request opens automatically, acceptance, styled manual Bon, completion")
    press(page, "Verlauf löschen")
    expect(page.get_by_role("button", name="Endgültig löschen")).to_be_disabled()
    fits(page)
    press(page, "Abbrechen")
    expect(page.locator(".aOrder")).to_have_count(1)
    press(page, "Verlauf löschen")
    page.locator(".aPurgeConsent input").check()
    press(page, "Endgültig löschen")
    expect(page.locator(".aOrder")).to_have_count(0)
    assert not page.request.get(e2e.ORIGIN + "/api/admin/orders?q=Testbestellung").json()["orders"]
    print("PASS  Manual deletion · permission, cancel, confirm, history and search")



def main():
    if not __debug__:
        raise RuntimeError("Run Python without -O so assertions are enabled")
    if not (e2e.ROOT / "dist/index.html").is_file():
        raise FileNotFoundError("Run npm run build first")
    with tempfile.TemporaryDirectory(prefix="asia-admin-", dir=e2e.ROOT.parent) as tmp, sync_playwright() as pw:
        password = secrets.token_urlsafe(32)
        env = e2e.test_environment(Path(tmp), password)
        errors = []
        chromium = os.getenv("CHROMIUM_PATH") or shutil.which("chromium")
        browser = pw.chromium.launch(executable_path=chromium)
        try:
            with e2e.local_server(env):
                page = browser.new_page(viewport={"width": 1366, "height": 864}, locale="de-DE")
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.set_default_timeout(8_000)
                assert page.request.get(e2e.ORIGIN + "/api/admin/media").status in (401, 403)
                login(page, password)
                media(page)
                settings(page)
                e2e.ready(pw, env)
                acceptance(page)
                press(page, "Menü öffnen")
                press(page, "Abmelden")
                expect(page.locator("#admin-pw")).to_be_visible()
                assert page.request.get(e2e.ORIGIN + "/api/admin/orders").status in (401, 403)
                assert not errors, errors
                page.close()
            with e2e.local_server(env):
                page = browser.new_page()
                assert item(page)["pickup"] == 1025
                assert item(page)["image"] is None
                print("PASS  Auth · session invalidated on logout. Edits survived restart.")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
