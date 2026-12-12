// 設定區的一格：只在對應的動作（for，可寫多個）且條件（need）成立時顯示。
import type { ReactNode } from 'react';
import type { OptionProps } from './types';

export function Opt({ as: Tag, for: acts, need, p, className, children }:
  { as: 'label' | 'div'; for: string; need?: string; p: OptionProps; className?: string; children?: ReactNode }) {
  const shown = !!p.action && acts.split(' ').includes(p.action) && (!need || !!p.need[need]);
  return <Tag className={className} hidden={!shown}>{children}</Tag>;
}
