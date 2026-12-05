import {Show, splitProps, type JSX} from 'solid-js'
import {ark, type HTMLArkProps} from '@ark-ui/solid/factory'
import {cva} from 'class-variance-authority'
import ArrowDown from 'lucide-solid/icons/arrow-down'
import ArrowUp from 'lucide-solid/icons/arrow-up'

const root = cva('relative flex flex-auto flex-col gap-1 m-0 min-w-24 font-chat')
const label = cva('inline-flex items-center gap-1.5 text-chat-sm text-chat-text-3')
const valueText = cva(
  'inline-flex items-baseline gap-1 m-0 text-chat-lg text-chat-text-hi font-semibold tracking-tight tabular-nums',
)
const valueUnit = cva('text-chat-xs text-chat-text-3 font-normal tracking-normal')
const helpText = cva('text-chat-xs text-chat-text-3')
const indicator = cva('inline-flex items-center justify-center me-1 [&_svg]:size-3.5', {
  variants: {type: {up: 'text-chat-success', down: 'text-chat-danger'}},
})
const group = cva('flex flex-wrap items-start gap-4')

type IndicatorProps = HTMLArkProps<'span'> & {label?: string}

function Root(props: HTMLArkProps<'dl'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.dl data-scope="stat" data-part="root" {...rest} class={root({class: local.class})} />
}

function Label(props: HTMLArkProps<'dt'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.dt data-scope="stat" data-part="label" {...rest} class={label({class: local.class})} />
}

function ValueText(props: HTMLArkProps<'dd'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.dd data-scope="stat" data-part="value-text" {...rest} class={valueText({class: local.class})} />
}

function ValueUnit(props: HTMLArkProps<'span'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.span data-scope="stat" data-part="value-unit" {...rest} class={valueUnit({class: local.class})} />
}

function HelpText(props: HTMLArkProps<'span'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.span data-scope="stat" data-part="help-text" {...rest} class={helpText({class: local.class})} />
}

function Indicator(props: IndicatorProps & {type: 'up' | 'down'; spoken: string; arrow: JSX.Element}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'type', 'spoken', 'arrow', 'label', 'children'])
  return (
    <ark.span
      data-scope="stat"
      data-part="indicator"
      data-type={local.type}
      {...rest}
      class={indicator({type: local.type, class: local.class})}
    >
      <span aria-hidden="true" class="inline-flex">
        <Show when={local.children} fallback={local.arrow}>
          {local.children}
        </Show>
      </span>
      <span class="sr-only">{local.label ?? local.spoken}</span>
    </ark.span>
  )
}

function UpIndicator(props: IndicatorProps): JSX.Element {
  return <Indicator {...props} type="up" spoken="Up" arrow={<ArrowUp />} />
}

function DownIndicator(props: IndicatorProps): JSX.Element {
  return <Indicator {...props} type="down" spoken="Down" arrow={<ArrowDown />} />
}

function Group(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-scope="stat" data-part="group" {...rest} class={group({class: local.class})} />
}

export const Stat = {Root, Label, ValueText, ValueUnit, HelpText, UpIndicator, DownIndicator, Group}
