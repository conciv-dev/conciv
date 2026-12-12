import {Show, splitProps, type JSX} from 'solid-js'
import ChevronDown from 'lucide-solid/icons/chevron-down'
import {Collapsible, Tooltip} from '@conciv/ui-kit-system'
import {useScrollLock} from '../../behaviors/use-scroll-lock.js'
import {CardFrame, HEADER_ROW, TERMINAL_HEADER} from './card-frame.js'

const ANIMATION_DURATION_MS = 200

export type CardVariant = 'card' | 'terminal'

export type CollapsibleCardProps = {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  defaultOpen?: boolean
  tooltip?: string
  flush?: boolean
  variant?: CardVariant
  class?: string
}

const TRIGGER_ROW =
  'w-full text-start leading-trace-gutter color-muted cursor-pointer select-none transition-colors ease-out focus-visible:outline-focus -outline-offset-2'
const TRIGGER = `group ${HEADER_ROW} ${TRIGGER_ROW} duration-140 hover:bg-active`
const TRIGGER_TERMINAL = `group ${TERMINAL_HEADER} ${TRIGGER_ROW} duration-140 hover:bg-hover`
const TRIGGER_FLUSH = `group ${HEADER_ROW} ${TRIGGER_ROW} duration-200 hover:bg-active`
const CHEVRON =
  'inline-flex shrink-0 color-faint transition-transform duration-150 ease-out data-closed:-rotate-90 data-open:rotate-0'
const BODY = 'px-3 py-1.5 text-sm color-muted'
const BODY_TERMINAL = 'px-3 py-2.5 text-sm color-muted'
const BODY_FLUSH = 'flex flex-col gap-2.5 p-2.5 text-sm color-muted border-t border-base'
const HEADER_SLOT = 'flex flex-1 gap-2 min-w-0 items-center'

function TriggerBody(props: {header: JSX.Element}): JSX.Element {
  return (
    <>
      <span class={HEADER_SLOT}>{props.header}</span>
      <Collapsible.Indicator class={CHEVRON}>
        <ChevronDown size={14} aria-hidden="true" />
      </Collapsible.Indicator>
    </>
  )
}

function pickBodyClass(variant: CardVariant, flush: boolean): string {
  if (variant === 'terminal') return BODY_TERMINAL
  return flush ? BODY_FLUSH : BODY
}

function pickTriggerClass(variant: CardVariant, flush: boolean): string {
  if (variant === 'terminal') return TRIGGER_TERMINAL
  return flush ? TRIGGER_FLUSH : TRIGGER
}

function CardTrigger(props: {
  tooltip: string | undefined
  flush: boolean
  variant: CardVariant
  header: JSX.Element
}): JSX.Element {
  const triggerClass = () => pickTriggerClass(props.variant, props.flush)
  return (
    <Show
      when={props.tooltip}
      fallback={
        <Collapsible.Trigger class={triggerClass()}>
          <TriggerBody header={props.header} />
        </Collapsible.Trigger>
      }
    >
      {(tooltip) => (
        <Tooltip.Root openDelay={400} unmountOnExit lazyMount>
          <Collapsible.Trigger
            asChild={(triggerProps) => (
              <Tooltip.Trigger {...triggerProps()} class={triggerClass()}>
                <TriggerBody header={props.header} />
              </Tooltip.Trigger>
            )}
          />
          <Tooltip.Positioner>
            <Tooltip.Content>{tooltip()}</Tooltip.Content>
          </Tooltip.Positioner>
        </Tooltip.Root>
      )}
    </Show>
  )
}

export function CollapsibleCard(
  props: CollapsibleCardProps & {header: JSX.Element; children?: JSX.Element},
): JSX.Element {
  const [local] = splitProps(props, [
    'open',
    'onOpenChange',
    'defaultOpen',
    'tooltip',
    'flush',
    'variant',
    'class',
    'header',
    'children',
  ])
  const flush = () => local.flush === true
  const variant = (): CardVariant => local.variant ?? 'card'
  let cardEl: HTMLDivElement | undefined
  const lockScroll = useScrollLock(() => cardEl, ANIMATION_DURATION_MS)
  const handleOpenChange = (open: boolean) => {
    lockScroll()
    local.onOpenChange?.(open)
  }
  return (
    <Collapsible.Root
      open={local.open}
      defaultOpen={local.defaultOpen}
      onOpenChange={(details) => handleOpenChange(details.open)}
    >
      <CardFrame class={local.class} ref={(el) => (cardEl = el)}>
        <CardTrigger tooltip={local.tooltip} flush={flush()} variant={variant()} header={local.header} />
        <Collapsible.Content>
          <div class={pickBodyClass(variant(), flush())}>{local.children}</div>
        </Collapsible.Content>
      </CardFrame>
    </Collapsible.Root>
  )
}
