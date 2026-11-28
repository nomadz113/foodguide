/**
 * V3 视觉基线：六页 × 两主题 = 12 张。
 *
 * 三条硬约束，都是这个项目踩过的坑：
 *   1. **每张落盘前先断言该页自己的锚点存在**。等等待器超时就 throw，绝不"拍一张
 *      空页面然后绿灯"—— 这个仓库最常见的事故不是崩，是量错了还报通过。
 *   2. **主题走真 UI 切**（设置页的 .theme-seg）。改 localStorage 的 app.theme
 *      镜像没用：bootstrap 之后 applyTheme 会用 Settings.theme（默认 'system'）
 *      把它顶回去，于是两张图都是同一套配色。切完再读一次 <html data-theme> 确认。
 *   3. **血压页必须先灌样本**。它的三个折叠守 recordedDays > 0，库里空着截出来
 *      只有空态，而空态和"折叠坏了"在图上长得一样，没法当基线。
 *      BpEntry.timeSource 的合法值只有 display|exif|filename|mtime|now|user，
 *      填 'manual' 会让页面崩在 reading 'slice'（source 才收 'manual'）。
 *
 * 用法：
 *   1) npx vite preview --port 4178
 *   2) node tools/shoot-v3.mjs                 # 默认 http://localhost:4178
 *      node tools/shoot-v3.mjs http://localhost:4173
 *
 * 输出：docs/screenshots/v3/<page>-<light|dark>.png（390×844，dsf 2）
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { completeOnboarding } from './lib/onboard.mjs';

const BASE = process.argv[2] || 'http://localhost:4178';
const OUT = resolve(import.meta.dirname, '../../docs/screenshots/v3');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => { try { readFileSync(p, { flag: 'r' }); return true; } catch { return false; } });
if (!EDGE) throw new Error('找不到 Edge：请确认安装路径');

/**
 * 页面清单。`anchor` 是"这一页真的渲染了"的证据，
 * `paint` 是额外要等的绘制完成信号（图表类给 SVG）。
 */
const PAGES = [
  { name: 'today', hash: '#/', anchor: '.v3-energy', label: '今日' },
  { name: 'stats', hash: '#/stats', anchor: '.v3-strip', label: '统计 · 饮食' },
  { name: 'stats-bp', hash: '#/stats?tab=bp', anchor: '.v3-strip', label: '统计 · 血压' },
  { name: 'chat', hash: '#/chat', anchor: '.v3-page-header', label: '小助手' },
  { name: 'settings', hash: '#/settings', anchor: '.fold.plain', label: '设置' },
  { name: 'profile', hash: '#/profile', anchor: '.main input[type=number]', label: '档案' },
];

const THEMES = ['dark', 'light'];

mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));

await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2', timeout: 30000 });
await wait(500);
const went = await completeOnboarding(page, { wait });
console.log(`引导：${went ? '本次走完三步' : '库里已有档案，直接进首页'}`);
await wait(600);

/* ── 灌 3 条血压样本（结构照 src/core/db/types.ts 的 BpEntry）─────────── */
const seeded = await page.evaluate(async () => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('daily-intake');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  if (!db.objectStoreNames.contains('bps')) { db.close(); return 0; }
  const ymd = (t) => {
    const d = new Date(t);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const now = Date.now();
  // 三天、三档读数：正常 / 偏高 / 偏低，让图表与分级都有东西可画
  const plan = [
    { systolic: 118, diastolic: 76, pulse: 66 },
    { systolic: 142, diastolic: 91, pulse: 74 },
    { systolic: 105, diastolic: 68, pulse: 61 },
  ];
  const rows = plan.map((v, i) => {
    const t = now - i * 86_400_000;
    return {
      id: `v3-baseline-bp-${i}`,
      measuredAt: t,
      date: ymd(t),
      ...v,
      device: null,
      source: 'manual',
      // 只能是 display|exif|filename|mtime|now|user；'manual' 会让页面崩在 slice
      timeSource: 'user',
      flags: null,
      note: null,
      aiMeta: null,
      createdAt: t,
      updatedAt: t,
      deletedAt: null,
    };
  });
  await new Promise((res, rej) => {
    const tx = db.transaction('bps', 'readwrite');
    const st = tx.objectStore('bps');
    for (const row of rows) st.put(row);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();
  return rows.length;
});
console.log(`血压样本：写入 ${seeded} 条（血压页三个折叠守 recordedDays > 0）`);
if (seeded !== 3) throw new Error(`血压样本只写入 ${seeded} 条，基线不可信`);
await page.reload({ waitUntil: 'networkidle2' });
await wait(700);

/** 用真 UI 切主题，并确认 <html data-theme> 真的变了 */
async function setTheme(mode) {
  await page.goto(`${BASE}/#/settings`, { waitUntil: 'networkidle2', timeout: 30000 });
  await page.waitForSelector('.theme-seg button', { timeout: 15000 });
  const label = mode === 'light' ? '浅色' : '深色';
  const clicked = await page.evaluate((t) => {
    const b = [...document.querySelectorAll('.theme-seg button')].find((x) => x.textContent.includes(t));
    if (!b) return false;
    b.click();
    return true;
  }, label);
  if (!clicked) throw new Error(`切主题失败：找不到「${label}」按钮`);
  await wait(450);
  const applied = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (applied !== mode) throw new Error(`主题没生效：期望 ${mode}，<html data-theme> 实际 ${applied}`);
}

const shots = [];

for (const theme of THEMES) {
  await setTheme(theme);
  for (const p of PAGES) {
    await page.goto(`${BASE}/${p.hash}`, { waitUntil: 'networkidle2', timeout: 30000 });
    try {
      await page.waitForSelector(p.anchor, { timeout: 15000 });
    } catch {
      throw new Error(`${p.label}（${p.hash}）锚点 ${p.anchor} 15s 未出现 —— 页面没渲染，拒绝出图`);
    }
    await wait(450);

    // 主题串味的兜底：切主题后如果 Settings.theme 被别的流程改了，这里会立刻暴露
    const applied = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    if (applied !== theme) throw new Error(`${p.label} 落盘前主题串了：期望 ${theme}，实际 ${applied}`);

    // 血压页额外核对折叠数：样本灌了 3 条，三个 plain 折叠必须都在
    if (p.name === 'stats-bp') {
      const folds = await page.evaluate(() => document.querySelectorAll('.fold.plain').length);
      if (folds < 3) throw new Error(`血压页只有 ${folds} 个 plain 折叠（期望 ≥3）—— 样本没生效，别拍`);
    }

    const file = resolve(OUT, `${p.name}-${theme}.png`);
    await page.screenshot({ path: file });
    shots.push({ file, bytes: statSync(file).size, label: p.label, theme });
  }
  console.log(`已出图：${theme} × ${PAGES.length} 页`);
}

await browser.close();

const realErrors = errors.filter((e) => !/favicon|manifest|service|sw\.js/i.test(e));
console.log('\n落盘：');
for (const s of shots) {
  console.log(`  ${String(s.bytes).padStart(7)} B  ${s.file.replace(/.*docs[\\/]/, 'docs/')}`);
}
const total = shots.reduce((a, s) => a + s.bytes, 0);
console.log(`\n共 ${shots.length} 张，合计 ${total} B`);

if (realErrors.length) {
  console.log(`\n运行期异常 ${realErrors.length} 条（基线不成立）：`);
  for (const e of realErrors.slice(0, 5)) console.log('  ' + e);
  process.exit(1);
}
if (shots.length !== PAGES.length * THEMES.length) {
  console.log(`\nFAIL：期望 ${PAGES.length * THEMES.length} 张，实际 ${shots.length} 张`);
  process.exit(1);
}
console.log('PASS：12 张基线全部落盘，锚点与主题均已逐张核对');
