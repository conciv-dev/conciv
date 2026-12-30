import {cn} from './utils/cn.js'
import * as listbox from '@zag-js/listbox'
import {CAP_TEXT, CapText} from './cap-text.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {type ComponentProps, createMemo, splitProps} from 'solid-js'
import {type ChangeDetails, useMachine} from './agent/use-machine.js'
import {
  Listbox as Ark,
  type CollectionItem,
  type ListboxRootComponentProps,
  type ListboxValueChangeDetails,
} from '@ark-ui/solid/listbox'

const listboxMachine = {...listbox, described: describeAnatomy(listbox.anatomy.build())}

const CONTENT = 'flex flex-col outline-none rounded-md focus-ring'
const ITEM =
  'flex items-center gap-3 pad-optical-2 rounded-md cursor-pointer select-none outline-none trans-bg hover:bg-hover data-highlighted:bg-hover data-disabled:opacity-50 data-disabled:cursor-not-allowed'

type RootProps<Item extends CollectionItem> = ListboxRootComponentProps<
  Item,
  {onValueChange?: (details: ListboxValueChangeDetails<Item>, change: ChangeDetails) => void}
>

function Root<Item extends CollectionItem>(props: RootProps<Item> & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, listbox.props)
  const service = useMachine({
    machine: listboxMachine,
    props: machine,
    agent: {actions: ['setValue', 'clearValue', 'selectAll'], closed: true},
  })
  const api = createMemo(() => listbox.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

function Content(props: ComponentProps<typeof Ark.Content>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Content {...rest} class={cn(CONTENT, local.class)} />
}

function Item(props: ComponentProps<typeof Ark.Item>) {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <Ark.Item {...rest} class={cn(ITEM, local.class)}>
      <CapText>{local.children}</CapText>
    </Ark.Item>
  )
}

function ItemText(props: ComponentProps<typeof Ark.ItemText>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.ItemText {...rest} class={cn(CAP_TEXT, local.class)} />
}

export const Listbox = {
  ...Ark,
  Root,
  Content: nativeFocusPart(Content, 'div'),
  Item,
  ItemText,
  Input: nativeFocusPart(Ark.Input, 'input'),
}
