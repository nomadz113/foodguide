/**
 * 拍照页外层骨架：标题 + 状态标签 + 内容槽。
 *
 * 只提供外层，不复用也不改 `.shot` 的内层确认卡结构；
 * 不查库、不触发识别、不跳路由，state 只是个展示开关。
 */
import type { ReactNode } from 'react';

export type CaptureState = 'idle' | 'recognising' | 'done' | 'error';

export interface CaptureFrameProps {
  title: string;
  state: CaptureState;
  children: ReactNode;
  className?: string;
}

const STATE_TEXT: Readonly<Record<CaptureState, string>> = {
  idle: '待拍照',
  recognising: '识别中',
  done: '已识别',
  error: '识别失败',
};

export function CaptureFrame({ title, state, children, className = '' }: CaptureFrameProps) {
  return (
    <section className={`v3-frame ${className}`.trim()} data-state={state}>
      <div className="v3-frame-head">
        <span className="v3-label">{title}</span>
        <span className="v3-frame-state">{STATE_TEXT[state]}</span>
      </div>
      <div className="v3-frame-body">{children}</div>
    </section>
  );
}
