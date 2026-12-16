"""从当前成品 deb 提取 ARM64 ELF，QEMU 按键回放，校验输出并写 PNG。"""
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
from PIL import Image

screens = {
    'today': '', 'entry': '1678967', 'liuyao': '1678967O', 'changed': '1678967OC',
    'bazi': '21', 'decades': '21C', 'meihua': '312O23O', 'late': '0202610262330O',
    'invalid': '0202602302359O', 'static': '1777777OC', 'birth': '20200002292300O2',
    'clock': '02026'
}
version = next(s.split()[1] for s in Path('control').read_text().splitlines() if s.startswith('Version:'))
pkg = f'build/qintian-zero_{version}_arm64.deb'
out = Path('build/screens')
out.mkdir(exist_ok=True)
grid = Image.new('RGB', (668, 708), '#243c43')
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['dpkg-deb', '-x', pkg, tmp], check=True)
    exe = Path(tmp)/'usr/bin/qintian'
    assert exe.read_bytes() == Path('build/qintian').read_bytes()
    hashes = set()
    for i, (name, keys) in enumerate(screens.items()):
        ppm = subprocess.check_output([os.getenv('QEMU','qemu-aarch64'),exe,'--replay',keys],timeout=60)
        im = Image.open(io.BytesIO(ppm))
        assert im.size == (320,170) and im.mode == 'RGB'
        assert len(im.getcolors(320*170))>30 and ppm not in hashes
        hashes.add(ppm)
        im.save(out/(name+'.png'))
        if i<8:
            grid.paste(im,(10+328*(i%2),6+174*(i//2)))
        print('PASS', name, flush=True)
grid.resize((1336,1416),Image.Resampling.NEAREST).save('build/preview.png')
Path('build/screens.json').write_text(json.dumps(screens))
