/**
 * 一行「标签 → 读数」。
 * tone 只决定读数颜色，映射集中在 tone.ts；组件不认识任何物理色值，
 * 也不读 store / DB / core，不写库、不跳路由、无副作用。
 */
import type { ReactNode } from 'react';
import { toStatusToken, type V3Tone } from './tone';

export interface DataRowProps {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: V3Tone;
  action?: ReactNode;
  className?: string;
}

export function DataRow({ label, value, unit, tone = 'default', action, className = '' }: DataRowProps) {
  const toneColor = `var(${toStatusToken(tone)})`;
  return (
    <div className={`v3-row ${className}`.trim()}>
      <span className="v3-row-label">{label}</span>
      <span className="v3-row-value v3-value" style={{ color: toneColor }}>
        {value}
        {unit ? <span className="v3-row-unit">{unit}</span> : null}
      </span>
      {action ? <span className="v3-row-action">{action}</span> : null}
    </div>
  );
}
