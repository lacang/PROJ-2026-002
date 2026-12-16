# 钦天监 · 0.2.0 体验包核验

基于 4adb092 和掌机 0.1.0 的 bfe6117。独立于 PWA 交付。此包未在用户真机安装。压缩包内 source 为掌机重建所需代码与牌图，完整仓库可在 4adb092 上应用附带补丁。

|项目|结果|
|---|---|
|最终 deb|arm64，独立静态 ELF，含 APPLaunch 入口和图标。SHA-256 为 fcf9a073e76a730dc0ea9fd9d134d88a9fffeedb6292280b914320ce7a6afb6f|
|排盘内核|奇门、紫微、紫微回归、卡牌 4 个测试文件共 69 项通过。Vite 对原网页版 vendor 缺失 source map 发出警告，不影响断言|
|掌机状态机|构建后运行 test.cjs，覆盖时间边界、原有三项功能、伏吟与寄宫、十二宫、运限日期、全部 78 张图鉴和 9 种牌阵、重复牌、返回、藏盘与异常数据保护|
|ARM64 回放|从最终 deb 提取并比对可执行文件。32 个按键序列全部正常完成，无缺字或绘制越界报告，见 screens/keys.json 和 PNG|
|离线预览|相同模拟时刻、抽牌序列和按键，32 组屏幕 RGB 逐像素一致。另用浏览器真实随机源和独立存储测试 390px 视口、刷新回看、取消与确认删除、无外部请求|
|设备接口模拟|ARM64 内存测试通过，覆盖横竖帧缓冲、翻转、行偏移、16/24/32 位像素共 12 种组合，核对按键映射。临时 HOME 测试含权限 0600、替换、超限拒写和拒读符号链接|

## 测试复现

按 README 执行构建与回放。以下额外测试在 zero 目录执行。内核视图接线用例需要完整原仓的 app/，应在完整仓库执行。

```sh
python test_preview.py
for unit in device store; do
  python -m ziglang cc -target aarch64-linux-musl -static -s -O2 -I"${QJS:-build/quickjs}"     "test_$unit.c" build/quickjs-*.o -o "build/check-$unit"
  "${QEMU:-qemu-aarch64}" "build/check-$unit"
done
(cd .. && TZ=Asia/Shanghai bash tools/test-core.sh test/qimen.test.ts test/ziwei.test.ts test/ziwei-fix.test.ts test/cards.test.ts --hookTimeout 60000 --testTimeout 180000)
```

## 仍需真机核对

原厂启动器能否加载入口、屏幕实际方向与读写权限、实体键码及长按 ESC 行为、设备系统钟、冷启动、功耗和存储路径。模拟回放不打开真实屏幕或键盘。本轮只验证了相关内核与独立掌机包，未重跑完整网页发布门禁，也未部署。

---

# 钦天监 · 0.1.0 体验包核验

- 基线为 4adb092cb76d6ead4160cc3c243ac444739b128a。掌机目录独立构建，未更改网页版及计算引擎。
- build.sh 从当前 TypeScript 构建，test.cjs 覆盖日期校验、23 点换日与旬空、本变卦、静卦、改爻、体用、八字与大运、时钟恢复和退出。
- replay.py 从安装包提取 ELF，与构建文件对照，以 QEMU ARM64 执行 12 组模拟按键，生成 320×170 PNG。compare.py 使用 Python Playwright 和系统 Chromium，断网载入同一次构建的 HTML，固定相同示例时钟，逐页比对 RGB。12 组画面一致。复现时在 replay.py 后运行 python compare.py。
- HTML 预览可下载到电脑后用浏览器打开。点击数字或直接用键盘，Enter 确认。预览版首页 ESC 重新启动。此预览模拟屏幕与按键，不模拟 Linux 驱动。
- 示例时间固定为北京时间 2026-10-26 16:00。手动晚子时示例切到 23:30。首次体验可按 1，再按 678967 和 OK，查看火水未济，按 C 查看风泽中孚。按 ESC 返回后按 3，依次输入 12、OK、23、OK，核对雷山小过、泽风大过、泽山咸。
- 完整网页门禁未通过。云机 UTC 下 7 条既有时间起卦测试失败，改为 CI 配置 Asia/Shanghai 后这些用例通过。重跑时 613 通过，紫微视图初始化超过 10 秒而跳过 6 项。单独执行 TZ=Asia/Shanghai bash tools/test-core.sh test/ziwei-fix.test.ts -t 视图接线 --hookTimeout 60000 后这 6 项通过。未完成后续网页门禁。独立副本的 tools/test-gates.mjs 自测 9/11，J 部署模拟未到达标记，K 找不到旧的 renderTarot 故障注入位置。
- 未在实机运行。原厂启动器识别、屏幕方向与映射、按键、时钟、性能、退出和卸载仍须在对应设备确认。未推送、未部署、未对设备写入。
