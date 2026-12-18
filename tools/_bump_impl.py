#!/usr/bin/env python3
# 钦天监发版版本号 bump（FUSE 安全）+ 三道硬闸门。
# 由 tools/bump-version.sh 调用：python3 _bump_impl.py <APP_DIR> <OLD> <NEW>
# 闸门：① 写回读回断言 ② 旧版本号残留=0 且 SW CACHE 同步 ③ import 闭包 ⊆ sw.js ASSETS。
# 任一不过即 exit 1。SKIP_JUNK_GATE=1 可临时跳过 js/ 杂文件巡检。
import os, re, sys, subprocess, posixpath

APP, OLD, NEW = sys.argv[1], sys.argv[2], sys.argv[3]
SKIP_JUNK = os.environ.get('SKIP_JUNK_GATE') == '1'
os.chdir(APP)
fail = []

# ---- 收集需要 bump 的文本文件：app 下 js/css/html（递归含子目录/vendor）----
targets = []
for root, dirs, files in os.walk('.'):
    for fn in files:
        if fn.endswith(('.js', '.css', '.html')):
            targets.append(posixpath.join(root, fn).lstrip('./'))
targets = sorted(set(targets))

# ---- ① 可靠写入 + 读回断言（绕开 FUSE epoch 文件 cat> 静默失败）----
changed = 0
for f in targets:
    with open(f, 'rb') as fh:
        b = fh.read()
    b2 = b.replace(('qintian-v' + OLD).encode(), ('qintian-v' + NEW).encode())
    b2 = b2.replace(('?v=' + OLD).encode(), ('?v=' + NEW).encode())
    if b2 == b:
        continue
    with open(f, 'wb') as fh:
        fh.write(b2)
        fh.flush()
        os.fsync(fh.fileno())
    with open(f, 'rb') as fh:
        rb = fh.read()
    if rb != b2:
        fail.append('写回读回不一致（疑似 FUSE 静默失败）: ' + f)
        continue
    changed += 1
print('[bump] 改写 %d 个文件 v%s -> v%s' % (changed, OLD, NEW))

# ---- ② 旧版本号残留闸 ----
pat = re.compile(r'(\?v=%s\b|qintian-v%s\b)' % (re.escape(OLD), re.escape(OLD)))
lingering = []
for f in targets:
    with open(f, 'rb') as fh:
        if pat.search(fh.read().decode('utf-8', 'replace')):
            lingering.append(f)
if lingering:
    fail.append('旧版本号残留（发版中止）:\n    ' + '\n    '.join(lingering))

sw = open('sw.js', encoding='utf-8').read()
m = re.search(r'qintian-v(\d+)', sw)
if not m or m.group(1) != NEW:
    fail.append('sw.js CACHE 常量不是 qintian-v%s（实际 %s）' % (NEW, m.group(0) if m else '未找到'))

# ---- ③ 核心壳 import 闭包闸（v134+ 设计：核心壳预缓存，视图模块按需加载/运行时缓存）----
# 旧版要求「所有 app/js 文件（含懒加载视图）都必须在 ASSETS」，与 v134+ 的 SW 设计冲突。
# 现在只检查：
#   a) sw.js 的 const ASSETS = [...] 数组块列出的文件＝预缓存集合（不扫全文相对字符串）；
#   b) js/main.js 的 CORE_KEYS 每个入口都在 ASSETS（核心壳动态 import 的模块）；
#   c) ASSETS 里每个 .js 的**静态** import 目标都在 ASSETS。
# 动态 import() 的懒加载视图按设计不在 ASSETS，不要求；静态依赖缺一个则核心壳闭包断裂，硬失败。


def _js_code_without_comments(src):
    """去掉 // 与 /* */ 注释，保留字符串内容与换行（避免注释里的 import 例子被误判）。"""
    out = []
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ''
        if c == '/' and nxt == '/':
            j = src.find('\n', i)
            if j < 0:
                break
            out.append(' ' * (j - i))
            i = j
            continue
        if c == '/' and nxt == '*':
            j = src.find('*/', i + 2)
            if j < 0:
                break
            seg = src[i:j + 2]
            out.append(''.join('\n' if ch == '\n' else ' ' for ch in seg))
            i = j + 2
            continue
        if c in "'\"`":
            q = c
            j = i + 1
            while j < n:
                if src[j] == '\\':
                    j += 2
                    continue
                if src[j] == q:
                    j += 1
                    break
                j += 1
            out.append(src[i:j])
            i = j
            continue
        out.append(c)
        i += 1
    return ''.join(out)


def _js_strings(src):
    """按源码顺序取出字符串字面量（跳过注释、处理转义）。"""
    strings = []
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ''
        if c == '/' and nxt == '/':
            j = src.find('\n', i)
            i = n if j < 0 else j + 1
            continue
        if c == '/' and nxt == '*':
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in "'\"`":
            q = c
            i += 1
            buf = []
            while i < n:
                if src[i] == '\\':
                    if i + 1 < n:
                        buf.append(src[i + 1])
                    i += 2
                    continue
                if src[i] == q:
                    i += 1
                    break
                buf.append(src[i])
                i += 1
            strings.append(''.join(buf))
            continue
        i += 1
    return strings


def _array_block(src, decl_re):
    """返回 decl_re（以 \\[ 结尾）匹配到的方括号数组内部源码；跳过字符串/注释里的括号。"""
    m = re.search(decl_re, src)
    if not m:
        return None
    i = m.end() - 1
    depth = 0
    n = len(src)
    while i < n:
        c = src[i]
        nxt = src[i + 1] if i + 1 < n else ''
        if c == '/' and nxt == '/':
            j = src.find('\n', i)
            i = n if j < 0 else j + 1
            continue
        if c == '/' and nxt == '*':
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in "'\"`":
            q = c
            i += 1
            while i < n:
                if src[i] == '\\':
                    i += 2
                    continue
                if src[i] == q:
                    i += 1
                    break
                i += 1
            continue
        if c == '[':
            depth += 1
        elif c == ']':
            depth -= 1
            if depth == 0:
                return src[m.end():i]
        i += 1
    return None


assets_block = _array_block(sw, r'const\s+ASSETS\s*=\s*\[')
if assets_block is None:
    fail.append('gate3: 未找到 sw.js 的 const ASSETS = [...] 预缓存清单（无法校验核心壳闭包，发版中止）')
else:
    assets = set()
    for u in _js_strings(assets_block):
        u = u.split('?', 1)[0]
        while u.startswith('./'):
            u = u[2:]
        assets.add(u.lstrip('/'))

    main_src = open('js/main.js', encoding='utf-8').read()
    core_block = _array_block(main_src, r'const\s+CORE_KEYS\s*=\s*new\s+Set\s*\(\s*\[')
    if core_block is None:
        core_keys = []
        fail.append('gate3: 未找到 js/main.js 的 const CORE_KEYS = new Set([...])（无法校验核心壳闭包，发版中止）')
    else:
        core_keys = [k.split('?', 1)[0] for k in _js_strings(core_block)]
    core_missing = [k for k in core_keys if ('js/' + k) not in assets]

    RE_FROM = re.compile(
        r"(?:^|[;\n])\s*(?:import|export)\b(?:(?!;|['\"])[\s\S])*?\bfrom\s*['\"](\.[^'\"]+)['\"]",
        re.M,
    )
    RE_SIDE = re.compile(r"(?:^|[;\n])\s*import\s*['\"](\.[^'\"]+)['\"]", re.M)
    import_missing = []
    for f in sorted(assets):
        if not f.endswith('.js'):
            continue
        try:
            src = open(f, encoding='utf-8', errors='replace').read()
        except OSError as e:
            import_missing.append((f, '<文件不存在: %s>' % e))
            continue
        src = _js_code_without_comments(src)
        specs = [mm.group(1) for mm in RE_FROM.finditer(src)]
        specs += [mm.group(1) for mm in RE_SIDE.finditer(src)]
        for spec in specs:
            spec = spec.split('?', 1)[0]
            resolved = posixpath.normpath(posixpath.join(posixpath.dirname(f), spec))
            if resolved not in assets:
                import_missing.append((f, resolved))

    if core_missing:
        fail.append('gate3: 核心壳 CORE_KEYS 模块未进入 sw.js 预缓存（核心壳会断，发版中止）:\n    '
                    + '\n    '.join('js/' + k for k in core_missing))
    if import_missing:
        fail.append('gate3: 核心壳 import 闭包不在 sw.js 预缓存（静态依赖缺失，发版中止）:\n    '
                    + '\n    '.join('%s -> %s' % (k, v) for k, v in import_missing))
    if not core_missing and not import_missing and core_block is not None:
        print('[gate3] 核心壳 import 闭包校验通过（SW ASSETS %d 条，CORE_KEYS %d 项，静态 import 0 缺项）'
              % (len(assets), len(core_keys)))

# ---- 卫生闸：js/ 下非 js 杂文件（如 0 字节 sed 残留）----
junk = []
for root, dirs, files in os.walk('js'):
    for fn in files:
        if not fn.endswith('.js'):
            junk.append(posixpath.join(root, fn))
if junk and not SKIP_JUNK:
    fail.append('js/ 下存在非 .js 文件（疑似临时残留，请人工确认）:\n    ' + '\n    '.join(junk))

# ---- 语法自检 ----
# 坑（v121 事故）：node --check 对 .js 按 CommonJS 解析，会放过 ESM 的重复顶层声明——
# yangzhaiCode / tibetanCode 各重复声明一次时 node --check 全绿，真机却整个模块图解析失败、
# 应用完全不启动（连 SW 都注册不上）。所以复制成 .mjs 再 check，强制走 ESM 解析。
import shutil, tempfile
_syntax_tmp = os.path.join(tempfile.gettempdir(), '_qintian_syntax_check.mjs')
for f in targets:
    if f.endswith('.js'):
        shutil.copyfile(f, _syntax_tmp)
        r = subprocess.run(['node', '--check', _syntax_tmp], capture_output=True, text=True)
        if r.returncode != 0:
            fail.append('node --check(ESM) 失败: %s\n%s' % (f, r.stderr[:400]))

if fail:
    print('\n========== 发版闸门未通过 ==========')
    for x in fail:
        print('[FAIL] ' + x)
    sys.exit(1)
print('[all gates] 三闸门 + 卫生 + 语法全部通过，可以部署')
