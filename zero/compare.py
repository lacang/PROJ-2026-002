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
    # 只解一次图集，每个用例在同一页面重新执行完整应用脚本，重置会话和测试随机流。
    page.set_content(html)
    for name,keys in json.loads(Path('build/screens.json').read_text()).items():
        page.evaluate("""() => {
          const memory = new Map()
          Object.defineProperty(window,'localStorage',{configurable:true,value:{
            getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v)
          }})
          Date.now=()=>1793001600000
          window.tossFrame=undefined
          let seed=17
          crypto.getRandomValues=(buf)=>{
            for(let i=0;i<buf.length;i++)buf[i]=seed=(Math.imul(1664525,seed)+1013904223)>>>0
            return buf
          }
          const original=Array.from(document.scripts).find(s=>s.text.includes('globalThis.step ='))
          if(!original)throw Error('Missing entry script')
          const fresh=document.createElement('script')
          fresh.textContent=original.textContent
          document.head.appendChild(fresh)
          fresh.remove()
          send('')
        }""")
        for key in keys:
            if key=='O':
                page.get_by_text('OK',exact=True).click()
            else:
                page.keyboard.press({'E':'Escape','B':'Backspace'}.get(key,key.lower()))
        assert not errors, errors
        data=page.locator('canvas').evaluate('c=>c.toDataURL().split(",")[1]')
        expected=Image.open(Path('build/screens')/(name+'.png')).convert('RGB')
        actual=Image.open(BytesIO(b64decode(data))).convert('RGB')
        assert expected.tobytes()==actual.tobytes(), name
        print('MATCH',name,flush=True)
    browser.close()
