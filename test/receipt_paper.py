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
  const printer={width:80,left:0,right:4,size:12,compact:true}
  const create=(label,margins={})=>cases.push([label,receiptHTML(order,{...printer,...margins},at),
    receiptHTML(order,{...printer,top:0,bottom:0},at),margins.top??5,margins.bottom??5])
  create(mode+'-'+type)
  if(mode==='delivery' && type==='fixed') {
    create('reprint',{top:2.5,bottom:13})
    create('bottom-only',{top:0,bottom:30})
    create('top-only',{top:30,bottom:0})
  }
}
console.log(JSON.stringify(cases))
"""],cwd=ROOT))
chromium = os.getenv('CHROMIUM_PATH') or shutil.which('chromium')
dpi = 203
width = 575  # Physical driver clips both edges, including when configured left is 0.


def raster(html):
    img = render(html, dpi, chromium, width_mm=width*25.4/dpi)
    page, = sheets(img, width, 6000, dpi, dpi)
    box = ImageOps.invert(page.convert('L')).getbbox()
    assert box and 0 < box[0] and box[2] < width
    return page, (box[1],page.height-box[3])


try:
    for label, html, zero, top, bottom in cases:
        assert f'padding:{top}mm .25mm {bottom}mm' in html and 'width:76mm' in html
        assert 'padding:0mm .25mm 0mm' in zero
        base, prior = raster(zero)
        assert prior[0] <= 1 and prior[1] < 12, prior
        after, margins = raster(html)
        extra = [(a-b)*25.4/dpi for a,b in zip(margins,prior)]
        assert all(abs(n-goal)<0.45 for n,goal in zip(extra,(top,bottom))),extra
        assert abs((after.height-base.height)*25.4/dpi-top-bottom)<0.45
        if os.getenv('QA_CAPTURE'):
            after.save(Path(os.environ['QA_CAPTURE'])/(label+'.png'))
        print(f'PASS {label}: {after.width}px, +{extra[0]:.2f} mm top, +{extra[1]:.2f} mm bottom')
finally:
    shutdown()
