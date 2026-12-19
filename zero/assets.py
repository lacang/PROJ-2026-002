"""从当前 bundle 和 Noto Sans CJK SC 生成字模、启动器图标，写入 build。"""
import re
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from art import pack

source = Path('build/app.js').read_text()
source += re.sub(r'\\u([0-9a-fA-F]{4})',lambda m:chr(int(m[1],16)),source)
chars = sorted(set(re.findall(r'[\u2000-\u9fff\uff00-\uffef·°]', source)) | set(map(chr,range(32,127))))
font = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
with open('build/font.bin','wb') as out:
    out.write(len(chars).to_bytes(4,'little'))
    for c in chars:
        out.write(ord(c).to_bytes(4,'little'))
    for n in [14,17,23]:
        face=ImageFont.truetype(font.replace('Regular','Bold') if n==23 else font,n-1,index=2)
        for c in chars:
            tile=Image.new('L',(n,n))
            x=(n+1)//2 if ord(c)<128 else n
            ImageDraw.Draw(tile).text((x/2,n/2-1),c,font=face,fill=255,anchor='mm')
            out.write(tile.tobytes())
pack()
# 同一份屏幕字模与应用代码打进预览，无外部请求。
from base64 import b64encode
template = Path('preview.html').read_text().replace('ART_DATA',b64encode(Path('build/art.bin').read_bytes()).decode())
app = Path('build/app.js').read_text().replace('</script', '<\\/script')
preview = template.replace('FONT_DATA',b64encode(Path('build/font.bin').read_bytes()).decode()).replace('/*APP_CODE*/',app)
Path('build/qintian-zero.html').write_text(preview)

# 离线预览单独传递时保留字模和计算库许可。
from html import escape
deps = Path('../liuyao-core/node_modules')
with Path('build/qintian-zero.html').open('a') as page:
    page.write('<template id="third-party-notices">')
    for path in [Path('Caelus-LICENSE.txt'),Path('QR-LICENSE.txt'),Path('/usr/share/doc/fonts-dejavu-core/copyright'),deps/'lunar-javascript/LICENSE',deps/'mingpan/LICENSE',
                 *(deps/name/'LICENSE' for name in ['iztro','lunar-typescript','lunar-lite','i18next','dayjs']),
                 Path('../liuyao-core/src/vendor/bigfish-qimen/LICENSE'),deps/'astronomy-engine/astronomy.js',Path('/usr/share/doc/fonts-noto-cjk/copyright')]:
        notice=path.read_text()
        if path.suffix=='.js':
            notice=notice.split('*/',1)[0]+'*/'
        page.write(escape(path.parent.name+'\n'+notice+'\n'))
    page.write('</template>')
