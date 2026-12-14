import {splitProps, type ComponentProps, type JSX} from 'solid-js'
import {Swap as Ark} from '@ark-ui/solid/swap'
import {cn} from './utils/cn.js'

const ROOT = 'inline-grid place-items-center'

const INDICATOR =
  'col-start-1 row-start-1 inline-flex [transition:opacity_150ms_var(--ease-out),scale_150ms_var(--ease-out)] [&[hidden]]:opacity-0 [&[hidden]]:scale-92'

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Root {...rest} class={cn(ROOT, local.class)} />
}

function Indicator(props: ComponentProps<typeof Ark.Indicator>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Indicator {...rest} class={cn(INDICATOR, local.class)} />
}

function Resting(props: {children: JSX.Element}) {
  return (
    <span class={ROOT}>
      <span class={INDICATOR}>{props.children}</span>
    </span>
  )
}

export const Swap = Object.assign({}, Ark, {Root, Indicator, Resting})
