# 钦天监 · CardputerZero 0.1.0

适用 M5Stack CardputerZero 原厂 ARM64 Linux、320×170 屏、实体键盘。仅供本机试用。没有在真机验证启动器、屏幕、键盘及性能。ESP32 版 Cardputer 不能使用这个包。

程序静态链接 QuickJS-NG 和 musl，以本仓库 v136 的 liuyao-core 为计算来源。中文点阵源自 Noto Sans CJK SC。无需浏览器、Node、网络或传感器。仅使用进程内存，不读个人出生配置、网页历史或设备位置，不保存排盘。

## 试用与卸载

把 deb 传到掌机的测试系统。先用 `dpkg --print-architecture` 确认是 arm64，并检查 /dev/fb0 和 /dev/input 可用。在包所在目录安装。

```sh
sudo dpkg -i ./qintian-zero_0.1.0-1_arm64.deb
```

回到原厂启动器，重新载入应用列表后选 Qintian（钦天监）。入口在 /usr/share/APPLaunch/applications/qintian.desktop。没有后台服务。只在独占屏幕时直接运行 /usr/bin/qintian，避免与启动器同时绘制。若显示倒置可在命令行试 `QINTIAN_FLIP=1 /usr/bin/qintian`。支持 LV_LINUX_FBDEV_DEVICE、APPLAUNCH_LINUX_KEYBOARD_DEVICE、LV_LINUX_KEYBOARD_DEVICE 覆盖设备路径。

退出后可用 `sudo dpkg -r qintian-zero` 卸载。

## 操作

- 首页显示北京时间、农历、时辰当令经络、日空和四柱。系统钟需准确，精度到分，日柱在 23 时切换。0 输入公历年月日时分共 12 位，例如 202610262330，OK 确认。手动模式固定时间，R 恢复当前时刻。支持 1901 至 2099 年，按内核处理中国夏令时，无真太阳时修正。
- 1 六爻。进入时固定起卦时间。由初到上依次按 6 老阴、7 少阳、8 少阴、9 老阳，OK 排盘。Z/C 或左右键翻看本卦、变卦和起卦信息。静卦跳过变卦。金色为动爻位置。退格删最后一爻。
- 2 八字。用 0 单独输入出生时间，确认后按 1 男或 2 女。四列为年月日时，每列展示十神、干支、藏干、纳音。Z/C 切到前十步大运，数字为起始公历年。出生时间不改首页时钟。
- 3 梅花。依次输入上、下卦数，各为 1 至 64，每次 OK 确认。查看本互变、上下卦、体用及动爻。OK 再报数。
- 退格修改，ESC 回首页，在首页 ESC 退出。未移植网页版其余模块、文本解读、历史与导出。

## 复现

基线为 lacang/PROJ-2026-002 的 4adb092。使用 Debian 13、Node 24、Python 3.12、Pillow、ziglang 0.13.0、fonts-noto-cjk、git、binutils、dpkg 和 qemu-user。初次编译需取依赖，运行完全离线。若 npm 镜像不可达，可按下列命令保留锁文件版本与完整性检查。

```sh
(cd liuyao-core && npm ci --replace-registry-host=always --registry=https://registry.npmjs.org)
cd zero
python -m pip install ziglang==0.13.0 Pillow
bash build.sh
python replay.py
```

构建会先运行 Node 状态机测试，再编译 ARM64。可用 QJS 指向已检出的固定版本 QuickJS-NG。回放从 deb 提取程序，以固定示例时间模拟按键并在 build 下输出 PNG，可用 QEMU 环境变量指定 qemu-aarch64 路径。回放覆盖计算和逻辑画布，跳过设备节点。仓库原有门禁从根目录以 `TZ=Asia/Shanghai bash tools/gates.sh` 运行。
