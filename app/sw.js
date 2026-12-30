// 钦天监 PWA 离线缓存（单用户本地工具）
// 策略：应用代码（HTML/JS/CSS/manifest/sw 自身）网络优先——一上线立刻拿到新版；
//       图片/牌图等静态资源缓存优先（首次访问那页时才缓存）；离线一律回退缓存。
//
// ============================ r4 改动（audit3/r5_perf.md P0-2）============================
// 旧版把 251 条资源（含 159 张牌图/图标共 33.86MB）全塞进 install 预缓存：
// 首访要下 39.63MB，Fast 3G 安装实测 261 秒，用户会以为装机失败。
// 现在预缓存只留「核心壳」：HTML + 核心 js（首屏静态 import 闭包，含 qintian.js 首屏依赖
// todaycard.js / rhythmview.js / tianxiangcalendar.js）+ 必需 css + 图标，
// 共约 3.3MB；牌图/月球贴图等大件改走 fetch 的 cacheFirst（访问到才缓存，离线仍可用
// ——前提是那个页面此前打开过一次）。
// 旧版本的图片缓存会在 activate 时随整库删除，不会在磁盘上堆到几十 MB。
const CACHE = 'qintian-v138';

/** 核心壳：能画出首页 + 起一卦 + 打开案例库 + 天象条所必需的文件 */
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css?v=138',
  './css/place.css?v=138',
  './css/planet-hour.css?v=138',
  './js/boot.js?v=138',
  './js/main.js?v=138',
  './js/errors.js?v=138',
  './js/state.js?v=138',
  './js/qintian.js?v=138',
  // qintian.js 的静态首屏依赖（缺任一首屏模块图都会断）
  './js/todaycard.js?v=138',
  './js/rhythmview.js?v=138',
  './js/tianxiangcalendar.js?v=138',
  './js/zischool.js?v=138',
  './js/panview.js?v=138',
  './js/interact.js?v=138',
  './js/cast.js?v=138',
  './js/trng.js?v=138',
  './js/sharecode.js?v=138',
  './js/force-refresh.js?v=138',
  './js/tipview.js?v=138',
  './js/cases.js?v=138',
  './js/askview.js?v=138',
  './js/placeui.js?v=138',
  './js/geo.js?v=138',
  './js/citydata.js?v=138',
  './js/ritual.js?v=138',
  './js/homecards.js?v=138',
  './js/classical.js?v=138',
  './js/reading.js?v=138',
  './js/jingzhuanview.js?v=138',
  './js/readingview.js?v=138',
  './js/najiaview.js?v=138',
  './js/skyview.js?v=138',
  './js/zodiac.js?v=138',
  './js/solartime.js?v=138',
  './js/timebasis.js?v=138', // 时间口径文案（cast.js 静态依赖，首屏必用，必须预缓存）
  './js/glossary.js?v=138',
  './js/meaning.js?v=138',
  './js/verdict.js?v=138',
  './js/astromodes.js?v=138',
  // 起卦与六爻装配的引擎（cast.js 静态依赖，首屏必用）
  './vendor/liuyao-core.js?v=138',
  // 多盘和参：审计修复后的静态依赖闭包，首次访问也能离线打开。
  './js/daliurenview.js?v=138',
  './js/geomancyview.js?v=138',
  './js/hecan/consensus.js?v=138',
  './js/hecan/history.js?v=138',
  './js/hecan/instrument.js?v=138',
  './js/hecan/natal.js?v=138',
  './js/hecan/omen.js?v=138',
  './js/hecan/pack.js?v=138',
  './js/hecan/trng.js?v=138',
  './js/hecan/view.js?v=138',
  './js/tarotval_rws.js?v=138',
  './js/tibetdata_dice.js?v=138',
  './js/verdicts.js?v=138',
  './js/xiaoliurenview.js?v=138',
  // 首页 idle 预热的两张盘：入口也要进当前缓存；静态依赖已在核心壳。
  './js/ziweiview.js?v=138',
  './js/astroview.js?v=138',
  './css/hecan.css?v=138',
  './icons/icon-192.png',
  './icons/icon-512.png',
  // 下面这些是**视图模块**与牌图，删掉了预缓存，改由运行时 cacheFirst 缓存：
  // js/tarotview.js、js/ziweiview.js、js/astroview.js、js/globe.js、js/mansionview.js…
  // vendor/three/three.module.js、assets/cards*/*.jpg、assets/moon-tex.jpg
  // 想离线用某个视图，联网打开它一次即可（之后 even 断网也能开）。
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // 逐条 add 而不是 addAll：某一个文件 404 不该让整个安装失败（否则离线能力全丢）。
      // 但失败项必须留下 console.warn，绝不静默吞掉——缺项只有在离线时才暴露就太晚了。
      .then((c) => Promise.all(ASSETS.map((u) => c.add(u).catch((err) => {
        console.warn('[sw] 预缓存失败：', u, err);
        return null;
      }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    // 旧版（v133 及更早）缓存里存着 39MB 的牌图，整库删掉，避免磁盘堆积
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 应用代码网络优先：在线始终取最新，并顺手更新缓存；离线才用缓存
function networkFirst(e) {
  // 绕过 HTTP 缓存直连源站：托管侧不发 Cache-Control，避免微信/浏览器 WebView 死缓存旧 JS
  const req = new Request(e.request, { cache: 'no-cache' });
  return fetch(req)
    .then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    })
    .catch(() => caches.open(CACHE).then(c => c.match(e.request)).then((hit) => {
      if (hit) return hit;
      // 只有导航请求才能回退到 index.html（单页应用的路由入口）；
      // JS/CSS 等非导航请求缓存未命中时返回网络错误，绝不能把 HTML 冒充脚本/样式。
      if (e.request.mode === 'navigate') return caches.open(CACHE).then(c => c.match('./index.html')).then((page) => page || Response.error());
      return Response.error();
    }));
}

// 静态资源缓存优先（牌图、贴图、three.js 等：第一次用到才落盘）
function cacheFirst(e) {
  return caches.open(CACHE).then(c => c.match(e.request)).then((hit) =>
    hit ||
    fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    })
  );
}

// Read-only reply from the currently controlling worker; no app or user data.
self.addEventListener('message', (e) => {
  if (e.data === 'QINTIAN_SW_VERSION' && e.ports?.[0]) e.ports[0].postMessage(CACHE);
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  const isAppCode =
    e.request.mode === 'navigate' ||
    path.endsWith('.html') ||
    path.endsWith('.js') ||
    path.endsWith('.css') ||
    path.endsWith('.webmanifest') ||
    path.endsWith('sw.js?v=138') ||
    path === '/' || path.endsWith('/');
  e.respondWith(isAppCode ? networkFirst(e) : cacheFirst(e));
});
