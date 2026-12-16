"""Offline rasterizer shared by the Windows adapter and the simulation."""
from io import BytesIO
import os
from pathlib import Path
import sys

from PIL import Image, ImageOps
from playwright.sync_api import sync_playwright


def render(html, dpi, executable=None):
    launch = dict(executable_path=executable) if executable else dict(channel="msedge", chromium_sandbox=True)
    if sys.platform == "win32" and Path(sys.executable).with_name("python313._pth").exists():
        # A workstation-wide Node override must not replace the bundled driver.
        os.environ.pop("PLAYWRIGHT_NODEJS_PATH", None)
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(headless=True, **launch)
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
            if receipt.evaluate("(e) => e.scrollWidth > e.clientWidth + 1"):
                raise ValueError("Druckbereich zu schmal.")
            data = receipt.screenshot(animations="disabled")
        finally:
            browser.close()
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
