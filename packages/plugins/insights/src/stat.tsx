import {splitProps, type ComponentProps, type JSX} from 'solid-js'

function Group(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <div
      {...rest}
      class={`gap-x-6 gap-y-1 grid auto-cols-fr grid-flow-col grid-rows-label-value items-start ${local.class ?? ''}`}
    />
  )
}

function Root(props: ComponentProps<'dl'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <dl {...rest} class={`margin-reset grid row-span-2 grid-rows-subgrid min-w-0 ${local.class ?? ''}`} />
}

function Label(props: ComponentProps<'dt'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <dt {...rest} class={`text-chat-sm text-chat-text-3 ${local.class ?? ''}`} />
}

function ValueText(props: ComponentProps<'dd'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return (
    <dd {...rest} class={`text-chat-lg text-chat-text-hi margin-reset truncate tabular-nums ${local.class ?? ''}`} />
  )
}

export const Stat = {Group, Root, Label, ValueText}
