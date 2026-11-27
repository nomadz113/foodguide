/**
 * 统计四格摘要。
 *
 * 四个指标都带标签、值原样透出：分母不在这里省略 —— 调用方传「5/7」就显示
 * 「5/7」，组件不做截断、不取分子、不补齐单位。是否归一化由业务层决定，
 * 原语只负责「把标签和值一起摆出来」。
 */
export interface SummaryStripProps {
  recordedDays: string | number;
  dailyMean: string | number;
  hitDays: string | number;
  coverage: string | number;
  className?: string;
}

interface StripItem {
  label: string;
  value: string | number;
}

export function SummaryStrip({
  recordedDays,
  dailyMean,
  hitDays,
  coverage,
  className = '',
}: SummaryStripProps) {
  const items: readonly StripItem[] = [
    { label: '记录天数', value: recordedDays },
    { label: '日均热量', value: dailyMean },
    { label: '达标天数', value: hitDays },
    { label: '覆盖率', value: coverage },
  ];
  return (
    <div className={`v3-strip ${className}`.trim()}>
      {items.map((item) => (
        <div className="v3-strip-item" key={item.label}>
          <span className="v3-label v3-strip-label">{item.label}</span>
          <strong className="v3-value v3-strip-value">{item.value}</strong>
        </div>
      ))}
    </div>
  );
}
