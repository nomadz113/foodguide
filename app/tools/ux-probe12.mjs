/**
 * 折叠区头行的命中高度 —— 判据是「点击区 ≥ --tap-target(48px)」，不是「看着够大」。
 *
 * 这个门禁的存在原因：Phase 1 给 `.v3-fold > .v3-fold-trigger` 写了 48px，但 Phase 3
 * 在统计页用了 `FoldSection className="plain"`，而既有 `.fold.plain > button`
 * （0,2,1）比它（0,2,0）更具体，于是 5 个统计页折叠 + 3 个血压折叠 + 1 个设置页
 * 「诊断与版本」全部退回 44px，连续一轮 QA 都没发现 —— 因为没人量过。
 * 这类缺陷的共同特征：不报错、不白屏、看着正常，只是手指按不准。
 *
 * 代码里实际只有三种 .fold 形态，逐个量：
 *   1. `.fold` + `> button`              —— CapturePage 的旧式折叠（无 v3- 类）
 *   2. `.fold.v3-fold` + `.v3-fold-trigger`        —— FoldSection 默认（今日页、食谱卡）
 *   3. `.fold.v3-fold.plain` + `.v3-fold-trigger`  —— FoldSection 传 plain（统计页、设置页）
 *
 * 量的是 `getBoundingClientRect().height`（真实渲染盒），不是 computed min-height，
 * 因为 padding/line-height 都可能把它撑大或压回，只有实盒才是手指能碰到的东西。
 *
 * 判据（失败 exit 1）：
 *   · V3 折叠（形态 2、3）实高 ≥ --tap-target(48px)，且跟随该变量变化；
 *   · 旧式折叠（形态 1）实高 ≥ --tap-min(44px)，且跟随该变量变化 ——
 *     这是它自己的既有契约，只做「不许回归」的看守，不擅自拔高；
 *   · 旧式 44px 低于 48dp，作为已知分歧在输出末尾显式提示，不静默通过。
 *
 * 用法：node tools/ux-probe12.mjs
 */
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const APP = resolve(import.meta.dirname, '..');
const css = readFileSync(resolve(APP, 'src/index.css'), 'utf8');

const EDGE = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => { try { readFileSync(p, { flag: 'r' }); return true; } catch { return false; } });

const TAP = 48;

/** 三种形态的标记结构，尽量贴近产品里真实的 DOM（含 svg chevron） */
const CHEV = `<svg class="v3-fold-chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
  <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const BODY = `
<div class="app"><div class="main">
  <section class="fold" id="f1">
    <button id="b1"><span>今天吃了什么</span><span class="chev"></span></button>
    <div class="body"><div class="krow"><span>a</span><span>1</span></div></div>
  </section>
  <section class="fold v3-fold" id="f2">
    <button class="v3-fold-trigger" id="b2" aria-expanded="false">
      <span class="v3-fold-summary">微量营养素 · 达标 5 / 有数据 12</span>${CHEV}
    </button>
    <div class="body v3-fold-body"><div class="krow"><span>a</span><span>1</span></div></div>
  </section>
  <section class="fold v3-fold plain" id="f3">
    <button class="v3-fold-trigger" id="b3" aria-expanded="false">
      <span class="v3-fold-summary">诊断与版本</span>${CHEV}
    </button>
    <div class="body v3-fold-body"><div class="krow"><span>a</span><span>1</span></div></div>
  </section>
</div></div>`;

/** [id, 选择器, 中文标签, 命中下限, 驱动的变量, 变量值] */
const FORMS = [
  ['b1', '.fold > button', '拍照页旧式折叠', 44, '--tap-min', 44],
  ['b2', '.fold.v3-fold > .v3-fold-trigger', '今日页 / 食谱卡', 48, '--tap-target', 48],
  ['b3', '.fold.v3-fold.plain > .v3-fold-trigger', '统计页 / 设置页', 48, '--tap-target', 48],
];

const measure = async (page) =>
  page.evaluate((forms) => {
    const out = {};
    for (const [id] of forms) {
      const b = document.getElementById(id);
      const cs = getComputedStyle(b);
      // padding 上下 + lineHeight 也会影响实高，这里一并记录便于失败时定位
      out[id] = {
        height: +b.getBoundingClientRect().height.toFixed(2),
        minHeight: cs.minHeight,
        padding: `${cs.paddingTop} / ${cs.paddingBottom}`,
        fontSize: cs.fontSize,
      };
    }
    return out;
  }, FORMS);

const open = async (width) => {
  const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width, height: 844, deviceScaleFactor: 3 });
  await page.setContent(
    `<!doctype html><meta charset=utf-8><style>${css}</style>
     <style>body{margin:0;background:var(--bg)}</style>${BODY}`,
    { waitUntil: 'load' },
  );
  return { browser, page };
};

const px = (s) => Number.parseFloat(s);

let bad = 0;
const fail = (msg) => { bad++; console.log(`✗ ${msg}`); };

console.log('\n折叠头行命中区：三种 .fold 形态 × 320/360/390 三档\n');
const HEAD = `${'形态'.padEnd(38)}${'320'.padStart(8)}${'360'.padStart(8)}${'390'.padStart(8)}`;
console.log(HEAD);
console.log('-'.repeat(HEAD.length + 4));

/** 收集三档结果，先全部跑完再统一断言，避免中途 exit 掩盖其它失败 */
const table = new Map(FORMS.map(([, , label]) => [label, []]));

for (const width of [320, 360, 390]) {
  const { browser, page } = await open(width);
  const r = await measure(page);
  for (const [id, sel, label, floor] of FORMS) {
    table.get(label).push(r[id]);
    if (r[id].height < floor - 0.01) {
      fail(`${width}px · ${sel} 实高 ${r[id].height}px < ${floor}px（min-height=${r[id].minHeight}, padding=${r[id].padding}, font=${r[id].fontSize}）`);
    }
  }
  await browser.close();
}

for (const [label, rows] of table) {
  const cells = rows.map((x) => `${x.height}`.padStart(8)).join('');
  console.log(`${label.padEnd(38)}${cells}`);
}
console.log('');

// 反证：各自的下限变量改了，对应的行要跟着变 —— 否则说明某个硬编码像素赢了
{
  const { browser, page } = await open(390);
  const before = await measure(page);
  await page.evaluate(() => {
    const s = document.createElement('style');
    s.textContent = ':root{--tap-target:56px;--tap-min:52px}';
    document.head.appendChild(s);
  });
  const after = await measure(page);
  await browser.close();
  for (const [id, , label, , varName, base] of FORMS) {
    const want = base === 48 ? 56 : 52;
    if (Math.abs(after[id].height - want) > 0.01) {
      fail(`${label} 不跟 ${varName} 走：改成 ${want}px 后实高 ${after[id].height}px（原 ${before[id].height}px），说明有硬编码像素或更高特异性的规则`);
    }
  }
  console.log(`变量反证：--tap-target→56 / --tap-min→52 后 ${FORMS.map(([id]) => after[id].height).join(' / ')} px`);
}

console.log('');
if (bad === 0) {
  console.log(`PASS：V3 折叠 48px、旧式折叠 44px，两套契约在 320/360/390 三档各自成立且不互相覆盖`);
} else {
  console.log(`FAIL：${bad} 项不满足命中区契约`);
}

// 已知分歧：显式说出来，别静默通过 —— 这是「绿色但量错」的反面
{
  const legacy = table.get('拍照页旧式折叠')[0].height;
  if (legacy < TAP) {
    console.log(`\n注：旧式 .fold > button 为 ${legacy}px（--tap-min），低于 Android 48dp 建议值。`);
    console.log('    该折叠在 CapturePage 的份量拆解确认卡内，Phase 2 明确冻结此卡，故本轮未动。');
    console.log('    若要收口，应单独立项：改 --tap-min 会波及全站所有 44px 按钮，不能顺手改。');
  }
}

process.exit(bad === 0 ? 0 : 1);
