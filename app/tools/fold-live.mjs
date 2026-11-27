/**
 * 真实页面复验：把「折叠头行 ≥48」从样式表推到真路由上。
 *
 * 上一轮 QA 的缺口是「只在样式表里验，没在页面上量」。样式表能通过、
 * 页面仍旧 44px 完全可能 —— 页面里可能混进别的类、别的覆盖。
 *
 * 两条判据，缺一不可：
 *   1. 每条路由先断言「自己的锚点元素在」（不能拿 .fold 当锚点 ——
 *      档案页本来就没有折叠，用 .fold 当门会把正常页面判成渲染失败）；
 *   2. 路由上实际出现的 V3 折叠，逐个量实高，全部 ≥48。
 *   两条路由的折叠是条件渲染的（血压页守 recordedDays>0），所以先灌两条
 *   真实结构的血压记录再量，而不是「没量到就跳过」。
 *
 * 用法：node tools/fold-live.mjs [baseUrl]
 */
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
import { completeOnboarding } from './lib/onboard.mjs';

const BASE = process.argv[2] || 'http://localhost:4178';
const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => { try { readFileSync(p, { flag: 'r' }); return true; } catch { return false; } });

const TAP = 48;

/** [hash, 标签, 锚点选择器（证明这一页真的渲染了）, 期望最少 V3 折叠数] */
const ROUTES = [
  ['#/', '今日', '.v3-energy', 4],
  ['#/stats', '统计 · 饮食', '.v3-strip', 3],
  ['#/stats?tab=bp', '统计 · 血压', '.bp-chart, .v3-strip', 3],
  ['#/settings', '设置', '.fold.plain', 1],
  ['#/profile', '档案', '.main input[type=number]', 0],
];

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3 });

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
const wentThrough = await completeOnboarding(page);
console.log(`\n引导：${wentThrough ? '本次走完三步' : '库里已有档案，直接进首页'}`);

// 血压页的折叠守 recordedDays>0：灌两条真实结构的记录，否则那一页永远量不到
const seeded = await page.evaluate(async () => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('daily-intake');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  if (!db.objectStoreNames.contains('bps')) return 0;
  const ymd = (t) => {
    const d = new Date(t);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const now = Date.now();
  const rows = [0, 1, 2].map((i) => {
    const t = now - i * 86400000;
    return {
      id: `probe-bp-${i}`, measuredAt: t, date: ymd(t),
      systolic: 122 + i, diastolic: 78 + i, pulse: 68,
      device: null, source: 'manual', timeSource: 'user',
      flags: null, note: null, aiMeta: null,
      createdAt: t, updatedAt: t, deletedAt: null,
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
console.log(`血压样本：写入 ${seeded} 条（让血压页的 3 个 plain 折叠真的渲染出来）\n`);
if (seeded > 0) await page.reload({ waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 800));

let bad = 0;
const rows = [];

for (const [hash, label, anchor, wantAtLeast] of ROUTES) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await new Promise((r) => setTimeout(r, 900));

  const anchorOk = await page.evaluate((s) => Boolean(document.querySelector(s)), anchor);
  if (!anchorOk) {
    bad++;
    console.log(`✗ ${label}：锚点 ${anchor} 不存在 —— 页面压根没渲染，不能算通过`);
    continue;
  }

  const found = await page.evaluate(() => {
    const out = [];
    for (const sec of document.querySelectorAll('.fold')) {
      const btn = sec.querySelector(':scope > button');
      if (!btn) continue;
      const cs = getComputedStyle(btn);
      out.push({
        summary: (btn.querySelector('.v3-fold-summary') || btn).textContent.trim().slice(0, 16),
        isV3: sec.classList.contains('v3-fold'),
        plain: sec.classList.contains('plain'),
        h: +btn.getBoundingClientRect().height.toFixed(2),
        minH: cs.minHeight,
      });
    }
    return out.filter((f) => f.h > 0);
  });

  const v3 = found.filter((f) => f.isV3);
  if (v3.length < wantAtLeast) {
    bad++;
    console.log(`✗ ${label}：期望至少 ${wantAtLeast} 个 V3 折叠，实际 ${v3.length} 个（折叠总数 ${found.length}）`);
  }
  for (const f of v3) {
    if (f.h < TAP - 0.01) {
      bad++;
      console.log(`✗ ${label} · 「${f.summary}」${f.h}px < ${TAP}px（min-height=${f.minH}, plain=${f.plain}）`);
    }
  }
  rows.push({
    label, all: found.length, v3: v3.length, plain: v3.filter((f) => f.plain).length,
    min: v3.length ? Math.min(...v3.map((f) => f.h)) : null,
  });
}

await browser.close();

console.log('\n路由'.padEnd(13) + '折叠数'.padStart(8) + 'V3'.padStart(6) + 'plain'.padStart(7) + '最小高'.padStart(9));
console.log('-'.repeat(45));
for (const r of rows) {
  console.log(`${r.label.padEnd(13)}${String(r.all).padStart(8)}${String(r.v3).padStart(6)}${String(r.plain).padStart(7)}${String(r.min ?? '—').padStart(9)}`);
}

if (errors.length) {
  console.log(`\n控制台异常 ${errors.length} 条：`);
  for (const e of errors.slice(0, 5)) console.log('  ' + e);
  bad += errors.length;
}

const total = rows.reduce((a, r) => a + r.v3, 0);
console.log('');
console.log(bad === 0 ? `PASS：${total} 个 V3 折叠头行在真路由上全部 ≥ ${TAP}px（含 plain）` : `FAIL：${bad} 项`);
process.exit(bad === 0 ? 0 : 1);
