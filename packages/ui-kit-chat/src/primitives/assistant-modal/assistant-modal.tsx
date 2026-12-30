import {Popover} from '@conciv/ui-kit-system'
import {useChatContextOptional} from '../../store/chat-context.js'
import {type ComponentProps, createEffect, createMemo, createSignal, type JSX, splitProps, untrack} from 'solid-js'

type RootProps = ComponentProps<typeof Popover.Root> & {openOnRunStart?: boolean}

function Root(props: RootProps): JSX.Element {
  const [local, rest] = splitProps(props, ['openOnRunStart', 'open', 'onOpenChange', 'defaultOpen'])
  const chat = useChatContextOptional()
  const [internalOpen, setInternalOpen] = createSignal(local.defaultOpen ?? false)
  const isRunning = createMemo(() => (chat ? chat.status() === 'streaming' || chat.status() === 'submitted' : false))

  createEffect<boolean>((wasRunning) => {
    const running = isRunning()
    if (local.openOnRunStart !== false && running && !wasRunning) setInternalOpen(true)
    return running
  }, untrack(isRunning))
  const open = () => (local.open === undefined ? internalOpen() : local.open)
  return (
    <Popover.Root
      open={open()}
      onOpenChange={(details, change) => {
        setInternalOpen(details.open)
        local.onOpenChange?.(details, change)
      }}
      {...rest}
    />
  )
}

function Trigger(props: ComponentProps<typeof Popover.Trigger>): JSX.Element {
  return <Popover.Trigger {...props} />
}

function Anchor(props: ComponentProps<typeof Popover.Anchor>): JSX.Element {
  return <Popover.Anchor {...props} />
}

function Content(props: ComponentProps<typeof Popover.Content>): JSX.Element {
  return (
    <Popover.Positioner>
      <Popover.Content {...props} />
    </Popover.Positioner>
  )
}

export const AssistantModal = Object.assign(Root, {Root, Trigger, Anchor, Content})
