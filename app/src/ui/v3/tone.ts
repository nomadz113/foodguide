/**
 * V3 语义色映射的唯一真源。
 *
 * 返回的是 CSS 自定义属性的**名字**（不是色值，也不是 var() 表达式），
 * 组件层再包一层 var()：页面永远不知道深浅两套的物理色，也不会和 core
 * 里的业务分类耦合 —— 本文件不 import 任何 core / store / DB 模块。
 *
 * 之所以落在 status 家族：ok / warn / bad / info / ai / under 六组三件套，
 * 加上 unknown 与 estimate 两个单值，已经覆盖了 V3 的全部读数语义。
 */

export type V3Tone =
  | 'default'
  | 'ok'
  | 'warn'
  | 'bad'
  | 'unknown'
  | 'estimate'
  | 'ai'
  | 'under';

/**
 * tone → `--status-*` 前景 token 名。
 * default 落在 info 家族的暖墨上（与正文几乎同值，但不带任何状态暗示），
 * 这样八个 tone 全部收在 --status-* 家族里，组件层不需要物理 token 分支。
 */
const STATUS_FG: Readonly<Record<V3Tone, string>> = {
  default: '--status-info-fg',
  ok: '--status-ok-fg',
  warn: '--status-warn-fg',
  bad: '--status-bad-fg',
  unknown: '--status-unknown',
  estimate: '--status-estimate',
  ai: '--status-ai-fg',
  under: '--status-under-fg',
};

/** 把 tone 映射到 `--status-*` token 名；调用方用 `var(${name})` 取色。 */
export function toStatusToken(tone: V3Tone): string {
  return STATUS_FG[tone];
}
