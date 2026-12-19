"""Offline rasterizer shared by the Windows adapter and the simulation."""
from io import BytesIO
import os
from pathlib import Path
import sys

from PIL import Image, ImageOps
from playwright.sync_api import sync_playwright


import atexit
import time

# Owned by the single printing thread. One browser, a fresh ephemeral context
# per order, no customer content shared across jobs.
_runtime = _browser = _channel = None


def shutdown():
    global _runtime, _browser, _channel
    for target, method in ((_browser, "close"), (_runtime, "stop")):
        if target:
            try:
                getattr(target, method)()
            except Exception:
                pass
    _runtime = _browser = _channel = None


atexit.register(shutdown)


def warm(executable=None):
    global _runtime, _browser, _channel
    if _browser and _channel == executable and _browser.is_connected():
        return 0
    shutdown()
    start = time.monotonic()
    if sys.platform == "win32" and Path(sys.executable).with_name("python313._pth").exists():
        os.environ.pop("PLAYWRIGHT_NODEJS_PATH", None)
    launch = dict(executable_path=executable) if executable else dict(channel="msedge", chromium_sandbox=True)
    _runtime = sync_playwright().start()
    try:
        _browser = _runtime.chromium.launch(headless=True, timeout=16000, **launch)
        _channel = executable
    except Exception:
        shutdown()
        raise
    return round((time.monotonic() - start) * 1000)


def render(html, dpi, executable=None, width_mm=None, metrics=None):
    for attempt in range(2):
        try:
            startup = warm(executable)
            start = time.monotonic()
            result = _raster(_browser, html, dpi, width_mm)
            if metrics is not None:
                metrics.update(edgeMs=startup, renderMs=round((time.monotonic()-start)*1000))
            return result
        except ValueError:
            raise
        except Exception:
            # Browser failure before any spool operation. Never retry a submission.
            shutdown()
            if attempt:
                raise


def _raster(browser, html, dpi, width_mm):
    page = None
    try:
        page = browser.new_page(
            viewport={"width": 360, "height": 400}, java_script_enabled=False,
            device_scale_factor=min(max(dpi, 203), 300) / 96, offline=True,
            service_workers="block", timezone_id="Europe/Berlin",
        )
        page.set_default_timeout(12000)
        page.route("**/*", lambda route: route.abort())
        page.set_content(html)
        # If a printer was offline at midnight, update the header on the
        # actual day of printing. No order content is evaluated as code.
        page.evaluate("""() => {
            const block = document.querySelector('.appointment');
            if (!block) return;
            const current = new Date().toLocaleDateString('de-DE', {
                timeZone: 'Europe/Berlin', day:'2-digit', month:'2-digit', year:'numeric'
            });
            const today = block.dataset.day === current;
            block.classList.toggle('future', !today);
            block.querySelector('.notice').textContent = today ? 'HEUTE' : 'NICHT HEUTE!';
        }""")
        receipt = page.locator("main.receipt")
        # Positioning is done once by the GDI adapter, relative to the real paper.
        page.evaluate("() => {document.body.style.background='white';document.querySelector('main.receipt').style.margin=0}")
        if width_mm:
            receipt.evaluate("(e,w)=>e.style.width=w+'mm'", width_mm)
        if receipt.evaluate("(e) => e.scrollWidth > e.clientWidth + 1"):
            raise ValueError("Druckbereich zu schmal.")
        data = receipt.screenshot(animations="disabled")
    finally:
        if page:
            page.context.close()
    with Image.open(BytesIO(data)) as img:
        img.load()
        return img.convert("L")


def sheets(image, width, height, dpi_x, dpi_y):
    """Fit the printable width and split oversized receipts in whitespace."""
    scaled_height = round(image.height * width * dpi_y / (image.width * dpi_x))
    bitmap = image.resize((width, scaled_height), Image.Resampling.LANCZOS)
    bitmap = bitmap.point(lambda x: 255 if x >= 145 else 0)
    _, ink = ImageOps.invert(bitmap).getprojection()
    top = 0
    while top < scaled_height:
        bottom = min(top + height, scaled_height)
        if bottom < scaled_height:
            for y in range(bottom - 1, top + height // 2, -1):
                if not ink[y]:
                    bottom = y + 1
                    break
        yield bitmap.crop((0, top, width, bottom)).convert("RGB")
        top = bottom
