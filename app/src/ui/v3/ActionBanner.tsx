/**
 * 行动条：先给依据，再给结论，最后才是可选动作。
 *
 * cta 缺省时按钮根本不渲染（不是渲染一个空按钮），右侧自动收起。
 * onClick 完全由调用方传入，本组件不写库、不跳路由、无副作用。
 * tone 只换底色 / 描边 / 前景，颜色全部由 CSS 的语义变量承担。
 */
export type BannerTone = 'default' | 'warn' | 'ok';

export interface ActionBannerProps {
  /** 「基于什么」：数据来源或判据，别让用户猜结论怎么来的 */
  basis: string;
  text: string;
  cta?: { label: string; onClick: () => void };
  tone?: BannerTone;
  className?: string;
}

export function ActionBanner({ basis, text, cta, tone = 'default', className = '' }: ActionBannerProps) {
  return (
    <section className={`v3-banner ${className}`.trim()} data-tone={tone}>
      <div className="v3-banner-copy">
        <span className="v3-label v3-banner-basis">{basis}</span>
        <p className="v3-banner-text">{text}</p>
      </div>
      {cta ? (
        <button type="button" className="v3-banner-cta" onClick={cta.onClick}>
          {cta.label}
        </button>
      ) : null}
    </section>
  );
}
