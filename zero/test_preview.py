"""在隔离的浏览器存储中验证预览版跨刷新回看、删除和离线资源闭包。"""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"), args=["--disable-dev-shm-usage"])
    page = browser.new_page(offline=True, viewport={"width":390,"height":844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    html = Path("build/qintian-zero.html").read_text()
    def local(route):
        if route.request.url != "https://zero.test/":
            errors.append(route.request.url)
            route.abort()
        else:
            route.fulfill(content_type="text/html; charset=utf-8", body=html)
    page.route("**/*", local)
    page.goto("https://zero.test/")
    assert not page.evaluate("document.documentElement.scrollWidth>innerWidth")
    page.screenshot(path="build/phone.png",full_page=True)
    def keys(*seq):
        for key in seq:
            page.keyboard.press(key)
    def db():
        return page.evaluate("JSON.parse(localStorage.getItem('qintian-zero.records.v1'))")
    keys("6","2","Enter","Enter","Enter","Enter","Enter","Enter","Enter","Enter","Enter","Enter")
    assert db() is None
    canvas = page.locator("canvas")
    view = canvas.evaluate("c=>c.toDataURL()")
    keys("s")
    assert len(db())==1 and len(db()[0][2])==4
    page.reload()
    keys("7","Enter")
    assert view==canvas.evaluate("c=>c.toDataURL()")
    keys("Escape","Escape","7","Backspace","Escape")
    assert len(db())==1
    keys("Backspace","Enter")
    assert db()==[] and not errors,errors
    page.reload()
    keys("Enter","1")
    for i in range(6):
        keys("Space","Enter")  # 动画期间的第二次输入不应额外投掷。
        page.wait_for_function("!busy")
        assert db()==[]
    keys("Enter","q")
    assert len(db())==1 and db()[0][3]['method']=='coins'
    assert '复现码 QT2-' in page.locator('textarea').input_value()
    assert not errors,errors
    browser.close()
    print("PASS · offline preview, 390px, real Web Crypto, persistent replay, delete and cancel")
