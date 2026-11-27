/**
 * 分区标题：一条发丝线 + 左标签 + 可选右提示，不套一层卡片。
 * 用 `.v3-group` 划组、`.v3-label` 定字重层级。
 * 纯展示，无数据源、无副作用。
 */
export interface SectionLabelProps {
  label: string;
  hint?: string;
  className?: string;
}

export function SectionLabel({ label, hint, className = '' }: SectionLabelProps) {
  return (
    <div className={`v3-group v3-section ${className}`.trim()}>
      <span className="v3-label">{label}</span>
      {hint ? <span className="v3-hint">{hint}</span> : null}
    </div>
  );
}
