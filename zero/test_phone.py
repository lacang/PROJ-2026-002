"""用回环地址检查手机页、真实剪贴板、随机路径与关闭行为，不需要 Wi-Fi。"""
from http.client import HTTPConnection
from shutil import which
from subprocess import Popen, PIPE
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
import socket
import sys

data = '钦天监 · 奇门九宫\n</textarea><script>throw Error()</script> & "明"\n'+'宫位与天地盘干\n'*350
raw = data.encode()
with Popen([sys.executable,'-c',"import phone; phone.address=lambda _: '127.0.0.1'; phone.main()", 'wifi'],
           stdin=PIPE, stdout=PIPE) as proc:
    try:
        proc.stdin.write(str(len(raw)).encode()+b'\n'+raw)
        proc.stdin.flush()
        link=proc.stdout.readline().decode().strip()
        u=urlparse(link)
        assert u.hostname=='127.0.0.1' and len(u.path)>=25
        for path,host in [('/wrong',u.netloc),(u.path,'invalid.test')]:
            c=HTTPConnection(u.hostname,u.port,timeout=3)
            c.request('GET',path,headers={'Host':host})
            resp=c.getresponse()
            assert resp.status==404 and not resp.read()
            c.close()
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=which('chromium'),args=['--disable-dev-shm-usage'])
            page=b.new_page(viewport={'width':390,'height':844},permissions=['clipboard-read','clipboard-write'])
            errors=[]
            page.on('pageerror',lambda err:errors.append(str(err)))
            res=page.goto(link)
            assert 'no-store' in res.headers['cache-control']
            assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
            assert page.locator('textarea').input_value()==data
            page.locator('button').click()
            assert page.evaluate('navigator.clipboard.readText()')==data and not errors
            b.close()
    finally:
        proc.stdin.close()
        proc.wait(timeout=3)
    with socket.socket() as client:
        assert client.connect_ex((u.hostname,u.port))!=0
print('PASS · 手机取盘、转义、复制全文、错误路径和 Host、退出关闭')
