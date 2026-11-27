/**
 * V3 页头。
 *
 * 必须保留 `.hdr` / `.hdr h1` 契约：check-theme.mjs 用 `.hdr h1` 取正文对比度，
 * 多个验收脚本用 `.hdr` 判断首页已经渲染，这两条不能改名、不能撤掉。
 * 纯展示：不读 store、不查 DB、不跳路由、无副作用。
 */
import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** 页标题，渲染进 `.hdr h1` */
  title: string;
  /** 副标题 / 元信息，渲染进 `.hdr .sub` */
  meta?: string;
  /** 右列动作槽（由调用方提供节点，本组件不决定内容） */
  action?: ReactNode;
  className?: string;
}

export function PageHeader({ title, meta, action, className = '' }: PageHeaderProps) {
  return (
    <header className={`hdr v3-page-header ${className}`.trim()}>
      <div>
        <h1>{title}</h1>
        {meta ? <p className="sub v3-page-header-meta">{meta}</p> : null}
      </div>
      {action ? <div className="v3-page-header-action">{action}</div> : null}
    </header>
  );
}
