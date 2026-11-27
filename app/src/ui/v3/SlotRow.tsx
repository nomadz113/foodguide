/**
 * 餐次行。
 *
 * kcal 为 null 表示「这一餐没记」：读数是破折号、说明写「未记录」，
 * 绝不把缺失显示成 0；0 是真实记录值，照常显示 0。
 * onAdd 只由调用方传入，本组件不写库、不跳路由、无副作用。
 */
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface SlotRowProps {
  slot: MealSlot;
  label: string;
  kcal: number | null;
  itemCount?: number;
  detail?: string;
  onAdd: () => void;
  className?: string;
}

/** 餐次徽标用汉字首字，不依赖图标字体（缺字会变豆腐块） */
const SLOT_MARK: Readonly<Record<MealSlot, string>> = {
  breakfast: '早',
  lunch: '午',
  dinner: '晚',
  snack: '加',
};

export function SlotRow({
  slot,
  label,
  kcal,
  itemCount,
  detail,
  onAdd,
  className = '',
}: SlotRowProps) {
  return (
    <div className={`v3-row v3-slot-row ${className}`.trim()} data-slot={slot}>
      <span className="v3-slot-badge" aria-hidden="true">{SLOT_MARK[slot]}</span>
      <span className="v3-slot-main">
        <span className="v3-slot-name">{label}</span>
        {detail ? <span className="v3-slot-detail">{detail}</span> : null}
      </span>
      <span className="v3-slot-kcal">
        <span className="v3-value">{kcal !== null ? kcal : '—'}</span>
        <span className="v3-slot-unit">
          {kcal !== null ? `kcal${itemCount !== undefined ? ` · ${itemCount} 项` : ''}` : '未记录'}
        </span>
      </span>
      <button
        type="button"
        className="v3-slot-add"
        onClick={onAdd}
        aria-label={`记一餐：${label}`}
      >
        +
      </button>
    </div>
  );
}
