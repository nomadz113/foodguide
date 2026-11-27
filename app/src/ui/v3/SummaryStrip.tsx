/**
 * 统计四格摘要。
 *
 * 四个指标都带标签、值原样透出：分母不在这里省略 —— 调用方传「5/7」就显示
 * 「5/7」，组件不做截断、不取分子、不补齐单位。是否归一化由业务层决定，
 * 原语只负责「把标签和值一起摆出来」。
 *
 * 血压分区复用同一个原语，只把第二格改成「平均血压」：四格骨架一致，
 * 用户在两块之间切换时不用重新认版式。
 */
export type SummaryLabelKey = 'recordedDays' | 'dailyMean' | 'hitDays' | 'coverage';

export interface SummaryStripProps {
  recordedDays: string | number;
  dailyMean: string | number;
  hitDays: string | number;
  coverage: string | number;
  /** 覆盖默认四标签；不传时逐字保持「记录天数 / 日均热量 / 达标天数 / 完整度」 */
  labels?: Partial<Record<SummaryLabelKey, string>>;
  className?: string;
}

interface StripItem {
  key: SummaryLabelKey;
  label: string;
  value: string | number;
}

export function SummaryStrip({
  recordedDays,
  dailyMean,
  hitDays,
  coverage,
  labels,
  className = '',
}: SummaryStripProps) {
  // key 用固定的语义键而不是 label：调用方把两格改成同名文案时，label 作 key 会撞车
  const items: readonly StripItem[] = [
    { key: 'recordedDays', label: labels?.recordedDays ?? '记录天数', value: recordedDays },
    { key: 'dailyMean', label: labels?.dailyMean ?? '日均热量', value: dailyMean },
    { key: 'hitDays', label: labels?.hitDays ?? '达标天数', value: hitDays },
    // 默认第四格按已批准原型用「完整度」。prop 名 coverage 是 Phase 0 接口契约
    // 定下的，不随之改名；core 的「覆盖率」指种子库微量覆盖率，不是同一概念。
    { key: 'coverage', label: labels?.coverage ?? '完整度', value: coverage },
  ];
  return (
    <div className={`v3-strip ${className}`.trim()}>
      {items.map((item) => (
        <div className="v3-strip-item" key={item.key}>
          <span className="v3-label v3-strip-label">{item.label}</span>
          <strong className="v3-value v3-strip-value">{item.value}</strong>
        </div>
      ))}
    </div>
  );
}
