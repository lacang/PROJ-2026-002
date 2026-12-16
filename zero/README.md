# 钦天监 · CardputerZero 0.2.0

适用于 M5Stack CardputerZero 原厂 ARM64 Linux、320×170 屏和实体键盘。已在 QEMU 回放，未实机验证。ESP32 版 Cardputer 不能使用这个包。无需浏览器、网络、账号、Node、传感器或后台服务。所有计算、字模、78 张韦特牌图均随程序安装。

## 安装、升级与卸载

把 deb 传到掌机的测试系统，先用 `dpkg --print-architecture` 确认是 arm64，检查 /dev/fb0 和 /dev/input 可用。0.1.0 可以直接升级，在包所在目录执行

```sh
sudo dpkg -i ./qintian-zero_0.2.0-1_arm64.deb
```

重新载入原厂启动器列表，打开 Qintian（钦天监）。入口位于 /usr/share/APPLaunch/applications/qintian.desktop。仅在能独占屏幕时直接运行 /usr/bin/qintian。显示倒置时可试 `QINTIAN_FLIP=1 /usr/bin/qintian`。支持 LV_LINUX_FBDEV_DEVICE、APPLAUNCH_LINUX_KEYBOARD_DEVICE 和 LV_LINUX_KEYBOARD_DEVICE。

退出后以 `sudo dpkg -r qintian-zero` 卸载。卸载不删除个人藏盘。若要回退可重新安装 0.1.0 的 deb，旧程序无法查看新版记录。

## 首页与时间

使用数字键进入各项。OK 或 Enter 确认，Z/C 或方向键前后切换，退格修改，ESC 逐层返回或退出。首页 OK 看农历、四柱、旬空、当令经络。0 输入公历年月日时分 12 位，例如 202610262330。1901 至 2099 年，精确到分钟。手动模式冻结时间，R 恢复当前时刻。使用设备系统钟换算北京时间；日柱 23 时切换，历史日期按内核处理中国夏令时，未做真太阳时修正。首页山景与月轮仅作装饰。

1. **六爻**　由初到上按 6 老阴、7 少阳、8 少阴、9 老阳，OK 排盘。Z/C 看本卦、变卦和起卦信息，静卦跳过变卦。金色标动爻，退格改爻。
2. **八字**　0 单独录入出生时间，确认后 1 男、2 女。四柱依次展示十神、干支、藏干和纳音。Z/C 看前十步大运及起始公历年。
3. **梅花**　先后输入上、下卦数，各为 1 至 64，每次 OK 确认。显示本互变、上下卦、体用和动爻，OK 重新报数。
4. **奇门**　进入时锁定首页时间，时家转盘拆补，中五寄坤二。洛书九宫上南下北，宫内上行是宫号、八神和天盘干，寄干另标；下行是九星、门和地盘干。默认选值符宫。Z/C 换宫，OK 展开，或直接按宫号 1 至 9。详情含五行、暗干、寄干、地神、空马刑墓迫等标记。0 看四柱、节气、三元、局数、值符值使和时空。换时间请回首页按 0。
5. **紫微斗数**　0 输入北京时间生日，OK 后 1 男、2 女。直接选择性别会使用首页时间。十二宫自寅顺行，Z/C 换宫。1 查看本命、命身与四柱，OK 回宫图。选宫按 OK 连续翻页，查看主辅杂曜、亮度与生年四化、三方四正、大限、宫干飞化、大限四化及飞入。2 进入运限，Z/C 切换大限、流年、流月，0 可改查询时间。出生时间和查询时间都不改首页时钟。运限默认取首页时刻；紫微年界依农历，四柱另依立春。
6. **塔罗**　1 至 9 选牌阵，R 切换仅正位或含逆位，OK 洗牌。单张、时间流、现状建议结果、凯尔特十字、六芒星、双人关系、二择一、周运、十二宫均可用。按剩余牌数输入位置或 Z/C 移动，OK 取牌，再按 OK 翻开，R 看图景。继续 OK 选择下一张，全部翻完后 OK 回看全阵。回看不重新抽牌。选阵页按 0 进入 78 张图鉴，1 至 5 跳到大牌、权杖、圣杯、宝剑、星币，Z/C 浏览，R 切正逆，OK 看图景。牌图来自 Pamela Colman Smith 绘制的 1909 年韦特牌，中文牌义为原项目整理。
7. **本机藏盘**　在任意完整结果按 S 才保存，最多 24 条，重复记录不写入，满额不覆盖。首页 7 进入，Z/C 选择，OK 打开，退格后 OK 确认删除。保存在当前用户的 `~/.qintian-zero-v1.json`，文件为明文，权限 0600。记录包含必要的时间、性别、输入或完整牌阵与正逆位，不含个人姓名。紫微只保存本命输入，回看时运限按当次首页时间重新计算。未按 S 的结果在退出时丢弃。不会读网页版出生配置或历史。

## 离线预览

下载 qintian-zero.html 后用浏览器打开，点击键盘或直接按实体键。首页 ESC 重新开始。浏览器以 localStorage 单独保存，若浏览器限制本地文件存储会提示无法保存。与掌机互不同步。

## 构建与验证

基线为 lacang/PROJ-2026-002 的 4adb092。使用 Debian 13、Node 24、Python 3.12、Pillow、ziglang 0.13.0、fonts-noto-cjk、git、binutils、dpkg、qemu-user、Chromium 和 Python Playwright。首次构建需取依赖。QuickJS-NG 固定 v0.11.0，QJS 可指向已检出的版本，QEMU 可指定 qemu-aarch64 路径。

```sh
(cd liuyao-core && npm ci --replace-registry-host=always --registry=https://registry.npmjs.org)
cd zero
python -m pip install ziglang==0.13.0 Pillow playwright
bash build.sh
python replay.py
python compare.py
```

build.sh 从当前内核构建，运行 Node 状态测试并生成 deb 及 HTML。replay.py 解出成品 ARM64 程序，按固定时间和按键回放，输出逻辑画布。compare.py 断网逐像素比对。交互时用 Linux 内核或浏览器随机源洗牌，固定随机序列只用于回放。真实屏幕、启动器、输入节点、性能与退出尚待实机验证。
