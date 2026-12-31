import {type JSX, splitProps} from 'solid-js'
import {FOCUS} from '../../styled/classes.js'
import {cn, Collapsible} from '@conciv/ui-kit-system'
import ChevronDown from 'lucide-solid/icons/chevron-down'

const TRIGGER = `group w-full flex items-center gap-[var(--optical-px)] pad-optical-0 text-start text-sm color-muted rounded-sm cursor-pointer select-none bg-transparent transition-colors duration-120 ease-out hover:color-base ${FOCUS}`
const CHEVRON =
  'shrink-0 color-faint transition-transform duration-150 ease-out group-data-closed:-rotate-90 group-data-open:rotate-0'
const HEADER_SLOT = 'text-cap-box flex-1 min-w-0'
const BODY = 'pt-2 text-sm color-muted'

export function CollapsibleSection(props: {
  header: JSX.Element
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: JSX.Element
  class?: string
}): JSX.Element {
  const [local] = splitProps(props, ['header', 'defaultOpen', 'open', 'onOpenChange', 'children', 'class'])
  return (
    <Collapsible.Root
      defaultOpen={local.defaultOpen}
      open={local.open}
      onOpenChange={(details) => local.onOpenChange?.(details.open)}
      class={cn('min-w-0 w-full', local.class)}
    >
      <Collapsible.Trigger class={TRIGGER}>
        <span class={HEADER_SLOT}>{local.header}</span>
        <ChevronDown class={CHEVRON} aria-hidden="true" />
      </Collapsible.Trigger>
      <Collapsible.Content>
        <div class={BODY}>{local.children}</div>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}
