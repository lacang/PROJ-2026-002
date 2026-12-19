#!/usr/bin/env bash
# 从当前内核和 QuickJS-NG 固定版本生成 arm64 原厂启动器离线包。只写 build/。
set -euo pipefail
cd "$(dirname "$0")"
umask 022
mkdir -p build
deps=../liuyao-core/node_modules
python webcore.py
if [[ ! -f node_modules/qrcode-generator/dist/qrcode.mjs ]]; then npm ci --ignore-scripts --no-audit --no-fund; fi
"$deps/.bin/esbuild" main.js --bundle --platform=neutral --main-fields=module,main \
  --banner:js="globalThis.console ??= {log(){},warn(){},error(){},info(){},debug(){}};" --format=iife --charset=utf8 --outfile=build/app.js --metafile=build/meta.json
node test.cjs
node test_arts.cjs
node test_motion.cjs
"$deps/.bin/esbuild" deck.js --bundle --platform=node --outfile=build/deck.cjs
node build/deck.cjs
python assets.py
qjs=${QJS:-"$PWD/build/quickjs"}
if [[ ! -d "$qjs" ]]; then
  git clone --depth 1 --branch v0.11.0 https://github.com/quickjs-ng/quickjs.git "$qjs"
fi
rev=6a9fe9af5ca0bf7c49ae697edef44864272317d1
test "$(git -C "$qjs" rev-parse HEAD)" = "$rev"
git -C "$qjs" diff --quiet HEAD
test "$(python -m ziglang version)" = 0.13.0
obj="build/quickjs-$rev.o"
cc=(python -m ziglang cc -target aarch64-linux-musl -O2)
if [[ ! -f "$obj" ]]; then
  "${cc[@]}" -D_GNU_SOURCE -c "$qjs"/{cutils,dtoa,libregexp,libunicode,quickjs}.c -o "$obj"
fi
"${cc[@]}" -static -s -I"$qjs" device.c "$obj" -o build/qintian
readelf -h build/qintian | grep AArch64
stage=$(mktemp -d "$PWD/build/stage.XXXXXX")
trap 'rm -rf "$stage"' EXIT
chmod 755 "$stage"
install -Dm644 control "$stage/DEBIAN/control"
install -Dm755 build/qintian "$stage/usr/bin/qintian"
install -Dm755 qintian-debug "$stage/usr/bin/qintian-debug"
install -Dm644 phone.py "$stage/usr/share/qintian-zero/phone.py"
install -Dm644 qintian.desktop "$stage/usr/share/APPLaunch/applications/qintian.desktop"
install -Dm644 build/qintian.png "$stage/usr/share/APPLaunch/share/images/qintian.png"
doc="$stage/usr/share/doc/qintian-zero"
install -Dm644 README.md "$doc/README.md"
install -m644 /usr/share/doc/fonts-dejavu-core/copyright "$doc/DejaVu.txt"
install -m644 Caelus-LICENSE.txt "$doc/Caelus-LICENSE.txt"
install -m644 QR-LICENSE.txt "$doc/QR-LICENSE.txt"
install -m644 "$qjs/LICENSE" "$doc/QuickJS-NG.txt"
install -m644 ../liuyao-core/src/vendor/bigfish-qimen/LICENSE "$doc/bigfish-qimen.txt"
for dep in lunar-javascript mingpan iztro lunar-typescript lunar-lite i18next dayjs; do
  install -m644 "$deps/$dep/LICENSE" "$doc/$dep.txt"
done
sed -n '1,28p' "$deps/astronomy-engine/astronomy.js" > "$doc/astronomy-engine.txt"
install -m644 /usr/share/doc/fonts-noto-cjk/copyright "$doc/Noto.txt"
zigroot=$(python -c 'import ziglang;print(ziglang.__path__[0])')
install -m644 "$zigroot/lib/libc/musl/COPYRIGHT" "$doc/musl.txt"
install -m644 "$zigroot/LICENSE" "$doc/zig.txt"
pkg=build/qintian-zero_$(awk '/^Version:/{print $2}' control)_arm64.deb
dpkg-deb --root-owner-group -Zxz --build "$stage" "$pkg"
sha256sum "$pkg"
