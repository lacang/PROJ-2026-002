#!/usr/bin/env python3
"""按需运行的手机取盘页。只从私有管道读取一份文本，随机链接，退出或满 180 秒即销毁。"""
import fcntl
import html
import ipaddress
import os
import secrets
import selectors
import socket
import struct
import sys
import time

PAGE = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>钦天监 · 盘面</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101222;color:#fff8ed;font:16px/1.7 system-ui,sans-serif}
main{max-width:46rem;margin:auto;padding:22px 18px}header{display:flex;align-items:center;justify-content:space-between}
h1{font:600 24px serif;letter-spacing:.16em}small{color:#c3b5ff}button{font:600 17px system-ui;background:#ffd2a5;border:0;color:#231c30;border-radius:14px;padding:14px;width:100%}
textarea{font:16px/1.7 system-ui;white-space:pre-wrap;display:block;width:100%;border:1px solid #393654;border-radius:14px;height:60vh;height:60dvh;padding:16px;color:#fffbf1;background:#1e2037;margin:18px 0;resize:vertical}
p{font-size:14px;color:#c6c4de;text-align:center}
</style><main><header><h1>钦天监</h1><small>掌机分享 · 只读</small></header>
<textarea id="bodytext" spellcheck="false" readonly>CONTENT</textarea>
<button id="copy">复制全部盘面</button><p id="status" aria-live="polite">复制后可粘贴到笔记或聊天中</p></main>
<script>
const field=document.getElementById('bodytext')
document.getElementById('copy').onclick=async()=>{
 let ok=false
 field.focus();field.select();field.setSelectionRange(0,field.value.length)
 try {ok=document.execCommand('copy')}catch{}
 if(!ok&&navigator.clipboard){try{await navigator.clipboard.writeText(field.value);ok=true}catch{}}
 document.getElementById('status').textContent=ok?'已复制，可以粘贴了':'请长按选中的文字，选择复制'
}
</script></html>"""

def address(interface):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        data=fcntl.ioctl(sock.fileno(),0x8915,struct.pack('256s',interface.encode()))
    ip=ipaddress.IPv4Address(data[20:24])
    ranges=['100.64.0.0/10'] if interface=='tailscale0' else ['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16']
    if not any(ip in ipaddress.ip_network(cidr) for cidr in ranges):
        raise ValueError('No private address')
    return str(ip)

def respond(client,host,path,page):
    req=b''
    deadline=time.monotonic()+1
    while b'\r\n\r\n' not in req and len(req)<8192:
        client.settimeout(max(.01,deadline-time.monotonic()))
        chunk=client.recv(2048)
        if not chunk or time.monotonic()>=deadline:
            return
        req+=chunk
    parts=req.split(b'\r\n')
    valid=(parts[0]==b'GET '+path+b' HTTP/1.1' and
           [v.lower() for v in parts if v.lower().startswith(b'host:')]==[b'host: '+host])
    if not valid:
        client.sendall(b'HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
        return
    client.sendall(b'HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n'
        b'Cache-Control: no-store, private\r\nReferrer-Policy: no-referrer\r\n'
        b"Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'\r\n"
        b'X-Content-Type-Options: nosniff\r\nConnection: close\r\nContent-Length: '+str(len(page)).encode()+b'\r\n\r\n'+page)

def main():
    interface={'wifi':'wlan0','tail':'tailscale0'}[sys.argv[1]]
    size=int(sys.stdin.buffer.readline(12))
    if not 0<size<=65536:
        return
    data=sys.stdin.buffer.read(size)
    if len(data)!=size:return
    page=PAGE.replace('CONTENT',html.escape(data.decode())).encode()
    ip=address(interface)
    with socket.socket() as listener,selectors.DefaultSelector() as events:
        listener.bind((ip,0))
        listener.listen(4)
        listener.setblocking(False)
        events.register(listener,selectors.EVENT_READ)
        events.register(sys.stdin,selectors.EVENT_READ)
        host=f'{ip}:{listener.getsockname()[1]}'
        path='/'+secrets.token_urlsafe(18)
        print('http://'+host+path,flush=True)
        deadline=time.monotonic()+180
        while time.monotonic()<deadline:
            for key,_ in events.select(max(0,deadline-time.monotonic())):
                if key.fileobj!=listener:return
                try:
                    conn,_=listener.accept()
                    with conn:respond(conn,host.encode(),path.encode(),page)
                except OSError:pass

if __name__=='__main__':
    try:main()
    except (ValueError,OSError,KeyError):sys.exit(1)
