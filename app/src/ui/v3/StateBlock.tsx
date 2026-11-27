/**
 * 状态块。
 *
 * 八种 kind 各有自己的语义文本与图标位；unknown / empty / insufficient 一律用
 * 「—」「未记录」表达缺失，绝不拿 0 冒充（0 是一个真实读数，不是「不知道」）。
 * disabled 只换前景色，不整块降 opacity：压低整块会让字和底一起变浅，
 * 恰好在最需要「按钮在这儿、但现在还不能点」的时候读不出来。
 *
 * 纯展示：重试与主动作的回调都由调用方传入，本组件不写库、不跳路由、无副作用。
 */
export type StateKind =
  | 'empty'
  | 'loading'
  | 'error'
  | 'offline'
  | 'insufficient'
  | 'unknown'
  | 'estimate'
  | 'disabled';

export interface StateAction {
  label: string;
  onClick: () => void;
}

export interface StateBlockProps {
  kind: StateKind;
  /** 覆盖预设文案；不传就用该 kind 的语义文案 */
  message?: string;
  retry?: StateAction;
  cta?: StateAction;
  className?: string;
}

interface StatePreset {
  /** 图标位里的占位字形（纯 ASCII / 破折号，不依赖图标字体） */
  glyph: string;
  text: string;
}

const PRESET: Readonly<Record<StateKind, StatePreset>> = {
  empty: { glyph: '-', text: '还没有记录' },
  loading: { glyph: '.', text: '正在读取本机记录' },
  error: { glyph: '!', text: '读取失败，可以重试' },
  offline: { glyph: 'o', text: '当前离线，只显示本机记录' },
  insufficient: { glyph: '?', text: '样本不足，暂不计算' },
  unknown: { glyph: '—', text: '未记录' },
  estimate: { glyph: '~', text: '估算值，不是实测' },
  disabled: { glyph: '/', text: '这一项暂时不可用' },
};

export function StateBlock({ kind, message, retry, cta, className = '' }: StateBlockProps) {
  const preset = PRESET[kind];
  return (
    <div className={`v3-state ${className}`.trim()} data-kind={kind} role="status">
      <span className="v3-state-icon" aria-hidden="true">{preset.glyph}</span>
      <span className="v3-state-text">{message ?? preset.text}</span>
      {retry || cta ? (
        <span className="v3-state-action">
          {retry ? (
            <button type="button" onClick={retry.onClick}>{retry.label}</button>
          ) : null}
          {cta ? (
            <button type="button" onClick={cta.onClick}>{cta.label}</button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
