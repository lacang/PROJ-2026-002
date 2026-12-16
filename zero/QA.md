# 钦天监 · 0.1.0 体验包核验

- 基线为 4adb092cb76d6ead4160cc3c243ac444739b128a。掌机目录独立构建，未更改网页版及计算引擎。
- build.sh 从当前 TypeScript 构建，test.cjs 覆盖日期校验、23 点换日与旬空、本变卦、静卦、改爻、体用、八字与大运、时钟恢复和退出。
- replay.py 从安装包提取 ELF，与构建文件对照，以 QEMU ARM64 执行 12 组模拟按键，生成 320×170 PNG。compare.py 使用 Python Playwright 和系统 Chromium，断网载入同一次构建的 HTML，固定相同示例时钟，逐页比对 RGB。12 组画面一致。复现时在 replay.py 后运行 python compare.py。
- HTML 预览可下载到电脑后用浏览器打开。点击数字或直接用键盘，Enter 确认。预览版首页 ESC 重新启动。此预览模拟屏幕与按键，不模拟 Linux 驱动。
- 示例时间固定为北京时间 2026-10-26 16:00。手动晚子时示例切到 23:30。首次体验可按 1，再按 678967 和 OK，查看火水未济，按 C 查看风泽中孚。按 ESC 返回后按 3，依次输入 12、OK、23、OK，核对雷山小过、泽风大过、泽山咸。
- 完整网页门禁未通过。云机 UTC 下 7 条既有时间起卦测试失败，改为 CI 配置 Asia/Shanghai 后这些用例通过。重跑时 613 通过，紫微视图初始化超过 10 秒而跳过 6 项。单独执行 TZ=Asia/Shanghai bash tools/test-core.sh test/ziwei-fix.test.ts -t 视图接线 --hookTimeout 60000 后这 6 项通过。未完成后续网页门禁。独立副本的 tools/test-gates.mjs 自测 9/11，J 部署模拟未到达标记，K 找不到旧的 renderTarot 故障注入位置。
- 未在实机运行。原厂启动器识别、屏幕方向与映射、按键、时钟、性能、退出和卸载仍须在对应设备确认。未推送、未部署、未对设备写入。
