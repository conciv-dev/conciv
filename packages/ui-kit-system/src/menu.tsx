import {createMemo, mergeProps, splitProps, untrack, type ComponentProps} from 'solid-js'
import {Menu as Ark, useMenu} from '@ark-ui/solid/menu'
import * as menu from '@zag-js/menu'
import {normalizeProps} from '@zag-js/solid'
import {z} from 'zod'
import {agentAction, agentService, machineElement, rootMachineKeys, useMachineAgent} from './agent.js'
import {nativeFocusPart} from './native-focus.js'
import {LIST_PANEL, LIST_PANEL_GROUP_LABEL, LIST_PANEL_ITEM} from './list-panel.js'

const POSITIONER = 'flex flex-col'
const CONTENT = `hidden data-[state=open]:flex flex-col min-h-0 data-[state=open]:anim-combo ${LIST_PANEL}`
const ITEM = `${LIST_PANEL_ITEM} data-[highlighted]:bg-chat-fill-strong data-[highlighted]:text-chat-text data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed`
const ITEM_GROUP_LABEL = LIST_PANEL_GROUP_LABEL
const SEPARATOR = 'h-px my-1 border-0 bg-chat-line'

const Trigger = nativeFocusPart(Ark.Trigger, 'button')

export type MenuAgentItem = {label: string; disabled?: boolean; onSelect: () => void}

function Root(props: ComponentProps<typeof Ark.Root> & {items?: readonly MenuAgentItem[]}) {
  const [local, machine, rest] = splitProps(props, ['positioning', 'items'], rootMachineKeys(menu.props))
  const owned = useMenu(
    mergeProps(machine, {
      get positioning() {
        return {
          strategy: 'fixed' as const,
          placement: 'bottom-start' as const,
          gutter: 4,
          fitViewport: true,
          ...local.positioning,
        }
      },
      onOpenChange: (details: menu.OpenChangeDetails) => {
        changed('open', details.open)
        machine.onOpenChange?.(details)
      },
    }),
  )
  const agent = createMemo(() => menu.connect(agentService(owned.service), normalizeProps))
  const enabled = () => (local.items ?? []).filter((item) => !item.disabled)
  const changed = useMachineAgent(() => owned.service, {
    kind: 'menu',
    element: () => machineElement(owned.service, owned.api().getTriggerProps().id),
    state: () => ({open: owned.api().open}),
    items: () => enabled().map((item) => ({value: item.label, label: item.label})),
    closed: true,
    actions: {
      setOpen: agentAction(z.tuple([z.boolean()]), (open) => agent().setOpen(open)),
      ...(untrack(() => local.items)
        ? {
            select: agentAction(z.tuple([z.string()]), (label) =>
              enabled()
                .find((item) => item.label === label)
                ?.onSelect(),
            ),
          }
        : {}),
    },
  })
  return <Ark.RootProvider value={owned} {...rest} />
}

function Positioner(props: ComponentProps<typeof Ark.Positioner>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Positioner {...rest} class={[POSITIONER, local.class].filter(Boolean).join(' ')} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={[CONTENT, local.class].filter(Boolean).join(' ')} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Item {...rest} class={[ITEM, local.class].filter(Boolean).join(' ')} />
}

function ItemGroupLabel(props: ComponentProps<typeof Ark.ItemGroupLabel>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemGroupLabel {...rest} class={[ITEM_GROUP_LABEL, local.class].filter(Boolean).join(' ')} />
}

function Separator(props: ComponentProps<typeof Ark.Separator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Separator {...rest} class={[SEPARATOR, local.class].filter(Boolean).join(' ')} />
}

export const Menu = Object.assign({}, Ark, {Root, Trigger, Positioner, Content, Item, ItemGroupLabel, Separator})
