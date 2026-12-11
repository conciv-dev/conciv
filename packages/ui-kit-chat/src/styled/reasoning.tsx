import {untrack, type JSX} from 'solid-js'
import {CollapsibleCard} from '../tools/styled/collapsible-card.js'
import {createSettleFold} from '../primitives/util/create-settle-fold.js'
import {SHIMMER} from './shimmer.js'
import {FOCUS_INSET} from './classes.js'

export type ReasoningProps = {
  text: string
  streaming?: boolean
  defaultOpen?: boolean
  grow?: boolean
}

const PREVIEW = `max-h-64 overflow-y-auto flex flex-col-reverse [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)] ${FOCUS_INSET}`

export function ReasoningText(props: {text: string}): JSX.Element {
  return <div class="color-base leading-normal whitespace-pre-wrap">{props.text}</div>
}

export function Reasoning(props: ReasoningProps): JSX.Element {
  const bornStreaming = untrack(() => Boolean(props.streaming))
  const collapse = createSettleFold({
    revealed: () => bornStreaming || Boolean(props.streaming),
    defaultOpen: props.defaultOpen,
  })
  const capped = () => !props.grow
  return (
    <CollapsibleCard
      open={collapse.open()}
      onOpenChange={collapse.setOpen}
      header={
        <span class={props.streaming ? `text-cap-box ${SHIMMER}` : 'text-cap-box color-muted'}>
          {props.streaming ? 'Thinking…' : 'Reasoning'}
        </span>
      }
    >
      <div
        class={capped() ? PREVIEW : ''}
        role={capped() ? 'group' : undefined}
        tabIndex={capped() ? 0 : undefined}
        aria-label={capped() ? 'Reasoning text' : undefined}
      >
        <ReasoningText text={props.text} />
      </div>
    </CollapsibleCard>
  )
}
