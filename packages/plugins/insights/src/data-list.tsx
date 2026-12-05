import {splitProps, type ComponentProps, type JSX} from 'solid-js'

function Root(props: ComponentProps<'dl'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <dl {...rest} class={`text-chat-sm m-0 gap-x-4 gap-y-2 grid grid-cols-[auto_minmax(0,1fr)] ${local.class ?? ''}`} />
  )
}

function Item(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <div {...rest} class={`group grid col-span-full grid-cols-subgrid min-h-7 items-center ${local.class ?? ''}`} />
  )
}

function ItemLabel(props: ComponentProps<'dt'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <dt {...rest} class={`text-chat-text-3 ${local.class ?? ''}`} />
}

function ItemValue(props: ComponentProps<'dd'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <dd {...rest} class={`text-chat-text m-0 flex gap-1 min-w-0 items-center ${local.class ?? ''}`} />
}

export const DataList = {Root, Item, ItemLabel, ItemValue}
