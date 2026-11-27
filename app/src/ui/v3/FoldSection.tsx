/**
 * 折叠区。复用既有 `.fold` 的容器与按钮外观，只加 `v3-` 修饰。
 *
 * 受控：传 `open`；非受控：传 `defaultOpen`（默认 false），内部自己记。
 * 两种模式都会把 next 交给 `onToggle`。展开只是 CSS 显隐 —— children 始终挂载，
 * 不懒加载、不查库、不重算，展开瞬间不会出现「先闪一下空值」。
 */
import { useState } from 'react';
import type { ReactNode } from 'react';

export interface FoldSectionProps {
  summary: string;
  children: ReactNode;
  /** 受控开关；传了就完全由调用方决定 */
  open?: boolean;
  /** 非受控初始状态，默认 false */
  defaultOpen?: boolean;
  onToggle?: (next: boolean) => void;
  className?: string;
}

export function FoldSection({
  summary,
  children,
  open,
  defaultOpen = false,
  onToggle,
  className = '',
}: FoldSectionProps) {
  const [internalOpen, setInternalOpen] = useState<boolean>(defaultOpen);
  const controlled = open !== undefined;
  const expanded = open ?? internalOpen;

  const handleToggle = (): void => {
    const next = !expanded;
    if (!controlled) setInternalOpen(next);
    onToggle?.(next);
  };

  return (
    <section className={`fold v3-fold ${expanded ? 'open' : ''} ${className}`.trim()}>
      <button
        type="button"
        className="v3-fold-trigger"
        aria-expanded={expanded}
        onClick={handleToggle}
      >
        <span className="v3-fold-summary">{summary}</span>
        {/* 不用既有 .chev 类：那条规则带 180ms 过渡，V3 原语只允许 :active 的短反馈 */}
        <svg
          className="v3-fold-chev"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M6 9l6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div className="body v3-fold-body">{children}</div>
    </section>
  );
}
