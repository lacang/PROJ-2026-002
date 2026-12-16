# CardputerZero 0.1.0 交接

基线 4adb092。依据同工作区 117 项目的原厂环境，按 M5Stack CardputerZero ARM64 Linux 适配。设备型号、SKU、固件与显示方向未实测。独立入口 zero/README.md，未调整原 PWA 及其上线流程。

界面选择为今日历法、六爻手录、八字四柱与前十步大运、梅花双数。主机只将 UTC 时间转换为东八区年月日时分，历史日期使用内核原口径。无网络或持久化，无出生配置。依赖锁定及构建方法见 zero/build.sh。

安装包解包回放 12 组成功，同样按键在离线 Chromium 预览与 ARM64 软件画布逐像素相同。真机需核对 APPLaunch 入口、fbdev 映射方向与像素格式、键盘、退出和时钟。未连接设备或部署。原仓完整门禁状态见 zero/QA.md。
