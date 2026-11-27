import type { ComponentType } from 'react';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { mealsOfDay, softDeleteMeal, latestBp, bpsInRange } from '../core/db/repo';
import {
  BP_LABEL, EVENING, HOME_BP_DAYS, MORNING, bpWindow, classify, summariseBp, toneOf,
  type BpReading,
} from '../core/bp/engine';
import { SLOT_LABELS, slotTotals, sumMeals } from '../core/meal/build';
import { localAdvice } from '../core/advice/local';
import { formatClock, formatDayLabel } from '../core/date';
import type { Meal, MealSlot } from '../core/db/types';
import type { NutrientKey } from '../core/nutrition/types';
import { useAppData } from '../store/AppData';
import { MacroRows } from '../ui/MacroRows';
import { MicroGrid, microSummary } from '../ui/MicroGrid';
import { AdviceCard } from '../ui/AdviceCard';
import { TONE_VAR } from '../ui/bpTone';
import { IconBreakfast, IconChevron, IconDinner, IconLunch, IconPencil, IconSnack } from '../ui/icons';
import { PageHeader } from '../ui/v3/PageHeader';
import { SectionLabel } from '../ui/v3/SectionLabel';
import { SlotRow } from '../ui/v3/SlotRow';
import { ActionBanner } from '../ui/v3/ActionBanner';
import { StateBlock } from '../ui/v3/StateBlock';
import { FoldSection } from '../ui/v3/FoldSection';
import { DataRow } from '../ui/v3/DataRow';

/**
 * 餐次图标。原来这里是 ☀ ◐ ☾ ✚ —— 其中 ◐ 同时是 TabBar 的「小助手」，
 * 一个符号两种含义，而且四个符号都不在同一个视觉体系里（一个实心日、一个半圆、一个月牙、一个医疗十字）。
 */
const SLOT_ICON: Record<MealSlot, ComponentType<{ size?: number }>> = {
  breakfast: IconBreakfast,
  lunch: IconLunch,
  dinner: IconDinner,
  snack: IconSnack,
};

/** 首屏四餐次固定顺序：早餐 → 午餐 → 晚餐 → 加餐 */
const SLOT_ORDER: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** 带符号的整数：差值必须能看出方向，只写绝对值会被读反 */
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

/** 今日记录默认展开的条数，其余折起 */
const RECENT_MEALS = 3;

/**
 * 取「最近更新」的 N 条，再按用餐时间正序交回去。
 *
 * **选入按 createdAt，展示按 eatenAt**，两个顺序不能互换：
 * 若按 eatenAt 取尾部，补录一顿早饭（eatenAt 最早、createdAt 最新）会被判成
 * 「最旧」而立刻藏进折叠里 —— 用户刚记完却看不见它。
 * 也不按 createdAt 倒序展示：一天的记录读起来应该是从早到晚，不是倒叙。
 */
function recentMeals(meals: Meal[], n: number): Meal[] {
  if (meals.length <= n) return meals;
  return [...meals]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, n)
    .sort((a, b) => a.eatenAt - b.eatenAt);
}

function BpPair({ r }: { r: BpReading | null }) {
  if (!r) return <b style={{ fontSize: 15, color: 'var(--mute)' }}>—</b>;
  return <b style={{ fontSize: 15 }}>{r.systolic}/{r.diastolic}</b>;
}

export function TodayPage() {
  const { profile, goal, today } = useAppData();
  const nav = useNavigate();
  /** 今日记录：默认只看最近更新的 3 条，更早的折起 */
  const [moreOpen, setMoreOpen] = useState(false);

  const meals = useLiveQuery(() => mealsOfDay(today), [today]);
  // 两条血压数据合在**同一次查询**里取回 —— 拆成两个 useLiveQuery 会让这一页多一次
  // 「先到一半」的渲染：血压卡先画出「还没有血压记录」，紧接着被真实数据替换，闪一下。
  // 一次查询就是一个状态，没有中间态。
  const bpWin = bpWindow(today, HOME_BP_DAYS);
  const bpData = useLiveQuery(async () => {
    const [latest, recent] = await Promise.all([
      latestBp(),
      bpsInRange(bpWin.from, bpWin.to),
    ]);
    return { latest, recent };
  }, [today]);

  // 加载态也保留 .hdr h1 与 .card 契约，且高度与落地后一致 —— 不再有一行裸「读取中…」
  // 把整页顶下去再跳回来。
  if (!meals || !bpData) {
    return (
      <>
        <PageHeader title={formatDayLabel(today)} meta="正在读取本机记录" />
        <div className="main">
          <div className="card">
            <StateBlock kind="loading" />
          </div>
        </div>
      </>
    );
  }

  const bp = bpData.latest;
  const bpSum = summariseBp(bpData.recent);

  const sum = sumMeals(meals);
  const t = sum.totals;
  const kcal = typeof t.kcal === 'number' ? t.kcal : 0;
  const protein = typeof t.protein === 'number' ? t.protein : 0;
  const fiber = typeof t.fiber === 'number' ? t.fiber : 0;

  const microTargets: Partial<Record<NutrientKey, number | null>> = {
    ...goal.micro,
    fiber: goal.fiberG,
  };
  const micro = microSummary(t, sum.coverage, microTargets);

  const advice = localAdvice({ kcal, protein, fiber, mealCount: sum.mealCount, goal });
  const slots = slotTotals(meals);
  const planLine = SLOT_ORDER
    .filter((s) => slots[s] > 0)
    .map((s) => `${SLOT_LABELS[s]} ${Math.round(slots[s])}`)
    .join(' · ');

  /** 晨 − 晚。只在两侧样本都够时给，否则这个差值本身就是噪声 */
  const bpDelta = bpSum.windowComparable && bpSum.morningMean && bpSum.eveningMean
    ? {
      systolic: bpSum.morningMean.systolic - bpSum.eveningMean.systolic,
      diastolic: bpSum.morningMean.diastolic - bpSum.eveningMean.diastolic,
    }
    : null;

  /** 折叠时只交最近更新的 3 条；展开就是全部（顺序仍是当天的先后） */
  const shown = moreOpen ? meals : recentMeals(meals, RECENT_MEALS);
  const hasMore = meals.length > RECENT_MEALS;

  /** 能量状态：唯一的主数值、唯一的 --fs-num-xl。超出与剩余只差一个绝对值和一个词 */
  const over = kcal > goal.kcal;
  const energyNum = Math.abs(Math.round(goal.kcal - kcal));
  const energyPct = goal.kcal > 0 ? Math.min(kcal / goal.kcal, 1) * 100 : 0;
  const bannerTone: 'default' | 'warn' | 'ok' = advice.tone === 'good'
    ? 'ok'
    : advice.tone === 'empty' ? 'default' : 'warn';

  /** 四餐次：有记录才给 kcal；没记录一律 null → SlotRow 渲染「— / 未记录」，不落成 0 */
  const slotRows = SLOT_ORDER.map((s) => {
    const inSlot = meals.filter((m) => m.slot === s);
    const recorded = inSlot.length > 0;
    const names = inSlot.flatMap((m) => m.items.map((i) => i.name)).slice(0, 2).join(' · ');
    return {
      slot: s,
      label: SLOT_LABELS[s],
      kcal: recorded ? Math.round(slots[s]) : null,
      itemCount: recorded ? inSlot.reduce((n, m) => n + m.items.length, 0) : undefined,
      detail: recorded ? (names || '已记录') : '未记录',
    };
  });

  const goalLabel = profile.goalType === 'lose' ? '减脂'
    : profile.goalType === 'gain' ? '增肌'
      : profile.goalType === 'maintain' ? '维持' : '健康改善';

  async function remove(id: string, kcalOf: number) {
    if (!window.confirm(`删除这条记录（${Math.round(kcalOf)} kcal）？`)) return;
    await softDeleteMeal(id);
  }

  return (
    <>
      <PageHeader
        title={formatDayLabel(today)}
        meta={`${goalLabel} · ${sum.mealCount > 0 ? `${sum.mealCount} 餐 · ${sum.itemCount} 项` : '尚未记录'}`}
        action={<span className="pill">数据只存本机</span>}
      />

      <div className="main">
        {/* ① 紧凑能量状态：首屏唯一的大数字，热量差额标签只在此处给出 */}
        <section className="card v3-energy" data-v3-section="energy" data-tone={over ? 'bad' : 'ok'}>
          <div className="v3-energy-top">
            <span className="v3-label">{over ? '已超出' : '剩余热量'}</span>
            <strong className="v3-energy-num" data-testid="remaining-kcal">{energyNum}</strong>
            <span className="v3-label">kcal</span>
          </div>
          <div className="v3-energy-track">
            <span className="v3-energy-fill" style={{ width: `${energyPct}%` }} />
          </div>
          <div className="v3-energy-meta">
            <span className="v3-label">已摄入 {Math.round(kcal)} · 目标 {Math.round(goal.kcal)}</span>
          </div>
        </section>

        {/* ② 宏量三条：保留一张可见 .card，只压紧留白，不碰 MacroRows 的计算 */}
        <section data-v3-section="macro">
          <SectionLabel label="宏量营养素" hint="蛋白 · 脂肪 · 碳水" className="compact" />
          <div className="card v3-macro-card">
            <MacroRows totals={t} targets={{ protein: goal.proteinG, fat: goal.fatG, carbs: goal.carbsG }} />
          </div>
        </section>

        {/* ③ 四餐次：+ 直接把 meal slot 预置进拍照页；未记录绝不显示 0 */}
        <section data-v3-section="slots">
          <SectionLabel label="四餐次记录" hint="点 + 预置餐次" className="compact" />
          {slotRows.map((row) => (
            <SlotRow
              key={row.slot}
              slot={row.slot}
              label={row.label}
              kcal={row.kcal}
              itemCount={row.itemCount}
              detail={row.detail}
              onAdd={() => nav(`/capture?slot=${row.slot}`)}
            />
          ))}
        </section>

        {/* ④ 一条行动条。basis 只报依据、不报热量差额；text 只用 advice.body，
            因为本地规则的 headline 里会写出差额文案。不调用 AI。 */}
        <section data-v3-section="action">
          <ActionBanner
            basis={`依据 ${sum.mealCount} 餐 ${sum.itemCount} 项 · 蛋白 ${Math.round(protein)}/${Math.round(goal.proteinG)} g`}
            text={advice.body}
            cta={{ label: '记一餐', onClick: () => nav('/capture') }}
            tone={bannerTone}
            className="v3-action-compact"
          />
        </section>

        {/* ── FOLD 之下：明细与操作全部下沉，默认收起；children 常挂载，不懒加载 ── */}

        <FoldSection summary={`微量营养素 · 达标 ${micro.hit} / 有数据 ${micro.known}`} defaultOpen={false}>
          <MicroGrid totals={t} coverage={sum.coverage} targets={microTargets} />
        </FoldSection>

        {/* 两条紧凑读数：血压最新值带日期（可能不是今天）；体重明确写「档案」，不冒充实测 */}
        <DataRow
          label={bp ? `最近血压 · ${formatDayLabel(bp.date, today)}` : '最近血压'}
          value={bp ? `${bp.systolic}/${bp.diastolic}` : '—'}
          unit={bp ? 'mmHg' : undefined}
          tone={bp ? 'default' : 'unknown'}
          action={<button type="button" onClick={() => nav('/bp/capture')}>记一次</button>}
        />
        <DataRow
          label="档案体重"
          value={profile.weightKg}
          unit="kg"
          action={<button type="button" onClick={() => nav('/stats?tab=bp')}>查看趋势 ›</button>}
        />

        <FoldSection summary="详细建议与 TOP 来源" defaultOpen={false}>
          <AdviceCard
            local={advice}
            totals={t}
            coverage={sum.coverage}
            meals={meals}
            profile={profile}
            goal={goal}
            planLine={planLine}
          />
        </FoldSection>

        <FoldSection summary={`今日记录 · ${meals.length} 餐 ${sum.itemCount} 项`} defaultOpen={false}>
          {meals.length === 0 ? (
            <StateBlock
              kind="empty"
              message="还没有记录。点中间的相机拍一张，或者跟小助手说一句。"
              cta={{ label: '拍照记一餐', onClick: () => nav('/capture') }}
            />
          ) : (
            <>
              {shown.map((m) => {
                const k = typeof m.totals.kcal === 'number' ? m.totals.kcal : 0;
                const names = m.items.map((i) => i.name).join(' · ');
                const SlotIcon = SLOT_ICON[m.slot];
                return (
                  <div className="meal" key={m.id}>
                    <div className="thumb" style={{ color: 'var(--green)' }}>
                      {SlotIcon ? <SlotIcon size={18} /> : '·'}
                    </div>
                    <div className="info">
                      <div className="n">{names || '未命名'}</div>
                      <div className="d">
                        {formatClock(m.eatenAt)} · {SLOT_LABELS[m.slot]} · {m.items.length} 项
                      </div>
                    </div>
                    <div className="kcal">
                      <b>{Math.round(k)}</b>
                      <span>kcal</span>
                    </div>
                    <button
                      className="edit"
                      aria-label="编辑"
                      title="编辑这一餐"
                      onClick={() => nav(`/meal/${m.id}`)}
                    >
                      <IconPencil size={14} />
                    </button>
                    <button className="del" aria-label="删除" onClick={() => void remove(m.id, k)}>×</button>
                  </div>
                );
              })}

              {/* 超过 3 条才出现。展开后按钮变成「收起」而不是消失 */}
              {hasMore && (
                <button
                  className={`more-btn ${moreOpen ? 'open' : ''}`}
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-expanded={moreOpen}
                >
                  {moreOpen ? `收起，只看最近 ${RECENT_MEALS} 条` : `展开更早的 ${meals.length - RECENT_MEALS} 条`}
                  <span className="chev"><IconChevron size={16} /></span>
                </button>
              )}
            </>
          )}
        </FoldSection>

        {/* 「记一餐 · 搜索食物」在折叠体外面：折叠只收内容，不收操作 */}
        <button className="btn-ghost-wide v3-add-meal" onClick={() => nav('/add')}>
          记一餐 · 搜索食物
        </button>

        <FoldSection summary="血压详情与近 14 天晨晚峰" defaultOpen={false}>
          {/* 血压卡显示的是最新一次、**可能不是今天的** —— 昨天晚上量的，在今天早上
              依然是"最近那次"，所以日期必须紧跟在数值旁，别被读成今天的值。 */}
          <div className="card">
            <div className="bphd">
              <span className="k">血压</span>
              {bp ? (
                <span style={{ color: TONE_VAR[toneOf(bp)] }}>
                  <b>{bp.systolic}/{bp.diastolic}</b>
                  <em>{BP_LABEL[classify(bp)]}</em>
                </span>
              ) : (
                <span className="none">还没有记录</span>
              )}
            </div>

            {bp ? (
              <div className="bpmeta">
                {formatDayLabel(bp.date, today)} {formatClock(bp.measuredAt)} · mmHg
              </div>
            ) : null}

            {/* 晨峰 / 晚峰：只看最近 14 天。零记录时整行不渲染。
                只说差值，不说「晨峰偏高」：本项目不做诊断，两侧各 3 次的差值
                本来就可能只是那几天睡得不一样。 */}
            {bpSum.recordedDays > 0 && (
              <div className="bpline">
                <span className="k">近 {HOME_BP_DAYS} 天</span>
                <span>
                  晨 {MORNING[0]}–{MORNING[1]}点 <BpPair r={bpSum.morningMean} />
                  <i>{bpSum.morningCount} 次</i>
                </span>
                <span>
                  晚 {EVENING[0]}–{EVENING[1]}点 <BpPair r={bpSum.eveningMean} />
                  <i>{bpSum.eveningCount} 次</i>
                </span>
                {bpDelta ? (
                  <span className="d">
                    晨−晚 {signed(bpDelta.systolic)}/{signed(bpDelta.diastolic)}
                  </span>
                ) : null}
              </div>
            )}

            <div className="bpact">
              <button onClick={() => nav('/bp/capture')}>{bp ? '再记一次' : '记一次'}</button>
              <button onClick={() => nav('/stats?tab=bp')}>查看趋势 ›</button>
            </div>
          </div>
        </FoldSection>

        <div className="hint">
          份量靠估算，误差客观存在。记录的价值在于趋势，不在单餐精确到克。
        </div>
      </div>
    </>
  );
}
