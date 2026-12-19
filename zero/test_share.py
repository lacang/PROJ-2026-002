"""断网重放每项导出，解码真实 320×170 帧，拼回 UTF-8，与预览文本逐字对照。"""
from base64 import b64decode
from io import BytesIO
from pathlib import Path
from shutil import which
from PIL import Image
import zxingcpp
from playwright.sync_api import sync_playwright

keys={'S':'历法','':'天时','O1OOOOOOO':'复现码','O2O':'体用卦气',
      'O3O':'伏吟反吟','O4O':'大六壬','O5O':'小六壬','1678967O':'火水未济','21':'起运','312O23O':'雷山小过','4':'时家奇门',
      '51':'紫微斗数','512':'流年','60':'愚者','62O13OOO2OOO4OOO':'三牌','8':'历法'}
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=which('chromium'),args=['--disable-dev-shm-usage'])
    page=b.new_page(offline=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(Path('build/qintian-zero.html').read_text())
    page.evaluate("""() => {
        window.tossFrame=undefined
        Object.defineProperty(window,'localStorage',{value:{getItem:()=> '[]',setItem:()=>{}}})
        window.reset=()=>{
          const original=Array.from(document.scripts).find(s=>s.text.includes('globalThis.step ='))
          const fresh=document.createElement('script')
          fresh.textContent=original.textContent
          document.head.appendChild(fresh);fresh.remove()
        }
        Date.now=()=>1793001600000
        window.png=()=>document.querySelector('canvas').toDataURL().split(',')[1]
    }""")
    for seq,marker in keys.items():
        before=page.evaluate("seq=>{reset();send('');for(const k of seq)send(k);return png()}",seq)
        page.keyboard.press('q')
        full=page.locator('textarea').input_value()
        assert marker in full and 'undefined' not in full and 'NaN' not in full,(seq,full[:180])
        data=b''
        for count in range(1,360):
            snap=page.evaluate('png()')
            raw=Image.open(BytesIO(b64decode(snap))).convert('RGB')
            result=zxingcpp.read_barcode(raw)
            assert result and result.valid,(seq,count)
            data+=result.bytes
            assert full.encode().startswith(data),(seq,count,result.bytes[:10])
            if data==full.encode():break
            page.keyboard.press('c')
        assert data==full.encode() and not errors,errors
        if '复现码 QT2-' in full:
            page.keyboard.press('0')
            snap=Image.open(BytesIO(b64decode(page.evaluate('png()')))).convert('RGB')
            code=zxingcpp.read_barcode(snap)
            assert code and code.valid and code.text==full.split('复现码 ')[1].split()[0]
        page.keyboard.press('Escape')
        assert before==page.evaluate('png()')
        print('PASS',marker,count,len(data),flush=True)
    b.close()
