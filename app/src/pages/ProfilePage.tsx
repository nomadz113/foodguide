import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ActivityLevel, ExerciseType, Profile } from '../core/db/types';
import {
  ACTIVITY_LABELS, GOAL_OPTIONS as GOALS, PACE_OPTIONS,
  ageYears, bmi, buildGoalSnapshot, projectedWeeks, validateProfile,
} from '../core/goal/engine';
import { latestBp, upsertWeight } from '../core/db/repo';
import { BP_LABEL, classify, toneOf } from '../core/bp/engine';
import { dayKey, formatDayLabel } from '../core/date';
import { useAppData } from '../store/AppData';
import { NumInput } from '../ui/NumInput';
import { TONE_VAR } from '../ui/bpTone';
import { PageHeader } from '../ui/v3/PageHeader';
import { SectionLabel } from '../ui/v3/SectionLabel';

const EXERCISES: { key: ExerciseType; label: string }[] = [
  { key: 'strength', label: '力量训练' },
  { key: 'cardio', label: '有氧' },
  { key: 'hiit', label: 'HIIT' },
];

/**
 * 必填数字：删空时**保留上一个有效值**（档案里不留 null），
 * 输入框由 NumInput 自己显示为空串 —— 这样最后一位才删得掉。
 */
function required(patch: (v: number) => void) {
  return (v: number | null) => {
    if (v != null) patch(v);
  };
}

export function ProfilePage() {
  const { profile, today, applyProfile, settings } = useAppData();
  const nav = useNavigate();
  // 只取最近一条：档案页不常驻，没必要为它多拉一个窗口
  const bp = useLiveQuery(() => latestBp(), []);

  const [draft, setDraft] = useState<Profile>(profile);
  const [saved, setSaved] = useState(false);

  function patch<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft((p) => ({ ...p, [key]: value }));
    setSaved(false);
  }

  const { goal, issues, bmiRes, age, weeks } = useMemo(() => {
    const list = validateProfile(draft);
    const snap = buildGoalSnapshot(draft, { from: today });
    return {
      goal: snap,
      issues: list,
      bmiRes: bmi(draft.weightKg, draft.heightCm),
      age: ageYears(draft.birthDate),
      weeks: projectedWeeks(snap.projectedDays),
    };
  }, [draft, today]);

  const errors = issues.filter((i) => i.level === 'error');
  const warns = issues.filter((i) => i.level === 'warn');
  const blocked = errors.length > 0;

  async function save() {
    if (blocked) return;
    await applyProfile(draft);
    await upsertWeight(today, draft.weightKg, draft.bodyFatPct);
    setSaved(true);
  }

  return (
    <>
      <PageHeader
        title="个人档案"
        meta={`${age} 岁 · ${ACTIVITY_LABELS[draft.activityLevel]} · 数据只存在本机`}
        action={
          // 这里原本是一个 BMI 徽标，而 BMI 在下面的「由公式算出」卡里还有一份。
          // 换成设置入口：档案页是所有「去哪儿配置」的出发点，而它原本在最底部。
          <button className="pill" onClick={() => nav('/settings')} aria-label="打开设置">
            设置 ›
          </button>
        }
      />

      <div className="main">
        <SectionLabel label="身体数据" hint="算 BMR / TDEE 的输入" />
        <div className="seg">
          {(['male', 'female'] as const).map((s) => (
            <button key={s} className={draft.sex === s ? 'on' : ''} onClick={() => patch('sex', s)}>
              {s === 'male' ? '男' : '女'}
            </button>
          ))}
        </div>

        <div className="grid c3" style={{ marginTop: 10 }}>
          {/* 日期占更大权重：三列平分时每格只有 113px，而 `1996/04/18` 加日历图标
              需要 116px，年份会被截成 `1996/04，`。身高体重是 2~3 位数，不需要那么宽。 */}
          <label className="field" style={{ flex: 1.6 }}>
            <span>出生日期</span>
            <input type="date" value={draft.birthDate} onChange={(e) => patch('birthDate', e.target.value)} />
          </label>
          <label className="field">
            <span>身高 cm</span>
            <NumInput value={draft.heightCm} onValue={required((v) => patch('heightCm', v))} />
          </label>
          <label className="field">
            <span>体重 kg</span>
            <NumInput value={draft.weightKg} onValue={required((v) => patch('weightKg', v))} />
          </label>
        </div>

        <div className="grid" style={{ marginTop: 9 }}>
          <label className="field">
            <span>体脂率 % · 可留空</span>
            <NumInput
              placeholder="留空用公式"
              value={draft.bodyFatPct}
              onValue={(v) => patch('bodyFatPct', v)}
            />
          </label>
          <label className="field">
            <span>腰围 cm · 可留空</span>
            <NumInput
              placeholder="可选"
              value={draft.waistCm}
              onValue={(v) => patch('waistCm', v)}
            />
          </label>
        </div>

        <div className="hint" style={{ marginTop: 8, textAlign: 'left' }}>
          懒得手敲？
          <button style={{ color: 'var(--green)', marginLeft: 2 }} onClick={() => nav('/scale')}>
            从 Keep 截图识别
          </button>
        </div>

        {/* 第二组：活动与目标。「活动水平」原来的 .flabel 与下面 select 自己的
            「日常活动（不含专门运动）」重复，分组标题已经承担了这层语义，故删掉。 */}
        <SectionLabel label="活动与目标" hint="决定 TDEE 与蛋白系数" />
        <label className="field">
          <span>日常活动（不含专门运动）</span>
          <select
            value={draft.activityLevel}
            onChange={(e) => patch('activityLevel', e.target.value as ActivityLevel)}
          >
            {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((k) => (
              <option key={k} value={k}>{ACTIVITY_LABELS[k]} · ×{k === 'sedentary' ? '1.2' : k === 'light' ? '1.375' : k === 'moderate' ? '1.55' : k === 'active' ? '1.725' : '1.9'}</option>
            ))}
          </select>
        </label>

        <div className="flabel">运动类型（影响蛋白系数）</div>
        <div className="suggest" style={{ marginTop: 0 }}>
          {EXERCISES.map((e) => {
            const on = draft.exerciseTypes.includes(e.key);
            return (
              <button
                key={e.key}
                className={on ? 'on' : ''}
                style={on ? { borderColor: 'var(--ok-line)', color: 'var(--ok-fg)', background: 'var(--ok-bg)' } : undefined}
                onClick={() =>
                  patch(
                    'exerciseTypes',
                    on ? draft.exerciseTypes.filter((x) => x !== e.key) : [...draft.exerciseTypes, e.key],
                  )
                }
              >
                {e.label}
              </button>
            );
          })}
        </div>

        <div className="flabel">目标</div>
        <div className="seg">
          {GOALS.map((g) => (
            <button key={g.key} className={draft.goalType === g.key ? 'on' : ''} onClick={() => patch('goalType', g.key)}>
              {g.label}
            </button>
          ))}
        </div>

        {(draft.goalType === 'lose' || draft.goalType === 'gain') && (
          <div className="grid" style={{ marginTop: 9 }}>
            <label className="field">
              <span>目标体重 kg</span>
              <NumInput
                value={draft.targetWeightKg}
                onValue={(v) => patch('targetWeightKg', v)}
              />
            </label>
            <label className="field">
              <span>速度 kg / 周</span>
              <select
                value={String(draft.paceKgPerWeek ?? 0.5)}
                onChange={(e) => patch('paceKgPerWeek', Number(e.target.value))}
              >
                {PACE_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}{p === 0.5 ? '（推荐）' : p === 1 ? '（激进）' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {errors.map((i) => (
          <div key={i.code} className="alert error"><span className="ic">✕</span><span>{i.message}</span></div>
        ))}
        {warns.map((i) => (
          <div key={i.code} className="alert"><span className="ic">!</span><span>{i.message}</span></div>
        ))}
        {goal.warnings.map((w, idx) => (
          <div key={`w${idx}`} className="alert"><span className="ic">!</span><span>{w}</span></div>
        ))}

        {/* 第三组：只读结果。分组标题点明「只读」，用户就不会去点这两张卡。 */}
        <SectionLabel label="计算结果 · 只读" hint="改上面的输入会立刻重算" />
        <div className="card">
          <div className="title row">
            <span>由公式算出</span>
            <span style={{ fontSize: 'var(--fs-caption)' }}>{draft.bodyFatPct != null ? 'Katch-McArdle' : 'Mifflin-St Jeor'}</span>
          </div>
          <div className="krow">
            <span className="k">BMI</span>
            <span className="v">
              {bmiRes.value.toFixed(1)}
              <span className={`badge ${bmiRes.level}`} style={{ marginLeft: 8 }}>{bmiRes.label}</span>
            </span>
          </div>
          <div className="krow"><span className="k">基础代谢 BMR</span><span className="v">{goal.bmr.toLocaleString()}<small>kcal</small></span></div>
          <div className="krow"><span className="k">每日总消耗 TDEE</span><span className="v">{goal.tdee.toLocaleString()}<small>kcal</small></span></div>
          <div className="krow"><span className="k">安全下限</span><span className="v">{goal.kcalFloor.toLocaleString()}<small>kcal</small></span></div>
        </div>

        <div className="card">
          <div className="title row">
            <span>每日建议摄入</span>
            <span style={{ fontSize: 'var(--fs-caption)' }}>
              {goal.dailyDeficit > 0 ? `缺口 ${goal.dailyDeficit}` : goal.dailyDeficit < 0 ? `盈余 ${-goal.dailyDeficit}` : '持平'}
              {weeks != null ? ` · 约 ${weeks} 周` : ''}
            </span>
          </div>
          <div className="big">
            <b>{goal.kcal.toLocaleString()}</b>
            <span>kcal / 天</span>
          </div>
          <div className="macro3">
            <div><span>蛋白质</span><b>{goal.proteinG} g</b></div>
            <div><span>脂肪</span><b>{goal.fatG} g</b></div>
            <div><span>碳水</span><b>{goal.carbsG} g</b></div>
          </div>
          <div className="divider" />
          <div className="krow"><span className="k">膳食纤维</span><span className="v">{goal.fiberG}<small>g</small></span></div>
          <div className="krow">
            <span className="k">宏量热量校验</span>
            <span className="v">
              {(goal.proteinG * 4 + goal.fatG * 9 + goal.carbsG * 4).toLocaleString()}
              <small>/ {goal.kcal}</small>
            </span>
          </div>
        </div>

        <div style={{ marginTop: 13 }}>
          <button
            disabled={blocked}
            onClick={() => void save()}
            style={{
              width: '100%', padding: '14px 0', borderRadius: 'var(--radius-block)', fontSize: 14, fontWeight: 'var(--fw-emphasis)',
              background: blocked ? 'var(--card2)' : 'var(--btn-bg)',
              color: blocked ? 'var(--dis-fg)' : 'var(--on-accent)',
            }}
          >
            {blocked ? '请先修正上面标红的问题' : saved ? '已保存 ✓' : '保存档案并重算目标'}
          </button>
        </div>

        <div className="hint">
          依据中国居民膳食营养素参考摄入量（2023）与 Mifflin-St Jeor 公式。<br />
          以上为一般性建议，特殊情况请遵医嘱。
        </div>

        {/* 第四组：数据与设置。卡片原来的 .title「数据」与分组标题重复，去掉。 */}
        <SectionLabel label="数据与设置" hint="血压、存储位置、最近备份" />
        <div className="card">
          <button
            onClick={() => nav('/stats?tab=bp')}
            style={{ display: 'block', width: '100%', textAlign: 'left' }}
            aria-label="血压记录"
          >
            <div className="krow">
              <span className="k">血压记录</span>
              <span className="v" style={{ fontSize: 'var(--fs-caption)' }}>
                {/* useLiveQuery 首次渲染是 undefined。原来这里直接落到「还没有记录」，
                    等于把「还没查完」说成了「没记录过」—— 两者结论相反。 */}
                {bp === undefined ? (
                  <span style={{ color: 'var(--mute)' }}>读取中…</span>
                ) : bp ? (
                  <>
                    {bp.systolic}/{bp.diastolic}
                    <small style={{ marginLeft: 6, color: TONE_VAR[toneOf(bp)] }}>
                      {BP_LABEL[classify(bp)]}
                    </small>
                  </>
                ) : (
                  <span style={{ color: 'var(--mute)', fontWeight: 'var(--fw-emphasis)' }}>还没有记录</span>
                )}
                <span style={{ marginLeft: 6 }}>›</span>
              </span>
            </div>
          </button>
          <div className="krow">
            <span className="k">存储位置</span>
            <span className="v" style={{ fontSize: 'var(--fs-caption)', color: 'var(--dim)' }}>浏览器本地 IndexedDB</span>
          </div>
          <div className="krow">
            <span className="k">最近备份</span>
            <span className="v" style={{ fontSize: 'var(--fs-caption)', color: settings.lastBackupAt ? 'var(--dim)' : 'var(--mute)' }}>
              {/* 原先这里写「P5 接入」，而设置页其实早就能导出导入 —— 过时文案会把
                  用户挡在唯一一条换机路径之外 */}
              {settings.lastBackupAt
                ? formatDayLabel(dayKey(new Date(settings.lastBackupAt)))
                : '还没导出过'}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
