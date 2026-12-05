import {createMemo, splitProps, type ComponentProps} from 'solid-js'
import {
  Listbox as Ark,
  type CollectionItem,
  type ListboxRootComponentProps,
  type ListboxValueChangeDetails,
} from '@ark-ui/solid/listbox'
import * as listbox from '@zag-js/listbox'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {CAP_TEXT, CapText} from './cap-text.js'

const CONTENT = 'flex flex-col outline-none rounded-chat-surface-sm focus-ring'
const ITEM =
  'flex items-center gap-3 pad-optical-2 rounded-chat-surface-sm cursor-pointer select-none outline-none trans-bg hover:bg-chat-fill data-[highlighted]:bg-chat-fill data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed'

type RootProps<Item extends CollectionItem> = ListboxRootComponentProps<
  Item,
  {onValueChange?: (details: ListboxValueChangeDetails<Item>, change: ChangeDetails) => void}
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, listbox.props)
  const service = useMachine({
    machine: listbox,
    props: machine,
    agent: {actions: ['setValue', 'clearValue', 'selectAll'], closed: true},
  })
  const api = createMemo(() => listbox.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Item {...rest} class={`${ITEM}  ${local.class ?? ''}`}>
      <CapText>{local.children}</CapText>
    </Ark.Item>
  )
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={`${CAP_TEXT}  ${local.class ?? ''}`} />
}

export const Listbox = {
  ...Ark,
  Root,
  Content: nativeFocusPart(Content, 'div'),
  Item,
  ItemText,
  Input: nativeFocusPart(Ark.Input, 'input'),
}
