"""Measure the monochrome page handed to GDI. No spooler and no real printer."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from PIL import ImageOps

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, os.getenv('QA_PRINT_DIR') or str(ROOT / 'print-service'))
from render import render, sheets, shutdown

cases = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
import {receiptHTML, sample} from './src/receipt.js'
const at=new Date('2027-01-19T13:00:00Z')
const cases=[]
for(const mode of ['pickup','delivery']) for(const type of ['now','fixed']){
  const order={...sample(at), id:'PROBE',mode, timing:{type}, dueAt:'2027-01-21T17:00:00Z'}
  Object.assign(order.customer,{name:'Muster · ASIA MAI', street:'Musterstraße',house:'1',zip:'21217',area:'Seevetal'})
  const html=receiptHTML(order,{width:80,left:4,right:4},at)
  cases.push([mode+'-'+type,html])
  if(mode==='delivery' && type==='fixed') cases.push(['reprint',receiptHTML(order,{width:80,left:4,right:4},at)])
}
console.log(JSON.stringify(cases))
"""],cwd=ROOT))
chromium = os.getenv('CHROMIUM_PATH') or shutil.which('chromium')
dpi = 203
width = 575  # 80 mm profile, 639 dots physical, 32 on either side


def raster(html):
    img = render(html, dpi, chromium, width_mm=width*25.4/dpi)
    page, = sheets(img, width, 6000, dpi, dpi)
    box = ImageOps.invert(page.convert('L')).getbbox()
    assert box and 0 < box[0] and box[2] < width
    return page, (box[1],page.height-box[3])


try:
    for label, html in cases:
        assert 'padding:5mm .25mm 8mm' in html and 'width:72mm' in html
        base, prior = raster(html.replace('padding:5mm .25mm 8mm','padding:0 .25mm 3mm'))
        after, margins = raster(html)
        extra = [(a-b)*25.4/dpi for a,b in zip(margins,prior)]
        assert all(abs(n-5)<0.45 for n in extra),extra
        assert abs((after.height-base.height)*25.4/dpi-10)<0.45
        if os.getenv('QA_CAPTURE'):
            after.save(Path(os.environ['QA_CAPTURE'])/(label+'.png'))
        print(f'PASS {label}: {after.width}px, +{extra[0]:.2f} mm top, +{extra[1]:.2f} mm bottom')
finally:
    shutdown()
