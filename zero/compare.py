"""用离线 Chromium 重放与 replay.py 同样的按键，逐像素对照 ARM64 画面。"""
from base64 import b64decode
from io import BytesIO
from pathlib import Path
from shutil import which
from PIL import Image
from playwright.sync_api import sync_playwright
import json

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=which('chromium'),args=['--disable-dev-shm-usage'])
    page=browser.new_page(offline=True)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    html=Path("build/qintian-zero.html").read_text()
    for name,keys in json.loads(Path('build/screens.json').read_text()).items():
        page.reload()
        page.evaluate("Date.now=()=>1793001600000")
        page.set_content(html)
        for key in keys:
            if key=='O':
                page.get_by_text('OK',exact=True).click()
            else:
                page.keyboard.press(key.lower())
        assert not errors, errors
        data=page.locator('canvas').evaluate('c=>c.toDataURL().split(",")[1]')
        expected=Image.open(Path('build/screens')/(name+'.png')).convert('RGB')
        actual=Image.open(BytesIO(b64decode(data))).convert('RGB')
        assert expected.tobytes()==actual.tobytes(), name
        print('MATCH',name,flush=True)
    browser.close()
