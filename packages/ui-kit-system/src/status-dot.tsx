import {splitProps, type JSX} from 'solid-js'

export type StatusDotTone = 'idle' | 'working' | 'accent' | 'success' | 'warn' | 'danger' | 'dim'

const BASE = 'size-1.75 rounded-chat-pill shrink-0 inline-block'

const TONE: Record<StatusDotTone, string> = {
  idle: 'bg-current color-faint',
  working: 'bg-success ring-3 ring-success-soft',
  accent: 'bg-primary',
  success: 'bg-success',
  warn: 'bg-warning',
  danger: 'bg-error',
  dim: 'bg-current color-faint',
}

export function StatusDot(props: {tone: StatusDotTone; pulse?: boolean}): JSX.Element {
  const [local] = splitProps(props, ['tone', 'pulse'])
  return <span aria-hidden="true" class={`${BASE}  ${TONE[local.tone]}  ${local.pulse === true ? 'anim-pulse' : ''}`} />
}
