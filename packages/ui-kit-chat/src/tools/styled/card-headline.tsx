import type {JSX} from 'solid-js'
import {cn} from '@conciv/ui-kit-system'

const HEADLINE = 'flex items-baseline gap-2 min-w-0'

export const CARD_HEADLINE_TEXT = 'text-cap-box leading-chat-gutter'

export function CardHeadline(props: {class?: string; children: JSX.Element}): JSX.Element {
  return <span class={cn(HEADLINE, props.class)}>{props.children}</span>
}
