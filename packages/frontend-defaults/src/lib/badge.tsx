import type {JSX} from 'solid-js'

const BADGE =
  'inline-flex items-center min-w-0 pad-optical-1.5 rounded-xs border border-strong font-mono text-xs leading-none font-normal uppercase tracking-widest color-muted'

const LABEL = 'block min-w-0 truncate text-cap-box'

export const COUNT_BADGE =
  'inline-flex items-center justify-center p-0.5 rounded-pill font-sans text-xs leading-none font-semibold tabular-nums'

export const COUNT_BADGE_DIGITS = 'block min-w-1lh text-center text-cap-box'

export function Badge(props: {children: JSX.Element}): JSX.Element {
  return (
    <span class={BADGE}>
      <span class={LABEL}>{props.children}</span>
    </span>
  )
}
